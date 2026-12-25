import { z } from "zod";
import { CANONICAL_PERSON_ROLES, CANONICAL_PERSON_ROLE_SET, ENTITY_TYPES, isCompoundOwnerName, normalizePersonDisplayName } from "../../registry/coOwners";
import { HttpError, json, readJson, requestId } from "../http";
import { requireCsrf, requirePermission } from "../../auth/guards";
import { hashPassword } from "../../auth/password";
import {
  isMissingRbacTableError,
  resolveUserPermissions,
  sanitizePermissionList,
  type RbacRoleRecord,
} from "../../auth/rbac";
import { capabilitiesForRole } from "../../auth/capabilities";
import { d1ContainsLikePattern, parseBoundedIntegerParam } from "../../registry/query";
import type { PlatformPermission } from "../../contracts/platform";
import type { UserRole } from "../../db/types";

interface AdminRbacEnv {
  DB: D1Database;
  SESSION_COOKIE_NAME: string;
}

const BaseRoleSchema = z.enum(["user", "owner", "editor", "admin", "super_admin"]);

const CreateRoleSchema = z.object({
  id: z.string().trim().regex(/^[a-z][a-z0-9_-]{2,40}$/).optional(),
  name_fa: z.string().trim().min(2).max(80),
  name_en: z.string().trim().min(2).max(80),
  description_fa: z.string().trim().max(300).optional().default(""),
  description_en: z.string().trim().max(300).optional().default(""),
  base_role: BaseRoleSchema.default("editor"),
  tone: z.enum(["emerald", "indigo", "amber", "violet", "slate", "rose"]).optional().default("violet"),
  permissions: z.array(z.string()).min(1).max(60),
});

const PatchRoleSchema = z.object({
  name_fa: z.string().trim().min(2).max(80).optional(),
  name_en: z.string().trim().min(2).max(80).optional(),
  description_fa: z.string().trim().max(300).optional(),
  description_en: z.string().trim().max(300).optional(),
  base_role: BaseRoleSchema.optional(),
  tone: z.enum(["emerald", "indigo", "amber", "violet", "slate", "rose"]).optional(),
  permissions: z.array(z.string()).min(1).max(60).optional(),
});

const CreateUserSchema = z.object({
  email: z.string().trim().email().max(160),
  display_name: z.string().trim().min(2).max(100),
  password: z.string().min(12, "Password must be at least 12 characters").max(128),
  role: BaseRoleSchema.default("editor"),
  custom_role_id: z.string().trim().max(48).nullable().optional(),
  title_fa: z.string().trim().max(80).optional().default(""),
  title_en: z.string().trim().max(80).optional().default(""),
  allow_permissions: z.array(z.string()).max(60).optional().default([]),
  deny_permissions: z.array(z.string()).max(60).optional().default([]),
});

const PatchUserSchema = z.object({
  display_name: z.string().trim().min(2).max(100).optional(),
  role: BaseRoleSchema.optional(),
  is_active: z.boolean().optional(),
  custom_role_id: z.string().trim().max(48).nullable().optional(),
  title_fa: z.string().trim().max(80).optional(),
  title_en: z.string().trim().max(80).optional(),
  allow_permissions: z.array(z.string()).max(60).optional(),
  deny_permissions: z.array(z.string()).max(60).optional(),
  password: z.string().min(12, "Password must be at least 12 characters").max(128).optional(),
});

const HumanCreateSchema = z.object({
  name_native: z.string().trim().max(180).optional().default(""),
  name_latin: z.string().trim().max(180).optional().default(""),
  entity_type: z.enum(ENTITY_TYPES).optional().default("person"),
  roles: z.array(z.enum(CANONICAL_PERSON_ROLES)).max(18).optional().default([]),
}).refine((v) => v.name_native.length > 0 || v.name_latin.length > 0, {
  message: "At least one of Persian (native) or Latin name is required",
});

const HumanPatchSchema = z.object({
  name_native: z.string().trim().max(180).optional(),
  name_latin: z.string().trim().max(180).optional(),
  entity_type: z.enum(ENTITY_TYPES).optional(),
  roles: z.array(z.enum(CANONICAL_PERSON_ROLES)).max(18).optional(),
  name_native_status: z.enum(["copied_latin_needs_farsi", "verified_persian", "split_bilingual"]).nullable().optional(),
});

async function writeAuditEvent(
  db: D1Database,
  actorUserId: string,
  action: string,
  entityType: string,
  entityId: string,
  beforeObj: unknown,
  afterObj: unknown,
  reqId: string,
  reason?: string,
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO audit_events(actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, request_id)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        actorUserId,
        action,
        entityType,
        entityId,
        beforeObj == null ? null : JSON.stringify(beforeObj),
        afterObj == null ? null : JSON.stringify(afterObj),
        reason ?? null,
        reqId,
      )
      .run();
  } catch {
    // Non-fatal fallback if audit table differs in minimal test fixtures
  }
}

function parsePerms(raw: string | null | undefined): PlatformPermission[] {
  if (!raw) return [];
  try {
    return sanitizePermissionList(JSON.parse(raw));
  } catch {
    return [];
  }
}

