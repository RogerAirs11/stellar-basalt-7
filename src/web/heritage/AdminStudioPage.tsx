import { CANONICAL_PERSON_ROLES, ENTITY_TYPES } from "../../registry/coOwners";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckSquare,
  Database,
  ExternalLink,
  Eye,
  KeyRound,
  LayoutGrid,
  Lock,
  MoreHorizontal,
  Newspaper,
  Plus,
  RefreshCw,
  Shield,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { uiText } from "../../shared/uiLocale";
import { useI18n } from "../i18n";
import { principalScopeKey } from "../../frontend-kit";
import { HorseCurationForm } from "../shared/HorseCurationForm";
import { AdminAttentionWarnings, IdentifierConflictsPanel, qualityCodeLabel } from "./AdminWarningsHub";
import "../styles/heritage.admin-studio.css";
import "../styles/heritage.admin-workbenches.css";
import type {
  AdminClaimRecord,
  AdminDashboardResponse,
  AdminHorseRecord,
  AdminHumanRecord,
  AdminQualityIssue,
  AdminQualitySummaryResponse,
  AdminRbacRole,
  AdminStaffUser,
  AuditEventSummary,
  ChangeRequestRecord,
  ContentComment,
  ContentCommentStatus,
  ContentPost,
  HorseRecord,
  PlatformClient,
  PlatformPermission,
  PlatformUser,
  QualityQueueCounts,
} from "../../contracts/platform";
import { workflowStatusLabel } from "./presentationLocale";

const AccountSecurityPanel = React.lazy(() =>
  import("../shared/AccountSecurityPanel").then((m) => ({ default: m.AccountSecurityPanel })),
);
const ProfessionalGrantWorkbench = React.lazy(() =>
  import("../shared/ProfessionalGrantWorkbench").then((m) => ({ default: m.ProfessionalGrantWorkbench })),
);
const HeritageAdminAiSettings = React.lazy(() =>
  import("./AdminAiSettings").then((m) => ({ default: m.HeritageAdminAiSettings })),
);
const HeritageDuplicateWorkbench = React.lazy(() =>
  import("./DuplicateWorkbench").then((m) => ({ default: m.HeritageDuplicateWorkbench })),
);
const HeritagePrivacyRedactionPanel = React.lazy(() =>
  import("./PrivacyRedactionPanel").then((m) => ({ default: m.HeritagePrivacyRedactionPanel })),
);
const DatabaseObservatoryPanel = React.lazy(() =>
  import("./DatabaseObservatoryPanel").then((m) => ({ default: m.DatabaseObservatoryPanel })),
);

type StudioZone = "overview" | "horses" | "humans" | "queue" | "content" | "access" | "tools" | "database";

type PermMeta = {
  key: PlatformPermission;
  category: "horses" | "humans" | "pedigree" | "workflows" | "team" | "governance";
  fa: string;
  en: string;
  descFa: string;
  descEn: string;
};

const PERM_CATEGORIES: Array<{
  id: PermMeta["category"];
  fa: string;
  en: string;
  color: string;
}> = [
  { id: "horses", fa: "اسب‌ها و هویت رکورد", en: "Horses & Identity", color: "var(--zone-emerald)" },
  { id: "humans", fa: "افراد، مالکان و پرورش‌دهندگان", en: "Humans & Directory", color: "var(--zone-indigo)" },
  { id: "pedigree", fa: "شجره‌نامه و پیوندها", en: "Pedigree & Relationships", color: "var(--zone-emerald)" },
  { id: "workflows", fa: "تأیید درخواست‌ها و ادعاها", en: "Review Workflows & Content", color: "var(--zone-amber)" },
  { id: "team", fa: "تیم مدیران و نقش‌های سفارشی", en: "Multi-Admin Team & RBAC", color: "var(--zone-violet)" },
  { id: "governance", fa: "کیفیت داده، ممیزی و نگهداری", en: "Quality, Audit & Tools", color: "var(--zone-slate)" },
];

const PERM_CATALOG: PermMeta[] = [
  { key: "horse.read", category: "horses", fa: "مشاهده پرونده اسب‌ها", en: "Read Horses", descFa: "دسترسی به مشخصات کامل اسب‌ها", descEn: "View canonical horse records" },
  { key: "horse.create", category: "horses", fa: "ثبت اسب جدید", en: "Create New Horses", descFa: "افزودن اسب جدید به سامانه", descEn: "Register new canonical horses" },
  { key: "horse.edit", category: "horses", fa: "ویرایش مشخصات اسب", en: "Edit Horse Records", descFa: "تغییر نام، رنگ، نژاد، میکروچیپ و تاریخ تولد", descEn: "Modify core horse identity & dates" },
  { key: "horse.archive", category: "horses", fa: "بایگانی و حذف منطقی اسب", en: "Archive Horses", descFa: "غیرفعال‌سازی رکوردهای تکراری یا نامعتبر", descEn: "Archive invalid or merged horses" },
  { key: "person.read", category: "humans", fa: "مشاهده افراد و مالکان", en: "Read Humans", descFa: "جست‌وجو و مرور اشخاص ثبت‌شده", descEn: "Browse owners, breeders, and trainers" },
  { key: "person.create", category: "humans", fa: "ثبت شخص جدید", en: "Add New Humans", descFa: "ثبت مالک، پرورش‌دهنده یا مربی جدید", descEn: "Create new owner/breeder records" },
  { key: "person.edit", category: "humans", fa: "ویرایش مشخصات افراد", en: "Edit Humans", descFa: "اصلاح نام فارسی/لاتین اشخاص", descEn: "Edit existing human profiles" },
  { key: "person.verify", category: "humans", fa: "تأیید هویت اشخاص", en: "Verify Humans", descFa: "تأیید رسمی مالکان و پرورش‌دهندگان", descEn: "Verify human directory identities" },
  { key: "person.archive", category: "humans", fa: "بایگانی پرونده اشخاص", en: "Archive Humans", descFa: "بایگانی یا بازگردانی پرونده شخص", descEn: "Archive or restore person records" },
  { key: "pedigree.read", category: "pedigree", fa: "مشاهده شجره‌نامه", en: "View Pedigree", descFa: "نمایش درخت نیاکان اسب", descEn: "Inspect lineage trees" },
  { key: "pedigree.edit", category: "pedigree", fa: "ویرایش پدر و مادر (سیلمی/مادیان)", en: "Edit Sire & Dam Links", descFa: "اتصال و اصلاح پدر و مادر اسب", descEn: "Assign or edit sire/dam lineage" },
  { key: "relationship.read", category: "pedigree", fa: "مشاهده پیوندهای مالکیت", en: "View Relationships", descFa: "دیدن پیوند اسب با مالک و پرورش‌دهنده", descEn: "View owner/breeder links" },
  { key: "relationship.edit", category: "pedigree", fa: "ویرایش مالک و پرورش‌دهنده", en: "Edit Ownership Links", descFa: "تغییر مالک یا پرورش‌دهنده اسب", descEn: "Modify owner/breeder relationships" },
  { key: "claim.create", category: "workflows", fa: "ثبت ادعای مالکیت", en: "Submit Ownership Claims", descFa: "ایجاد درخواست مالکیت", descEn: "Create ownership claims" },
  { key: "claim.read_own", category: "workflows", fa: "دیدن ادعاهای خود", en: "View Own Claims", descFa: "پیگیری درخواست‌های خود", descEn: "Track own claims" },
  { key: "claim.review", category: "workflows", fa: "تأیید یا رد ادعای مالکیت", en: "Approve / Reject Claims", descFa: "تصمیم‌گیری روی ادعاهای مالکیت", descEn: "Review ownership claims" },
  { key: "change.create", category: "workflows", fa: "ثبت پیشنهاد اصلاح", en: "Propose Changes", descFa: "ارسال پیشنهاد تغییر برای بررسی", descEn: "Submit change requests" },
  { key: "change.read_own", category: "workflows", fa: "دیدن پیشنهادهای خود", en: "View Own Proposals", descFa: "پیگیری پیشنهادهای ارسالی", descEn: "Track own proposals" },
  { key: "change.review", category: "workflows", fa: "تأیید یا رد اصلاحات", en: "Approve / Reject Changes", descFa: "اعمال یا رد پیشنهادهای ویرایشی", descEn: "Review change requests" },
  { key: "content.manage", category: "workflows", fa: "مدیریت اخبار و تنظیمات هوش مصنوعی", en: "Manage Content & AI", descFa: "انتشار محتوا و کلیدهای AI", descEn: "Manage newsroom & AI settings" },
  { key: "user.read", category: "team", fa: "مشاهده تیم مدیران و دسترسی‌ها", en: "View Staff & Roles", descFa: "دیدن فهرست ادمین‌ها و سطوح دسترسی", descEn: "Inspect team & role matrix" },
  { key: "user.manage", category: "team", fa: "مدیریت مدیران و استثناهای فردی", en: "Manage Staff & Overrides", descFa: "ساخت ادمین، تغییر رمز و مجوز اختصاصی", descEn: "Create staff, reset passwords, set overrides" },
  { key: "role.manage", category: "team", fa: "ساخت و ویرایش نقش‌های سفارشی", en: "Manage Custom Roles", descFa: "تعریف و ویرایش الگوهای نقش", descEn: "Create, edit, and delete custom roles" },
  { key: "quality.read", category: "governance", fa: "صف کیفیت و تکمیل داده", en: "View Quality Queue", descFa: "بررسی خطاها و نواقص رکوردها", descEn: "Inspect data quality queue" },
  { key: "audit.read", category: "governance", fa: "تاریخچه کامل تغییرات (ممیزی)", en: "View Audit Timeline", descFa: "مشاهده تمام تغییرات ثبت‌شده", descEn: "Inspect audit log" },
  { key: "maintenance.run", category: "governance", fa: "نگهداری و بازسازی نمایه جست‌وجو", en: "Run Maintenance", descFa: "اجرای صف جست‌وجو و بازیابی ممیزی", descEn: "Run reindex & reconciliation" },
];

type StudioDialogState =
  | {
      kind: "prompt";
      title: string;
      description: string;
      confirmLabel: string;
      tone: "emerald" | "amber" | "danger" | "violet";
      required: boolean;
      minLength: number;
      maxLength: number;
      placeholder?: string;
      presets?: string[];
      onSubmit: (note: string) => Promise<void>;
    }
  | {
      kind: "confirm";
      title: string;
      description: string;
      confirmLabel: string;
      tone: "emerald" | "amber" | "danger" | "violet";
      onConfirm: () => Promise<void> | void;
    };

export interface AdminStudioPageProps {
  initialZone?: string;
  initialHorseId?: number;
  onZoneChange?: (zone: string) => void;
  user: PlatformUser;
  platform: PlatformClient;
  permissions: PlatformPermission[];
  navigate: (path: string) => void;
}

