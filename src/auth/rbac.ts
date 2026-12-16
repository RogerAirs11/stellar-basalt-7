import { PLATFORM_PERMISSION_KEYS, type PlatformPermission } from "../contracts/platform";
import type { UserRole } from "../db/types";
import { capabilitiesForRole } from "./capabilities";

const VALID_PERMISSIONS = new Set<string>(PLATFORM_PERMISSION_KEYS);

export type RbacPermissionCategory =
  | "horses"
  | "humans"
  | "pedigree"
  | "workflows"
  | "team"
  | "governance";

export interface RbacRoleRecord {
  id: string;
  name_fa: string;
  name_en: string;
  description_fa: string;
  description_en: string;
  permissions: PlatformPermission[];
  base_role: UserRole;
  is_system: boolean;
  tone: string;
}

export interface RbacUserOverrideRecord {
  user_id: string;
  custom_role_id: string | null;
  allow_permissions: PlatformPermission[];
  deny_permissions: PlatformPermission[];
  title_fa: string;
  title_en: string;
}

export function sanitizePermissionList(raw: unknown): PlatformPermission[] {
  if (!Array.isArray(raw)) return [];
  const out: PlatformPermission[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === "string" && VALID_PERMISSIONS.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item as PlatformPermission);
    }
  }
  return out;
}

function parseJsonPermissions(jsonText: string | null | undefined): PlatformPermission[] {
  if (!jsonText) return [];
  try {
    return sanitizePermissionList(JSON.parse(jsonText));
  } catch {
    return [];
  }
}

export function isMissingRbacTableError(error: unknown): boolean {
  return /(?:no such table:\s*(?:main\.)?rbac_(?:custom_roles|user_overrides)\b|relation\s+"?rbac_(?:custom_roles|user_overrides)"?\s+does not exist)/i.test(
    String(error),
  );
}

/**
 * Resolve effective permissions for an authenticated user:
 * Effective = (CustomRoleOrBaseRole ∪ AllowOverrides) \ DenyOverrides.
 * Reads at most 1–2 indexed primary-key rows from tiny metadata tables.
 * Gracefully degrades to base role capabilities if 0128_granular_rbac.sql
 * has not been applied to an older fixture database.
 */
export async function resolveUserPermissions(
  db: D1Database,
  user: { id: string; role: UserRole },
): Promise<PlatformPermission[]> {
  let overrideRow: {
    custom_role_id: string | null;
    allow_permissions_json: string;
    deny_permissions_json: string;
    role_permissions_json: string | null;
  } | null = null;

  try {
    overrideRow = await db
      .prepare(
        `SELECT o.custom_role_id, o.allow_permissions_json, o.deny_permissions_json,
                r.permissions_json AS role_permissions_json
         FROM rbac_user_overrides o
         LEFT JOIN rbac_custom_roles r ON r.id = o.custom_role_id
         WHERE o.user_id = ?`,
      )
      .bind(user.id)
      .first<{
        custom_role_id: string | null;
        allow_permissions_json: string;
        deny_permissions_json: string;
        role_permissions_json: string | null;
      }>();
  } catch (error) {
    if (isMissingRbacTableError(error)) {
      return capabilitiesForRole(user.role);
    }
    throw error;
  }

  const basePermissions = overrideRow?.role_permissions_json
    ? parseJsonPermissions(overrideRow.role_permissions_json)
    : capabilitiesForRole(user.role);

  const allow = new Set<PlatformPermission>(parseJsonPermissions(overrideRow?.allow_permissions_json));
  const deny = new Set<PlatformPermission>(parseJsonPermissions(overrideRow?.deny_permissions_json));

  const effective = new Set<PlatformPermission>(basePermissions);
  for (const perm of allow) effective.add(perm);
  for (const perm of deny) effective.delete(perm);

  // Safety invariant: an active super_admin always retains governance & team recovery.
  if (user.role === "super_admin") {
    effective.add("user.read");
    effective.add("user.manage");
    effective.add("role.manage");
  }

  return PLATFORM_PERMISSION_KEYS.filter((p) => effective.has(p));
}