const FALLBACK_ROLES: RbacRoleRecord[] = [
  {
    id: "super_admin",
    name_fa: "مدیر کل سامانه",
    name_en: "Super Admin",
    description_fa: "دسترسی کامل به تمام بخش‌ها، ساخت نقش و مدیریت مدیران",
    description_en: "Full executive authority over registry records, roles, and staff",
    permissions: capabilitiesForRole("super_admin"),
    base_role: "super_admin",
    is_system: true,
    tone: "violet",
  },
  {
    id: "registrar_admin",
    name_fa: "مدیر ثبت و انساب",
    name_en: "Registrar Admin",
    description_fa: "مدیریت اسب‌ها، اشخاص، شجره و تأیید صف بررسی",
    description_en: "Full horse, human, pedigree, and review-queue authority",
    permissions: capabilitiesForRole("admin"),
    base_role: "admin",
    is_system: true,
    tone: "emerald",
  },
  {
    id: "horse_human_editor",
    name_fa: "ویرایشگر اسب و اشخاص",
    name_en: "Horse & Human Curator",
    description_fa: "افزودن و ویرایش اسب‌ها، مالکان و شجره‌نامه بدون بایگانی",
    description_en: "Add and edit horses, humans, and pedigree without archive access",
    permissions: capabilitiesForRole("editor"),
    base_role: "editor",
    is_system: false,
    tone: "emerald",
  },
];

async function fetchRoles(db: D1Database): Promise<RbacRoleRecord[]> {
  try {
    const res = await db
      .prepare(
        `SELECT id, name_fa, name_en, description_fa, description_en, permissions_json, base_role, is_system, tone
         FROM rbac_custom_roles
         ORDER BY is_system DESC, id ASC`,
      )
      .all<{
        id: string;
        name_fa: string;
        name_en: string;
        description_fa: string;
        description_en: string;
        permissions_json: string;
        base_role: UserRole;
        is_system: number;
        tone: string;
      }>();
    if (!res.results.length) return FALLBACK_ROLES;
    return res.results.map((r) => ({
      id: r.id,
      name_fa: r.name_fa,
      name_en: r.name_en,
      description_fa: r.description_fa,
      description_en: r.description_en,
      permissions: parsePerms(r.permissions_json),
      base_role: r.base_role,
      is_system: Boolean(r.is_system),
      tone: r.tone || "violet",
    }));
  } catch (error) {
    if (isMissingRbacTableError(error)) return FALLBACK_ROLES;
    throw error;
  }
}

export interface StaffUserDto {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  is_active: boolean;
  custom_role_id: string | null;
  title_fa: string;
  title_en: string;
  allow_permissions: PlatformPermission[];
  deny_permissions: PlatformPermission[];
  effective_permissions: PlatformPermission[];
  created_at: string | null;
  last_login_at: string | null;
}

async function fetchStaffUsersRaw(db: D1Database) {
  let rows: Array<{
    id: string;
    email: string;
    display_name: string;
    role: UserRole;
    is_active: number;
    created_at: string | null;
    last_login_at: string | null;
    custom_role_id: string | null;
    allow_permissions_json: string | null;
    deny_permissions_json: string | null;
    title_fa: string | null;
    title_en: string | null;
  }> = [];

  try {
    const res = await db
      .prepare(
        `SELECT u.id, u.email, u.display_name, u.role, u.is_active, u.created_at, u.last_login_at,
                o.custom_role_id, o.allow_permissions_json, o.deny_permissions_json, o.title_fa, o.title_en
         FROM users u
         LEFT JOIN rbac_user_overrides o ON o.user_id = u.id
         ORDER BY
           CASE u.role
             WHEN 'super_admin' THEN 1
             WHEN 'admin' THEN 2
             WHEN 'editor' THEN 3
             WHEN 'owner' THEN 4
             ELSE 5
           END,
           u.created_at ASC
         LIMIT 200`,
      )
      .all<typeof rows[number]>();
    rows = res.results;
  } catch (error) {
    if (!isMissingRbacTableError(error)) throw error;
    const fallback = await db
      .prepare(
        `SELECT id, email, display_name, role, is_active, created_at, last_login_at
         FROM users ORDER BY created_at ASC LIMIT 200`,
      )
      .all<{
        id: string;
        email: string;
        display_name: string;
        role: UserRole;
        is_active: number;
        created_at: string | null;
        last_login_at: string | null;
      }>();
    rows = fallback.results.map((u) => ({
      ...u,
      custom_role_id: null,
      allow_permissions_json: null,
      deny_permissions_json: null,
      title_fa: null,
      title_en: null,
    }));
  }
  return rows;
}

