import React, { useCallback, useEffect, useMemo, useState } from "react";
import { uiText } from "../../shared/uiLocale";
import { useI18n } from "../i18n";
import { principalScopeKey } from "../../frontend-kit";
import { HorseCurationForm } from "../shared/HorseCurationForm";
import "../styles/heritage.admin-studio.css";
import type {
  AdminClaimRecord,
  AdminDashboardResponse,
  AdminHorseRecord,
  AdminHumanRecord,
  AdminQualityIssue,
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

type StudioZone = "overview" | "horses" | "humans" | "queue" | "content" | "access" | "tools";

interface PermCatalogItem {
  key: PlatformPermission;
  category: "horses" | "humans" | "pedigree" | "workflows" | "team" | "governance";
  fa: string;
  en: string;
  descFa: string;
  descEn: string;
}

const PERM_CATEGORIES: Array<{ id: PermCatalogItem["category"]; fa: string; en: string; color: string }> = [
  { id: "horses", fa: "اسب‌ها (ثبت، ویرایش، بایگانی)", en: "Horses (Create, Edit, Archive)", color: "#047857" },
  { id: "humans", fa: "افراد و مالکان (انسان‌ها)", en: "Humans & Directory", color: "#4338ca" },
  { id: "pedigree", fa: "شجره‌نامه و مالکیت", en: "Pedigree & Ownership Links", color: "#0f766e" },
  { id: "workflows", fa: "صف بررسی، ادعاها و محتوا", en: "Review Queue & Content", color: "#b45309" },
  { id: "team", fa: "ادمین‌ها و نقش‌های سفارشی", en: "Multi-Admin & Custom Roles", color: "#6d28d9" },
  { id: "governance", fa: "کیفیت، ممیزی و نگهداری", en: "Quality, Audit & Maintenance", color: "#334155" },
];

const PERM_CATALOG: PermCatalogItem[] = [
  { key: "horse.read", category: "horses", fa: "مشاهده پرونده اسب‌ها", en: "View Horses", descFa: "خواندن اطلاعات ثبتی اسب‌ها", descEn: "Read horse profiles" },
  { key: "horse.create", category: "horses", fa: "ثبت و افزودن اسب جدید", en: "Add New Horses", descFa: "ساخت پرونده جدید برای اسب", descEn: "Create canonical horse records" },
  { key: "horse.edit", category: "horses", fa: "ویرایش اطلاعات اسب", en: "Edit Horses", descFa: "اصلاح مشخصات و شناسه اسب‌های موجود", descEn: "Modify existing horse fields" },
  { key: "horse.archive", category: "horses", fa: "بایگانی یا حذف نرم اسب", en: "Archive Horses", descFa: "انتقال پرونده اسب به بایگانی", descEn: "Archive horse records safely" },
  { key: "registry.export", category: "horses", fa: "خروجی گرفتن از داده‌ها", en: "Export Registry Data", descFa: "دانلود CSV از داده‌های فیلترشده", descEn: "Export filtered registry records" },

  { key: "person.read", category: "humans", fa: "مشاهده افراد و مالکان", en: "View Humans", descFa: "دیدن فهرست مالکان و پرورش‌دهندگان", descEn: "Browse human directory" },
  { key: "person.create", category: "humans", fa: "افزودن شخص جدید", en: "Add New Humans", descFa: "ثبت مالک، پرورش‌دهنده یا مربی جدید", descEn: "Create new owner/breeder records" },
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

export interface AdminStudioPageProps {
  initialZone?: string;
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
  const filled = checks.filter(Boolean).length;
  return Math.round((filled / checks.length) * 100);
}

export function AdminStudioPage({ user, platform, permissions, navigate, initialZone, onZoneChange }: AdminStudioPageProps) {
  const { locale, n } = useI18n();
  const L = (en: string, fa: string) => uiText(locale, en, fa);
  const isFa = locale === "fa";

  const [zone, updateZone] = useState<StudioZone>(() => {
    if (typeof window === "undefined") return "overview";
    const z = initialZone ?? new URLSearchParams(window.location.search).get("zone");
    return z === "horses" || z === "humans" || z === "queue" || z === "content" || z === "access" || z === "tools" ? z : "overview";
  });
  useEffect(()=>{
    if(initialZone===undefined)return;
    updateZone(initialZone==='horses'||initialZone==='humans'||initialZone==='queue'||initialZone==='access'||initialZone==='content'||initialZone==='tools'?initialZone:'overview');
  },[initialZone]);
  function setZone(next: StudioZone) {
    updateZone(next);
    if (onZoneChange) onZoneChange(next);
    else {
      const url = new URL(location.href);
      url.searchParams.set('zone',next);
      history.replaceState(history.state,'',url);
    }
  }
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const notify = useCallback((text: string, ok = true) => {
    setToast({ text, ok });
  }, []);

  // Overview + RBAC state
  const [stats, setStats] = useState<AdminDashboardResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [roles, setRoles] = useState<AdminRbacRole[]>([]);
  const [staffUsers, setStaffUsers] = useState<AdminStaffUser[]>([]);
  const [previewUserId, setPreviewUserId] = useState<string>("");

  // Effective permissions (supports Super Admin Role-Preview mode!)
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

  // Horses Studio (Emerald) state
  const [horseQuery, setHorseQuery] = useState("");
  const [horseList, setHorseList] = useState<HorseRecord[]>([]);
  const [horseLoading, setHorseLoading] = useState(false);
  const [selectedHorse, setSelectedHorse] = useState<AdminHorseRecord | null>(null);
  const [creatingHorse, setCreatingHorse] = useState(false);
  const [horseMobilePane, setHorseMobilePane] = useState<"list" | "detail">("list");

  // Humans Studio (Indigo) state
  const [humanQuery, setHumanQuery] = useState("");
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
    } finally { setContentLoading(false); }
  }, [platform, commentFilter]);

  useEffect(() => { if (zone === "content") void loadContentModeration(); }, [zone, loadContentModeration]);

  const handleModerateComment = async (commentId: string, action: "approve" | "hide" | "delete") => {
    setContentBusyId(commentId);
    try {
      await platform.admin.content.moderateComment(commentId, action);
      notify(action === "approve" ? L("Comment approved and published.", "دیدگاه تأیید و منتشر شد.") : action === "hide" ? L("Comment hidden.", "دیدگاه مخفی شد.") : L("Comment deleted.", "دیدگاه حذف شد."));
      await loadContentModeration();
    } catch (e) { notify((e as Error).message, false); } finally { setContentBusyId(""); }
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
    } catch (e) { notify((e as Error).message, false); } finally { setContentBusyId(""); }
  };

  const loadOverviewAndRbac = useCallback(async () => {
    setLoadingStats(true);
    try {
      const [dashRes, rbacRes, healthRes, postsMetaRes] = await Promise.allSettled([
        platform.admin.dashboard(),
        platform.admin.rbac?.bootstrap(),
        platform.health(),
        platform.content.list({ limit: 1, offset: 0 }),
      ]);
      if (dashRes.status === "fulfilled") setStats(dashRes.value);
      if (rbacRes.status === "fulfilled" && rbacRes.value) {
        setRoles(rbacRes.value.roles);
        setStaffUsers(rbacRes.value.users);
        if (!selectedStaffId && rbacRes.value.users.length) setSelectedStaffId(rbacRes.value.users[0]!.id);
      }
      if (healthRes.status === "fulfilled" && healthRes.value) {
        const h = healthRes.value as { database?: { active?: string; mode?: string }; horses?: number };
        setDbHealth({ active: h.database?.active, mode: h.database?.mode, horses: h.horses });
      }
      if (postsMetaRes.status === "fulfilled") setContentPostsTotal(postsMetaRes.value.total);
    } finally { setLoadingStats(false); }
  }, [platform, selectedStaffId]);

  useEffect(() => {
    void loadOverviewAndRbac();
  }, [loadOverviewAndRbac]);

  // Load Horses (on demand when Horses zone is opened or searched)
  const loadHorses = useCallback(
    async (qText: string) => {
      setHorseLoading(true);
      try {
        if (qText.trim().length >= 2) {
          const res = await platform.search.horses(qText.trim(), { limit: 24 });
          setHorseList(res.results);
        } else {
          const res = await platform.registry.browse({ sort: "completeness", dir: "desc", limit: 24 });
          setHorseList(res.rows);
        }
      } catch (e) {
        notify((e as Error).message, false);
      } finally {
        setHorseLoading(false);
      }
    },
    [platform, notify],
  );

  useEffect(() => {
    if (zone !== "horses") return;
    const timer = setTimeout(() => void loadHorses(horseQuery), 180);
    return () => clearTimeout(timer);
  }, [zone, horseQuery, loadHorses]);

  const selectHorseForEdit = async (horseId: number) => {
    setCreatingHorse(false);
    setHorseMobilePane("detail");
    try {
      const res = await platform.admin.horses.get(horseId);
      setSelectedHorse(res.horse);
    } catch (e) {
      notify((e as Error).message, false);
    }
  };

  // Load Humans (Indigo zone)
  const loadHumans = useCallback(
    async (qText: string, offset = 0, append = false) => {
      if (!platform.admin.humans) return;
      setHumansLoading(true);
      try {
        const res = await platform.admin.humans.list({ q: qText.trim() || undefined, limit: 30, offset, includeArchived: true });
        setHumans((prev) => (append ? [...prev, ...res.humans] : res.humans));
        setHumansNextOffset(res.nextOffset);
      } catch (e) {
        notify((e as Error).message, false);
      } finally {
        setHumansLoading(false);
      }
    },
    [platform, notify],
  );

  useEffect(() => {
    if (zone !== "humans") return;
    const timer = setTimeout(() => void loadHumans(humanQuery, 0, false), 180);
    return () => clearTimeout(timer);
  }, [zone, humanQuery, loadHumans]);

  // Load Review Queue & Quality (Amber zone)
  const queueRequest=React.useRef(0);
  const [failedPanels,setFailedPanels]=useState<string[]>([]);
  const loadQueue = useCallback(async () => {
    const ticket=++queueRequest.current;
    setQueueLoaded(false);setFailedPanels([]);setClaims([]);setChangeRequests([]);setIssues([]);setQualityCounts(null);setQualityCodes([]);
    const [claimResult,changeResult,qualityResult]=await Promise.allSettled([
      can('claim.review')?platform.admin.claims():null,
      can('change.review')?platform.admin.changeRequests():null,
      can('quality.read')?platform.admin.quality({status:qualityStatus}):null,
    ]);
    if(ticket!==queueRequest.current)return;
    const errors:string[]=[];
    if(claimResult.status==='rejected')errors.push('claims');else setClaims(claimResult.value?.claims??[]);
    if(changeResult.status==='rejected')errors.push('changes');else setChangeRequests(changeResult.value?.requests??[]);
    if(qualityResult.status==='rejected')errors.push('quality');else if(qualityResult.value){
      setIssues(qualityResult.value.issues);setQualityCounts(qualityResult.value.counts);setQualityCodes(qualityResult.value.low_risk_bulk_codes);
    }
    setFailedPanels(errors);setQueueLoaded(true);
  },[platform,can,qualityStatus]);
  useEffect(()=>{
    if(zone==='queue')void loadQueue();
    return ()=>{queueRequest.current++};
  },[zone,loadQueue]);
  const queueRetry=<button type="button" className="as-btn" onClick={()=>void loadQueue()}>{L('Could not load this list. Retry','بارگذاری فهرست ممکن نشد؛ تلاش دوباره')}</button>;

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
    setHumanMobilePane("detail");
  };

  const selectHumanForEdit = (h: AdminHumanRecord) => {
    setCreatingHuman(false);
    setSelectedHuman(h);
    setHumanDraftNative(h.name_native ?? "");
    setHumanDraftLatin(h.name_latin ?? "");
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
        const res = await platform.admin.humans.create({ name_native: humanDraftNative.trim(), name_latin: humanDraftLatin.trim() });
        setHumans((prev) => [res.human, ...prev]);
        setSelectedHuman(res.human);
        setCreatingHuman(false);
        notify(L(`Created person #${res.human.id}.`, `شخص #${n(res.human.id)} با موفقیت ثبت شد.`));
      } else if (selectedHuman) {
        const res = await platform.admin.humans.update(selectedHuman.id, { name_native: humanDraftNative.trim(), name_latin: humanDraftLatin.trim() });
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

  // Actions: RBAC Staff & Custom Roles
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

  const deleteCustomRole = async (roleId: string) => {
    if (!platform.admin.rbac || !can("role.manage")) return;
    if (!window.confirm(L("Delete this custom role?", "این نقش سفارشی حذف شود؟"))) return;
    setRbacBusy(true);
    try {
      const res = await platform.admin.rbac.deleteRole(roleId);
      setRoles(res.roles);
      setSelectedRoleId(res.roles[0]?.id ?? "");
      notify(L("Custom role deleted.", "نقش سفارشی حذف شد."));
    } catch (err) {
      notify((err as Error).message, false);
    } finally {
      setRbacBusy(false);
    }
  };

  // Review Queue & Quality handlers
  const [reviewBusy,setReviewBusy]=useState(false);
  const handleReviewClaim = async (id: string, decision: "approved" | "rejected") => {
    if(reviewBusy||previewStaff||!can('claim.review'))return;
    const note=window.prompt(L('Decision reason visible to the applicant (10–2000 characters):','دلیل تصمیم قابل مشاهده برای متقاضی (۱۰ تا ۲۰۰۰ نویسه):'))?.trim();
    if(note===undefined)return;
    if(note.length<10||note.length>2000){notify(L('Enter 10–2000 characters.','۱۰ تا ۲۰۰۰ نویسه وارد کنید.'),false);return}
    setReviewBusy(true);
    try {
      const result=await platform.admin.reviewClaim(id, decision,note);
      notify(result.canonicalApplied?L('Owner link recorded.','پیوند مالک ثبت شد.'):result.accessGranted?L('Access granted. No ownership transfer was recorded.','دسترسی داده شد. انتقال مالکیت ثبت نشد.'):L('Review decision recorded.','تصمیم بررسی ثبت شد.'));
    } catch (err) {notify((err as Error).message,false)}
    finally {await loadQueue();setReviewBusy(false)}
  };

  const handleReviewChange = async (id: string, decision: "approved" | "rejected" | "needs_changes") => {
    const record=changeRequests.find(item=>item.id===id);
    if(!record||record.status!=='pending')return;
    const limited=record.request_type==='ownership'||record.evidence?.kind==='competition_result_dispute';
    const required=limited||decision!=='approved';
    const note=required?(window.prompt(L('Enter the reason shared with the applicant. Do not include private identifiers.','دلیل تصمیم را برای درخواست‌کننده بنویسید. شناسه خصوصی وارد نکنید.'))??'').trim():null;
    if(required&&!note)return;
    if(note&&note.length>2000){notify(L('Reason exceeds 2,000 characters.','دلیل بیش از ۲۰۰۰ نویسه است.'),false);return}
    try {
      const outcome=await platform.admin.reviewChangeRequest(id,decision,note);
      notify(outcome.canonicalApplied?L('Registry record changed.','پرونده ثبت تغییر کرد.'):L('Review saved. No registry record or placing was changed.','بررسی ثبت شد. پرونده یا رتبه تغییر نکرد.'));
      await loadQueue();
    } catch (err) {
      notify((err as Error).message, false);
    }
  };

  const handleArchiveHorse = async () => {
    if (!selectedHorse || !can("horse.archive")) return;
    if (!window.confirm(L(`Archive horse #${selectedHorse.id}?`, `پرونده اسب #${n(selectedHorse.id)} بایگانی شود؟`))) return;
    try {
      await platform.admin.horses.archive(selectedHorse.id);
      notify(L(`Archived horse #${selectedHorse.id}.`, `اسب #${n(selectedHorse.id)} بایگانی شد.`));
      setSelectedHorse(null);
      setHorseMobilePane("list");
      await loadHorses(horseQuery);
    } catch (err) {
      notify((err as Error).message, false);
    }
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

  const zoneTitleMap: Record<StudioZone, { icon: string; title: string; sub: string }> = {
    overview: {
      icon: "◈",
      title: L("Visual Registry Studio", "استودیو بصری مدیریت سامانه اسب"),
      sub: L("Color-coded workspace for Horses, Humans, Review Queue & Multi-Admin Access", "فضای کاری رنگ‌بندی‌شده برای اسب‌ها، اشخاص، صف بررسی و سطوح دسترسی"),
    },
    horses: {
      icon: "♞",
      title: L("Horses & Pedigree Studio", "استودیو اسب‌ها و شجره‌نامه"),
      sub: L("Emerald Zone · Add, search, edit, link sire/dam lineage, or archive horses", "بخش زمردی · ثبت، جست‌وجو، ویرایش، اتصال شجره و بایگانی اسب‌ها"),
    },
    humans: {
      icon: "☺",
      title: L("Humans & Directory Studio", "استودیو افراد و مالکان"),
      sub: L("Indigo Zone · Add, edit, and organize owners, breeders, and handlers", "بخش نیلی · ثبت، ویرایش و ساماندهی مالکان و پرورش‌دهندگان"),
    },
    content: {
      icon: "✦",
      title: L("News, Articles & Comments", "اخبار، مقالات و دیدگاه‌ها"),
      sub: L("Publish newsroom content & moderate reader comments", "انتشار اخبار و مدیریت دیدگاه خوانندگان"),
    },
    queue: {
      icon: "✓",
      title: L("Review Queue & Data Quality", "صف بررسی و سلامت داده"),
      sub: L("Amber Zone · Approve claims, change proposals, and completeness alerts", "بخش کهربایی · تأیید ادعاها، پیشنهادهای اصلاح و صف کیفیت"),
    },
    access: {
      icon: "⛨",
      title: L("Multi-Admin & Granular RBAC", "ادمین‌ها و ماتریس دسترسی دقیق"),
      sub: L("Violet Zone · Custom roles, per-user Allow/Deny overrides & Role Preview", "بخش بنفش · نقش‌های سفارشی، مجوزهای فردی و پیش‌نمایش نقش"),
    },
    tools: {
      icon: "⚙",
      title: L("Audit Trail & Advanced Operations", "ممیزی و ابزارهای پیشرفته"),
      sub: L("Audit history, duplicate merger, AI settings, MFA security & maintenance", "تاریخچه تغییرات، ادغام تکراری‌ها، هوش مصنوعی، امنیت و نگهداری"),
    },
  };

  const scope = principalScopeKey(user, activePermissions);

  return (
    <main className="as-root" dir={isFa ? "rtl" : "ltr"}>
      {/* Instant Role-Preview Banner for Super Admin Testing */}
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

      {/* Compact Color-Coded Studio Header */}
      <header className="as-topbar" data-zone={zone}>
        <div className="as-topbar-title">
          <span className="as-zone-badge" aria-hidden="true">
            {zoneTitleMap[zone].icon}
          </span>
          <div style={{ minWidth: 0 }}>
            <h1>{zoneTitleMap[zone].title}</h1>
            <div className="as-topbar-sub">{zoneTitleMap[zone].sub}</div>
          </div>
        </div>
        <div className="as-topbar-actions">
          {isRealSuperAdmin && staffUsers.length > 0 && (
            <select
              className="as-preview-select"
              aria-label={L("Preview UI as staff user", "پیش‌نمایش محیط با نقش همکار")}
              value={previewUserId}
              onChange={(e) => setPreviewUserId(e.target.value)}
            >
              <option value="">
                {L("👁 View as: Myself (Super Admin)", "👁 نما: خودم (مدیر کل)")}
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
            {loadingStats ? "…" : L("Refresh", "تازه‌سازی")}
          </button>
          <button type="button" className="as-btn" onClick={logout}>
            {L("Sign out", "خروج")}
          </button>
        </div>
      </header>

      {/* Desktop Color-Coded Section Rail */}
      <nav className="as-tabs-desktop" aria-label={L("Admin Studio sections", "بخش‌های استودیو مدیریت")}>
        <button type="button" className={`as-tab-btn${zone === "overview" ? " is-active" : ""}`} data-zone="overview" onClick={() => setZone("overview")}>
          <span className="as-tab-dot" /> {L("Overview", "نمای کلی")}
        </button>
        <button type="button" className={`as-tab-btn${zone === "horses" ? " is-active" : ""}`} data-zone="horses" onClick={() => setZone("horses")}>
          <span className="as-tab-dot" /> {L("Horses & Pedigree", "اسب‌ها و شجره")}
          {stats?.horses != null && <span className="as-tab-count">{n(stats.horses)}</span>}
        </button>
        <button type="button" className={`as-tab-btn${zone === "humans" ? " is-active" : ""}`} data-zone="humans" onClick={() => setZone("humans")}>
          <span className="as-tab-dot" /> {L("Humans Directory", "افراد و مالکان")}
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
      </nav>

      {/* Inline Toast Feedback */}
      {toast && (
        <div className={`as-toast ${toast.ok ? "ok" : "err"}`} role="status">
          <span>{toast.text}</span>
          <button type="button" className="as-btn" style={{ minHeight: 28, padding: "2px 8px" }} onClick={() => setToast(null)}>
            ×
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* ZONE 1: OVERVIEW (4 Color-Coded Domain Gateway Cards)                */}
      {/* ==================================================================== */}
      {zone === "overview" && (
        <>
          <section className="as-kpi-grid">
            <button type="button" className="as-domain-card" data-zone="horses" onClick={() => setZone("horses")}>
              <div className="as-domain-card-head">
                <span>{L("Horses & Pedigree", "اسب‌ها و شجره")}</span>
                <span>♞</span>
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
                <span>☺</span>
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
                <span>✓</span>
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
                <span>✦</span>
              </div>
              <div className="as-domain-card-body">
                <strong className="as-domain-card-num">{contentPostsTotal > 0 ? n(contentPostsTotal) : "…"}</strong>
                <span className="as-domain-card-meta">{L("Publish articles · Moderate comments", "انتشار خبر · مدیریت دیدگاه‌ها")}</span>
              </div>
            </button>

            <button type="button" className="as-domain-card" data-zone="access" onClick={() => setZone("access")}>
              <div className="as-domain-card-head">
                <span>{L("Multi-Admin RBAC", "ادمین‌ها و نقش‌ها")}</span>
                <span>⛨</span>
              </div>
              <div className="as-domain-card-body">
                <strong className="as-domain-card-num">{n(staffUsers.length || 1)}</strong>
                <span className="as-domain-card-meta">
                  {n(roles.length)} {L("roles ·", "نقش ·")} {n(activePermissions.length)} {L("your perms", "مجوز شما")}
                </span>
              </div>
            </button>
          </section>

          <section className="as-zone-panel" data-zone="overview">
            <div className="as-zone-header">
              <div>
                <h2>{L("Signed-in Operator & Active Capabilities", "اپراتور فعال و سطح دسترسی فعلی")}</h2>
                <p>
                  {previewStaff ? previewStaff.display_name : user.display_name} ({previewStaff ? previewStaff.email : user.email}) ·{" "}
                  <strong>{previewStaff ? previewStaff.custom_role_id || previewStaff.role : user.role}</strong> ·{" "}
                  {L("Quota-safe D1 reads active (zero full-table scans)", "خواندن بهینه D1 فعال (بدون مصرف اضافی سهمیه)")}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {can("horse.create") && (
                  <button
                    type="button"
                    className="as-btn emerald"
                    onClick={() => {
                      setZone("horses");
                      setCreatingHorse(true);
                      setSelectedHorse(null);
                      setHorseMobilePane("detail");
                    }}
                  >
                    + {L("Register Horse", "ثبت اسب جدید")}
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
                    + {L("Add Person", "افزودن شخص")}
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
                    + {L("Add Admin / Staff", "افزودن ادمین")}
                  </button>
                )}
              </div>
            </div>
            <div style={{ padding: 14, display: "flex", flexWrap: "wrap", gap: 6 }}>
              {PERM_CATALOG.map((item) => {
                const allowed = can(item.key);
                return (
                  <span
                    key={item.key}
                    style={{
                      fontSize: 11.5,
                      padding: "4px 9px",
                      borderRadius: 999,
                      border: "1px solid",
                      borderColor: allowed ? "rgba(4,120,87,0.35)" : "rgba(100,116,139,0.22)",
                      background: allowed ? "rgba(4,120,87,0.09)" : "transparent",
                      color: allowed ? "#047857" : "var(--as-muted)",
                      opacity: allowed ? 1 : 0.65,
                      fontWeight: allowed ? 700 : 500,
                    }}
                  >
                    {allowed ? "✓" : "🔒"} {isFa ? item.fa : item.en}
                  </span>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* ==================================================================== */}
      {/* ZONE 2: EMERALD — HORSES & PEDIGREE STUDIO                           */}
      {/* ==================================================================== */}
      {zone === "horses" && (
        <section className="as-zone-panel" data-zone="horses">
          <div className="as-zone-header">
            <div>
              <h2>♞ {L("Horses & Pedigree Workspace", "میز کار اسب‌ها و شجره‌نامه")}</h2>
              <p>{L("Search across the full Iranian registry, inspect sire/dam lineage, or curate canonical records.", "جست‌وجو در کل پایگاه داده اسب‌ها، مشاهده پدر و مادر و ویرایش امن رکوردها.")}</p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {can("horse.create") ? (
                <button
                  type="button"
                  className="as-btn emerald"
                  onClick={() => {
                    setCreatingHorse(true);
                    setSelectedHorse(null);
                    setHorseMobilePane("detail");
                  }}
                >
                  + {L("New Horse", "اسب جدید")}
                </button>
              ) : (
                <span className="as-btn" style={{ opacity: 0.65 }}>🔒 {L("Add Locked", "ثبت قفل است")}</span>
              )}
            </div>
          </div>

          <div className="as-split" data-mobile-pane={horseMobilePane}>
            {/* Master List */}
            <div className="as-list-col">
              <div className="as-search-row">
                <input
                  dir="auto"
                  value={horseQuery}
                  onChange={(e) => setHorseQuery(e.target.value)}
                  placeholder={L("Search horse name, reg #, microchip…", "نام اسب، شماره ثبت یا میکروچیپ…")}
                />
              </div>
              <div className="as-list-scroll">
                {horseLoading && <div style={{ padding: 10, fontSize: 12 }}>{L("Searching…", "در حال جست‌وجو…")}</div>}
                {!horseLoading && horseList.length === 0 && (
                  <div style={{ padding: 12, fontSize: 12, color: "var(--as-muted)" }}>
                    {L("No horses matched your search.", "اسبی با این عبارت یافت نشد.")}
                  </div>
                )}
                {horseList.map((h) => {
                  const active = !creatingHorse && selectedHorse?.id === h.id;
                  const title = isFa ? h.name_native || h.name_latin : h.name_latin || h.name_native || `#${h.id}`;
                  const pct = horseCompletenessPct(h);
                  const tone = pct >= 80 ? "#047857" : pct >= 55 ? "#b45309" : "#be123c";
                  const sexLower = (h.sex_desc || "").toLowerCase();
                  const sexColor = sexLower.includes("mare") || sexLower.includes("filly") || sexLower.includes("مادیان") ? "#be185d" : "#1d4ed8";
                  return (
                    <button
                      type="button"
                      key={h.id}
                      className={`as-list-item${active ? " is-selected-emerald" : ""}`}
                      onClick={() => void selectHorseForEdit(h.id)}
                    >
                      <span className="as-item-avatar emerald" style={{ borderInlineStart: `3px solid ${sexColor}` }}>♞</span>
                      <span className="as-item-main">
                        <div className="as-item-title" dir="auto">{title}</div>
                        <div className="as-item-meta">
                          #{n(h.id)} {h.breed_desc ? `· ${h.breed_desc}` : ""} {h.birth_year ? `· ${h.birth_year}` : ""}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                          <span style={{ flex: 1, height: 5, borderRadius: 99, background: "rgba(15,23,42,0.09)", overflow: "hidden" }}>
                            <span style={{ display: "block", width: `${pct}%`, height: "100%", background: tone, borderRadius: 99 }} />
                          </span>
                          <small style={{ fontSize: 10.5, fontWeight: 800, color: tone }}>{n(pct)}%</small>
                        </div>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Detail Inspector */}
            <div className="as-detail-col">
              <button type="button" className="as-btn as-mobile-back" onClick={() => setHorseMobilePane("list")}>
                {isFa ? "→ بازگشت به فهرست اسب‌ها" : "← Back to Horses List"}
              </button>

              {creatingHorse && can("horse.create") && (
                <>
                  <h3 style={{ margin: 0, color: "#047857" }}>{L("Register New Canonical Horse", "ثبت پرونده اسب جدید")}</h3>
                  <HorseCurationForm
                    platform={platform}
                    locale={locale}
                    scope={scope}
                    onSaved={async (saved) => {
                      notify(L(`Created horse #${saved.id}.`, `اسب #${n(saved.id)} با موفقیت ثبت شد.`));
                      setCreatingHorse(false);
                      setSelectedHorse(saved);
                      await loadHorses(horseQuery);
                    }}
                  />
                </>
              )}

              {!creatingHorse && selectedHorse && (
                <>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <div>
                      <h3 style={{ margin: 0 }} dir="auto">
                        {isFa ? selectedHorse.name_native || selectedHorse.name_latin : selectedHorse.name_latin} · #{n(selectedHorse.id)}
                      </h3>
                      <small style={{ color: "var(--as-muted)" }}>
                        {selectedHorse.breed_desc || "—"} · {selectedHorse.color_desc || "—"} · {selectedHorse.register_no || L("No Reg#", "بدون شماره ثبت")}
                      </small>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button type="button" className="as-btn" onClick={() => navigate(`/horse/${selectedHorse.id}`)}>
                        {L("Public Profile ↗", "پروفایل عمومی ↗")}
                      </button>
                      {can("horse.archive") && (
                        <button type="button" className="as-btn danger" onClick={() => void handleArchiveHorse()}>
                          {L("Archive", "بایگانی")}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Visual Sire/Dam Pedigree Strip */}
                  <div className="as-pedigree-strip">
                    <div className="as-pedigree-node">
                      <small style={{ color: "#047857", fontWeight: 800 }}>{L("SIRE (FATHER)", "پدر (سیلمی)")}</small>
                      <div style={{ fontWeight: 700, marginTop: 2 }} dir="auto">
                        {selectedHorse.father_id ? `#${n(selectedHorse.father_id)} ${selectedHorse.father_name || ""}` : L("Unlinked", "ثبت نشده")}
                      </div>
                    </div>
                    <div className="as-pedigree-node">
                      <small style={{ color: "#047857", fontWeight: 800 }}>{L("DAM (MOTHER)", "مادر (مادیان)")}</small>
                      <div style={{ fontWeight: 700, marginTop: 2 }} dir="auto">
                        {selectedHorse.mother_id ? `#${n(selectedHorse.mother_id)} ${selectedHorse.mother_name || ""}` : L("Unlinked", "ثبت نشده")}
                      </div>
                    </div>
                  </div>

                  <HorseCurationForm
                    platform={platform}
                    horse={selectedHorse}
                    locale={locale}
                    scope={scope}
                    canEdit={can("horse.edit")}
                    onSaved={async (saved) => {
                      setSelectedHorse(saved);
                      notify(L(`Saved & audited horse #${saved.id}.`, `تغییرات اسب #${n(saved.id)} ذخیره و ممیزی شد.`));
                      await loadHorses(horseQuery);
                    }}
                  />
                </>
              )}

              {!creatingHorse && !selectedHorse && (
                <div style={{ padding: 24, textAlign: "center", color: "var(--as-muted)" }}>
                  {L("Select a horse from the Emerald list or click “+ New Horse” to begin.", "یک اسب را از فهرست زمردی انتخاب کنید یا دکمه «+ اسب جدید» را بزنید.")}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================================================================== */}
      {/* ZONE 3: INDIGO — HUMANS & DIRECTORY STUDIO                           */}
      {/* ==================================================================== */}
      {zone === "humans" && (
        <section className="as-zone-panel" data-zone="humans">
          <div className="as-zone-header">
            <div>
              <h2>☺ {L("Humans & Owners Directory", "استودیو افراد، مالکان و پرورش‌دهندگان")}</h2>
              <p>{L("Add, edit, or archive people linked to horses with instant audit logging.", "افزودن، ویرایش و بایگانی اشخاص (مالکان، تولیدکنندگان و مربیان) با ثبت ممیزی.")}</p>
            </div>
            {can("person.create") ? (
              <button type="button" className="as-btn indigo" onClick={startCreateHuman}>
                + {L("Add Person", "افزودن شخص جدید")}
              </button>
            ) : (
              <span className="as-btn" style={{ opacity: 0.65 }}>🔒 {L("Add Locked", "ثبت قفل است")}</span>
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
              <div className="as-list-scroll">
                {humansLoading && <div style={{ padding: 10, fontSize: 12 }}>{L("Loading people…", "در حال بارگذاری افراد…")}</div>}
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
                {isFa ? "→ بازگشت به فهرست افراد" : "← Back to People List"}
              </button>

              {(creatingHuman || selectedHuman) ? (
                <form onSubmit={saveHuman} style={{ display: "grid", gap: 12 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <h3 style={{ margin: 0, color: "#4338ca" }}>
                      {creatingHuman
                        ? L("Register New Person", "ثبت شخص جدید در سامانه")
                        : `${L("Edit Person", "ویرایش پرونده شخص")} #${n(selectedHuman!.id)}`}
                    </h3>
                    {selectedHuman && can("person.archive") && (
                      <button type="button" className={`as-btn ${selectedHuman.deleted_at ? "emerald" : "danger"}`} onClick={() => void toggleArchiveHuman()} disabled={humanBusy}>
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
                    </div>
                  </div>

                  {selectedHuman && (
                    <div style={{ padding: 10, borderRadius: 10, background: "var(--zone-indigo-soft)", fontSize: 12 }}>
                      <strong>{L("Linked Registry Activity:", "پیوندهای ثبتی این شخص:")}</strong>{" "}
                      {n(selectedHuman.horse_count ?? 0)} {L("total horses", "کل اسب‌ها")} ·{" "}
                      {n(selectedHuman.owner_count ?? 0)} {L("as Owner", "مالک")} ·{" "}
                      {n(selectedHuman.breeder_count ?? 0)} {L("as Breeder", "پرورش‌دهنده")}
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 8 }}>
                    {(creatingHuman ? can("person.create") : can("person.edit")) ? (
                      <button type="submit" className="as-btn indigo" disabled={humanBusy}>
                        {humanBusy ? L("Saving…", "در حال ذخیره…") : creatingHuman ? L("Create Person", "ثبت شخص") : L("Save Changes", "ذخیره تغییرات")}
                      </button>
                    ) : (
                      <span className="as-btn" style={{ opacity: 0.65 }}>🔒 {L("Read-Only Permission", "دسترسی فقط‌خواندنی")}</span>
                    )}
                  </div>
                </form>
              ) : (
                <div style={{ padding: 24, textAlign: "center", color: "var(--as-muted)" }}>
                  {L("Select a person from the Indigo list or click “+ Add Person”.", "یک شخص را از فهرست نیلی انتخاب کنید یا دکمه «+ افزودن شخص جدید» را بزنید.")}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ==================================================================== */}
      {/* ZONE 4: AMBER — REVIEW QUEUE & QUALITY WATCHLIST                     */}
      {/* ==================================================================== */}
      {zone === "queue" && (
        <section className="as-zone-panel" data-zone="queue">
          <div className="as-zone-header">
            <div>
              <h2>✓ {L("Review Queue & Completeness Watchlist", "صف بررسی درخواست‌ها و سلامت داده")}</h2>
              <p>
                {n(pendingQueueTotal)} {L("pending approvals ·", "درخواست در انتظار ·")}{" "}
                {n(qualityCounts ? qualityCounts.open + qualityCounts.assigned : issues.length)} {L("quality issues", "مورد کیفی")}
              </p>
            </div>
            <button type="button" className="as-btn amber" onClick={() => void loadQueue()}>
              {L("Reload Queue", "تازه‌سازی صف")}
            </button>
          </div>

          <div style={{ padding: 14, display: "grid", gap: 14 }}>
            {/* Ownership Claims + Change Requests */}
            <div className="as-form-grid">
              <div className="as-perm-group">
                <div className="as-perm-group-head" style={{ color: "#b45309" }}>
                  <span>{L("Ownership Claims", "ادعاهای مالکیت")}</span>
                  <span>{n(claims.length)}</span>
                </div>
                {!can("claim.review") ? (
                  <div style={{ padding: 12, fontSize: 12 }}>🔒 {L("Requires claim.review permission.", "نیازمند مجوز بررسی ادعا.")}</div>
                ) : failedPanels.includes('claims') ? queueRetry : claims.length === 0 ? (
                  <div style={{ padding: 12, fontSize: 12, color: "var(--as-muted)" }}>
                    {queueLoaded ? L("No ownership claims in queue.", "ادعایی در صف نیست.") : L("Loading…", "در حال بارگذاری…")}
                  </div>
                ) : (
                  claims.map((c) => (
                    <div key={c.id} className="as-perm-row">
                      <div className="as-perm-info">
                        <strong dir="auto">{isFa ? c.name_native || c.name_latin || `#${c.horse_id}` : c.name_latin || `#${c.horse_id}`}</strong>
                        <small>{c.claimant || "—"} · #{c.horse_id} · {workflowStatusLabel(c.status, locale)}</small>
                        <details><summary>{L('Review evidence','بررسی مدارک')}</summary>
                          <p>{L('Applicant statement, not independent verification.','اظهار متقاضی، نه تأیید مستقل.')}</p>
                          {c.person_id!=null&&<p>{L('Person','شخص')} #{c.person_id}</p>}
                          <pre dir="auto" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{c.evidence?JSON.stringify(c.evidence,null,2):L('No evidence returned','مدرکی دریافت نشد')}</pre>
                          {c.review_note&&<p dir="auto">{c.review_note}</p>}
                        </details>
                      </div>
                      {c.status === "pending" && (
                        <div style={{ display: "flex", gap: 5 }}>
                          <button type="button" className="as-btn emerald" style={{ minHeight: 30, padding: "2px 9px" }} disabled={reviewBusy||!!previewStaff} onClick={() => void handleReviewClaim(c.id, "approved")}>
                            {L("Approve", "تأیید")}
                          </button>
                          <button type="button" className="as-btn danger" style={{ minHeight: 30, padding: "2px 9px" }} disabled={reviewBusy||!!previewStaff} onClick={() => void handleReviewClaim(c.id, "rejected")}>
                            {L("Reject", "رد")}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="as-perm-group">
                <div className="as-perm-group-head" style={{ color: "#b45309" }}>
                  <span>{L("Change Proposals", "پیشنهادهای اصلاح رکورد")}</span>
                  <span>{n(changeRequests.length)}</span>
                </div>
                {!can("change.review") ? (
                  <div style={{ padding: 12, fontSize: 12 }}>🔒 {L("Requires change.review permission.", "نیازمند مجوز بررسی تغییرات.")}</div>
                ) : failedPanels.includes('changes') ? queueRetry : changeRequests.length === 0 ? (
                  <div style={{ padding: 12, fontSize: 12, color: "var(--as-muted)" }}>
                    {queueLoaded ? L("No pending change proposals.", "پیشنهادی در صف نیست.") : L("Loading…", "در حال بارگذاری…")}
                  </div>
                ) : (
                  changeRequests.map((req) => (
                    <div key={req.id} className="as-perm-row">
                      <div className="as-perm-info">
                        <strong dir="auto">{req.summary || req.request_type}</strong>
                        <small>{req.submitted_by || "—"} · {workflowStatusLabel(req.status, locale)} · {req.horse_id?`#${n(req.horse_id)}`:L('New request','درخواست جدید')}</small>
                        {req.request_type==='ownership'&&<p>{L('Review only. No legal transfer or access grant.','فقط بررسی؛ بدون انتقال مالکیت یا مجوز دسترسی.')}</p>}
                        {req.evidence?.kind==='competition_result_dispute'&&<p>{L('Result dispute. Review does not edit the published result.','اعتراض به نتیجه. بررسی، نتیجه منتشرشده را تغییر نمی‌دهد.')}</p>}
                        <details data-change-evidence><summary>{L('Request details','جزئیات درخواست')}</summary>
                          <bdi>{req.id}</bdi>
                          <pre dir="auto" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:320,overflow:'auto'}}>{JSON.stringify({type:req.request_type,revision:req.content_revision,evidence:req.evidence,submission:req.submission,parents:req.parent_correction,items:req.items},null,2)}</pre>
                        </details>
                        {req.review_note&&<p dir="auto">{req.review_note}</p>}
                      </div>
                      {req.status==='pending'&&req.submitted_by_user_id===user.id&&(req.request_type==='ownership'||req.evidence?.kind==='competition_result_dispute')?<small>{L('Another reviewer is required.','بررسی‌کننده دیگری لازم است.')}</small>:req.status === "pending" && (
                        <div style={{ display: "flex", gap: 5 }}>
                          <button type="button" className="as-btn emerald" style={{ minHeight: 30, padding: "2px 8px" }} onClick={() => void handleReviewChange(req.id, "approved")}>
                            {L("Approve", "تأیید")}
                          </button>
                          <button type="button" className="as-btn amber" style={{ minHeight: 30, padding: "2px 8px" }} onClick={() => void handleReviewChange(req.id, "needs_changes")}>
                            {L("Revise", "اصلاح")}
                          </button>
                          <button type="button" className="as-btn danger" style={{ minHeight: 30, padding: "2px 8px" }} onClick={() => void handleReviewChange(req.id, "rejected")}>
                            {L("Reject", "رد")}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Quality Issues List */}
            {can("quality.read") && (
              <div className="as-perm-group">
                <div className="as-perm-group-head" style={{ color: "#b45309", flexWrap: "wrap", gap: 8 }}>
                  <span>{L("Data Quality Alerts", "هشدارهای کیفیت پایگاه داده")}</span>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <select
                      value={qualityStatus}
                      onChange={(e) => setQualityStatus(e.target.value as typeof qualityStatus)}
                      style={{ minHeight: 30, borderRadius: 7, padding: "2px 6px" }}
                    >
                      <option value="open">{L("Open", "باز")}</option>
                      <option value="assigned">{L("Assigned", "واگذارشده")}</option>
                      <option value="resolved">{L("Resolved", "حل‌شده")}</option>
                      <option value="all">{L("All", "همه")}</option>
                    </select>
                    <button
                      type="button"
                      className="as-btn"
                      style={{ minHeight: 30, padding: "2px 8px" }}
                      onClick={async () => {
                        const ids = issues.filter((x) => x.severity === "info" && qualityCodes.includes(x.issue_code)).map((x) => x.id);
                        if (!ids.length) {
                          notify(L("No low-risk info issues to bulk-resolve.", "مورد کم‌ریسکی برای حل گروهی نیست."), false);
                          return;
                        }
                        const note = (window.prompt(L("Bulk resolution note:", "یادداشت حل گروهی:")) ?? "").trim();
                        if (note.length < 3) return;
                        try {
                          const d = await platform.admin.qualityBulkResolve(ids, note);
                          notify(L(`Resolved ${d.resolved} low-risk issues.`, `${n(d.resolved)} مورد حل شد.`));
                          await loadQueue();
                        } catch (err) {
                          notify((err as Error).message, false);
                        }
                      }}
                    >
                      {L("Bulk-Resolve Info", "حل گروهی کم‌ریسک")}
                    </button>
                  </div>
                </div>
                {failedPanels.includes('quality') ? queueRetry : !queueLoaded ? <p role="status">{L("Loading…","در حال بارگذاری…")}</p> : issues.length === 0 ? (
                  <div style={{ padding: 12, fontSize: 12, color: "var(--as-muted)" }}>
                    {L("No quality alerts for this filter.", "مورد کیفیتی برای این فیلتر وجود ندارد.")}
                  </div>
                ) : (
                  issues.map((issue) => (
                    <div key={issue.id} className="as-perm-row">
                      <div className="as-perm-info">
                        <strong>
                          [{issue.severity.toUpperCase()}] {issue.name_latin || `#${issue.horse_id ?? 0}`} — {issue.issue_code}
                        </strong>
                        <small>{issue.message}</small>
                      </div>
                      <div style={{ display: "flex", gap: 5 }}>
                        {issue.horse_id && (
                          <button type="button" className="as-btn" style={{ minHeight: 30, padding: "2px 8px" }} onClick={() => { setZone("horses"); void selectHorseForEdit(issue.horse_id!); }}>
                            {L("Curate", "ویرایش اسب")}
                          </button>
                        )}
                        {issue.status !== "resolved" && (
                          <button
                            type="button"
                            className="as-btn emerald"
                            style={{ minHeight: 30, padding: "2px 8px" }}
                            onClick={async () => {
                              const note = (window.prompt(L("Resolution note:", "یادداشت حل (الزامی):")) ?? "").trim();
                              if (note.length < 3) return;
                              await platform.admin.qualityResolve(issue.id, note);
                              notify(L("Issue resolved.", "مورد حل شد."));
                              await loadQueue();
                            }}
                          >
                            {L("Resolve", "حل شد")}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ==================================================================== */}
      {/* ZONE 5: VIOLET — MULTI-ADMIN, CUSTOM ROLES & PER-USER OVERRIDES      */}
      {/* ==================================================================== */}
      {zone === "access" && (
        <section className="as-zone-panel" data-zone="access">
          <div className="as-zone-header">
            <div>
              <h2>⛨ {L("Multi-Admin Team, Custom Roles & Granular Matrix", "مدیریت ادمین‌ها، نقش‌های سفارشی و دسترسی دقیق")}</h2>
              <p>{L("Grant or deny individual permissions per staff user (Horses vs Humans vs Pedigree vs Approvals).", "تنظیم مجوزهای اختصاصی برای هر همکار (افزودن/ویرایش اسب‌ها، افراد، شجره و تأییدها).")}</p>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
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
                {L("Custom Roles", "نقش‌های سفارشی")} ({n(roles.length)})
              </button>
            </div>
          </div>

          {!can("user.read") && !can("user.manage") && !can("role.manage") ? (
            <div style={{ padding: 24, textAlign: "center" }}>
              🔒 {L("Your current role does not include team-management visibility (user.read).", "نقش فعلی شما مجوز مشاهده تیم مدیریت را ندارد.")}
            </div>
          ) : accessSubTab === "users" ? (
            <div className="as-split" data-mobile-pane={accessMobilePane}>
              <div className="as-list-col">
                {can("user.manage") && (
                  <button type="button" className="as-btn violet" onClick={() => setShowAddUser((v) => !v)}>
                    {showAddUser ? L("Cancel New Staff", "بستن فرم") : `+ ${L("Add Admin / Staff Member", "افزودن ادمین / همکار جدید")}`}
                  </button>
                )}

                {showAddUser && can("user.manage") && (
                  <form onSubmit={createStaffAccount} style={{ display: "grid", gap: 8, padding: 10, borderRadius: 10, background: "var(--as-bg)", border: "1px solid var(--zone-violet-border)" }}>
                    <input required placeholder={L("Full Name (e.g. Sara Karimi)", "نام و نام خانوادگی")} value={newUser.display_name} onChange={(e) => setNewUser({ ...newUser, display_name: e.target.value })} style={{ minHeight: 36, padding: "4px 8px", borderRadius: 8, border: "1px solid var(--as-line)" }} />
                    <input required type="email" dir="ltr" placeholder="staff@asb-ir.app" value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} style={{ minHeight: 36, padding: "4px 8px", borderRadius: 8, border: "1px solid var(--as-line)" }} />
                    <input required type="password" dir="ltr" minLength={12} placeholder={L("Password (min 12 chars)", "رمز عبور (حداقل ۱۲ کاراکتر)")} value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} style={{ minHeight: 36, padding: "4px 8px", borderRadius: 8, border: "1px solid var(--as-line)" }} />
                    <select value={newUser.custom_role_id} onChange={(e) => setNewUser({ ...newUser, custom_role_id: e.target.value })} style={{ minHeight: 36, padding: "4px 8px", borderRadius: 8, border: "1px solid var(--as-line)" }}>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>{isFa ? r.name_fa : r.name_en}</option>
                      ))}
                    </select>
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
                  {isFa ? "→ بازگشت به فهرست همکاران" : "← Back to Staff List"}
                </button>

                {selectedStaff && (
                  <>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <div>
                        <h3 style={{ margin: 0, color: "#6d28d9" }}>{selectedStaff.display_name}</h3>
                        <small style={{ color: "var(--as-muted)" }}>
                          {selectedStaff.email} · {L("Effective:", "دسترسی مؤثر:")} <strong>{n(selectedStaff.effective_permissions.length)}/{n(PERM_CATALOG.length)}</strong>
                        </small>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {isRealSuperAdmin && selectedStaff.id !== user.id && (
                          <button type="button" className="as-btn violet" onClick={() => setPreviewUserId(selectedStaff.id)}>
                            👁 {L("Preview as User", "پیش‌نمایش محیط کاربر")}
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

                    {/* Role Assignment + Password Reset */}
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

                    {/* Per-User Granular 3-State Override Matrix */}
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
                                  <strong>
                                    {isEffective ? "✓ " : "✕ "}
                                    {isFa ? perm.fa : perm.en}
                                  </strong>
                                  <small>{isFa ? perm.descFa : perm.descEn} ({perm.key})</small>
                                </div>
                                <div className="as-tri-toggle" role="group" aria-label={perm.key}>
                                  <button
                                    type="button"
                                    className={mode === "inherit" ? "is-inherit" : ""}
                                    disabled={!can("user.manage") || rbacBusy}
                                    onClick={() => void setUserPermOverride(selectedStaff, perm.key, "inherit")}
                                  >
                                    {L("Role", "نقش")}
                                  </button>
                                  <button
                                    type="button"
                                    className={mode === "allow" ? "is-allow" : ""}
                                    disabled={!can("user.manage") || rbacBusy}
                                    onClick={() => void setUserPermOverride(selectedStaff, perm.key, "allow")}
                                  >
                                    +{L("Allow", "مجاز")}
                                  </button>
                                  <button
                                    type="button"
                                    className={mode === "deny" ? "is-deny" : ""}
                                    disabled={!can("user.manage") || rbacBusy}
                                    onClick={() => void setUserPermOverride(selectedStaff, perm.key, "deny")}
                                  >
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
            /* Custom Roles Builder Sub-Tab */
            <div className="as-split" data-mobile-pane={accessMobilePane}>
              <div className="as-list-col">
                {can("role.manage") && (
                  <button type="button" className="as-btn violet" onClick={() => setShowAddRole((v) => !v)}>
                    {showAddRole ? L("Cancel", "بستن") : `+ ${L("Create Custom Role", "ساخت نقش سفارشی جدید")}`}
                  </button>
                )}

                {showAddRole && can("role.manage") && (
                  <form onSubmit={createCustomRole} style={{ display: "grid", gap: 8, padding: 10, borderRadius: 10, background: "var(--as-bg)", border: "1px solid var(--zone-violet-border)" }}>
                    <input required placeholder={L("Persian Role Name (e.g. ثبت‌کننده اسب عرب)", "نام فارسی نقش")} value={newRole.name_fa} onChange={(e) => setNewRole({ ...newRole, name_fa: e.target.value })} style={{ minHeight: 36, padding: "4px 8px", borderRadius: 8, border: "1px solid var(--as-line)" }} />
                    <input required placeholder={L("English Role Name (e.g. Arabian Clerk)", "نام انگلیسی نقش")} value={newRole.name_en} onChange={(e) => setNewRole({ ...newRole, name_en: e.target.value })} style={{ minHeight: 36, padding: "4px 8px", borderRadius: 8, border: "1px solid var(--as-line)" }} />
                    <select value={newRole.base_role} onChange={(e) => setNewRole({ ...newRole, base_role: e.target.value as AdminRbacRole["base_role"] })} style={{ minHeight: 36, padding: "4px 8px", borderRadius: 8, border: "1px solid var(--as-line)" }}>
                      <option value="editor">Base: editor</option>
                      <option value="admin">Base: admin</option>
                      <option value="owner">Base: owner</option>
                    </select>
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
                      <span className="as-item-avatar violet">⛨</span>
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
                  {isFa ? "→ بازگشت به فهرست نقش‌ها" : "← Back to Roles"}
                </button>
                {selectedRole && (
                  <>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <div>
                        <h3 style={{ margin: 0, color: "#6d28d9" }}>{isFa ? selectedRole.name_fa : selectedRole.name_en}</h3>
                        <small style={{ color: "var(--as-muted)" }}>{isFa ? selectedRole.description_fa : selectedRole.description_en}</small>
                      </div>
                      {can("role.manage") && !selectedRole.is_system && (
                        <button type="button" className="as-btn danger" disabled={rbacBusy} onClick={() => void deleteCustomRole(selectedRole.id)}>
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
                                style={{ width: 20, height: 20, accentColor: "#6d28d9" }}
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

      {/* ==================================================================== */}
      {/* ZONE 4B: NEWS, ARTICLES & READER COMMENTS MODERATION (ROSE)          */}
      {/* ==================================================================== */}
      {zone === "content" && (
        <section className="as-zone-panel" data-zone="content">
          <div className="as-zone-header">
            <div>
              <h2>✦ {L("News, Articles & Reader Comments Studio", "استودیو اخبار، مقالات و مدیریت دیدگاه‌ها")}</h2>
              <p>{L("Publish or archive newsroom reports and approve, hide, or delete community comments.", "انتشار یا بایگانی اخبار و مقالات خبرخانه و تأیید، مخفی‌سازی یا حذف دیدگاه خوانندگان.")}</p>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="as-btn rose" onClick={() => navigate("/newsroom/studio")}>✎ {L("Open Editorial Composer", "باز کردن ویرایشگر خبرخانه")}</button>
              <button type="button" className="as-btn" onClick={() => void loadContentModeration()} disabled={contentLoading}>{contentLoading ? "…" : L("Refresh", "تازه‌سازی")}</button>
            </div>
          </div>
          <div style={{ padding: 14, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className={`as-btn${contentSubTab === "comments" ? " rose" : ""}`} onClick={() => setContentSubTab("comments")}>{L("Reader Comments Queue", "صف مدیریت دیدگاه‌ها")} ({n(contentComments.length)})</button>
              <button type="button" className={`as-btn${contentSubTab === "posts" ? " rose" : ""}`} onClick={() => setContentSubTab("posts")}>{L("News & Articles Library", "آرشیو اخبار و مقالات")} ({n(contentPostsTotal || contentPosts.length)})</button>
            </div>
            {contentSubTab === "comments" ? (
              <div className="as-subsection" data-tint="rose">
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <strong>{L("Community Comment Moderation", "بررسی و انتشار دیدگاه‌های خوانندگان")}</strong>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {(["pending", "published", "hidden", "all"] as const).map((st) => (
                      <button key={st} type="button" className={`as-btn${commentFilter === st ? " rose" : ""}`} style={{ minHeight: 32, padding: "4px 10px", fontSize: 12 }} onClick={() => setCommentFilter(st)}>
                        {st === "pending" ? L("Pending", "در انتظار تأیید") : st === "published" ? L("Published", "منتشرشده") : st === "hidden" ? L("Hidden", "مخفی") : L("All", "همه")}
                      </button>
                    ))}
                  </div>
                </div>
                {contentLoading ? <div style={{ padding: 12, fontSize: 13 }}>{L("Loading comments…", "در حال بارگذاری دیدگاه‌ها…")}</div>
                  : contentComments.length === 0 ? <div style={{ padding: 12, fontSize: 13, color: "var(--as-muted)" }}>{L("No comments in this filter.", "دیدگاهی در این وضعیت وجود ندارد.")}</div>
                  : <div style={{ display: "grid", gap: 8, maxHeight: 460, overflowY: "auto" }}>
                    {contentComments.map((c) => (
                      <article key={c.id} className="as-list-item" style={{ cursor: "default", alignItems: "flex-start", flexWrap: "wrap" }}>
                        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 12 }}><strong>{c.author_name}</strong><span style={{ color: "var(--as-muted)" }}>· {c.post_id} · {c.status} · {c.created_at?.slice(0, 10)}</span></div>
                          <p dir="auto" style={{ margin: "6px 0 0", fontSize: 13, lineHeight: 1.5 }}>{c.body}</p>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {c.status !== "published" && <button type="button" className="as-btn emerald" style={{ minHeight: 32, padding: "4px 10px", fontSize: 12 }} disabled={contentBusyId === c.id} onClick={() => void handleModerateComment(c.id, "approve")}>✓ {L("Approve", "تأیید")}</button>}
                          {c.status !== "hidden" && <button type="button" className="as-btn" style={{ minHeight: 32, padding: "4px 10px", fontSize: 12 }} disabled={contentBusyId === c.id} onClick={() => void handleModerateComment(c.id, "hide")}>{L("Hide", "مخفی")}</button>}
                          <button type="button" className="as-btn danger" style={{ minHeight: 32, padding: "4px 10px", fontSize: 12 }} disabled={contentBusyId === c.id} onClick={() => void handleModerateComment(c.id, "delete")}>{L("Delete", "حذف")}</button>
                        </div>
                      </article>
                    ))}
                  </div>}
              </div>
            ) : (
              <div className="as-subsection" data-tint="rose">
                <strong>{L("Latest Newsroom Articles & News", "آخرین اخبار و مقالات خبرخانه")}</strong>
                {contentLoading ? <div style={{ padding: 12, fontSize: 13 }}>{L("Loading posts…", "در حال بارگذاری مقالات…")}</div>
                  : <div style={{ display: "grid", gap: 8, maxHeight: 480, overflowY: "auto" }}>
                    {contentPosts.map((post) => (
                      <article key={post.id} className="as-list-item" style={{ cursor: "default", flexWrap: "wrap" }}>
                        <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                          <strong dir="auto" style={{ display: "block", fontSize: 13 }}>{isFa ? (post.title_fa || post.title_en) : (post.title_en || post.title_fa)}</strong>
                          <small style={{ color: "var(--as-muted)" }}>{post.kind} · {post.status} · {(post.published_at || post.created_at || "").slice(0, 10)} · {post.cover_image_url ? "WebP ✓" : L("No cover", "بدون تصویر")}</small>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button type="button" className="as-btn" style={{ minHeight: 32, padding: "4px 10px", fontSize: 12 }} onClick={() => navigate(`/newsroom/${post.slug}`)}>{L("Read", "مشاهده")}</button>
                          <button type="button" className={`as-btn${post.status === "published" ? "" : " emerald"}`} style={{ minHeight: 32, padding: "4px 10px", fontSize: 12 }} disabled={contentBusyId === post.id} onClick={() => void handleTogglePostStatus(post)}>{post.status === "published" ? L("Archive", "بایگانی") : L("Publish", "انتشار")}</button>
                        </div>
                      </article>
                    ))}
                  </div>}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ZONE 6: AUDIT TIMELINE & EXISTING ADVANCED WORKBENCHES               */}
      {/* ==================================================================== */}
      {zone === "tools" && (
        <div style={{ display: "grid", gap: 14 }}>
          <section className="as-zone-panel" data-zone="tools">
            <div className="as-zone-header">
              <div>
                <h2>◈ {L("Database Health & Parity Status", "وضعیت سلامت و همگام‌سازی پایگاه داده")}</h2>
                <p>{L("Live canonical authority and multi-frontend synchronization overview.", "مرجع فعال پایگاه داده و وضعیت همگام‌سازی تمام رابط‌ها.")}</p>
              </div>
            </div>
            <div style={{ padding: 14, display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
              <div className="as-subsection" data-tint="teal"><small style={{ color: "var(--as-muted)" }}>{L("Active Authority", "مرجع فعال")}</small><strong style={{ fontSize: 15 }}>{dbHealth?.active || "turso"} ({dbHealth?.mode || "turso_primary_with_read_failover"})</strong></div>
              <div className="as-subsection" data-tint="emerald"><small style={{ color: "var(--as-muted)" }}>{L("Active Horses", "اسب‌های فعال")}</small><strong style={{ fontSize: 15 }}>{dbHealth?.horses != null ? n(dbHealth.horses) : "…"}</strong></div>
              <div className="as-subsection" data-tint="rose"><small style={{ color: "var(--as-muted)" }}>{L("Published News & Articles", "اخبار و مقالات")}</small><strong style={{ fontSize: 15 }}>{contentPostsTotal > 0 ? n(contentPostsTotal) : "…"}</strong></div>
            </div>
          </section>
          {can("audit.read") && (
            <section className="as-zone-panel">
              <div className="as-zone-header">
                <div>
                  <h2>⚙ {L("Chronological Audit Timeline", "تاریخچه دقیق تغییرات (ممیزی)")}</h2>
                  <p>{L("Every horse, human, role, and permission mutation is permanently logged.", "تمام تغییرات اسب‌ها، اشخاص، نقش‌ها و دسترسی‌ها به‌صورت دائمی ثبت می‌شوند.")}</p>
                </div>
                <button type="button" className="as-btn" onClick={() => platform.admin.audit().then((r) => setAudits(r.events))}>
                  {L("Refresh Log", "تازه‌سازی")}
                </button>
              </div>
              <div style={{ maxHeight: 340, overflowY: "auto" }}>
                {audits.length === 0 ? (
                  <div style={{ padding: 14, fontSize: 12, color: "var(--as-muted)" }}>{L("No audit events yet.", "رویداد ممیزی ثبت نشده است.")}</div>
                ) : (
                  audits.slice(0, 30).map((a) => (
                    <div key={a.id} className="as-perm-row">
                      <div className="as-perm-info">
                        <strong>{a.action} · {a.entity_type} #{a.entity_id}</strong>
                        <small>{a.actor || "system"} · {a.created_at}</small>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          <React.Suspense fallback={<div style={{ padding: 14 }}>{L("Loading security & tools…", "در حال بارگذاری ابزارها…")}</div>}>
            <AccountSecurityPanel platform={platform} locale={locale} scope={scope} />
            {can("audit.read") && <ProfessionalGrantWorkbench platform={platform} locale={locale} scope={scope} canRead={can("audit.read")} canManage={can("maintenance.run")} />}
            {can("content.manage") && <HeritageAdminAiSettings platform={platform} user={user} permissions={activePermissions} />}
            {(can("horse.edit") || can("quality.read")) && <HeritageDuplicateWorkbench key={scope} platform={platform} permissions={activePermissions} />}
            {(user.role === "admin" || user.role === "super_admin") && <HeritagePrivacyRedactionPanel platform={platform} user={user} />}
          </React.Suspense>
        </div>
      )}

      {/* ==================================================================== */}
      {/* FIXED COMPACT MOBILE THUMB NAVIGATION DOCK (<= 900px)                */}
      {/* ==================================================================== */}
      <nav className="as-mobile-dock" aria-label={L("Mobile Studio Navigation", "ناوبری موبایل استودیو")}>
        <button type="button" className={`as-dock-btn${zone === "overview" ? " is-active" : ""}`} data-zone="overview" onClick={() => setZone("overview")}>
          <span>◈</span>
          <span>{L("Home", "خلاصه")}</span>
        </button>
        <button type="button" className={`as-dock-btn${zone === "horses" ? " is-active" : ""}`} data-zone="horses" onClick={() => { setZone("horses"); setHorseMobilePane("list"); }}>
          <span>♞</span>
          <span>{L("Horses", "اسب‌ها")}</span>
        </button>
        <button type="button" className={`as-dock-btn${zone === "humans" ? " is-active" : ""}`} data-zone="humans" onClick={() => { setZone("humans"); setHumanMobilePane("list"); }}>
          <span>☺</span>
          <span>{L("Humans", "افراد")}</span>
        </button>
        <button type="button" className={`as-dock-btn${zone === "queue" ? " is-active" : ""}`} data-zone="queue" onClick={() => setZone("queue")}>
          <span>✓</span>
          <span>{L("Queue", "بررسی")}</span>
        </button>
        <button type="button" className={`as-dock-btn${zone === "access" ? " is-active" : ""}`} data-zone="access" onClick={() => { setZone("access"); setAccessMobilePane("list"); }}>
          <span>⛨</span>
          <span>{L("Access", "دسترسی")}</span>
        </button>
      </nav>
    </main>
  );
}