function horseCompletenessPct(h: Partial<HorseRecord & AdminHorseRecord>): number {
  const checks = [
    Boolean(h.name_native?.trim()),
    Boolean(h.name_latin?.trim()),
    Boolean(h.register_no?.trim()),
    Boolean(h.microchip_no?.trim()),
    Boolean(h.birth_year),
    Boolean(h.birth_place_desc?.trim()),
    Boolean(h.breed_desc?.trim()),
    Boolean(h.sex_desc?.trim()),
    Boolean(h.color_desc?.trim()),
    Boolean(h.father_id),
    Boolean(h.mother_id),
    Boolean(h.main_strain_desc?.trim()),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

function parseHorseIdFromUrl(): number | undefined {
  if (typeof window === "undefined") return undefined;
  const searchId = new URLSearchParams(window.location.search).get("horseId");
  const hashQIndex = window.location.hash.indexOf("?");
  const hashId = hashQIndex >= 0 ? new URLSearchParams(window.location.hash.slice(hashQIndex + 1)).get("horseId") : null;
  const raw = searchId || hashId;
  if (raw && /^[1-9]\d{0,14}$/.test(raw)) return Number(raw);
  return undefined;
}

function renderKVEntries(obj: unknown, L: (en: string, fa: string) => string): Array<[string, string]> {
  if (!obj || typeof obj !== "object") return [];
  const labelMap: Record<string, [string, string]> = {
    name_latin: ["Latin name", "نام لاتین"],
    name_native: ["Persian / Native name", "نام فارسی"],
    birth_name: ["Birth name", "نام تولد"],
    breed_desc: ["Breed", "نژاد"],
    sex_desc: ["Sex", "جنسیت"],
    color_desc: ["Color", "رنگ"],
    birth_year: ["Birth year", "سال تولد"],
    register_no: ["Registration no.", "شماره ثبت"],
    microchip_no: ["Microchip", "میکروچیپ"],
    uel_no: ["UELN", "شماره UELN"],
    life_number: ["Life number", "شماره حیات"],
    father_id: ["Sire ID", "شناسه پدر"],
    mother_id: ["Dam ID", "شناسه مادر"],
    birth_province: ["Birth province", "استان تولد"],
    birth_city: ["Birth city", "شهر تولد"],
    keeping_province: ["Keeping province", "استان نگهداری"],
    keeping_city: ["Keeping city", "شهر نگهداری"],
    markings: ["Markings", "نشانه‌ها"],
    notes: ["Notes", "یادداشت"],
    applicant_note: ["Applicant statement", "توضیح متقاضی"],
    source_reference: ["Source reference", "مرجع / منبع"],
    claimant_role: ["Claimant role", "نقش متقاضی"],
    evidence_summary: ["Evidence summary", "خلاصه مدارک"],
    target: ["Target parent slot", "جایگاه والد"],
    proposed_parent_id: ["Proposed parent ID", "شناسه والد پیشنهادی"],
    proposed_parent_name: ["Proposed parent name", "نام والد پیشنهادی"],
  };
  const out: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v == null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    const mapped = labelMap[k];
    const keyLabel = mapped ? L(mapped[0], mapped[1]) : k;
    let formatted: string;
    if (typeof v === "object" && !Array.isArray(v)) {
      const rec = v as Record<string, unknown>;
      if ("value" in rec) {
        formatted = `${String(rec.value)} (${String(rec.precision || "")}${rec.calendar ? ` · ${String(rec.calendar)}` : ""})`;
      } else {
        formatted = Object.entries(rec)
          .filter(([, x]) => x != null && x !== "")
          .map(([rk, rv]) => `${rk}: ${String(rv)}`)
          .join(" · ");
      }
    } else if (Array.isArray(v)) {
      formatted = v.map(item => (typeof item === "object" && item ? JSON.stringify(item) : String(item))).join(", ");
    } else {
      formatted = String(v);
    }
    if (formatted) out.push([keyLabel, formatted]);
  }
  return out;
}


function statusPillTone(status: string): string {
  switch (status) {
    case "approved":
    case "published":
    case "resolved":
    case "active":
      return "emerald";
    case "pending":
    case "open":
    case "assigned":
    case "needs_changes":
    case "draft":
      return "amber";
    case "rejected":
    case "hidden":
    case "deleted":
      return "rose";
    default:
      return "slate";
  }
}

function severityPillTone(severity: string): string {
  const sv = severity.toLowerCase();
  if (sv === "critical" || sv === "high" || sv === "error") return "rose";
  if (sv === "medium" || sv === "warning" || sv === "warn") return "amber";
  return "slate";
}

function auditActionTone(action: string): string {
  const a = action.toLowerCase();
  if (a.includes("delete") || a.includes("reject") || a.includes("archive") || a.includes("deny")) return "rose";
  if (a.includes("create") || a.includes("approve") || a.includes("publish") || a.includes("resolve") || a.includes("restore")) return "emerald";
  if (a.includes("rbac") || a.includes("role") || a.includes("permission")) return "violet";
  return "teal";
}

export function AdminStudioPage({
  user,
  platform,
  permissions,
  navigate,
  initialZone,
  initialHorseId,
  onZoneChange,
}: AdminStudioPageProps) {
  const { locale, n } = useI18n();
  const L = (en: string, fa: string) => uiText(locale, en, fa);
  const isFa = locale === "fa";

  const normalizeZone = (value: string | null | undefined): StudioZone =>
    value === "horses" ||
    value === "humans" ||
    value === "queue" ||
    value === "content" ||
    value === "access" ||
    value === "tools" ||
    (value === "database" && user.role === "super_admin")
      ? value
      : "overview";

  const controlledZone = initialZone !== undefined && onZoneChange !== undefined;
  const [internalZone, updateZone] = useState<StudioZone>(() => {
    if (typeof window === "undefined") return "overview";
    const z = initialZone ?? new URLSearchParams(window.location.search).get("zone");
    if (z === "horses" || z === "humans" || z === "queue" || z === "content" || z === "access" || z === "tools" || (z === "database" && user.role === "super_admin")) return z;
    if (initialHorseId || parseHorseIdFromUrl()) return "horses";
    return "overview";
  });
  const zone: StudioZone = controlledZone ? normalizeZone(initialZone) : internalZone;

  useEffect(() => {
    if (initialZone === undefined || controlledZone) return;
    updateZone(normalizeZone(initialZone));
  }, [initialZone, controlledZone]);

  function setZone(next: StudioZone) {
    setMobileMoreOpen(false);
    if (onZoneChange) {
      if (!controlledZone) updateZone(next);
      onZoneChange(next);
    } else {
      updateZone(next);
      const url = new URL(location.href);
      url.searchParams.set("zone", next);
      history.replaceState(history.state, "", url);
    }
  }

  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const notify = useCallback((text: string, ok = true) => {
    setToast({ text, ok });
  }, []);
  useEffect(() => {
    if (!toast || !toast.ok) return;
    const t = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // In-studio modal dialog state (eliminates window.prompt / window.confirm)
  const [dialog, setDialog] = useState<StudioDialogState | null>(null);
  const [dialogNote, setDialogNote] = useState("");
  const [dialogErr, setDialogErr] = useState("");
  const [dialogBusy, setDialogBusy] = useState(false);

  const openConfirmDialog = (cfg: Omit<Extract<StudioDialogState, { kind: "confirm" }>, "kind">) => {
    setDialogErr("");
    setDialogBusy(false);
    setDialog({ kind: "confirm", ...cfg });
  };

  const openPromptDialog = (cfg: Omit<Extract<StudioDialogState, { kind: "prompt" }>, "kind">) => {
    setDialogNote("");
    setDialogErr("");
    setDialogBusy(false);
    setDialog({ kind: "prompt", ...cfg });
  };

  const closeDialog = () => {
    if (dialogBusy) return;
    setDialog(null);
    setDialogErr("");
  };

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !dialogBusy) {
        setDialog(null);
        setDialogErr("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, dialogBusy]);

  // Overview + RBAC state
  const [stats, setStats] = useState<AdminDashboardResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [roles, setRoles] = useState<AdminRbacRole[]>([]);
  const [staffUsers, setStaffUsers] = useState<AdminStaffUser[]>([]);
  const [previewUserId, setPreviewUserId] = useState<string>("");

  const previewStaff = useMemo(
    () => (previewUserId ? staffUsers.find((u) => u.id === previewUserId) ?? null : null),
    [previewUserId, staffUsers],
  );
  const activePermissions: PlatformPermission[] = useMemo(
    () => (previewStaff ? previewStaff.effective_permissions : permissions),
    [previewStaff, permissions],
  );
  const permSet = useMemo(() => new Set(activePermissions), [activePermissions]);
  const can = useCallback((p: PlatformPermission) => permSet.has(p), [permSet]);
  const isRealSuperAdmin = user.role === "super_admin" || permissions.includes("role.manage");
  const isStrictSuperAdmin = user.role === "super_admin" && !previewStaff;

  // Horses Studio (Emerald) state
  const [horseQuery, setHorseQuery] = useState("");
  const [horseSort, setHorseSort] = useState<"completeness" | "id" | "year" | "name">("completeness");
  const [horseList, setHorseList] = useState<HorseRecord[]>([]);
  const [horseTotalCount, setHorseTotalCount] = useState<number | null>(null);
  const [horseLoading, setHorseLoading] = useState(false);
  const [selectedHorse, setSelectedHorse] = useState<AdminHorseRecord | null>(null);
  const [creatingHorse, setCreatingHorse] = useState(false);
  const [horseFormDirty, setHorseFormDirty] = useState(false);
  const [horseMobilePane, setHorseMobilePane] = useState<"list" | "detail">("list");

  // Humans Studio (Indigo) state
  const [humanQuery, setHumanQuery] = useState("");
  const [humanFilter, setHumanFilter] = useState<"" | "needs_farsi" | "missing_en" | "missing_fa" | "asbdavani">("");
  const [humanRoleFilter, setHumanRoleFilter] = useState<string>("");
  const [humanDraftEntityType, setHumanDraftEntityType] = useState<"person" | "farm" | "club" | "organization">("person");
  const [humanDraftRoles, setHumanDraftRoles] = useState<string[]>([]);
  const [humanAiBusy, setHumanAiBusy] = useState<"fa_to_en" | "en_to_fa" | null>(null);
  const [humanAiSuggest, setHumanAiSuggest] = useState<{ target: "native" | "latin"; text: string; source: string; warning: string | null } | null>(null);
  const [humans, setHumans] = useState<AdminHumanRecord[]>([]);
  const [humansLoading, setHumansLoading] = useState(false);
  const [humansNextOffset, setHumansNextOffset] = useState<number | null>(null);
  const [selectedHuman, setSelectedHuman] = useState<AdminHumanRecord | null>(null);
  const [creatingHuman, setCreatingHuman] = useState(false);
  const [humanDraftNative, setHumanDraftNative] = useState("");
  const [humanDraftLatin, setHumanDraftLatin] = useState("");
  const [humanBusy, setHumanBusy] = useState(false);
  const [humanMobilePane, setHumanMobilePane] = useState<"list" | "detail">("list");

  // Review Queue & Quality (Amber) state
  const [claims, setClaims] = useState<AdminClaimRecord[]>([]);
  const [changeRequests, setChangeRequests] = useState<ChangeRequestRecord[]>([]);
  const [issues, setIssues] = useState<AdminQualityIssue[]>([]);
  const [qualityCounts, setQualityCounts] = useState<QualityQueueCounts | null>(null);
  const [qualityCodes, setQualityCodes] = useState<string[]>([]);
  const [qualityStatus, setQualityStatus] = useState<"open" | "assigned" | "resolved" | "all">("open");
  const [qualityCodesFilter, setQualityCodesFilter] = useState<string>("");
  const [queueSubTab, setQueueSubTab] = useState<"approvals" | "conflicts">("approvals");
  const [warningSummary, setWarningSummary] = useState<AdminQualitySummaryResponse | null>(null);
  const [queueLoaded, setQueueLoaded] = useState(false);

  // Access & RBAC (Violet) state
  const [accessSubTab, setAccessSubTab] = useState<"users" | "roles">("users");
  const [selectedStaffId, setSelectedStaffId] = useState<string>("");
  const [selectedRoleId, setSelectedRoleId] = useState<string>("horse_human_editor");
  const [accessMobilePane, setAccessMobilePane] = useState<"list" | "detail">("list");
  const [rbacBusy, setRbacBusy] = useState(false);
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUser, setNewUser] = useState({
    display_name: "",
    email: "",
    password: "",
    custom_role_id: "horse_human_editor",
    title_fa: "",
    title_en: "",
  });
  const [resetPasswordVal, setResetPasswordVal] = useState("");
  const [showAddRole, setShowAddRole] = useState(false);
  const [newRole, setNewRole] = useState({
    name_fa: "",
    name_en: "",
    description_fa: "",
    description_en: "",
    base_role: "editor" as AdminRbacRole["base_role"],
    permissions: ["horse.read", "horse.create", "person.read", "person.create"] as PlatformPermission[],
  });

  // News, Articles & Comments Moderation (Rose) state
  const [contentSubTab, setContentSubTab] = useState<"comments" | "posts">("comments");
  const [contentPosts, setContentPosts] = useState<ContentPost[]>([]);
  const [contentPostsTotal, setContentPostsTotal] = useState<number>(0);
  const [contentComments, setContentComments] = useState<ContentComment[]>([]);
  const [commentFilter, setCommentFilter] = useState<ContentCommentStatus | "all">("pending");
  const [contentLoading, setContentLoading] = useState(false);
  const [contentBusyId, setContentBusyId] = useState<string>("");
  const [dbHealth, setDbHealth] = useState<{ active?: string; mode?: string; horses?: number } | null>(null);

  // Audit & Advanced Tools state
  const [audits, setAudits] = useState<AuditEventSummary[]>([]);
  const [toolsLoaded, setToolsLoaded] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileMoreOpen]);

  const loadContentModeration = useCallback(async () => {
    setContentLoading(true);
    try {
      const [postsRes, commentsRes] = await Promise.allSettled([
        platform.admin.content.list({ limit: 40, offset: 0 }),
        platform.admin.content.comments(commentFilter === "all" ? { limit: 100 } : { status: commentFilter, limit: 100 }),
      ]);
      if (postsRes.status === "fulfilled") {
        setContentPosts(postsRes.value.posts);
        setContentPostsTotal(postsRes.value.total);
      }
      if (commentsRes.status === "fulfilled") setContentComments(commentsRes.value.comments);
    } finally {
      setContentLoading(false);
    }
  }, [platform, commentFilter]);

  useEffect(() => {
    if (zone === "content") void loadContentModeration();
  }, [zone, loadContentModeration]);

  const handleModerateComment = async (commentId: string, action: "approve" | "hide" | "delete") => {
    setContentBusyId(commentId);
    try {
      await platform.admin.content.moderateComment(commentId, action);
      notify(
        action === "approve"
          ? L("Comment approved and published.", "دیدگاه تأیید و منتشر شد.")
          : action === "hide"
            ? L("Comment hidden.", "دیدگاه مخفی شد.")
            : L("Comment deleted.", "دیدگاه حذف شد."),
      );
      await loadContentModeration();
    } catch (e) {
      notify((e as Error).message, false);
    } finally {
      setContentBusyId("");
    }
  };

  const handleTogglePostStatus = async (post: ContentPost) => {
    setContentBusyId(post.id);
    try {
      if (post.status === "published") {
        await platform.admin.content.retract(post.id, post.row_version);
        notify(L("Article archived.", "مقاله بایگانی شد."));
      } else {
        await platform.admin.content.publish(post.id, post.row_version);
        notify(L("Article published.", "مقاله منتشر شد."));
      }
      await loadContentModeration();
    } catch (e) {
      notify((e as Error).message, false);
    } finally {
      setContentBusyId("");
    }
  };

  const loadOverviewAndRbac = useCallback(async () => {
    setLoadingStats(true);
    try {
      const [dashRes, rbacRes, healthRes, postsMetaRes, warnRes] = await Promise.allSettled([
        platform.admin.dashboard(),
        platform.admin.rbac?.bootstrap(),
        platform.health(),
        platform.content.list({ limit: 1, offset: 0 }),
        platform.admin.qualitySummary?.(),
      ]);
      if (dashRes.status === "fulfilled") setStats(dashRes.value);
      if (rbacRes.status === "fulfilled" && rbacRes.value) {
        setRoles(rbacRes.value.roles);
        setStaffUsers(rbacRes.value.users);
        if (rbacRes.value.users.length) setSelectedStaffId((prev) => prev || rbacRes.value!.users[0]!.id);
      }
      if (healthRes.status === "fulfilled" && healthRes.value) {
        const h = healthRes.value as { database?: { active?: string; mode?: string }; horses?: number };
        setDbHealth({ active: h.database?.active, mode: h.database?.mode, horses: h.horses });
      }
      if (postsMetaRes.status === "fulfilled") setContentPostsTotal(postsMetaRes.value.total);
      if (warnRes.status === "fulfilled" && warnRes.value) setWarningSummary(warnRes.value);
    } finally {
      setLoadingStats(false);
    }
  }, [platform]);

  useEffect(() => {
    void loadOverviewAndRbac();
  }, [loadOverviewAndRbac]);

  // Load Horses (on demand when Horses zone is opened or searched, with sort + append pagination + stale guard)
  const horseRequestRef = React.useRef(0);
  const loadHorses = useCallback(
    async (qText: string, offset = 0, append = false) => {
      const ticket = ++horseRequestRef.current;
      setHorseLoading(true);
      try {
        const trimmed = qText.trim();
        const directIdMatch = trimmed.match(/^#?(\d+)$/);
        if (trimmed.length >= 2 || directIdMatch) {
          const queryTerm = directIdMatch ? directIdMatch[1] : trimmed;
          const res = await platform.search.horses(queryTerm, { limit: 30 });
          if (ticket !== horseRequestRef.current) return;
          setHorseList(res.results);
          setHorseTotalCount(res.results.length);
        } else {
          const res = await platform.registry.browse({
            sort: horseSort,
            dir: horseSort === "name" ? "asc" : "desc",
            limit: 30,
            offset,
          });
          if (ticket !== horseRequestRef.current) return;
          setHorseList((prev) => (append ? [...prev, ...res.rows] : res.rows));
          setHorseTotalCount(typeof res.total === "number" ? res.total : null);
        }
      } catch (e) {
        if (ticket === horseRequestRef.current) notify((e as Error).message, false);
      } finally {
        if (ticket === horseRequestRef.current) setHorseLoading(false);
      }
    },
    [platform, horseSort, notify],
  );

  useEffect(() => {
    if (zone !== "horses") return;
    const timer = setTimeout(() => void loadHorses(horseQuery, 0, false), 280);
    return () => clearTimeout(timer);
  }, [zone, horseQuery, horseSort, loadHorses]);

  const performSelectHorseForEdit = useCallback(
    async (horseId: number) => {
      setCreatingHorse(false);
      setHorseFormDirty(false);
      setHorseMobilePane("detail");
      try {
        const res = await platform.admin.horses.get(horseId);
        setSelectedHorse(res.horse);
      } catch (e) {
        notify((e as Error).message, false);
      }
    },
    [platform, notify],
  );

  const selectHorseForEdit = (horseId: number) => {
    if (horseFormDirty && selectedHorse?.id !== horseId) {
      openConfirmDialog({
        title: L("Discard unsaved edits?", "لغو تغییرات ذخیره‌نشده؟"),
        description: L(
          "You have modified fields on the active horse record. Switching now will discard those unsaved edits.",
          "روی پرونده فعلی تغییراتی دارید که ذخیره نشده‌اند. تغییر رکورد باعث حذف این ویرایش‌ها می‌شود.",
        ),
        confirmLabel: L("Discard & switch", "لغو تغییرات و جابه‌جایی"),
        tone: "amber",
        onConfirm: () => performSelectHorseForEdit(horseId),
      });
      return;
    }
    void performSelectHorseForEdit(horseId);
  };

  // Support deep link (?horseId=123 or prop initialHorseId)
  const deepLinkedHorseId = initialHorseId ?? parseHorseIdFromUrl();
  useEffect(() => {
    if (!deepLinkedHorseId || !can("horse.read")) return;
    setZone("horses");
    void performSelectHorseForEdit(deepLinkedHorseId);
  }, [deepLinkedHorseId]);

  const directHorseJumpId = useMemo(() => {
    const m = horseQuery.trim().match(/^#?([1-9]\d{0,14})$/);
    return m ? Number(m[1]) : null;
  }, [horseQuery]);

  // Load Humans (Indigo zone, with stale guard & proper humanFilter dependency)
  const humanRequestRef = React.useRef(0);
  const loadHumans = useCallback(
    async (qText: string, offset = 0, append = false) => {
      if (!platform.admin.humans) return;
      const ticket = ++humanRequestRef.current;
      setHumansLoading(true);
      try {
        const res = await platform.admin.humans.list({ q: qText.trim() || undefined, filter: humanFilter || undefined, role: humanRoleFilter || undefined, limit: 30, offset, includeArchived: true });
        if (ticket !== humanRequestRef.current) return;
        setHumans((prev) => (append ? [...prev, ...res.humans] : res.humans));
        setHumansNextOffset(res.nextOffset);
      } catch (e) {
        if (ticket === humanRequestRef.current) notify((e as Error).message, false);
      } finally {
        if (ticket === humanRequestRef.current) setHumansLoading(false);
      }
    },
    [platform, notify, humanFilter, humanRoleFilter],
  );

  useEffect(() => {
    if (zone !== "humans") return;
    const timer = setTimeout(() => void loadHumans(humanQuery, 0, false), 280);
    return () => clearTimeout(timer);
  }, [zone, humanQuery, humanFilter, humanRoleFilter, loadHumans]);

  // Load Review Queue & Quality (Amber zone)
  const queueRequest = React.useRef(0);
  const [failedPanels, setFailedPanels] = useState<string[]>([]);
  const loadQueue = useCallback(async () => {
    const ticket = ++queueRequest.current;
    setQueueLoaded(false);
    setFailedPanels([]);
    setClaims([]);
    setChangeRequests([]);
    setIssues([]);
    setQualityCounts(null);
    setQualityCodes([]);
    const [claimResult, changeResult, qualityResult] = await Promise.allSettled([
      can("claim.review") ? platform.admin.claims() : null,
      can("change.review") ? platform.admin.changeRequests() : null,
      can("quality.read") ? platform.admin.quality({ status: qualityStatus, issue_codes: qualityCodesFilter || undefined }) : null,
    ]);
    if (ticket !== queueRequest.current) return;
    const errors: string[] = [];
    if (claimResult.status === "rejected") errors.push("claims");
    else setClaims(claimResult.value?.claims ?? []);
    if (changeResult.status === "rejected") errors.push("changes");
    else setChangeRequests(changeResult.value?.requests ?? []);
    if (qualityResult.status === "rejected") errors.push("quality");
    else if (qualityResult.value) {
      setIssues(qualityResult.value.issues);
      setQualityCounts(qualityResult.value.counts);
      setQualityCodes(qualityResult.value.low_risk_bulk_codes);
    }
    setFailedPanels(errors);
    setQueueLoaded(true);
  }, [platform, can, qualityStatus, qualityCodesFilter]);

  useEffect(() => {
    if (zone === "queue") void loadQueue();
    return () => {
      queueRequest.current++;
    };
  }, [zone, loadQueue]);

  const queueRetry = (
    <button type="button" className="as-btn" onClick={() => void loadQueue()}>
      {L("Could not load this list. Retry", "بارگذاری فهرست ممکن نشد؛ تلاش دوباره")}
    </button>
  );

  // Load Audit log when Tools zone opens
  useEffect(() => {
    if (zone === "tools" && !toolsLoaded && can("audit.read")) {
      platform.admin
        .audit()
        .then((r) => setAudits(r.events))
        .catch(() => setAudits([]))
        .finally(() => setToolsLoaded(true));
    }
  }, [zone, toolsLoaded, can, platform]);

  // Actions: Human CRUD
  const startCreateHuman = () => {
    setCreatingHuman(true);
    setSelectedHuman(null);
    setHumanDraftNative("");
    setHumanDraftLatin("");
    setHumanDraftEntityType("person");
    setHumanDraftRoles([]);
    setHumanAiSuggest(null);
    setHumanMobilePane("detail");
  };

  const selectHumanForEdit = (h: AdminHumanRecord) => {
    setCreatingHuman(false);
    setSelectedHuman(h);
    setHumanDraftNative(h.name_native ?? "");
    setHumanDraftLatin(h.name_latin ?? "");
    setHumanDraftEntityType((h.entity_type as "person" | "farm" | "club" | "organization") || "person");
    setHumanDraftRoles(Array.isArray(h.roles) ? h.roles : []);
    setHumanAiSuggest(null);
    setHumanMobilePane("detail");
  };

  const saveHuman = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platform.admin.humans) return;
    if (!humanDraftNative.trim() && !humanDraftLatin.trim()) {
      notify(L("Enter at least a Persian or Latin name.", "حداقل نام فارسی یا لاتین را وارد کنید."), false);
      return;
    }
    setHumanBusy(true);
    try {
      if (creatingHuman) {
        const res = await platform.admin.humans.create({ name_native: humanDraftNative.trim(), name_latin: humanDraftLatin.trim(), entity_type: humanDraftEntityType, roles: humanDraftRoles });
        setHumans((prev) => [res.human, ...prev]);
        setSelectedHuman(res.human);
        setCreatingHuman(false);
        notify(L(`Created person #${res.human.id}.`, `شخص #${n(res.human.id)} با موفقیت ثبت شد.`));
      } else if (selectedHuman) {
        const res = await platform.admin.humans.update(selectedHuman.id, { name_native: humanDraftNative.trim(), name_latin: humanDraftLatin.trim(), entity_type: humanDraftEntityType, roles: humanDraftRoles });
        const merged = { ...selectedHuman, ...res.human };
        setHumans((prev) => prev.map((x) => (x.id === selectedHuman.id ? merged : x)));
        setSelectedHuman(merged);
        notify(L(`Updated person #${selectedHuman.id}.`, `مشخصات شخص #${n(selectedHuman.id)} ذخیره شد.`));
      }
    } catch (err) {
      notify((err as Error).message, false);
    } finally {
      setHumanBusy(false);
    }
  };

  const toggleArchiveHuman = async () => {
    if (!platform.admin.humans || !selectedHuman) return;
    const isArchived = Boolean(selectedHuman.deleted_at);
    setHumanBusy(true);
    try {
      const res = await platform.admin.humans.archive(selectedHuman.id, isArchived);
      const merged = { ...selectedHuman, ...res.human };
      setHumans((prev) => prev.map((x) => (x.id === selectedHuman.id ? merged : x)));
      setSelectedHuman(merged);
      notify(
        isArchived
          ? L("Person restored.", "پرونده شخص بازگردانی شد.")
          : L("Person archived safely.", "پرونده شخص بایگانی شد."),
      );
    } catch (err) {
      notify((err as Error).message, false);
    } finally {
      setHumanBusy(false);
    }
  };

  // Actions: RBAC & Multi-Admin Management
  const selectedStaff = useMemo(
    () => staffUsers.find((u) => u.id === selectedStaffId) ?? staffUsers[0] ?? null,
    [staffUsers, selectedStaffId],
  );
  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId],
  );

  const setUserPermOverride = async (
    target: AdminStaffUser,
    perm: PlatformPermission,
    mode: "inherit" | "allow" | "deny",
  ) => {
    if (!platform.admin.rbac || !can("user.manage")) return;
    const allow = target.allow_permissions.filter((p) => p !== perm);
    const deny = target.deny_permissions.filter((p) => p !== perm);
    if (mode === "allow") allow.push(perm);
    if (mode === "deny") deny.push(perm);
    setRbacBusy(true);
    try {
      const res = await platform.admin.rbac.updateUser(target.id, {
        allow_permissions: allow,
        deny_permissions: deny,
      });
      setStaffUsers(res.users);
      notify(L("Per-user permission saved.", "استثنای دسترسی کاربر ذخیره شد."));
    } catch (err) {
      notify((err as Error).message, false);
    } finally {
      setRbacBusy(false);
    }
  };

  const assignUserRole = async (target: AdminStaffUser, customRoleId: string) => {
    if (!platform.admin.rbac || !can("user.manage")) return;
    setRbacBusy(true);
    try {
      const res = await platform.admin.rbac.updateUser(target.id, { custom_role_id: customRoleId || null });
      setStaffUsers(res.users);
      notify(L("Staff role updated.", "نقش همکار به‌روزرسانی شد."));
    } catch (err) {
      notify((err as Error).message, false);
    } finally {
      setRbacBusy(false);
    }
  };

  const resetStaffPassword = async (target: AdminStaffUser) => {
    if (!platform.admin.rbac || !can("user.manage") || resetPasswordVal.length < 12) {
      notify(L("Password must be at least 12 characters.", "رمز عبور باید حداقل ۱۲ کاراکتر باشد."), false);
      return;
    }
    setRbacBusy(true);
    try {
      const res = await platform.admin.rbac.updateUser(target.id, { password: resetPasswordVal });
      setStaffUsers(res.users);
      setResetPasswordVal("");
      notify(L("Password updated (PBKDF2-SHA256).", "رمز عبور با امنیت بالا تغییر کرد."));
    } catch (err) {
      notify((err as Error).message, false);
    } finally {
      setRbacBusy(false);
    }
  };

  const createStaffAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platform.admin.rbac || !can("user.manage")) return;
    setRbacBusy(true);
    try {
      const res = await platform.admin.rbac.createUser({
        display_name: newUser.display_name.trim(),
        email: newUser.email.trim(),
        password: newUser.password,
        custom_role_id: newUser.custom_role_id,
        title_fa: newUser.title_fa.trim(),
        title_en: newUser.title_en.trim(),
      });
      setStaffUsers(res.users);
      setSelectedStaffId(res.user.id);
      setShowAddUser(false);
      setNewUser({ display_name: "", email: "", password: "", custom_role_id: "horse_human_editor", title_fa: "", title_en: "" });
      notify(L(`Created staff account ${res.user.email}.`, `حساب همکار ${res.user.email} ایجاد شد.`));
    } catch (err) {
      notify((err as Error).message, false);
    } finally {
      setRbacBusy(false);
    }
  };

  const toggleRolePermission = async (roleObj: AdminRbacRole, perm: PlatformPermission) => {
    if (!platform.admin.rbac || !can("role.manage") || roleObj.id === "super_admin") return;
    const exists = roleObj.permissions.includes(perm);
    const next = exists ? roleObj.permissions.filter((p) => p !== perm) : [...roleObj.permissions, perm];
    if (!next.length) return;
    setRbacBusy(true);
    try {
      const res = await platform.admin.rbac.updateRole(roleObj.id, { permissions: next });
      setRoles(res.roles);
      await loadOverviewAndRbac();
      notify(L("Role permissions updated.", "دسترسی‌های نقش ذخیره شد."));
    } catch (err) {
      notify((err as Error).message, false);
    } finally {
      setRbacBusy(false);
    }
  };

  const createCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platform.admin.rbac || !can("role.manage")) return;
    setRbacBusy(true);
    try {
      const res = await platform.admin.rbac.createRole(newRole);
      setRoles(res.roles);
      setSelectedRoleId(res.role.id);
      setShowAddRole(false);
      setNewRole({
        name_fa: "",
        name_en: "",
        description_fa: "",
        description_en: "",
        base_role: "editor",
        permissions: ["horse.read", "horse.create", "person.read", "person.create"],
      });
      notify(L(`Custom role "${res.role.name_en}" created.`, `نقش سفارشی «${res.role.name_fa}» ساخته شد.`));
    } catch (err) {
      notify((err as Error).message, false);
    } finally {
      setRbacBusy(false);
    }
  };

  const deleteCustomRole = (roleObj: AdminRbacRole) => {
    if (!platform.admin.rbac || !can("role.manage")) return;
    openConfirmDialog({
      title: L("Delete custom role?", "حذف نقش سفارشی؟"),
      description: L(
        `Role "${roleObj.name_en}" (${roleObj.id}) will be removed. Assigned staff will fall back to their base role.`,
        `نقش «${roleObj.name_fa}» (${roleObj.id}) حذف می‌شود و کاربران متصل به نقش پایه برمی‌گردند.`,
      ),
      confirmLabel: L("Delete role", "حذف نقش"),
      tone: "danger",
      onConfirm: async () => {
        setRbacBusy(true);
        try {
          const res = await platform.admin.rbac!.deleteRole(roleObj.id);
          setRoles(res.roles);
          setSelectedRoleId(res.roles[0]?.id ?? "");
          notify(L("Custom role deleted.", "نقش سفارشی حذف شد."));
        } catch (err) {
          notify((err as Error).message, false);
        } finally {
          setRbacBusy(false);
        }
      },
    });
  };

  // Review Queue & Quality handlers (structured modal dialogs)
  const [reviewBusy, setReviewBusy] = useState(false);

  const handleReviewClaim = (claim: AdminClaimRecord, decision: "approved" | "rejected") => {
    if (reviewBusy || previewStaff || !can("claim.review")) return;
    const horseLabel = isFa ? claim.name_native || claim.name_latin || `#${claim.horse_id}` : claim.name_latin || `#${claim.horse_id}`;
    openPromptDialog({
      title: decision === "approved"
        ? L(`Approve ownership claim (${horseLabel})`, `تأیید ادعای مالکیت (${horseLabel})`)
        : L(`Reject ownership claim (${horseLabel})`, `رد ادعای مالکیت (${horseLabel})`),
      description: L(
        "Enter a clear decision rationale visible to the applicant (10–2000 characters). Do not include private national IDs or phone numbers.",
        "دلیل روشن تصمیم را برای مشاهده متقاضی وارد کنید (۱۰ تا ۲۰۰۰ نویسه). از درج کد ملی یا شماره تلفن خودداری کنید.",
      ),
      confirmLabel: decision === "approved" ? L("Approve claim", "تأیید نهایی ادعا") : L("Reject claim", "رد ادعا"),
      tone: decision === "approved" ? "emerald" : "danger",
      required: true,
      minLength: 10,
      maxLength: 2000,
      presets: decision === "approved"
        ? [
            L("Verified against official registry passport and claimant identity.", "هویت و مالکیت بر اساس پاسپورت رسمی و مدارک ثبتی تأیید شد."),
            L("Confirmed by studbook authority for breeder/owner attribution.", "انتساب مالکیت توسط مرجع ثبت تایید گردید."),
          ]
        : [
            L("Submitted documentation does not sufficiently match canonical registry records.", "مدارک ارسالی با سوابق رسمی ثبت هم‌خوانی کافی ندارد."),
            L("Official passport or signed transfer document is required for verification.", "برای تایید، ارائه تصویر پاسپورت رسمی یا سند انتقال الزامی است."),
          ],
      onSubmit: async (note) => {
        setReviewBusy(true);
        try {
          const result = await platform.admin.reviewClaim(claim.id, decision, note);
          notify(
            result.canonicalApplied
              ? L("Owner link recorded.", "پیوند مالک ثبت شد.")
              : result.accessGranted
                ? L("Access granted. No ownership transfer was recorded.", "دسترسی داده شد. انتقال مالکیت ثبت نشد.")
                : L("Review decision recorded.", "تصمیم بررسی ثبت شد."),
          );
          await loadQueue();
        } catch (err) {
          notify((err as Error).message, false);
        } finally {
          setReviewBusy(false);
        }
      },
    });
  };

  const handleReviewChange = (record: ChangeRequestRecord, decision: "approved" | "rejected" | "needs_changes") => {
    if (record.status !== "pending") return;
    const limited = record.request_type === "ownership" || record.evidence?.kind === "competition_result_dispute";
    const required = limited || decision !== "approved";
    openPromptDialog({
      title: decision === "approved"
        ? L("Approve change proposal", "تأیید پیشنهاد اصلاح")
        : decision === "needs_changes"
          ? L("Request revisions from submitter", "درخواست اصلاح از متقاضی")
          : L("Reject change proposal", "رد پیشنهاد اصلاح"),
      description: required
        ? L("Enter the decision note shared with the applicant (up to 2000 characters; no private identifiers).", "یادداشت تصمیم را برای ارسال‌کننده بنویسید (تا ۲۰۰۰ نویسه؛ بدون شناسه خصوصی).")
        : L("Optional approval note for the audit trail and applicant.", "یادداشت اختیاری تایید برای تاریخچه ممیزی و متقاضی."),
      confirmLabel: decision === "approved"
        ? L("Approve & Apply", "تأیید و اعمال")
        : decision === "needs_changes"
          ? L("Send back for revision", "ارسال برای اصلاح")
          : L("Reject proposal", "رد پیشنهاد"),
      tone: decision === "approved" ? "emerald" : decision === "needs_changes" ? "amber" : "danger",
      required,
      minLength: required ? 3 : 0,
      maxLength: 2000,
      presets: decision === "approved"
        ? [L("Verified against primary studbook source.", "مطابق منبع اصلی ثبت بررسی و تایید شد.")]
        : decision === "needs_changes"
          ? [L("Please attach a clear photo of the passport or studbook page.", "لطفاً تصویر واضح گذرنامه یا برگه شجره‌نامه را پیوست کنید.")]
          : [L("Proposed correction conflicts with verified registry records.", "اصلاح پیشنهادی با سوابق تاییدشده سامانه مغایرت دارد.")],
      onSubmit: async (note) => {
        const outcome = await platform.admin.reviewChangeRequest(record.id, decision, note || null);
        notify(
          outcome.canonicalApplied
            ? L("Registry record changed.", "پرونده ثبت تغییر کرد.")
            : L("Review saved. No registry record or placing was changed.", "بررسی ثبت شد. پرونده یا رتبه تغییر نکرد."),
        );
        await loadQueue();
      },
    });
  };

  const handleResolveQuality = (issue: AdminQualityIssue) => {
    openPromptDialog({
      title: L(`Resolve quality issue #${issue.id}`, `حل مورد کیفی #${n(issue.id)}`),
      description: `${issue.horse_name_latin || issue.horse_name_native || issue.name_latin || `#${issue.horse_id ?? 0}`} — ${issue.message}`,
      confirmLabel: L("Mark resolved", "ثبت به‌عنوان حل‌شده"),
      tone: "emerald",
      required: true,
      minLength: 3,
      maxLength: 500,
      presets: [
        L("Verified and corrected in canonical horse record.", "در پرونده رسمی اسب بررسی و اصلاح شد."),
        L("False positive confirmed against registry source.", "مغایرت کاذب نسبت به منبع ثبتی تایید شد."),
      ],
      onSubmit: async (note) => {
        await platform.admin.qualityResolve(issue.id, note);
        notify(L("Issue resolved.", "مورد حل شد."));
        await loadQueue();
      },
    });
  };

  const handleBulkResolveQuality = () => {
    const ids = issues.filter((x) => x.severity === "info" && qualityCodes.includes(x.issue_code)).map((x) => x.id);
    if (!ids.length) {
      notify(L("No low-risk info issues to bulk-resolve.", "مورد کم‌ریسکی برای حل گروهی نیست."), false);
      return;
    }
    openPromptDialog({
      title: L(`Bulk-resolve ${ids.length} low-risk issues`, `حل گروهی ${n(ids.length)} مورد کم‌ریسک`),
      description: L("Enter a single audit note recorded for these low-risk informational notices.", "یک یادداشت ممیزی مشترک برای بستن موارد کم‌ریسک زیر وارد کنید."),
      confirmLabel: L(`Resolve ${ids.length} items`, `حل ${n(ids.length)} مورد`),
      tone: "emerald",
      required: true,
      minLength: 3,
      maxLength: 500,
      presets: [L("Batch verified low-risk informational notices.", "موارد اطلاع‌رسانی کم‌ریسک به‌صورت گروهی بررسی شدند.")],
      onSubmit: async (note) => {
        const d = await platform.admin.qualityBulkResolve(ids, note);
        notify(L(`Resolved ${d.resolved} low-risk issues.`, `${n(d.resolved)} مورد حل شد.`));
        await loadQueue();
      },
    });
  };

  const handleArchiveHorse = () => {
    if (!selectedHorse || !can("horse.archive")) return;
    openConfirmDialog({
      title: L(`Archive horse #${selectedHorse.id}?`, `بایگانی پرونده اسب #${n(selectedHorse.id)}؟`),
      description: L(
        "The horse record will be archived and removed from public search while keeping full audit & pedigree history intact (never permanently deleted).",
        "پرونده این اسب بایگانی شده و از جست‌وجوی عمومی پنهان می‌شود اما سابقه ممیزی و شجره حفظ می‌گردد.",
      ),
      confirmLabel: L("Archive horse", "بایگانی پرونده"),
      tone: "danger",
      onConfirm: async () => {
        try {
          await platform.admin.horses.archive(selectedHorse.id);
          notify(L(`Archived horse #${selectedHorse.id}.`, `اسب #${n(selectedHorse.id)} بایگانی شد.`));
          setSelectedHorse(null);
          setHorseFormDirty(false);
          setHorseMobilePane("list");
          await loadHorses(horseQuery, 0, false);
        } catch (err) {
          notify((err as Error).message, false);
        }
      },
    });
  };

  const logout = async () => {
    try {
      await platform.auth.logout();
    } finally {
      navigate("/");
    }
  };

  const pendingQueueTotal =
    claims.filter((c) => c.status === "pending").length +
    changeRequests.filter((r) => r.status === "pending").length;

  const zoneTitleMap: Record<StudioZone, { icon: React.ReactNode; title: string; sub: string }> = {
    overview: {
      icon: <LayoutGrid className="as-icon" />,
      title: L("Registry Operations Studio", "استودیو مدیریت سامانه اسب"),
      sub: L("Unified governance workspace for Horses, Humans, Review Queue & RBAC", "فضای کاری یکپارچه برای اسب‌ها، اشخاص، صف بررسی و سطوح دسترسی"),
    },
    horses: {
      icon: <Award className="as-icon" />,
      title: L("Horses & Pedigree Studio", "استودیو اسب‌ها و شجره‌نامه"),
      sub: L("Search across the national registry, inspect lineage, or curate canonical records", "جست‌وجو در کل پایگاه داده اسب‌ها، مشاهده پدر و مادر و ویرایش امن رکوردها"),
    },
    humans: {
      icon: <Users className="as-icon" />,
      title: L("Humans & Directory Studio", "استودیو افراد و مالکان"),
      sub: L("Add, edit, and archive owners, breeders, and handlers with audit logging", "ثبت، ویرایش و ساماندهی مالکان و پرورش‌دهندگان با ثبت ممیزی"),
    },
    content: {
      icon: <Newspaper className="as-icon" />,
      title: L("News, Articles & Comments", "اخبار، مقالات و دیدگاه‌ها"),
      sub: L("Publish newsroom content and moderate reader comments", "انتشار اخبار و مدیریت دیدگاه خوانندگان"),
    },
    queue: {
      icon: <CheckSquare className="as-icon" />,
      title: L("Review Queue & Data Quality", "صف بررسی و سلامت داده"),
      sub: L("Approve ownership claims, change proposals, and completeness alerts", "تأیید ادعاها، پیشنهادهای اصلاح و صف کیفیت"),
    },
    access: {
      icon: <KeyRound className="as-icon" />,
      title: L("Multi-Admin & Granular RBAC", "ادمین‌ها و ماتریس دسترسی دقیق"),
      sub: L("Custom roles, per-user Allow/Deny overrides, and Role Preview", "نقش‌های سفارشی، مجوزهای فردی و پیش‌نمایش نقش"),
    },
    tools: {
      icon: <Wrench className="as-icon" />,
      title: L("Audit Trail & Advanced Operations", "ممیزی و ابزارهای پیشرفته"),
      sub: L("Audit history, duplicate merger, AI settings, MFA security, and maintenance", "تاریخچه تغییرات، ادغام تکراری‌ها، هوش مصنوعی، امنیت و نگهداری"),
    },
    database: {
      icon: <Database className="as-icon" />,
      title: L("Database Observatory", "رصدخانه پایگاه داده"),
      sub: L("Super-Admin live schema, health, foreign keys, and offline export tools", "وضعیت زنده ساختار، سلامت، کلیدهای خارجی و ابزارهای خروجی آفلاین"),
    },
  };

  const scope = principalScopeKey(user, activePermissions);

  return (
    <main className="as-root" dir={isFa ? "rtl" : "ltr"}>
      {previewStaff && (
        <div className="as-preview-banner" role="status">
          <span>
            <strong>{L("Role Preview Mode:", "حالت پیش‌نمایش نقش:")}</strong>{" "}
            {previewStaff.display_name} ({previewStaff.email}) · {n(activePermissions.length)}{" "}
            {L("active permissions", "دسترسی فعال")}
          </span>
          <button type="button" onClick={() => setPreviewUserId("")}>
            {L("Exit Preview", "خروج از پیش‌نمایش")}
          </button>
        </div>
      )}

      <header className="as-topbar" data-zone={zone}>
        <div className="as-topbar-title">
          <span className="as-zone-badge" aria-hidden="true">
            {zoneTitleMap[zone].icon}
          </span>
          <div className="as-item-main">
            <h1>{zoneTitleMap[zone].title}</h1>
            <div className="as-topbar-sub">{zoneTitleMap[zone].sub}</div>
          </div>
        </div>
        <div className="as-topbar-actions">
          {zone === "horses" && can("horse.create") && (
            <button
              type="button"
              className="as-btn emerald"
              onClick={() => {
                setCreatingHorse(true);
                setSelectedHorse(null);
                setHorseFormDirty(false);
                setHorseMobilePane("detail");
              }}
            >
              <Plus className="as-icon-sm" />
              <span>{L("Add Horse", "افزودن اسب جدید")}</span>
            </button>
          )}
          {zone === "humans" && can("person.create") && (
            <button type="button" className="as-btn indigo" onClick={startCreateHuman}>
              <Plus className="as-icon-sm" />
              <span>{L("Add Person", "افزودن شخص جدید")}</span>
            </button>
          )}
          {isRealSuperAdmin && staffUsers.length > 0 && (
            <select
              className="as-preview-select"
              aria-label={L("Preview UI as staff user", "پیش‌نمایش محیط با نقش همکار")}
              value={previewUserId}
              onChange={(e) => setPreviewUserId(e.target.value)}
            >
              <option value="">
                {L("View as: Myself (Super Admin)", "نما: خودم (مدیر کل)")}
              </option>
              {staffUsers
                .filter((u) => u.id !== user.id)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {L("Preview:", "پیش‌نمایش:")} {u.display_name} ({u.custom_role_id || u.role})
                  </option>
                ))}
            </select>
          )}
          <button type="button" className="as-btn" onClick={() => void loadOverviewAndRbac()} disabled={loadingStats}>
            <RefreshCw className="as-icon-sm" />
            <span>{loadingStats ? "…" : L("Refresh", "تازه‌سازی")}</span>
          </button>
          <button type="button" className="as-btn" onClick={() => navigate("/horses")}>
            <ExternalLink className="as-icon-sm" />
            <span>{L("Registry", "سامانه")}</span>
          </button>
          <button type="button" className="as-btn danger" onClick={() => void logout()}>
            {L("Sign out", "خروج")}
          </button>
        </div>
      </header>

      <nav className="as-tabs-desktop" aria-label={L("Admin Studio Zones", "بخش‌های استودیو مدیریت")}>
        <button type="button" className={`as-tab-btn${zone === "overview" ? " is-active" : ""}`} data-zone="overview" onClick={() => setZone("overview")}>
          <span className="as-tab-dot" /> {L("Overview", "خلاصه و دسترسی")}
        </button>
        <button type="button" className={`as-tab-btn${zone === "horses" ? " is-active" : ""}`} data-zone="horses" onClick={() => setZone("horses")}>
          <span className="as-tab-dot" /> {L("Horses & Pedigree", "اسب‌ها و شجره")}
          {stats?.horses != null && <span className="as-tab-count">{n(stats.horses)}</span>}
        </button>
        <button type="button" className={`as-tab-btn${zone === "humans" ? " is-active" : ""}`} data-zone="humans" onClick={() => setZone("humans")}>
          <span className="as-tab-dot" /> {L("Humans & Owners", "افراد و مالکان")}
          {stats?.people != null && <span className="as-tab-count">{n(stats.people)}</span>}
        </button>
        <button type="button" className={`as-tab-btn${zone === "queue" ? " is-active" : ""}`} data-zone="queue" onClick={() => setZone("queue")}>
          <span className="as-tab-dot" /> {L("Review & Quality", "بررسی و کیفیت")}
          {stats?.openIssues != null && <span className="as-tab-count">{n(stats.openIssues)}</span>}
        </button>
        <button type="button" className={`as-tab-btn${zone === "content" ? " is-active" : ""}`} data-zone="content" onClick={() => setZone("content")}>
          <span className="as-tab-dot" /> {L("News & Comments", "اخبار و دیدگاه‌ها")}
          {contentPostsTotal > 0 && <span className="as-tab-count">{n(contentPostsTotal)}</span>}
        </button>
        <button type="button" className={`as-tab-btn${zone === "access" ? " is-active" : ""}`} data-zone="access" onClick={() => setZone("access")}>
          <span className="as-tab-dot" /> {L("Admins & RBAC", "ادمین‌ها و دسترسی")}
          {staffUsers.length > 0 && <span className="as-tab-count">{n(staffUsers.length)}</span>}
        </button>
        <button type="button" className={`as-tab-btn${zone === "tools" ? " is-active" : ""}`} data-zone="tools" onClick={() => setZone("tools")}>
          <span className="as-tab-dot" /> {L("Audit & Tools", "ممیزی و ابزارها")}
        </button>
        {isStrictSuperAdmin && (
          <button type="button" className={`as-tab-btn${zone === "database" ? " is-active" : ""}`} data-zone="database" onClick={() => setZone("database")}>
            <span className="as-tab-dot" /> {L("Database", "پایگاه داده")}
          </button>
        )}
      </nav>

      {toast && (
        <div className={`as-toast ${toast.ok ? "ok" : "err"}`} role="status">
          <span>{toast.text}</span>
          <button type="button" className="as-btn sm" onClick={() => setToast(null)} aria-label={L("Dismiss", "بستن")}>
            <X className="as-icon-sm" />
          </button>
        </div>
      )}

      {/* ZONE 1: OVERVIEW */}
      {zone === "overview" && (
        <>
          <section className="as-kpi-grid">
            <button type="button" className="as-domain-card" data-zone="horses" onClick={() => setZone("horses")}>
              <div className="as-domain-card-head">
                <span>{L("Horses & Pedigree", "اسب‌ها و شجره")}</span>
                <Award className="as-icon-sm" />
              </div>
              <div className="as-domain-card-body">
                <strong className="as-domain-card-num">{stats?.horses != null ? n(stats.horses) : "…"}</strong>
                <span className="as-domain-card-meta">
                  {can("horse.edit") ? L("Add · Edit · Pedigree · Archive", "ثبت · ویرایش · شجره · بایگانی") : L("Read-only access", "دسترسی مشاهده")}
                </span>
              </div>
            </button>

            <button type="button" className="as-domain-card" data-zone="humans" onClick={() => setZone("humans")}>
              <div className="as-domain-card-head">
                <span>{L("Humans & Directory", "افراد و مالکان")}</span>
                <Users className="as-icon-sm" />
              </div>
              <div className="as-domain-card-body">
                <strong className="as-domain-card-num">{stats?.people != null ? n(stats.people) : "…"}</strong>
                <span className="as-domain-card-meta">
                  {can("person.edit") ? L("Owners · Breeders · Handlers", "مالکان · تولیدکنندگان · مربیان") : L("View directory", "مشاهده فهرست")}
                </span>
              </div>
            </button>

            <button type="button" className="as-domain-card" data-zone="queue" onClick={() => setZone("queue")}>
              <div className="as-domain-card-head">
                <span>{L("Review & Quality", "بررسی و کیفیت")}</span>
                <CheckSquare className="as-icon-sm" />
              </div>
              <div className="as-domain-card-body">
                <strong className="as-domain-card-num">{stats?.openIssues != null ? n(stats.openIssues) : "…"}</strong>
                <span className="as-domain-card-meta">
                  {L("Quality alerts, claims & edits", "هشدار کیفیت، ادعاها و اصلاحات")}
                </span>
              </div>
            </button>

            <button type="button" className="as-domain-card" data-zone="content" onClick={() => setZone("content")}>
              <div className="as-domain-card-head">
                <span>{L("News & Comments", "اخبار و دیدگاه‌ها")}</span>
                <Newspaper className="as-icon-sm" />
              </div>
              <div className="as-domain-card-body">
                <strong className="as-domain-card-num">{contentPostsTotal > 0 ? n(contentPostsTotal) : "…"}</strong>
                <span className="as-domain-card-meta">{L("Publish articles · Moderate comments", "انتشار خبر · مدیریت دیدگاه‌ها")}</span>
              </div>
            </button>

            <button type="button" className="as-domain-card" data-zone="access" onClick={() => setZone("access")}>
              <div className="as-domain-card-head">
                <span>{L("Multi-Admin RBAC", "ادمین‌ها و نقش‌ها")}</span>
                <Shield className="as-icon-sm" />
              </div>
              <div className="as-domain-card-body">
                <strong className="as-domain-card-num">{n(staffUsers.length || 1)}</strong>
                <span className="as-domain-card-meta">
                  {n(roles.length)} {L("roles ·", "نقش ·")} {n(activePermissions.length)} {L("granted", "مجوز")}
                </span>
              </div>
            </button>

            {isStrictSuperAdmin && (
              <button type="button" className="as-domain-card" data-zone="database" onClick={() => setZone("database")}>
                <div className="as-domain-card-head">
                  <span>{L("Database Health", "سلامت پایگاه داده")}</span>
                  <Database className="as-icon-sm" />
                </div>
                <div className="as-domain-card-body">
                  <strong className="as-domain-card-num">{L("Live", "زنده")}</strong>
                  <span className="as-domain-card-meta">
                    {L("Schema · Indexes · Offline export", "ساختار · ایندکس · خروجی آفلاین")}
                  </span>
                </div>
              </button>
            )}
          </section>

          <AdminAttentionWarnings
            summary={warningSummary}
            locale={locale}
            onOpenConflicts={() => { setQueueSubTab("conflicts"); setZone("queue"); }}
            onOpenQualityCategory={(codes) => { setQualityCodesFilter(codes); setQueueSubTab("approvals"); setZone("queue"); }}
            onOpenPeopleFilter={(f) => { setHumanFilter(f); setZone("humans"); }}
          />

          <section className="as-zone-panel" data-zone="overview">
            <div className="as-zone-header">
              <div>
                <h2>{L("Operator Session & Permission Matrix", "نشست اپراتور و ماتریس مجوزها")}</h2>
                <p>
                  {previewStaff ? previewStaff.display_name : user.display_name} ({previewStaff ? previewStaff.email : user.email}) ·{" "}
                  <strong>{previewStaff ? previewStaff.custom_role_id || previewStaff.role : user.role}</strong> ·{" "}
                  {n(activePermissions.length)}/{n(PERM_CATALOG.length)} {L("capabilities enabled", "قابلیت فعال")}
                </p>
              </div>
              <div className="as-topbar-actions">
                {can("horse.create") && (
                  <button
                    type="button"
                    className="as-btn emerald"
                    onClick={() => {
                      setZone("horses");
                      setCreatingHorse(true);
                      setSelectedHorse(null);
                      setHorseFormDirty(false);
                      setHorseMobilePane("detail");
                    }}
                  >
                    <Plus className="as-icon-sm" />
                    <span>{L("Register Horse", "ثبت اسب جدید")}</span>
                  </button>
                )}
                {can("person.create") && (
                  <button
                    type="button"
                    className="as-btn indigo"
                    onClick={() => {
                      setZone("humans");
                      startCreateHuman();
                    }}
                  >
                    <Plus className="as-icon-sm" />
                    <span>{L("Add Person", "افزودن شخص")}</span>
                  </button>
                )}
                {can("user.manage") && (
                  <button
                    type="button"
                    className="as-btn violet"
                    onClick={() => {
                      setZone("access");
                      setAccessSubTab("users");
                      setShowAddUser(true);
                    }}
                  >
                    <Plus className="as-icon-sm" />
                    <span>{L("Add Admin / Staff", "افزودن ادمین")}</span>
                  </button>
                )}
              </div>
            </div>
            <div className="as-cap-matrix">
              {PERM_CATEGORIES.map((cat) => {
                const items = PERM_CATALOG.filter((p) => p.category === cat.id);
                const enabledCount = items.filter((p) => can(p.key)).length;
                return (
                  <div key={cat.id} className="as-cap-group">
                    <div className="as-cap-group-head" style={{ color: cat.color }}>
                      <span>{isFa ? cat.fa : cat.en}</span>
                      <small>{n(enabledCount)}/{n(items.length)}</small>
                    </div>
                    <ul className="as-cap-list">
                      {items.map((item) => {
                        const allowed = can(item.key);
                        return (
                          <li key={item.key} className={allowed ? undefined : "is-locked"}>
                            <span>{isFa ? item.fa : item.en}</span>
                            {allowed ? <Check className="as-icon-sm" /> : <Lock className="as-icon-sm" />}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* ZONE 2: EMERALD — HORSES & PEDIGREE STUDIO */}
      {zone === "horses" && (
        <section className="as-zone-panel" data-zone="horses">
          <div className="as-zone-header">
            <div>
              <h2>
                <Award className="as-icon" />
                <span>{L("Horses & Pedigree Workspace", "میز کار اسب‌ها و شجره‌نامه")}</span>
              </h2>
              <p>{L("Search across the national registry, inspect sire/dam lineage, or curate canonical records.", "جست‌وجو در کل پایگاه داده اسب‌ها، مشاهده پدر و مادر و ویرایش امن رکوردها.")}</p>
            </div>
            <div className="as-topbar-actions">
              {can("horse.create") ? (
                <button
                  type="button"
                  className="as-btn emerald"
                  onClick={() => {
                    if (horseFormDirty) {
                      openConfirmDialog({
                        title: L("Start new horse registration?", "شروع ثبت اسب جدید؟"),
                        description: L("Unsaved edits on the current horse will be cleared.", "تغییرات ذخیره‌نشده روی اسب فعلی پاک می‌شوند."),
                        confirmLabel: L("Discard & create new", "لغو و ثبت جدید"),
                        tone: "amber",
                        onConfirm: () => {
                          setCreatingHorse(true);
                          setSelectedHorse(null);
                          setHorseFormDirty(false);
                          setHorseMobilePane("detail");
                        },
                      });
                      return;
                    }
                    setCreatingHorse(true);
                    setSelectedHorse(null);
                    setHorseFormDirty(false);
                    setHorseMobilePane("detail");
                  }}
                >
                  <Plus className="as-icon-sm" />
                  <span>{L("Add Horse", "افزودن اسب جدید")}</span>
                </button>
              ) : (
                <span className="as-btn"><Lock className="as-icon-sm" /> {L("Create Locked", "ثبت قفل است")}</span>
              )}
            </div>
          </div>

          <div className="as-split" data-mobile-pane={horseMobilePane}>
            <div className="as-list-col">
              <div className="as-search-row">
                <input
                  dir="auto"
                  value={horseQuery}
                  onChange={(e) => setHorseQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && directHorseJumpId) {
                      e.preventDefault();
                      void selectHorseForEdit(directHorseJumpId);
                    }
                  }}
                  placeholder={L("Search name, #ID, microchip, reg#…", "جست‌وجوی نام، #شناسه، میکروچیپ یا شماره ثبت…")}
                />
                {directHorseJumpId && (
                  <button
                    type="button"
                    className="as-btn emerald sm"
                    onClick={() => void selectHorseForEdit(directHorseJumpId)}
                    title={L("Open horse directly by ID", "باز کردن مستقیم پرونده با شناسه")}
                  >
                    #{directHorseJumpId}
                  </button>
                )}
              </div>

              {!horseQuery.trim() && (
                <div className="as-filter-row">
                  <select
                    aria-label={L("Sort horses", "مرتب‌سازی اسب‌ها")}
                    value={horseSort}
                    onChange={(e) => setHorseSort(e.target.value as typeof horseSort)}
                  >
                    <option value="completeness">{L("Sort: Completeness", "مرتب‌سازی: تکمیل‌ترین")}</option>
                    <option value="id">{L("Sort: Recently updated", "مرتب‌سازی: جدیدترین")}</option>
                    <option value="year">{L("Sort: Birth year", "مرتب‌سازی: سال تولد")}</option>
                    <option value="name">{L("Sort: Name (A–Z)", "مرتب‌سازی: نام")}</option>
                  </select>
                </div>
              )}

              <div className="as-list-scroll">
                {horseLoading && horseList.length === 0 && (
                  <div className="as-empty-state">{L("Searching registry…", "در حال جست‌وجو در پایگاه داده…")}</div>
                )}
                {!horseLoading && horseList.length === 0 && (
                  <div className="as-empty-state">{L("No horses match that query.", "اسبی با این مشخصات یافت نشد.")}</div>
                )}
                {horseList.map((h) => {
                  const pct = horseCompletenessPct(h);
                  const active = !creatingHorse && selectedHorse?.id === h.id;
                  const title = isFa ? h.name_native || h.name_latin || `#${h.id}` : h.name_latin || h.name_native || `#${h.id}`;
                  const tone = pct >= 80 ? "var(--zone-emerald)" : pct >= 50 ? "var(--zone-amber)" : "var(--zone-danger)";
                  const sexLower = (h.sex_desc || "").toLowerCase();
                  const sexShort = sexLower.includes("female") || sexLower.includes("mare") || sexLower.includes("مادیان") ? L("F", "م") : sexLower.includes("gelding") || sexLower.includes("اخته") ? L("G", "خ") : L("M", "ن");
                  return (
                    <button
                      type="button"
                      key={h.id}
                      className={`as-list-item${active ? " is-selected-emerald" : ""}`}
                      onClick={() => selectHorseForEdit(h.id)}
                    >
                      <span className="as-item-avatar emerald">{sexShort}</span>
                      <span className="as-item-main">
                        <div className="as-item-title" dir="auto">{title}</div>
                        <div className="as-item-meta">
                          <span dir="ltr">#{isFa ? String(h.id).replace(/[0-9]/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]) : h.id}</span>
                          {h.breed_desc ? <span> · {h.breed_desc}</span> : null}
                          {h.birth_year ? <span dir="ltr"> · {isFa ? String(h.birth_year).replace(/[0-9]/g, d => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]) : h.birth_year}</span> : null}
                        </div>
                        <div className="as-meter-row">
                          <span className="as-meter-track">
                            <span className="as-meter-fill" style={{ width: `${pct}%`, background: tone }} />
                          </span>
                          <small className="as-meter-pct">{isFa ? `${n(pct)}٪` : `${n(pct)}%`}</small>
                        </div>
                      </span>
                    </button>
                  );
                })}
                {!horseQuery.trim() && horseList.length > 0 && (horseTotalCount == null || horseList.length < horseTotalCount) && (
                  <button
                    type="button"
                    className="as-btn"
                    disabled={horseLoading}
                    onClick={() => void loadHorses("", horseList.length, true)}
                  >
                    {horseLoading ? L("Loading…", "در حال بارگذاری…") : L("Load 30 more horses", "بارگذاری ۳۰ اسب بیشتر")}
                  </button>
                )}
              </div>
            </div>

            <div className="as-detail-col">
              <button type="button" className="as-btn as-mobile-back" onClick={() => setHorseMobilePane("list")}>
                {isFa ? <ArrowRight className="as-icon-sm" /> : <ArrowLeft className="as-icon-sm" />}
                <span>{L("Back to Horses List", "بازگشت به فهرست اسب‌ها")}</span>
              </button>

              {creatingHorse && can("horse.create") && (
                <>
                  <h3 className="as-heading-emerald">{L("Register New Canonical Horse", "ثبت پرونده اسب جدید")}</h3>
                  <HorseCurationForm
                    platform={platform}
                    locale={locale}
                    scope={scope}
                    onDirtyChange={setHorseFormDirty}
                    onSaved={async (saved) => {
                      notify(L(`Created horse #${saved.id}.`, `اسب #${n(saved.id)} با موفقیت ثبت شد.`));
                      setCreatingHorse(false);
                      setHorseFormDirty(false);
                      setSelectedHorse(saved);
                      await loadHorses(horseQuery, 0, false);
                    }}
                  />
                </>
              )}

              {!creatingHorse && selectedHorse && (
                <>
                  <div className="as-topbar-actions" style={{ justifyContent: "space-between" }}>
                    <div className="as-item-main">
                      <h3 style={{ margin: 0 }} dir="auto">
                        {isFa ? selectedHorse.name_native || selectedHorse.name_latin : selectedHorse.name_latin} · #{n(selectedHorse.id)}
                      </h3>
                      <small style={{ color: "var(--as-muted)" }}>
                        {selectedHorse.breed_desc || "—"} · {selectedHorse.color_desc || "—"} · {selectedHorse.register_no || L("No Reg#", "بدون شماره ثبت")}
                      </small>
                    </div>
                    <div className="as-topbar-actions">
                      <button type="button" className="as-btn" onClick={() => navigate(`/horse/${selectedHorse.id}`)}>
                        <ExternalLink className="as-icon-sm" />
                        <span>{L("Public Profile", "پروفایل عمومی")}</span>
                      </button>
                      {can("horse.archive") && (
                        <button type="button" className="as-btn danger" onClick={handleArchiveHorse}>
                          {L("Archive", "بایگانی")}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="as-pedigree-strip">
                    <div className="as-pedigree-node">
                      <div className="as-item-main">
                        <small>{L("SIRE (FATHER)", "پدر (سیلمی)")}</small>
                        <div style={{ fontWeight: 700, marginTop: 2 }} dir="auto">
                          {selectedHorse.father_id ? `#${n(selectedHorse.father_id)} ${selectedHorse.father_name || ""}` : L("Unlinked", "ثبت نشده")}
                        </div>
                      </div>
                      {selectedHorse.father_id && (
                        <button type="button" className="as-btn sm" onClick={() => selectHorseForEdit(selectedHorse.father_id!)}>
                          {L("Open", "باز کردن")}
                        </button>
                      )}
                    </div>
                    <div className="as-pedigree-node">
                      <div className="as-item-main">
                        <small>{L("DAM (MOTHER)", "مادر (مادیان)")}</small>
                        <div style={{ fontWeight: 700, marginTop: 2 }} dir="auto">
                          {selectedHorse.mother_id ? `#${n(selectedHorse.mother_id)} ${selectedHorse.mother_name || ""}` : L("Unlinked", "ثبت نشده")}
                        </div>
                      </div>
                      {selectedHorse.mother_id && (
                        <button type="button" className="as-btn sm" onClick={() => selectHorseForEdit(selectedHorse.mother_id!)}>
                          {L("Open", "باز کردن")}
                        </button>
                      )}
                    </div>
                  </div>

                  <HorseCurationForm
                    platform={platform}
                    horse={selectedHorse}
                    locale={locale}
                    scope={scope}
                    canEdit={can("horse.edit")}
                    onDirtyChange={setHorseFormDirty}
                    onSaved={async (saved) => {
                      setSelectedHorse(saved);
                      setHorseFormDirty(false);
                      notify(L(`Saved & audited horse #${saved.id}.`, `تغییرات اسب #${n(saved.id)} ذخیره و ممیزی شد.`));
                      await loadHorses(horseQuery, 0, false);
                    }}
                  />
                </>
              )}

              {!creatingHorse && !selectedHorse && (
                <div className="as-empty-state">
                  {L("Select a horse from the list, search by name or #ID, or click “New Horse” to begin.", "یک اسب را از فهرست انتخاب کنید، با نام یا #شناسه جست‌وجو کنید یا «اسب جدید» را بزنید.")}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ZONE 3: INDIGO — HUMANS & DIRECTORY STUDIO */}
      {zone === "humans" && (
        <section className="as-zone-panel" data-zone="humans">
          <div className="as-zone-header">
            <div>
              <h2>
                <Users className="as-icon" />
                <span>{L("Humans & Owners Directory", "استودیو افراد، مالکان و پرورش‌دهندگان")}</span>
              </h2>
              <p>{L("Add, edit, or archive people linked to horses with instant audit logging.", "افزودن، ویرایش و بایگانی اشخاص (مالکان، تولیدکنندگان و مربیان) با ثبت ممیزی.")}</p>
            </div>
            {can("person.create") ? (
              <button type="button" className="as-btn indigo" onClick={startCreateHuman}>
                <Plus className="as-icon-sm" />
                <span>{L("Add Person", "افزودن شخص جدید")}</span>
              </button>
            ) : (
              <span className="as-btn"><Lock className="as-icon-sm" /> {L("Add Locked", "ثبت قفل است")}</span>
            )}
          </div>

          <div className="as-split" data-mobile-pane={humanMobilePane}>
            <div className="as-list-col">
              <div className="as-search-row">
                <input
                  dir="auto"
                  value={humanQuery}
                  onChange={(e) => setHumanQuery(e.target.value)}
                  placeholder={L("Search Persian or Latin person name…", "جست‌وجوی نام فارسی یا لاتین شخص…")}
                />
              </div>
              <div className="as-filter-chips" role="group" aria-label={L("Filter people by name status", "فیلتر افراد بر اساس وضعیت نام")}>
                {(
                  [
                    ["", L("All", "همه")],
                    ["needs_farsi", L("Needs Farsi", "نیازمند فارسی")],
                    ["missing_en", L("Missing EN", "بدون لاتین")],
                    ["missing_fa", L("Empty FA", "بدون فارسی")],
                    ["asbdavani", L("Asbdavani", "اسب‌دوانی")],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val || "all"}
                    type="button"
                    className={`as-chip${humanFilter === val ? " is-active" : ""}`}
                    onClick={() => setHumanFilter(val)}
                  >
                    {lbl}
                  </button>
                ))}
                <select
                  aria-label={L("Filter by role", "فیلتر بر اساس نقش")}
                  value={humanRoleFilter}
                  onChange={(e) => setHumanRoleFilter(e.target.value)}
                  className="as-chip"
                >
                  <option value="">{L("All roles", "همه نقش‌ها")}</option>
                  {CANONICAL_PERSON_ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div className="as-list-scroll">
                {humansLoading && <div className="as-empty-state">{L("Loading people…", "در حال بارگذاری افراد…")}</div>}
                {humans.map((p) => {
                  const active = !creatingHuman && selectedHuman?.id === p.id;
                  const label = isFa ? p.name_native || p.name_latin || `#${p.id}` : p.name_latin || p.name_native || `#${p.id}`;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      className={`as-list-item${active ? " is-selected-indigo" : ""}`}
                      onClick={() => selectHumanForEdit(p)}
                    >
                      <span className="as-item-avatar indigo">{label.slice(0, 1).toUpperCase()}</span>
                      <span className="as-item-main">
                        <div className="as-item-title" dir="auto">
                          {label} {p.deleted_at ? `(${L("Archived", "بایگانی")})` : ""}
                        </div>
                        <div className="as-item-meta">
                          #{n(p.id)} · {n(p.horse_count ?? 0)} {L("horses", "اسب")}
                          {p.owner_count ? ` · ${n(p.owner_count)} ${L("owned", "مالک")}` : ""}
                          {p.breeder_count ? ` · ${n(p.breeder_count)} ${L("bred", "تولید")}` : ""}
                          {p.name_native_status === "copied_latin_needs_farsi" && <span className="as-pill amber" style={{ marginInlineStart: 6 }}>{L("Needs FA", "نیازمند فارسی")}</span>}
                          {p.name_native_status === "verified_persian" && <span className="as-pill emerald" style={{ marginInlineStart: 6 }}>{L("FA OK", "فارسی تأیید")}</span>}
                          {p.data_origin === "asbdavani" && <span className="as-pill indigo" style={{ marginInlineStart: 6 }}>{L("Asbdavani", "اسب‌دوانی")}</span>}
                          {p.roles && p.roles.length > 0 && <span className="as-pill slate" style={{ marginInlineStart: 6 }}>{p.roles.slice(0, 3).join(", ")}</span>}
                        </div>
                      </span>
                    </button>
                  );
                })}
                {humansNextOffset != null && (
                  <button
                    type="button"
                    className="as-btn"
                    onClick={() => void loadHumans(humanQuery, humansNextOffset, true)}
                    disabled={humansLoading}
                  >
                    {L("Load more people…", "بارگذاری افراد بیشتر…")}
                  </button>
                )}
              </div>
            </div>

            <div className="as-detail-col">
              <button type="button" className="as-btn as-mobile-back" onClick={() => setHumanMobilePane("list")}>
                {isFa ? <ArrowRight className="as-icon-sm" /> : <ArrowLeft className="as-icon-sm" />}
                <span>{L("Back to People List", "بازگشت به فهرست افراد")}</span>
              </button>

              {creatingHuman || selectedHuman ? (
                <form onSubmit={saveHuman} className="as-grid-stack">
                  <div className="as-topbar-actions" style={{ justifyContent: "space-between" }}>
                    <h3 className="as-heading-indigo">
                      {creatingHuman
                        ? L("Register New Person", "ثبت شخص جدید در سامانه")
                        : `${L("Edit Person", "ویرایش پرونده شخص")} #${n(selectedHuman!.id)}`}
                    </h3>
                    {selectedHuman && can("person.archive") && (
                      <button
                        type="button"
                        className={`as-btn ${selectedHuman.deleted_at ? "emerald" : "danger"}`}
                        onClick={() => void toggleArchiveHuman()}
                        disabled={humanBusy}
                      >
                        {selectedHuman.deleted_at ? L("Restore", "بازگردانی") : L("Archive", "بایگانی")}
                      </button>
                    )}
                  </div>

                  <div className="as-form-grid">
                    <div className="as-field">
                      <label>{L("Persian / Native Name", "نام فارسی")}</label>
                      <input
                        dir="rtl"
                        value={humanDraftNative}
                        onChange={(e) => setHumanDraftNative(e.target.value)}
                        disabled={humanBusy || (!creatingHuman && !can("person.edit"))}
                        placeholder="مثلاً: محمدرضا شیرازی"
                      />
                      {platform.admin.transliterate && (creatingHuman || can("person.edit")) && humanDraftNative.trim() && (
                        <button
                          type="button"
                          className="as-btn sm"
                          disabled={humanAiBusy !== null}
                          onClick={async () => {
                            setHumanAiBusy("fa_to_en");
                            try {
                              const res = await platform.admin.transliterate!({ text: humanDraftNative.trim(), direction: "fa_to_en", entity_type: "person" });
                              setHumanAiSuggest({ target: "latin", text: res.suggestion ?? "", source: res.source === "ai" ? "AI" : L("Offline draft", "پیش‌نویس آفلاین"), warning: res.warning });
                            } catch (err) {
                              notify((err as Error).message, false);
                            } finally {
                              setHumanAiBusy(null);
                            }
                          }}
                        >
                          {humanAiBusy === "fa_to_en" ? L("Suggesting…", "در حال پیشنهاد…") : L("Suggest English (AI)", "پیشنهاد انگلیسی (AI)")}
                        </button>
                      )}
                    </div>
                    <div className="as-field">
                      <label>{L("Latin / English Name", "نام لاتین / انگلیسی")}</label>
                      <input
                        dir="ltr"
                        value={humanDraftLatin}
                        onChange={(e) => setHumanDraftLatin(e.target.value)}
                        disabled={humanBusy || (!creatingHuman && !can("person.edit"))}
                        placeholder="e.g. Mohammadreza Shirazi"
                      />
                      {platform.admin.transliterate && (creatingHuman || can("person.edit")) && humanDraftLatin.trim() && (
                        <button
                          type="button"
                          className="as-btn sm"
                          disabled={humanAiBusy !== null}
                          onClick={async () => {
                            setHumanAiBusy("en_to_fa");
                            try {
                              const res = await platform.admin.transliterate!({ text: humanDraftLatin.trim(), direction: "en_to_fa", entity_type: "person" });
                              setHumanAiSuggest({ target: "native", text: res.suggestion ?? "", source: res.source === "ai" ? "AI" : L("Unavailable", "در دسترس نیست"), warning: res.warning });
                            } catch (err) {
                              notify((err as Error).message, false);
                            } finally {
                              setHumanAiBusy(null);
                            }
                          }}
                        >
                          {humanAiBusy === "en_to_fa" ? L("Suggesting…", "در حال پیشنهاد…") : L("Suggest Persian (AI)", "پیشنهاد فارسی (AI)")}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="as-form-grid" style={{ marginTop: 12 }}>
                    <label className="as-field">
                      <span>{L("Entity type", "نوع موجودیت")}</span>
                      <select
                        value={humanDraftEntityType}
                        onChange={(e) => setHumanDraftEntityType(e.target.value as "person" | "farm" | "club" | "organization")}
                      >
                        {ENTITY_TYPES.map((et) => (
                          <option key={et} value={et}>{et}</option>
                        ))}
                      </select>
                    </label>
                    <div className="as-field" style={{ gridColumn: "1 / -1" }}>
                      <span>{L("Roles (multi-select)", "نقش‌ها (چندانتخابی)")}</span>
                      <div className="as-filter-chips" role="group" aria-label={L("Person roles", "نقش‌های شخص")}>
                        {CANONICAL_PERSON_ROLES.map((r) => {
                          const selected = humanDraftRoles.includes(r);
                          return (
                            <button
                              key={r}
                              type="button"
                              className={`as-chip${selected ? " is-active" : ""}`}
                              onClick={() =>
                                setHumanDraftRoles((prev) =>
                                  prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r],
                                )
                              }
                            >
                              {r}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  {humanAiSuggest && (
                    <div className="as-activity-note" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <span dir="auto">
                        {humanAiSuggest.text
                          ? <><strong>{humanAiSuggest.source}:</strong> {humanAiSuggest.text}</>
                          : (humanAiSuggest.warning || L("No suggestion available.", "پیشنهادی در دسترس نیست."))}
                      </span>
                      <div className="as-topbar-actions">
                        {humanAiSuggest.text && (
                          <button
                            type="button"
                            className="as-btn emerald sm"
                            onClick={() => {
                              if (humanAiSuggest.target === "latin") setHumanDraftLatin(humanAiSuggest.text);
                              else setHumanDraftNative(humanAiSuggest.text);
                              setHumanAiSuggest(null);
                            }}
                          >
                            {L("Apply", "اعمال")}
                          </button>
                        )}
                        <button type="button" className="as-btn sm" onClick={() => setHumanAiSuggest(null)}>
                          {L("Dismiss", "رد")}
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedHuman && (
                    <div className="as-activity-note">
                      <strong>{L("Linked Registry Activity:", "پیوندهای ثبتی این شخص:")}</strong>{" "}
                      {n(selectedHuman.horse_count ?? 0)} {L("total horses", "کل اسب‌ها")} ·{" "}
                      {n(selectedHuman.owner_count ?? 0)} {L("as Owner", "مالک")} ·{" "}
                      {n(selectedHuman.breeder_count ?? 0)} {L("as Breeder", "پرورش‌دهنده")}
                    </div>
                  )}

                  <div className="as-topbar-actions as-sticky-form-actions">
                    {(creatingHuman ? can("person.create") : can("person.edit")) ? (
                      <button type="submit" className="as-btn indigo" disabled={humanBusy}>
                        {humanBusy ? L("Saving…", "در حال ذخیره…") : creatingHuman ? L("Create Person", "ثبت شخص") : L("Save Changes", "ذخیره تغییرات")}
                      </button>
                    ) : (
                      <span className="as-btn"><Lock className="as-icon-sm" /> {L("Read-Only Permission", "دسترسی فقط‌خواندنی")}</span>
                    )}
                  </div>
                </form>
              ) : (
                <div className="as-empty-state">
                  {L("Select a person from the list or click “Add Person”.", "یک شخص را از فهرست انتخاب کنید یا «افزودن شخص جدید» را بزنید.")}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ZONE 4: AMBER — REVIEW QUEUE & QUALITY WATCHLIST */}
      {zone === "queue" && (
        <section className="as-zone-panel" data-zone="queue">
          <div className="as-zone-header">
            <div>
              <h2>
                <CheckSquare className="as-icon" />
                <span>{L("Review Queue & Completeness Watchlist", "صف بررسی درخواست‌ها و سلامت داده")}</span>
              </h2>
              <p>
                {n(pendingQueueTotal)} {L("pending approvals ·", "درخواست در انتظار ·")}{" "}
                {n(qualityCounts ? qualityCounts.open + qualityCounts.assigned : issues.length)} {L("quality issues", "مورد کیفی")}
              </p>
            </div>
            <button type="button" className="as-btn amber" onClick={() => void loadQueue()}>
              <RefreshCw className="as-icon-sm" />
              <span>{L("Reload Queue", "تازه‌سازی صف")}</span>
            </button>
          </div>

          <div className="as-zone-body">
            <div className="as-filter-chips" style={{ marginBottom: 12 }}>
              <button type="button" className={`as-chip${queueSubTab === "approvals" ? " is-active" : ""}`} onClick={() => setQueueSubTab("approvals")}>
                {L("Approvals & Data Quality", "درخواست‌ها و سلامت داده")}
              </button>
              <button type="button" className={`as-chip${queueSubTab === "conflicts" ? " is-active" : ""}`} onClick={() => setQueueSubTab("conflicts")}>
                {L(
                  `Microchip & ID Conflicts${warningSummary?.identifier_conflicts ? ` (${n(warningSummary.identifier_conflicts.unresolved_total)})` : ""}`,
                  `تعارض‌های میکروچیپ و شناسه${warningSummary?.identifier_conflicts ? ` (${n(warningSummary.identifier_conflicts.unresolved_total)})` : ""}`,
                )}
              </button>
            </div>
            {queueSubTab === "conflicts" ? (
              <IdentifierConflictsPanel
                platform={platform}
                locale={locale}
                onInspectHorse={(id) => { setZone("horses"); void selectHorseForEdit(id); }}
                onNotify={notify}
              />
            ) : (
            <>
            <div className="as-form-grid">
              {/* Ownership Claims */}
              <div className="as-perm-group">
                <div className="as-perm-group-head as-heading-amber">
                  <span>{L("Ownership Claims", "ادعاهای مالکیت")}</span>
                  <span>{n(claims.length)}</span>
                </div>
                {!can("claim.review") ? (
                  <div className="as-empty-state"><Lock className="as-icon-sm" /> {L("Requires claim.review permission.", "نیازمند مجوز بررسی ادعا.")}</div>
                ) : failedPanels.includes("claims") ? (
                  queueRetry
                ) : claims.length === 0 ? (
                  <div className="as-empty-state">
                    {queueLoaded ? L("No ownership claims in queue.", "ادعایی در صف نیست.") : L("Loading…", "در حال بارگذاری…")}
                  </div>
                ) : (
                  claims.map((c) => {
                    const evidencePairs = renderKVEntries(c.evidence, L);
                    return (
                      <div key={c.id} className="as-perm-row">
                        <div className="as-perm-info">
                          <strong dir="auto">{isFa ? c.name_native || c.name_latin || `#${c.horse_id}` : c.name_latin || `#${c.horse_id}`}</strong>
                          <div className="as-meta-row">
                            <span className={`as-pill ${statusPillTone(c.status)}`}>{workflowStatusLabel(c.status, locale)}</span>
                            <span>{c.claimant || "—"}</span>
                            <span dir="ltr"><bdi>#{c.horse_id}</bdi></span>
                          </div>
                          <details className="as-review-details">
                            <summary>{L("Review evidence & applicant statement", "بررسی مدارک و اظهار متقاضی")}</summary>
                            <p className="as-card-note">
                              {L("Applicant statement (requires independent verification against registry records).", "اظهار متقاضی؛ نیازمند تطبیق با اسناد رسمی سامانه است.")}
                            </p>
                            <dl className="as-review-kv">
                              {c.person_id != null && (
                                <div>
                                  <dt>{L("Linked person ID", "شناسه شخص مرتبط")}</dt>
                                  <dd>#{c.person_id}</dd>
                                </div>
                              )}
                              {evidencePairs.map(([k, v]) => (
                                <div key={k}>
                                  <dt>{k}</dt>
                                  <dd dir="auto">{v}</dd>
                                </div>
                              ))}
                            </dl>
                            {c.review_note && <p dir="auto" className="as-card-note"><strong>{L("Review note:", "یادداشت بررسی:")}</strong> {c.review_note}</p>}
                          </details>
                        </div>
                        <div className="as-topbar-actions">
                          {c.horse_id && can("horse.read") && (
                            <button type="button" className="as-btn sm" onClick={() => { setZone("horses"); void selectHorseForEdit(c.horse_id); }}>
                              {L("Inspect horse", "بررسی اسب")}
                            </button>
                          )}
                          {c.status === "pending" && (
                            <>
                              <button type="button" className="as-btn emerald sm" disabled={reviewBusy || !!previewStaff} onClick={() => handleReviewClaim(c, "approved")}>
                                {L("Approve", "تأیید")}
                              </button>
                              <button type="button" className="as-btn danger sm" disabled={reviewBusy || !!previewStaff} onClick={() => handleReviewClaim(c, "rejected")}>
                                {L("Reject", "رد")}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Change Proposals */}
              <div className="as-perm-group">
                <div className="as-perm-group-head as-heading-amber">
                  <span>{L("Change Proposals", "پیشنهادهای اصلاح رکورد")}</span>
                  <span>{n(changeRequests.length)}</span>
                </div>
                {!can("change.review") ? (
                  <div className="as-empty-state"><Lock className="as-icon-sm" /> {L("Requires change.review permission.", "نیازمند مجوز بررسی تغییرات.")}</div>
                ) : failedPanels.includes("changes") ? (
                  queueRetry
                ) : changeRequests.length === 0 ? (
                  <div className="as-empty-state">
                    {queueLoaded ? L("No pending change proposals.", "پیشنهادی در صف نیست.") : L("Loading…", "در حال بارگذاری…")}
                  </div>
                ) : (
                  changeRequests.map((req) => {
                    const submissionPairs = renderKVEntries(req.submission, L);
                    const parentPairs = renderKVEntries(req.parent_correction, L);
                    const evidencePairs = renderKVEntries(req.evidence, L);
                    return (
                      <div key={req.id} className="as-perm-row">
                        <div className="as-perm-info">
                          <strong dir="auto">{req.summary || req.request_type}</strong>
                          <div className="as-meta-row">
                            <span className={`as-pill ${statusPillTone(req.status)}`}>{workflowStatusLabel(req.status, locale)}</span>
                            <span className="as-pill slate">{req.request_type}</span>
                            <span>{req.submitted_by || "—"}</span>
                            <span>{req.horse_id ? `#${n(req.horse_id)}` : L("New request", "درخواست جدید")}</span>
                          </div>
                          {req.request_type === "ownership" && (
                            <p className="as-card-note">
                              {L("Review only — no automatic ownership transfer or access grant.", "فقط بررسی؛ بدون انتقال مالکیت یا مجوز دسترسی خودکار.")}
                            </p>
                          )}
                          {req.evidence?.kind === "competition_result_dispute" && (
                            <p className="as-card-note">
                              {L("Result dispute — review does not edit the published placing directly.", "اعتراض به نتیجه؛ بررسی، نتیجه منتشرشده را مستقیماً تغییر نمی‌دهد.")}
                            </p>
                          )}
                          <details className="as-review-details" data-change-evidence>
                            <summary>{L("Structured proposal inspector", "بازرسی ساختاریافته پیشنهاد")}</summary>
                            <dl className="as-review-kv">
                              <div>
                                <dt>{L("Proposal ID", "شناسه درخواست")}</dt>
                                <dd dir="ltr"><bdi>{req.id}</bdi></dd>
                              </div>
                              <div>
                                <dt>{L("Request type", "نوع درخواست")}</dt>
                                <dd>{req.request_type}</dd>
                              </div>
                              {submissionPairs.map(([k, v]) => (
                                <div key={`sub-${k}`}>
                                  <dt>{k}</dt>
                                  <dd dir="auto">{v}</dd>
                                </div>
                              ))}
                              {parentPairs.map(([k, v]) => (
                                <div key={`par-${k}`}>
                                  <dt>{k}</dt>
                                  <dd dir="auto">{v}</dd>
                                </div>
                              ))}
                              {evidencePairs.map(([k, v]) => (
                                <div key={`ev-${k}`}>
                                  <dt>{k}</dt>
                                  <dd dir="auto">{v}</dd>
                                </div>
                              ))}
                              {req.items && req.items.length > 0 && req.items.map((item, idx) => (
                                <div key={`item-${idx}`}>
                                  <dt>{item.field_name}</dt>
                                  <dd dir="auto">{item.old_value ? `${String(item.old_value)} → ` : ""}{String(item.proposed_value ?? "—")}</dd>
                                </div>
                              ))}
                            </dl>
                            <details className="as-raw-json">
                              <summary>{L("Technical payload", "داده خام فنی")}</summary>
                              <pre dir="ltr">{JSON.stringify({ type: req.request_type, revision: req.content_revision, evidence: req.evidence, submission: req.submission, parents: req.parent_correction, items: req.items }, null, 2)}</pre>
                            </details>
                          </details>
                          {req.review_note && <p dir="auto" className="as-card-note"><strong>{L("Review note:", "یادداشت:")}</strong> {req.review_note}</p>}
                        </div>
                        <div className="as-topbar-actions">
                          {req.horse_id && can("horse.read") && (
                            <button type="button" className="as-btn sm" onClick={() => { setZone("horses"); void selectHorseForEdit(req.horse_id!); }}>
                              {L("Inspect horse", "بررسی اسب")}
                            </button>
                          )}
                          {req.status === "pending" && req.submitted_by_user_id === user.id && (req.request_type === "ownership" || req.evidence?.kind === "competition_result_dispute") ? (
                            <small>{L("Another reviewer is required.", "بررسی‌کننده دیگری لازم است.")}</small>
                          ) : req.status === "pending" && (
                            <>
                              <button type="button" className="as-btn emerald sm" onClick={() => handleReviewChange(req, "approved")}>
                                {L("Approve", "تأیید")}
                              </button>
                              <button type="button" className="as-btn amber sm" onClick={() => handleReviewChange(req, "needs_changes")}>
                                {L("Revise", "اصلاح")}
                              </button>
                              <button type="button" className="as-btn danger sm" onClick={() => handleReviewChange(req, "rejected")}>
                                {L("Reject", "رد")}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Quality Issues List */}
            {can("quality.read") && (
              <div className="as-perm-group">
                <div className="as-perm-group-head as-heading-amber">
                  <span>{L("Data Quality Alerts", "هشدارهای کیفیت و تکمیل اطلاعات")}</span>
                  <div className="as-topbar-actions">
                    <select
                      className="as-select sm"
                      aria-label={L("Filter issue category", "فیلتر دسته هشدار")}
                      value={qualityCodesFilter}
                      onChange={(e) => setQualityCodesFilter(e.target.value)}
                    >
                      <option value="">{L("All categories", "همه دسته‌ها")}</option>
                      <option value="SEX_ROLE_SIRE_FEMALE,SEX_ROLE_DAM_MALE,PARENT_BOTH_SIDES,PARENT_YEAR_CONFLICT">{L("Pedigree & sex", "شجره و جنسیت")}</option>
                      <option value="BIRTH_DATE_YEAR_MISMATCH,BIRTH_YEAR_OUTLIER">{L("Dates & years", "تاریخ و سال تولد")}</option>
                      <option value="DUPLICATE_CANDIDATE_FA_YEAR,DUPLICATE_CANDIDATE_EN_YEAR,REGISTER_NO_DUPLICATE">{L("Duplicates", "تکراری‌های احتمالی")}</option>
                      <option value="MISSING_NAME_LATIN,MISSING_NAME_NATIVE">{L("Missing names", "نام‌های ناقص")}</option>
                      <option value="STAFF_REVIEW_FLAG,PEDIGREE_CHECK_NEEDED,OWNERSHIP_CHECK_NEEDED,NAME_VERIFICATION_NEEDED,MICROCHIP_CHECK_NEEDED">{L("Staff flags", "پرچم‌های کارشناس")}</option>
                    </select>
                    <select
                      className="as-select sm"
                      aria-label={L("Filter quality alerts", "فیلتر هشدارهای کیفیت")}
                      value={qualityStatus}
                      onChange={(e) => setQualityStatus(e.target.value as typeof qualityStatus)}
                    >
                      <option value="open">{L("Open", "باز")}</option>
                      <option value="assigned">{L("Assigned", "واگذارشده")}</option>
                      <option value="resolved">{L("Resolved", "حل‌شده")}</option>
                      <option value="all">{L("All", "همه")}</option>
                    </select>
                    <button type="button" className="as-btn sm" onClick={handleBulkResolveQuality}>
                      {L("Bulk-Resolve Info", "حل گروهی کم‌ریسک")}
                    </button>
                  </div>
                </div>
                {failedPanels.includes("quality") ? (
                  queueRetry
                ) : !queueLoaded ? (
                  <p role="status" className="as-empty-state">{L("Loading…", "در حال بارگذاری…")}</p>
                ) : issues.length === 0 ? (
                  <div className="as-empty-state">{L("No quality alerts for this filter.", "مورد کیفیتی برای این فیلتر وجود ندارد.")}</div>
                ) : (
                  issues.map((issue) => (
                    <div key={issue.id} className="as-perm-row">
                      <div className="as-perm-info">
                        <div className="as-meta-row">
                          <span className={`as-pill ${severityPillTone(issue.severity)}`}>{issue.severity.toUpperCase()}</span>
                          <span className="as-pill slate">{qualityCodeLabel(issue.issue_code, locale)}</span>
                          <strong>{issue.horse_name_latin || issue.horse_name_native || issue.name_latin || `#${issue.horse_id ?? 0}`}</strong>
                        </div>
                        <small>{issue.message}</small>
                      </div>
                      <div className="as-topbar-actions">
                        {issue.horse_id && (
                          <button type="button" className="as-btn sm" onClick={() => { setZone("horses"); void selectHorseForEdit(issue.horse_id!); }}>
                            {L("Curate", "ویرایش اسب")}
                          </button>
                        )}
                        {issue.status !== "resolved" && (
                          <button type="button" className="as-btn emerald sm" onClick={() => handleResolveQuality(issue)}>
                            {L("Resolve", "حل شد")}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
            </>
            )}
          </div>
        </section>
      )}

      {/* ZONE 5: VIOLET — MULTI-ADMIN, CUSTOM ROLES & PER-USER OVERRIDES */}
      {zone === "access" && (
        <section className="as-zone-panel" data-zone="access">
          <div className="as-zone-header">
            <div>
              <h2>
                <KeyRound className="as-icon" />
                <span>{L("Multi-Admin Team, Custom Roles & Granular Matrix", "مدیریت ادمین‌ها، نقش‌های سفارشی و دسترسی دقیق")}</span>
              </h2>
              <p>{L("Create staff accounts, tailor custom role templates, apply per-user overrides, or preview roles live.", "ایجاد حساب همکار، ساخت نقش‌های سفارشی، تنظیم استثناهای فردی و پیش‌نمایش نقش.")}</p>
            </div>
            <div className="as-topbar-actions">
              <button
                type="button"
                className={`as-btn${accessSubTab === "users" ? " violet" : ""}`}
                onClick={() => { setAccessSubTab("users"); setAccessMobilePane("list"); }}
              >
                {L("Staff & Overrides", "همکاران و استثناها")} ({n(staffUsers.length)})
              </button>
              <button
                type="button"
                className={`as-btn${accessSubTab === "roles" ? " violet" : ""}`}
                onClick={() => { setAccessSubTab("roles"); setAccessMobilePane("list"); }}
              >
                {L("Custom Roles Builder", "ساخت و ویرایش نقش‌ها")} ({n(roles.length)})
              </button>
            </div>
          </div>

          {!can("user.read") ? (
            <div className="as-empty-state"><Lock className="as-icon-sm" /> {L("You do not have permission to view staff & roles.", "شما مجوز مشاهده تنظیمات ادمین‌ها را ندارید.")}</div>
          ) : accessSubTab === "users" ? (
            <div className="as-split" data-mobile-pane={accessMobilePane}>
              <div className="as-list-col">
                {can("user.manage") && (
                  <button type="button" className="as-btn violet" onClick={() => setShowAddUser((v) => !v)}>
                    {showAddUser ? L("Cancel", "بستن") : `+ ${L("New Staff / Admin", "ایجاد همکار / ادمین جدید")}`}
                  </button>
                )}

                {showAddUser && can("user.manage") && (
                  <form onSubmit={createStaffAccount} className="as-subsection" data-tint="violet">
                    <div className="as-field">
                      <input required placeholder={L("Full Name (e.g. Sara Karimi)", "نام و نام خانوادگی")} value={newUser.display_name} onChange={(e) => setNewUser({ ...newUser, display_name: e.target.value })} />
                    </div>
                    <div className="as-field">
                      <input required type="email" dir="ltr" placeholder="staff@asb-ir.app" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} />
                    </div>
                    <div className="as-field">
                      <input required type="password" dir="ltr" minLength={12} placeholder={L("Password (min 12 chars)", "رمز عبور (حداقل ۱۲ کاراکتر)")} value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
                    </div>
                    <div className="as-field">
                      <select value={newUser.custom_role_id} onChange={(e) => setNewUser({ ...newUser, custom_role_id: e.target.value })}>
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>{isFa ? r.name_fa : r.name_en}</option>
                        ))}
                      </select>
                    </div>
                    <button type="submit" className="as-btn violet" disabled={rbacBusy}>
                      {L("Create Account", "ایجاد حساب همکار")}
                    </button>
                  </form>
                )}

                <div className="as-list-scroll">
                  {staffUsers.map((u) => {
                    const active = selectedStaff?.id === u.id;
                    return (
                      <button
                        type="button"
                        key={u.id}
                        className={`as-list-item${active ? " is-selected-violet" : ""}`}
                        onClick={() => { setSelectedStaffId(u.id); setAccessMobilePane("detail"); }}
                      >
                        <span className="as-item-avatar violet">{u.display_name.slice(0, 1).toUpperCase()}</span>
                        <span className="as-item-main">
                          <div className="as-item-title">{u.display_name} {!u.is_active && `(${L("Disabled", "غیرفعال")})`}</div>
                          <div className="as-item-meta">
                            {u.email} · {u.custom_role_id || u.role} · {n(u.effective_permissions.length)} {L("perms", "مجوز")}
                          </div>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="as-detail-col">
                <button type="button" className="as-btn as-mobile-back" onClick={() => setAccessMobilePane("list")}>
                  {isFa ? <ArrowRight className="as-icon-sm" /> : <ArrowLeft className="as-icon-sm" />}
                  <span>{L("Back to Staff List", "بازگشت به فهرست همکاران")}</span>
                </button>
                {selectedStaff && (
                  <>
                    <div className="as-topbar-actions" style={{ justifyContent: "space-between" }}>
                      <div>
                        <h3 className="as-heading-violet">{selectedStaff.display_name}</h3>
                        <small style={{ color: "var(--as-muted)" }}>
                          {selectedStaff.email} · {L("Effective:", "دسترسی مؤثر:")} <strong>{n(selectedStaff.effective_permissions.length)}/{n(PERM_CATALOG.length)}</strong>
                        </small>
                      </div>
                      <div className="as-topbar-actions">
                        {isRealSuperAdmin && selectedStaff.id !== user.id && (
                          <button type="button" className="as-btn violet" onClick={() => setPreviewUserId(selectedStaff.id)}>
                            <Eye className="as-icon-sm" />
                            <span>{L("Preview as User", "پیش‌نمایش محیط کاربر")}</span>
                          </button>
                        )}
                        {can("user.manage") && selectedStaff.id !== user.id && (
                          <button
                            type="button"
                            className={`as-btn ${selectedStaff.is_active ? "danger" : "emerald"}`}
                            disabled={rbacBusy}
                            onClick={async () => {
                              if (!platform.admin.rbac) return;
                              const res = await platform.admin.rbac.updateUser(selectedStaff.id, { is_active: !selectedStaff.is_active });
                              setStaffUsers(res.users);
                              notify(selectedStaff.is_active ? L("User deactivated.", "کاربر غیرفعال شد.") : L("User reactivated.", "کاربر فعال شد."));
                            }}
                          >
                            {selectedStaff.is_active ? L("Deactivate", "غیرفعال‌سازی") : L("Activate", "فعال‌سازی")}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="as-form-grid">
                      <div className="as-field">
                        <label>{L("Assigned Role Template", "نقش اصلی همکار")}</label>
                        <select
                          disabled={!can("user.manage") || rbacBusy}
                          value={selectedStaff.custom_role_id || ""}
                          onChange={(e) => void assignUserRole(selectedStaff, e.target.value)}
                        >
                          <option value="">{L(`Base role (${selectedStaff.role})`, `نقش پایه (${selectedStaff.role})`)}</option>
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>{isFa ? r.name_fa : r.name_en}</option>
                          ))}
                        </select>
                      </div>
                      {can("user.manage") && (
                        <div className="as-field">
                          <label>{L("Set / Reset Password (min 12 chars)", "تنظیم رمز عبور جدید (حداقل ۱۲ کاراکتر)")}</label>
                          <div style={{ display: "flex", gap: 6 }}>
                            <input
                              type="password"
                              dir="ltr"
                              value={resetPasswordVal}
                              onChange={(e) => setResetPasswordVal(e.target.value)}
                              placeholder="••••••••••••"
                              style={{ flex: 1 }}
                            />
                            <button type="button" className="as-btn violet" disabled={rbacBusy || resetPasswordVal.length < 12} onClick={() => void resetStaffPassword(selectedStaff)}>
                              {L("Save", "تغییر")}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <h4 style={{ margin: "6px 0 8px", fontSize: 13 }}>
                        {L("Per-User Granular Overrides (Role Inherit / +Allow / −Deny)", "استثناهای دسترسی فردی (ارث از نقش / +مجاز / −ممنوع)")}
                      </h4>
                      {PERM_CATEGORIES.map((cat) => (
                        <div key={cat.id} className="as-perm-group">
                          <div className="as-perm-group-head" style={{ color: cat.color }}>
                            <span>{isFa ? cat.fa : cat.en}</span>
                          </div>
                          {PERM_CATALOG.filter((p) => p.category === cat.id).map((perm) => {
                            const isAllow = selectedStaff.allow_permissions.includes(perm.key);
                            const isDeny = selectedStaff.deny_permissions.includes(perm.key);
                            const isEffective = selectedStaff.effective_permissions.includes(perm.key);
                            const mode: "inherit" | "allow" | "deny" = isDeny ? "deny" : isAllow ? "allow" : "inherit";
                            return (
                              <div key={perm.key} className="as-perm-row">
                                <div className="as-perm-info">
                                  <strong>{isEffective ? "✓ " : "— "}{isFa ? perm.fa : perm.en}</strong>
                                  <small>{isFa ? perm.descFa : perm.descEn} ({perm.key})</small>
                                </div>
                                <div className="as-tri-toggle" role="group" aria-label={perm.key}>
                                  <button type="button" className={mode === "inherit" ? "is-inherit" : ""} disabled={!can("user.manage") || rbacBusy} onClick={() => void setUserPermOverride(selectedStaff, perm.key, "inherit")}>
                                    {L("Role", "نقش")}
                                  </button>
                                  <button type="button" className={mode === "allow" ? "is-allow" : ""} disabled={!can("user.manage") || rbacBusy} onClick={() => void setUserPermOverride(selectedStaff, perm.key, "allow")}>
                                    +{L("Allow", "مجاز")}
                                  </button>
                                  <button type="button" className={mode === "deny" ? "is-deny" : ""} disabled={!can("user.manage") || rbacBusy} onClick={() => void setUserPermOverride(selectedStaff, perm.key, "deny")}>
                                    −{L("Deny", "منع")}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="as-split" data-mobile-pane={accessMobilePane}>
              <div className="as-list-col">
                {can("role.manage") && (
                  <button type="button" className="as-btn violet" onClick={() => setShowAddRole((v) => !v)}>
                    {showAddRole ? L("Cancel", "بستن") : `+ ${L("Create Custom Role", "ساخت نقش سفارشی جدید")}`}
                  </button>
                )}
                {showAddRole && can("role.manage") && (
                  <form onSubmit={createCustomRole} className="as-subsection" data-tint="violet">
                    <div className="as-field">
                      <input required placeholder={L("Persian Role Name (e.g. ثبت‌کننده اسب عرب)", "نام فارسی نقش")} value={newRole.name_fa} onChange={(e) => setNewRole({ ...newRole, name_fa: e.target.value })} />
                    </div>
                    <div className="as-field">
                      <input required placeholder={L("English Role Name (e.g. Arabian Clerk)", "نام انگلیسی نقش")} value={newRole.name_en} onChange={(e) => setNewRole({ ...newRole, name_en: e.target.value })} />
                    </div>
                    <div className="as-field">
                      <select value={newRole.base_role} onChange={(e) => setNewRole({ ...newRole, base_role: e.target.value as AdminRbacRole["base_role"] })}>
                        <option value="editor">{L("Base: Editor", "پایه: ویراستار")}</option>
                        <option value="admin">{L("Base: Admin", "پایه: مدیر")}</option>
                        <option value="owner">{L("Base: Owner", "پایه: مالک")}</option>
                      </select>
                    </div>
                    <button type="submit" className="as-btn violet" disabled={rbacBusy}>
                      {L("Save Role Template", "ذخیره نقش")}
                    </button>
                  </form>
                )}
                <div className="as-list-scroll">
                  {roles.map((r) => (
                    <button
                      type="button"
                      key={r.id}
                      className={`as-list-item${selectedRole?.id === r.id ? " is-selected-violet" : ""}`}
                      onClick={() => { setSelectedRoleId(r.id); setAccessMobilePane("detail"); }}
                    >
                      <span className="as-item-avatar violet"><Shield className="as-icon-sm" /></span>
                      <span className="as-item-main">
                        <div className="as-item-title">{isFa ? r.name_fa : r.name_en}</div>
                        <div className="as-item-meta">
                          {r.id} · {n(r.permissions.length)} {L("permissions", "مجوز")} {r.is_system ? `· ${L("Built-in", "سیستمی")}` : ""}
                        </div>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="as-detail-col">
                <button type="button" className="as-btn as-mobile-back" onClick={() => setAccessMobilePane("list")}>
                  {isFa ? <ArrowRight className="as-icon-sm" /> : <ArrowLeft className="as-icon-sm" />}
                  <span>{L("Back to Roles", "بازگشت به فهرست نقش‌ها")}</span>
                </button>
                {selectedRole && (
                  <>
                    <div className="as-topbar-actions" style={{ justifyContent: "space-between" }}>
                      <div>
                        <h3 className="as-heading-violet">{isFa ? selectedRole.name_fa : selectedRole.name_en}</h3>
                        <small style={{ color: "var(--as-muted)" }}>{isFa ? selectedRole.description_fa : selectedRole.description_en}</small>
                      </div>
                      {can("role.manage") && !selectedRole.is_system && (
                        <button type="button" className="as-btn danger" disabled={rbacBusy} onClick={() => deleteCustomRole(selectedRole)}>
                          {L("Delete Role", "حذف نقش")}
                        </button>
                      )}
                    </div>
                    {PERM_CATEGORIES.map((cat) => (
                      <div key={cat.id} className="as-perm-group">
                        <div className="as-perm-group-head" style={{ color: cat.color }}>
                          <span>{isFa ? cat.fa : cat.en}</span>
                        </div>
                        {PERM_CATALOG.filter((p) => p.category === cat.id).map((perm) => {
                          const checked = selectedRole.permissions.includes(perm.key);
                          return (
                            <label key={perm.key} className="as-perm-row" style={{ cursor: can("role.manage") && selectedRole.id !== "super_admin" ? "pointer" : "default" }}>
                              <div className="as-perm-info">
                                <strong>{isFa ? perm.fa : perm.en}</strong>
                                <small>{isFa ? perm.descFa : perm.descEn}</small>
                              </div>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={!can("role.manage") || selectedRole.id === "super_admin" || rbacBusy}
                                onChange={() => void toggleRolePermission(selectedRole, perm.key)}
                                style={{ width: 20, height: 20, accentColor: "var(--zone-violet)" }}
                              />
                            </label>
                          );
                        })}
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ZONE 5B: NEWS, ARTICLES & READER COMMENTS MODERATION */}
      {zone === "content" && (
        <section className="as-zone-panel" data-zone="content">
          <div className="as-zone-header">
            <div>
              <h2>
                <Newspaper className="as-icon" />
                <span>{L("News, Articles & Reader Comments Studio", "استودیو اخبار، مقالات و مدیریت دیدگاه‌ها")}</span>
              </h2>
              <p>{L("Publish or archive newsroom reports and approve, hide, or delete community comments.", "انتشار یا بایگانی اخبار و مقالات خبرخانه و تأیید، مخفی‌سازی یا حذف دیدگاه خوانندگان.")}</p>
            </div>
            <div className="as-topbar-actions">
              <button type="button" className="as-btn rose" onClick={() => navigate("/newsroom/studio")}>
                {L("Open Editorial Composer", "باز کردن ویرایشگر خبرخانه")}
              </button>
              <button type="button" className="as-btn" onClick={() => void loadContentModeration()} disabled={contentLoading}>
                {contentLoading ? "…" : L("Refresh", "تازه‌سازی")}
              </button>
            </div>
          </div>

          <div className="as-zone-body">
            <div className="as-topbar-actions">
              <button type="button" className={`as-btn${contentSubTab === "comments" ? " rose" : ""}`} onClick={() => setContentSubTab("comments")}>
                {L("Reader Comments Queue", "صف مدیریت دیدگاه‌ها")} ({n(contentComments.length)})
              </button>
              <button type="button" className={`as-btn${contentSubTab === "posts" ? " rose" : ""}`} onClick={() => setContentSubTab("posts")}>
                {L("Newsroom Articles & Reports", "فهرست اخبار و مقالات")} ({n(contentPosts.length)})
              </button>
              {contentSubTab === "comments" && (
                <select className="as-select" aria-label={L("Comment moderation status", "فیلتر وضعیت دیدگاه‌ها")} value={commentFilter} onChange={(e) => setCommentFilter(e.target.value as ContentCommentStatus | "all")}>
                  <option value="pending">{L("Pending Review", "در انتظار تأیید")}</option>
                  <option value="published">{L("Approved / Published", "منتشرشده")}</option>
                  <option value="hidden">{L("Hidden", "مخفی")}</option>
                  <option value="all">{L("All Comments", "همه دیدگاه‌ها")}</option>
                </select>
              )}
            </div>

            {contentSubTab === "comments" ? (
              <div className="as-subsection" data-tint="rose">
                <strong>{L("Reader Comments Moderation", "بررسی و تأیید دیدگاه‌های خوانندگان")}</strong>
                {contentLoading ? (
                  <div className="as-empty-state">{L("Loading comments…", "در حال بارگذاری دیدگاه‌ها…")}</div>
                ) : contentComments.length === 0 ? (
                  <div className="as-empty-state">{L("No comments in this filter.", "دیدگاهی در این بخش وجود ندارد.")}</div>
                ) : (
                  <div className="as-grid-stack">
                    {contentComments.map((c) => (
                      <article key={c.id} className="as-perm-row">
                        <div className="as-item-col">
                          <div className="as-meta-row">
                            <strong style={{ color: "var(--as-ink)" }}>{c.author_name || L("Member", "کاربر")}</strong>
                            <span className={`as-pill ${statusPillTone(c.status)}`}>{c.status}</span>
                            <span>{c.created_at.slice(0, 10)}</span>
                          </div>
                          <p dir="auto" className="as-comment-body">{c.body}</p>
                        </div>
                        <div className="as-topbar-actions">
                          {c.status !== "published" && (
                            <button type="button" className="as-btn emerald sm" disabled={contentBusyId === c.id} onClick={() => void handleModerateComment(c.id, "approve")}>{L("Approve", "تأیید")}</button>
                          )}
                          {c.status !== "hidden" && (
                            <button type="button" className="as-btn sm" disabled={contentBusyId === c.id} onClick={() => void handleModerateComment(c.id, "hide")}>{L("Hide", "مخفی")}</button>
                          )}
                          <button type="button" className="as-btn danger sm" disabled={contentBusyId === c.id} onClick={() => void handleModerateComment(c.id, "delete")}>{L("Delete", "حذف")}</button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="as-subsection" data-tint="rose">
                <strong>{L("Latest Newsroom Articles & News", "آخرین اخبار و مقالات خبرخانه")}</strong>
                {contentLoading ? (
                  <div className="as-empty-state">{L("Loading posts…", "در حال بارگذاری مقالات…")}</div>
                ) : (
                  <div className="as-scroll-panel">
                    {contentPosts.map((post) => (
                      <article key={post.id} className="as-perm-row">
                        <div className="as-item-col">
                          <strong dir="auto">{isFa ? (post.title_fa || post.title_en) : (post.title_en || post.title_fa)}</strong>
                          <div className="as-meta-row">
                            <span className="as-pill indigo">{post.kind}</span>
                            <span className={`as-pill ${statusPillTone(post.status)}`}>{post.status}</span>
                            <span>{(post.published_at || post.created_at || "").slice(0, 10)}</span>
                            <span>{post.cover_image_url ? L("Has cover", "دارای تصویر") : L("No cover", "بدون تصویر")}</span>
                          </div>
                        </div>
                        <div className="as-topbar-actions">
                          <button type="button" className="as-btn sm" onClick={() => navigate(`/newsroom/${post.slug}`)}>{L("Read", "مشاهده")}</button>
                          <button type="button" className={`as-btn sm${post.status === "published" ? "" : " emerald"}`} disabled={contentBusyId === post.id} onClick={() => void handleTogglePostStatus(post)}>{post.status === "published" ? L("Archive", "بایگانی") : L("Publish", "انتشار")}</button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ZONE 6: AUDIT TIMELINE & ADVANCED TOOLS */}
      {zone === "tools" && (
        <div className="as-grid-stack">
          <section className="as-zone-panel" data-zone="tools">
            <div className="as-zone-header">
              <div>
                <h2>
                  <Wrench className="as-icon" />
                  <span>{L("Registry Health & Synchronization Status", "وضعیت سلامت و همگام‌سازی پایگاه داده")}</span>
                </h2>
                <p>{L("Live canonical authority and multi-frontend synchronization overview.", "مرجع فعال پایگاه داده و وضعیت همگام‌سازی تمام رابط‌ها.")}</p>
              </div>
            </div>
            <div className="as-telemetry-grid">
              <div className="as-subsection as-stat-tile" data-tint="teal"><small>{L("Active Authority", "مرجع فعال")}</small><strong>{dbHealth?.active || "turso"} ({dbHealth?.mode || "primary"})</strong></div>
              <div className="as-subsection as-stat-tile" data-tint="emerald"><small>{L("Active Horses", "اسب‌های فعال")}</small><strong>{dbHealth?.horses != null ? n(dbHealth.horses) : "…"}</strong></div>
              <div className="as-subsection as-stat-tile" data-tint="rose"><small>{L("Published News & Articles", "اخبار و مقالات")}</small><strong>{contentPostsTotal > 0 ? n(contentPostsTotal) : "…"}</strong></div>
            </div>
          </section>

          {can("audit.read") && (
            <section className="as-zone-panel" data-zone="tools">
              <div className="as-zone-header">
                <div>
                  <h2>{L("Chronological Audit Timeline", "تاریخچه دقیق تغییرات (ممیزی)")}</h2>
                  <p>{L("Every horse, human, role, and permission mutation is permanently logged.", "تمام تغییرات اسب‌ها، اشخاص، نقش‌ها و دسترسی‌ها به‌صورت دائمی ثبت می‌شوند.")}</p>
                </div>
                <button type="button" className="as-btn sm" onClick={() => platform.admin.audit().then((r) => setAudits(r.events))}>
                  <RefreshCw className="as-icon-sm" />
                  <span>{L("Refresh Log", "تازه‌سازی")}</span>
                </button>
              </div>
              <div className="as-scroll-panel compact">
                {audits.length === 0 ? (
                  <div className="as-empty-state">{L("No audit events yet.", "رویداد ممیزی ثبت نشده است.")}</div>
                ) : (
                  audits.slice(0, 30).map((a) => (
                    <div key={a.id} className="as-perm-row">
                      <div className="as-perm-info">
                        <div className="as-meta-row">
                          <span className={`as-pill ${auditActionTone(a.action)}`}>{a.action}</span>
                          <strong>{a.entity_type} #{a.entity_id}</strong>
                        </div>
                        <small>{a.actor || "system"} · {a.created_at}</small>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          <React.Suspense fallback={<div className="as-empty-state">{L("Loading security & tools…", "در حال بارگذاری ابزارها…")}</div>}>
            <AccountSecurityPanel platform={platform} locale={locale} scope={scope} />
            {can("audit.read") && <ProfessionalGrantWorkbench platform={platform} locale={locale} scope={scope} canRead={can("audit.read")} canManage={can("maintenance.run")} />}
            {can("content.manage") && <HeritageAdminAiSettings platform={platform} user={user} permissions={activePermissions} />}
            {(can("horse.edit") || can("quality.read")) && <HeritageDuplicateWorkbench key={scope} platform={platform} permissions={activePermissions} />}
            {(user.role === "admin" || user.role === "super_admin") && <HeritagePrivacyRedactionPanel platform={platform} user={user} />}
          </React.Suspense>
        </div>
      )}

      {/* ZONE 8: SLATE — DATABASE OBSERVATORY (STRICT SUPER_ADMIN ONLY) */}
      {zone === "database" && isStrictSuperAdmin && (
        <React.Suspense fallback={<div className="as-empty-state">{L("Loading Database Observatory…", "در حال بارگذاری رصدخانه پایگاه داده…")}</div>}>
          <DatabaseObservatoryPanel platform={platform} onOpenQueue={() => setZone("queue")} />
        </React.Suspense>
      )}

      {/* IN-STUDIO MODAL DECISION / CONFIRMATION DIALOG */}
      {dialog && (
        <div
          className="as-dialog-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDialog();
          }}
        >
          <div className="as-dialog" role="dialog" aria-modal="true" aria-labelledby="as-dialog-title">
            <div className="as-dialog-head">
              <h3 id="as-dialog-title">{dialog.title}</h3>
              <button type="button" className="as-btn sm" onClick={closeDialog} disabled={dialogBusy} aria-label={L("Close", "بستن")}>
                <X className="as-icon-sm" />
              </button>
            </div>
            <p className="as-dialog-body">{dialog.description}</p>

            {dialog.kind === "prompt" && (
              <>
                {dialog.presets && dialog.presets.length > 0 && (
                  <div className="as-dialog-chips">
                    {dialog.presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setDialogNote(preset);
                          setDialogErr("");
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                )}
                <textarea
                  className="as-dialog-textarea"
                  dir="auto"
                  autoFocus
                  maxLength={dialog.maxLength}
                  value={dialogNote}
                  onChange={(e) => {
                    setDialogNote(e.target.value);
                    setDialogErr("");
                  }}
                  placeholder={dialog.placeholder ?? L("Write decision note…", "یادداشت تصمیم را بنویسید…")}
                />
                <div className="as-dialog-meta">
                  <span className="as-dialog-err">{dialogErr}</span>
                  <span>{n(dialogNote.trim().length)} / {n(dialog.maxLength)}</span>
                </div>
              </>
            )}

            <div className="as-dialog-actions">
              <button type="button" className="as-btn" onClick={closeDialog} disabled={dialogBusy}>
                {L("Cancel", "انصراف")}
              </button>
              <button
                type="button"
                className={`as-btn ${dialog.tone}`}
                disabled={dialogBusy}
                onClick={async () => {
                  if (dialog.kind === "confirm") {
                    setDialogBusy(true);
                    try {
                      await dialog.onConfirm();
                      setDialog(null);
                    } finally {
                      setDialogBusy(false);
                    }
                    return;
                  }
                  const trimmed = dialogNote.trim();
                  if (dialog.required && trimmed.length < dialog.minLength) {
                    setDialogErr(
                      L(
                        `Enter at least ${dialog.minLength} characters.`,
                        `حداقل ${n(dialog.minLength)} نویسه وارد کنید.`,
                      ),
                    );
                    return;
                  }
                  if (trimmed.length > dialog.maxLength) {
                    setDialogErr(
                      L(
                        `Maximum ${dialog.maxLength} characters allowed.`,
                        `حداکثر ${n(dialog.maxLength)} نویسه مجاز است.`,
                      ),
                    );
                    return;
                  }
                  setDialogBusy(true);
                  try {
                    await dialog.onSubmit(trimmed);
                    setDialog(null);
                  } finally {
                    setDialogBusy(false);
                  }
                }}
              >
                {dialogBusy ? L("Working…", "در حال انجام…") : dialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MOBILE "MORE" SHEET SO NEWS & TOOLS ARE REACHABLE ON <= 900px */}
      {mobileMoreOpen && (
        <>
          <div className="as-mobile-more-backdrop" aria-hidden="true" onClick={() => setMobileMoreOpen(false)} />
          <div className="as-mobile-more-sheet" role="menu" aria-label={L("More studio sections", "سایر بخش‌های استودیو")}>
          <button
            type="button"
            className={`as-btn${zone === "content" ? " rose" : ""}`}
            onClick={() => setZone("content")}
          >
            <Newspaper className="as-icon-sm" />
            <span>{L("News & Comments", "اخبار و دیدگاه‌ها")}</span>
          </button>
          <button
            type="button"
            className={`as-btn${zone === "tools" ? " teal" : ""}`}
            onClick={() => setZone("tools")}
          >
            <Wrench className="as-icon-sm" />
            <span>{L("Audit & Tools", "ممیزی و ابزارها")}</span>
          </button>
          {isStrictSuperAdmin && (
            <button
              type="button"
              className={`as-btn${zone === "database" ? " slate" : ""}`}
              onClick={() => setZone("database")}
            >
              <Database className="as-icon-sm" />
              <span>{L("Database", "پایگاه داده")}</span>
            </button>
          )}
        </div>
        </>
      )}

      {/* FIXED COMPACT MOBILE THUMB NAVIGATION DOCK (<= 900px) */}
      <nav className="as-mobile-dock" aria-label={L("Mobile Studio Navigation", "ناوبری موبایل استودیو")}>
        <button type="button" className={`as-dock-btn${zone === "overview" ? " is-active" : ""}`} data-zone="overview" onClick={() => setZone("overview")}>
          <LayoutGrid className="as-icon-sm" />
          <span>{L("Home", "خلاصه")}</span>
        </button>
        <button type="button" className={`as-dock-btn${zone === "horses" ? " is-active" : ""}`} data-zone="horses" onClick={() => { setZone("horses"); setHorseMobilePane("list"); }}>
          <Award className="as-icon-sm" />
          <span>{L("Horses", "اسب‌ها")}</span>
        </button>
        <button type="button" className={`as-dock-btn${zone === "humans" ? " is-active" : ""}`} data-zone="humans" onClick={() => { setZone("humans"); setHumanMobilePane("list"); }}>
          <Users className="as-icon-sm" />
          <span>{L("Humans", "افراد")}</span>
        </button>
        <button type="button" className={`as-dock-btn${zone === "queue" ? " is-active" : ""}`} data-zone="queue" onClick={() => setZone("queue")}>
          <CheckSquare className="as-icon-sm" />
          <span>{L("Queue", "بررسی")}</span>
        </button>
        <button type="button" className={`as-dock-btn${zone === "access" ? " is-active" : ""}`} data-zone="access" onClick={() => { setZone("access"); setAccessMobilePane("list"); }}>
          <KeyRound className="as-icon-sm" />
          <span>{L("Access", "دسترسی")}</span>
        </button>
        <button
          type="button"
          className={`as-dock-btn${zone === "content" || zone === "tools" || zone === "database" || mobileMoreOpen ? " is-active" : ""}`}
          data-zone="more"
          aria-expanded={mobileMoreOpen}
          onClick={() => setMobileMoreOpen((v) => !v)}
        >
          <MoreHorizontal className="as-icon-sm" />
          <span>{L("More", "بیشتر")}</span>
        </button>
      </nav>
    </main>
  );
}