function hydrateStaffUsers(rows: Awaited<ReturnType<typeof fetchStaffUsersRaw>>, roles: RbacRoleRecord[]): StaffUserDto[] {
  const roleMap = new Map(roles.map((r) => [r.id, r]));
  return rows.map((u) => {
    const allow = parsePerms(u.allow_permissions_json);
    const deny = parsePerms(u.deny_permissions_json);
    const customRole = u.custom_role_id ? roleMap.get(u.custom_role_id) : undefined;
    const basePerms = customRole ? customRole.permissions : capabilitiesForRole(u.role);
    const set = new Set<PlatformPermission>(basePerms);
    for (const p of allow) set.add(p);
    for (const p of deny) set.delete(p);
    if (u.role === "super_admin") {
      set.add("user.read");
      set.add("user.manage");
      set.add("role.manage");
    }
    return {
      id: u.id,
      email: u.email,
      display_name: u.display_name,
      role: u.role,
      is_active: Boolean(u.is_active),
      custom_role_id: u.custom_role_id ?? null,
      title_fa: u.title_fa ?? "",
      title_en: u.title_en ?? "",
      allow_permissions: allow,
      deny_permissions: deny,
      effective_permissions: Array.from(set),
      created_at: u.created_at,
      last_login_at: u.last_login_at,
    };
  });
}

async function fetchStaffUsers(db: D1Database, roles: RbacRoleRecord[]): Promise<StaffUserDto[]> {
  const rows = await fetchStaffUsersRaw(db);
  return hydrateStaffUsers(rows, roles);
}

async function fetchRolesAndStaffUsers(db: D1Database): Promise<{ roles: RbacRoleRecord[]; users: StaffUserDto[] }> {
  const [roles, rows] = await Promise.all([fetchRoles(db), fetchStaffUsersRaw(db)]);
  return { roles, users: hydrateStaffUsers(rows, roles) };
}

function slugifyRoleId(nameEn: string): string {
  const base = nameEn
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || "role"}_${suffix}`;
}

let rbacTablesEnsured = false;
async function ensureRbacTables(db: D1Database): Promise<void> {
  if (rbacTablesEnsured) return;
  try {
    await db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS rbac_custom_roles (
        id TEXT PRIMARY KEY, name_fa TEXT NOT NULL, name_en TEXT NOT NULL,
        description_fa TEXT NOT NULL DEFAULT '', description_en TEXT NOT NULL DEFAULT '',
        permissions_json TEXT NOT NULL, base_role TEXT NOT NULL DEFAULT 'editor',
        is_system INTEGER NOT NULL DEFAULT 0, tone TEXT NOT NULL DEFAULT 'violet',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS rbac_user_overrides (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        custom_role_id TEXT NULL, allow_permissions_json TEXT NOT NULL DEFAULT '[]',
        deny_permissions_json TEXT NOT NULL DEFAULT '[]', title_fa TEXT NOT NULL DEFAULT '',
        title_en TEXT NOT NULL DEFAULT '', updated_by_user_id TEXT NULL,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`),
    ]);
    rbacTablesEnsured = true;
  } catch {
    // Best-effort; existing databases with migration 0128 already have these tables.
  }
}

export async function routeAdminRbac(request: Request, env: AdminRbacEnv, url: URL): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method.toUpperCase();
  if (method !== "GET") await ensureRbacTables(env.DB);

  // 1) RBAC Bootstrap for the Visual Admin Studio
  if (path === "/api/admin/rbac/bootstrap" && method === "GET") {
    const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "horse.read");
    const effective = auth.permissions ?? await resolveUserPermissions(env.DB, auth.user);
    const canSeeTeam = effective.includes("user.read") || effective.includes("user.manage") || effective.includes("role.manage");
    const { roles, users } = canSeeTeam
      ? await fetchRolesAndStaffUsers(env.DB)
      : { roles: await fetchRoles(env.DB), users: [] as StaffUserDto[] };
    return json({
      currentUser: auth.user,
      permissions: effective,
      roles,
      users,
    });
  }

  // 2) Custom Roles CRUD
  if (path === "/api/admin/roles" && method === "GET") {
    await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "user.read");
    const roles = await fetchRoles(env.DB);
    return json({ roles });
  }

  if (path === "/api/admin/roles" && method === "POST") {
    const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "role.manage");
    requireCsrf(request, auth);
    const parsed = CreateRoleSchema.safeParse(await readJson<unknown>(request, 16 * 1024));
    if (!parsed.success) throw new HttpError(400, "invalid_role", parsed.error.issues[0]?.message || "Invalid role payload");
    const perms = sanitizePermissionList(parsed.data.permissions);
    if (!perms.length) throw new HttpError(400, "invalid_permissions", "At least one valid permission is required");
    const id = parsed.data.id || slugifyRoleId(parsed.data.name_en);
    const existing = await env.DB.prepare("SELECT id FROM rbac_custom_roles WHERE id=?").bind(id).first();
    if (existing) throw new HttpError(409, "role_exists", "A role with this ID already exists");

    await env.DB
      .prepare(
        `INSERT INTO rbac_custom_roles(id, name_fa, name_en, description_fa, description_en, permissions_json, base_role, is_system, tone)
         VALUES(?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .bind(
        id,
        parsed.data.name_fa,
        parsed.data.name_en,
        parsed.data.description_fa,
        parsed.data.description_en,
        JSON.stringify(perms),
        parsed.data.base_role,
        parsed.data.tone,
      )
      .run();

    await writeAuditEvent(env.DB, auth.user.id, "rbac.role.create", "rbac_role", id, null, { id, name_en: parsed.data.name_en, permissions: perms }, requestId(request));
    const roles = await fetchRoles(env.DB);
    return json({ role: roles.find((r) => r.id === id), roles }, { status: 201 });
  }

  const roleMatch = path.match(/^\/api\/admin\/roles\/([a-z][a-z0-9_-]{1,48})$/);
  if (roleMatch && method === "PATCH") {
    const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "role.manage");
    requireCsrf(request, auth);
    const roleId = roleMatch[1]!;
    if (roleId === "super_admin") {
      throw new HttpError(403, "protected_role", "The Super Admin system role cannot be restricted");
    }
    const existing = await env.DB.prepare("SELECT * FROM rbac_custom_roles WHERE id=?").bind(roleId).first<Record<string, unknown>>();
    if (!existing) throw new HttpError(404, "not_found", "Role not found");
    const parsed = PatchRoleSchema.safeParse(await readJson<unknown>(request, 16 * 1024));
    if (!parsed.success) throw new HttpError(400, "invalid_role", parsed.error.issues[0]?.message || "Invalid role patch");

    const nextPerms = parsed.data.permissions ? sanitizePermissionList(parsed.data.permissions) : parsePerms(String(existing.permissions_json ?? "[]"));
    if (!nextPerms.length) throw new HttpError(400, "invalid_permissions", "A role must retain at least one permission");

    await env.DB
      .prepare(
        `UPDATE rbac_custom_roles
         SET name_fa=?, name_en=?, description_fa=?, description_en=?, permissions_json=?, base_role=?, tone=?, updated_at=CURRENT_TIMESTAMP
         WHERE id=?`,
      )
      .bind(
        parsed.data.name_fa ?? String(existing.name_fa),
        parsed.data.name_en ?? String(existing.name_en),
        parsed.data.description_fa ?? String(existing.description_fa ?? ""),
        parsed.data.description_en ?? String(existing.description_en ?? ""),
        JSON.stringify(nextPerms),
        parsed.data.base_role ?? String(existing.base_role ?? "editor"),
        parsed.data.tone ?? String(existing.tone ?? "violet"),
        roleId,
      )
      .run();

    await writeAuditEvent(env.DB, auth.user.id, "rbac.role.update", "rbac_role", roleId, existing, { ...parsed.data, permissions: nextPerms }, requestId(request));
    const roles = await fetchRoles(env.DB);
    return json({ role: roles.find((r) => r.id === roleId), roles });
  }

  if (roleMatch && method === "DELETE") {
    const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "role.manage");
    requireCsrf(request, auth);
    const roleId = roleMatch[1]!;
    const existing = await env.DB.prepare("SELECT id, is_system FROM rbac_custom_roles WHERE id=?").bind(roleId).first<{ id: string; is_system: number }>();
    if (!existing) throw new HttpError(404, "not_found", "Role not found");
    if (existing.is_system) throw new HttpError(403, "protected_role", "Built-in system roles cannot be deleted");

    await env.DB.prepare("UPDATE rbac_user_overrides SET custom_role_id=NULL WHERE custom_role_id=?").bind(roleId).run();
    await env.DB.prepare("DELETE FROM rbac_custom_roles WHERE id=?").bind(roleId).run();
    await writeAuditEvent(env.DB, auth.user.id, "rbac.role.delete", "rbac_role", roleId, existing, null, requestId(request));
    const roles = await fetchRoles(env.DB);
    return json({ ok: true, roles });
  }

  // 3) Staff Users & Per-User Allow/Deny Overrides CRUD
  if (path === "/api/admin/users" && method === "GET") {
    await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "user.read");
    const { roles, users } = await fetchRolesAndStaffUsers(env.DB);
    return json({ users, roles });
  }

  if (path === "/api/admin/users" && method === "POST") {
    const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "user.manage");
    requireCsrf(request, auth);
    const parsed = CreateUserSchema.safeParse(await readJson<unknown>(request, 16 * 1024));
    if (!parsed.success) throw new HttpError(400, "invalid_user", parsed.error.issues[0]?.message || "Invalid staff account payload");

    const email = parsed.data.email.toLowerCase();
    const dup = await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first();
    if (dup) throw new HttpError(409, "email_exists", "An account with this email already exists");

    let resolvedBaseRole: UserRole = parsed.data.role;
    let customRoleId: string | null = parsed.data.custom_role_id || null;
    if (customRoleId) {
      const roleRow = await env.DB.prepare("SELECT id, base_role FROM rbac_custom_roles WHERE id=?").bind(customRoleId).first<{ id: string; base_role: UserRole }>();
      if (!roleRow) throw new HttpError(400, "unknown_role", "Selected custom role does not exist");
      resolvedBaseRole = roleRow.base_role;
    }

    if (resolvedBaseRole === "super_admin" && auth.user.role !== "super_admin") {
      throw new HttpError(403, "forbidden", "Only a Super Admin can grant Super Admin privileges");
    }

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(parsed.data.password);
    const allow = sanitizePermissionList(parsed.data.allow_permissions);
    const deny = sanitizePermissionList(parsed.data.deny_permissions);

    await env.DB
      .prepare(
        `INSERT INTO users(id, email, display_name, password_hash, role, is_active, registration_source)
         VALUES(?, ?, ?, ?, ?, 1, 'staff')`,
      )
      .bind(userId, email, parsed.data.display_name, passwordHash, resolvedBaseRole)
      .run();

    await env.DB
      .prepare(
        `INSERT INTO rbac_user_overrides(user_id, custom_role_id, allow_permissions_json, deny_permissions_json, title_fa, title_en, updated_by_user_id)
         VALUES(?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(userId, customRoleId, JSON.stringify(allow), JSON.stringify(deny), parsed.data.title_fa, parsed.data.title_en, auth.user.id)
      .run();

    await writeAuditEvent(env.DB, auth.user.id, "rbac.user.create", "user", userId, null, { email, role: resolvedBaseRole, custom_role_id: customRoleId, allow, deny }, requestId(request));
    const { roles, users } = await fetchRolesAndStaffUsers(env.DB);
    return json({ user: users.find((u) => u.id === userId), users }, { status: 201 });
  }

  const userMatch = path.match(/^\/api\/admin\/users\/([A-Za-z0-9_-]{4,80})$/);
  if (userMatch && method === "PATCH") {
    const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "user.manage");
    requireCsrf(request, auth);
    const targetId = userMatch[1]!;
    const target = await env.DB
      .prepare("SELECT id, email, display_name, role, is_active FROM users WHERE id=?")
      .bind(targetId)
      .first<{ id: string; email: string; display_name: string; role: UserRole; is_active: number }>();
    if (!target) throw new HttpError(404, "not_found", "User not found");

    const parsed = PatchUserSchema.safeParse(await readJson<unknown>(request, 16 * 1024));
    if (!parsed.success) throw new HttpError(400, "invalid_user_patch", parsed.error.issues[0]?.message || "Invalid update payload");

    let nextRole: UserRole = parsed.data.role ?? target.role;
    let nextCustomRoleId: string | null | undefined = parsed.data.custom_role_id;
    if (nextCustomRoleId !== undefined && nextCustomRoleId !== null && nextCustomRoleId !== "") {
      const roleRow = await env.DB.prepare("SELECT id, base_role FROM rbac_custom_roles WHERE id=?").bind(nextCustomRoleId).first<{ id: string; base_role: UserRole }>();
      if (!roleRow) throw new HttpError(400, "unknown_role", "Selected custom role does not exist");
      nextRole = roleRow.base_role;
    }

    if ((target.role === "super_admin" || nextRole === "super_admin") && auth.user.role !== "super_admin") {
      throw new HttpError(403, "forbidden", "Only a Super Admin can modify Super Admin accounts");
    }

    const nextActive = parsed.data.is_active === undefined ? Boolean(target.is_active) : parsed.data.is_active;
    if (target.role === "super_admin" && (!nextActive || nextRole !== "super_admin")) {
      const activeSupers = await env.DB
        .prepare("SELECT COUNT(*) AS count FROM users WHERE role='super_admin' AND is_active=1 AND id<>?")
        .bind(targetId)
        .first<{ count: number }>();
      if (Number(activeSupers?.count ?? 0) < 1) {
        throw new HttpError(409, "last_super_admin", "Cannot demote or deactivate the last active Super Admin");
      }
    }

    const nextDisplayName = parsed.data.display_name ?? target.display_name;
    if (parsed.data.password) {
      const newHash = await hashPassword(parsed.data.password);
      await env.DB
        .prepare("UPDATE users SET display_name=?, role=?, is_active=?, password_hash=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(nextDisplayName, nextRole, nextActive ? 1 : 0, newHash, targetId)
        .run();
    } else {
      await env.DB
        .prepare("UPDATE users SET display_name=?, role=?, is_active=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(nextDisplayName, nextRole, nextActive ? 1 : 0, targetId)
        .run();
    }

    const existingOverride = await env.DB
      .prepare("SELECT custom_role_id, allow_permissions_json, deny_permissions_json, title_fa, title_en FROM rbac_user_overrides WHERE user_id=?")
      .bind(targetId)
      .first<{
        custom_role_id: string | null;
        allow_permissions_json: string;
        deny_permissions_json: string;
        title_fa: string;
        title_en: string;
      }>();

    const finalCustomRole = nextCustomRoleId === undefined ? (existingOverride?.custom_role_id ?? null) : (nextCustomRoleId || null);
    const finalAllow = parsed.data.allow_permissions ? sanitizePermissionList(parsed.data.allow_permissions) : parsePerms(existingOverride?.allow_permissions_json);
    const finalDeny = parsed.data.deny_permissions ? sanitizePermissionList(parsed.data.deny_permissions) : parsePerms(existingOverride?.deny_permissions_json);
    const finalTitleFa = parsed.data.title_fa ?? (existingOverride?.title_fa ?? "");
    const finalTitleEn = parsed.data.title_en ?? (existingOverride?.title_en ?? "");

    await env.DB
      .prepare(
        `INSERT INTO rbac_user_overrides(user_id, custom_role_id, allow_permissions_json, deny_permissions_json, title_fa, title_en, updated_by_user_id, updated_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
         ON CONFLICT(user_id) DO UPDATE SET
           custom_role_id=excluded.custom_role_id,
           allow_permissions_json=excluded.allow_permissions_json,
           deny_permissions_json=excluded.deny_permissions_json,
           title_fa=excluded.title_fa,
           title_en=excluded.title_en,
           updated_by_user_id=excluded.updated_by_user_id,
           updated_at=CURRENT_TIMESTAMP`,
      )
      .bind(targetId, finalCustomRole, JSON.stringify(finalAllow), JSON.stringify(finalDeny), finalTitleFa, finalTitleEn, auth.user.id)
      .run();

    await writeAuditEvent(
      env.DB,
      auth.user.id,
      "rbac.user.update",
      "user",
      targetId,
      { role: target.role, is_active: Boolean(target.is_active) },
      { role: nextRole, is_active: nextActive, custom_role_id: finalCustomRole, allow: finalAllow, deny: finalDeny, password_reset: Boolean(parsed.data.password) },
      requestId(request),
    );

    const { roles, users } = await fetchRolesAndStaffUsers(env.DB);
    return json({ user: users.find((u) => u.id === targetId), users });
  }

  // 4) Humans / People Directory Admin CRUD (Zero-Quota-Safe Indexed Queries)
  if (path === "/api/admin/humans" && method === "GET") {
    await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "person.read");
    const limit = parseBoundedIntegerParam(url.searchParams.get("limit"), 30, 1, 80, "limit");
    const offset = parseBoundedIntegerParam(url.searchParams.get("offset"), 0, 0, 200_000, "offset");
    const includeArchived = url.searchParams.get("include_archived") === "1";
    const q = (url.searchParams.get("q") ?? "").trim().replace(/[%_]/g, " ");
    const like = q ? d1ContainsLikePattern(q, "q") : null;

    const filter = (url.searchParams.get("filter") ?? "").trim();
    const roleFilter = (url.searchParams.get("role") ?? "").trim();
    if (roleFilter && !CANONICAL_PERSON_ROLE_SET.has(roleFilter)) {
      throw new HttpError(400, "invalid_role", `Unsupported role filter: ${roleFilter}`);
    }
    const filterClause = filter === "needs_farsi"
      ? "AND p.name_native_status='copied_latin_needs_farsi'"
      : filter === "missing_en"
        ? "AND TRIM(COALESCE(p.name_latin, ''))=''"
        : filter === "missing_fa"
          ? "AND TRIM(COALESCE(p.name_native, ''))=''"
          : filter === "asbdavani"
            ? "AND p.data_origin='asbdavani'"
            : "";
    const archivedClause = includeArchived ? "1=1" : "p.deleted_at IS NULL";
    const roleClause = roleFilter ? "AND EXISTS(SELECT 1 FROM person_roles pr WHERE pr.person_id=p.id AND pr.role=?)" : "";
    const searchClause = like ? "AND (p.name_latin LIKE ? COLLATE NOCASE OR p.name_native LIKE ?)" : "";
    const bindings = [
      ...(roleFilter ? [roleFilter] : []),
      ...(like ? [like, like] : []),
      limit + 1,
      offset,
    ];

    // Bounded query on people only (no full 110k horse_people scan!)
    const rowsRes = await env.DB
      .prepare(
        `SELECT p.id, p.name_native, p.name_latin, p.name_native_status,
                p.entity_type, p.data_origin, p.external_ref,
                p.created_at, p.updated_at, p.deleted_at
         FROM people p
         WHERE ${archivedClause} ${filterClause} ${roleClause} ${searchClause}
         ORDER BY p.id DESC
         LIMIT ? OFFSET ?`,
      )
      .bind(...bindings)
      .all<{
        id: number;
        name_native: string | null;
        name_latin: string | null;
        name_native_status: string | null;
        entity_type: string | null;
        data_origin: string | null;
        external_ref: string | null;
        created_at: string | null;
        updated_at: string | null;
        deleted_at: string | null;
      }>();

    const pageRows = rowsRes.results.slice(0, limit);
    const ids = pageRows.map((r) => r.id);
    const countsByPerson = new Map<number, { owner: number; breeder: number; total: number }>();

    if (ids.length > 0) {
      const placeholders = ids.map(() => "?").join(",");
      try {
        const countRes = await env.DB
          .prepare(
            `SELECT person_id,
                    SUM(CASE WHEN role='owner' THEN 1 ELSE 0 END) AS owner_count,
                    SUM(CASE WHEN role='breeder' THEN 1 ELSE 0 END) AS breeder_count,
                    COUNT(DISTINCT horse_id) AS total_count
             FROM horse_people
             WHERE person_id IN (${placeholders})
             GROUP BY person_id`,
          )
          .bind(...ids)
          .all<{ person_id: number; owner_count: number; breeder_count: number; total_count: number }>();
        for (const c of countRes.results) {
          countsByPerson.set(c.person_id, {
            owner: Number(c.owner_count || 0),
            breeder: Number(c.breeder_count || 0),
            total: Number(c.total_count || 0),
          });
        }
      } catch {
        // Optional enrichment if horse_people unavailable
      }
    }

    const rolesByPerson = new Map<number, string[]>();
    if (ids.length > 0) {
      const placeholders = ids.map(() => "?").join(",");
      try {
        const rolesRes = await env.DB
          .prepare(`SELECT person_id, role FROM person_roles WHERE person_id IN (${placeholders}) ORDER BY role ASC`)
          .bind(...ids)
          .all<{ person_id: number; role: string }>();
        for (const rr of rolesRes.results) {
          const list = rolesByPerson.get(rr.person_id) ?? [];
          list.push(rr.role);
          rolesByPerson.set(rr.person_id, list);
        }
      } catch {
        // Optional enrichment before person_roles migration runs
      }
    }
    const humans = pageRows.map((r) => {
      const counts = countsByPerson.get(r.id) ?? { owner: 0, breeder: 0, total: 0 };
      return {
        ...r,
        entity_type: r.entity_type ?? "person",
        data_origin: r.data_origin ?? "legacy_registry",
        roles: rolesByPerson.get(r.id) ?? [],
        owner_count: counts.owner,
        breeder_count: counts.breeder,
        horse_count: counts.total,
      };
    });

    return json({
      humans,
      limit,
      offset,
      nextOffset: rowsRes.results.length > limit ? offset + limit : null,
    });
  }

  if (path === "/api/admin/humans" && method === "POST") {
    const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "person.create");
    requireCsrf(request, auth);
    const parsed = HumanCreateSchema.safeParse(await readJson<unknown>(request, 8 * 1024));
    if (!parsed.success) throw new HttpError(400, "invalid_person", parsed.error.issues[0]?.message || "Invalid person data");

    const nameNative = normalizePersonDisplayName(parsed.data.name_native, "native");
    const nameLatin = normalizePersonDisplayName(parsed.data.name_latin, "latin");
    if (!nameNative && !nameLatin) {
      throw new HttpError(400, "invalid_person", "At least one of Persian (native) or Latin name is required");
    }

    const entityType = parsed.data.entity_type ?? "person";
    if (entityType === "person" && (isCompoundOwnerName(nameLatin) || isCompoundOwnerName(nameNative))) {
      throw new HttpError(
        400,
        "compound_person_name",
        "Individual person records cannot combine multiple people (&, +, /, ،, و). Add separate co-owners or choose farm, club, or organization.",
      );
    }

    const existingDup = await env.DB
      .prepare(
        "SELECT id, name_latin, name_native FROM people WHERE deleted_at IS NULL AND ((? IS NOT NULL AND lower(trim(name_latin)) = lower(?)) OR (? IS NOT NULL AND trim(name_native) = ?)) LIMIT 1",
      )
      .bind(nameLatin, nameLatin, nameNative, nameNative)
      .first<{ id: number; name_latin: string | null; name_native: string | null }>();
    if (existingDup) {
      const existingLabel = existingDup.name_latin || existingDup.name_native || `#${existingDup.id}`;
      throw new HttpError(409, "duplicate_person", `Person already exists (#${existingDup.id}: ${existingLabel}).`);
    }

    const hasNativePersian = Boolean(nameNative && /[\u0600-\u06FF]/.test(nameNative));
    const createStatus = hasNativePersian ? "verified_persian" : (nameNative ? "copied_latin_needs_farsi" : null);
    const roles = [...new Set(parsed.data.roles ?? [])];
    const res = await env.DB
      .prepare("INSERT INTO people(name_native, name_latin, name_native_status, entity_type, data_origin) VALUES(?, ?, ?, ?, 'admin_studio')")
      .bind(nameNative, nameLatin, createStatus, entityType)
      .run();
    const id = Number(res.meta.last_row_id ?? 0);
    if (roles.length > 0 && id > 0) {
      await env.DB.batch(
        roles.map((r) =>
          env.DB
            .prepare("INSERT INTO person_roles(person_id, role, source, is_verified) VALUES(?, ?, 'admin_studio', 1) ON CONFLICT (person_id, role) DO NOTHING")
            .bind(id, r),
        ),
      ).catch(() => {});
    }
    await env.DB.prepare(
      "INSERT INTO registry_public_people_stats(person_id, name_latin, name_native, has_name, owner_count, breeder_count, importer_count, passport_receiver_count, horse_count) VALUES(?, ?, ?, ?, 0, 0, 0, 0, 0) ON CONFLICT (person_id) DO NOTHING",
    ).bind(id, nameLatin, nameNative, (nameLatin || nameNative) ? 1 : 0).run().catch(() => {});
    const person = await env.DB
      .prepare("SELECT id, name_native, name_latin, name_native_status, entity_type, data_origin, external_ref, created_at, updated_at, deleted_at FROM people WHERE id=?")
      .bind(id)
      .first();
    await writeAuditEvent(env.DB, auth.user.id, "person.create", "person", String(id), null, { ...(person as Record<string, unknown>), roles }, requestId(request));
    return json({ human: { ...(person as Record<string, unknown>), roles, owner_count: 0, breeder_count: 0, horse_count: 0 } }, { status: 201 });
  }

  const humanMatch = path.match(/^\/api\/admin\/humans\/(\d+)$/);
  if (humanMatch && method === "PATCH") {
    const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "person.edit");
    requireCsrf(request, auth);
    const id = Number(humanMatch[1]);
    const before = await env.DB
      .prepare("SELECT id, name_native, name_latin, entity_type, data_origin, external_ref, created_at, updated_at, deleted_at FROM people WHERE id=?")
      .bind(id)
      .first<{ id: number; name_native: string | null; name_latin: string | null; entity_type: string | null; deleted_at: string | null }>();
    if (!before) throw new HttpError(404, "not_found", "Person not found");
    const parsed = HumanPatchSchema.safeParse(await readJson<unknown>(request, 8 * 1024));
    if (!parsed.success) throw new HttpError(400, "invalid_person", parsed.error.issues[0]?.message || "Invalid person update");

    const nextNative = parsed.data.name_native !== undefined ? normalizePersonDisplayName(parsed.data.name_native, "native") : before.name_native;
    const nextLatin = parsed.data.name_latin !== undefined ? normalizePersonDisplayName(parsed.data.name_latin, "latin") : before.name_latin;
    const nextEntityType = parsed.data.entity_type ?? before.entity_type ?? "person";
    if (!nextNative && !nextLatin) throw new HttpError(400, "invalid_person", "Name cannot be completely empty");
    if (nextEntityType === "person" && (isCompoundOwnerName(nextLatin) || isCompoundOwnerName(nextNative))) {
      throw new HttpError(
        400,
        "compound_person_name",
        "Individual person records cannot combine multiple people (&, +, /, ،, و). Split co-owners or choose farm, club, or organization.",
      );
    }

    const hasNativePersian = Boolean(nextNative && /[\u0600-\u06FF]/.test(nextNative));
    const inferredStatus = parsed.data.name_native_status !== undefined
      ? parsed.data.name_native_status
      : (hasNativePersian ? "verified_persian" : (nextNative ? "copied_latin_needs_farsi" : null));
    await env.DB
      .prepare("UPDATE people SET name_native=?, name_latin=?, name_native_status=?, entity_type=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(nextNative, nextLatin, inferredStatus, nextEntityType, id)
      .run();
    if (parsed.data.roles !== undefined) {
      const uniqueRoles = [...new Set(parsed.data.roles)];
      await env.DB.batch([
        env.DB.prepare("DELETE FROM person_roles WHERE person_id=?").bind(id),
        ...uniqueRoles.map((r) =>
          env.DB
            .prepare("INSERT INTO person_roles(person_id, role, source, is_verified) VALUES(?, ?, 'admin_studio', 1)")
            .bind(id, r),
        ),
      ]).catch(() => {});
    }
    await env.DB.prepare(
      "UPDATE registry_public_people_stats SET name_latin=?, name_native=?, has_name=? WHERE person_id=?",
    ).bind(nextLatin, nextNative, (nextLatin || nextNative) ? 1 : 0, id).run().catch(() => {});
    const after = await env.DB
      .prepare("SELECT id, name_native, name_latin, name_native_status, entity_type, data_origin, external_ref, created_at, updated_at, deleted_at FROM people WHERE id=?")
      .bind(id)
      .first();
    const rolesRes = await env.DB
      .prepare("SELECT role FROM person_roles WHERE person_id=? ORDER BY role ASC")
      .bind(id)
      .all<{ role: string }>()
      .catch(() => ({ results: [] as Array<{ role: string }> }));
    const nextRoles = rolesRes.results.map((r) => r.role);
    await writeAuditEvent(env.DB, auth.user.id, "person.edit", "person", String(id), before, { ...(after as Record<string, unknown>), roles: nextRoles }, requestId(request));
    return json({ human: { ...(after as Record<string, unknown>), roles: nextRoles } });
  }

  const humanArchiveMatch = path.match(/^\/api\/admin\/humans\/(\d+)\/archive$/);
  if (humanArchiveMatch && method === "POST") {
    const auth = await requirePermission(env.DB, request, env.SESSION_COOKIE_NAME, "person.archive");
    requireCsrf(request, auth);
    const id = Number(humanArchiveMatch[1]);
    const before = await env.DB
      .prepare("SELECT id, name_native, name_latin, deleted_at FROM people WHERE id=?")
      .bind(id)
      .first<{ id: number; name_native: string | null; name_latin: string | null; deleted_at: string | null }>();
    if (!before) throw new HttpError(404, "not_found", "Person not found");

    const body = await readJson<{ restore?: boolean }>(request, 2 * 1024).catch(() => ({ restore: false }));
    const restore = Boolean(body?.restore);
    if (restore) {
      await env.DB.prepare("UPDATE people SET deleted_at=NULL, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();
    } else {
      await env.DB.prepare("UPDATE people SET deleted_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();
    }

    const after = await env.DB
      .prepare("SELECT id, name_native, name_latin, created_at, updated_at, deleted_at FROM people WHERE id=?")
      .bind(id)
      .first();

    await writeAuditEvent(env.DB, auth.user.id, restore ? "person.restore" : "person.archive", "person", String(id), before, after, requestId(request));
    return json({ human: after });
  }

  return null;
}
