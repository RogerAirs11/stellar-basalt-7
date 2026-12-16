-- R152: Additive Granular Multi-Admin RBAC & Per-User Permission Overrides
-- Tiny metadata tables only — zero scans or rewrites of horses/people/racing tables.

CREATE TABLE IF NOT EXISTS rbac_custom_roles (
  id TEXT PRIMARY KEY,
  name_fa TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description_fa TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  permissions_json TEXT NOT NULL,
  base_role TEXT NOT NULL DEFAULT 'editor' CHECK (base_role IN ('user','owner','editor','admin','super_admin')),
  is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0,1)),
  tone TEXT NOT NULL DEFAULT 'violet',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS rbac_user_overrides (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  custom_role_id TEXT NULL REFERENCES rbac_custom_roles(id) ON DELETE SET NULL,
  allow_permissions_json TEXT NOT NULL DEFAULT '[]',
  deny_permissions_json TEXT NOT NULL DEFAULT '[]',
  title_fa TEXT NOT NULL DEFAULT '',
  title_en TEXT NOT NULL DEFAULT '',
  updated_by_user_id TEXT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rbac_user_overrides_role ON rbac_user_overrides(custom_role_id);

INSERT OR IGNORE INTO rbac_custom_roles (
  id, name_fa, name_en, description_fa, description_en, permissions_json, base_role, is_system, tone
) VALUES
(
  'super_admin',
  'مدیر کل سامانه',
  'Super Admin',
  'دسترسی کامل به تمام بخش‌ها، ساخت نقش، مدیریت مدیران، اسب‌ها، اشخاص و بایگانی',
  'Full executive authority over registry records, custom roles, and staff permission overrides',
  '["horse.read","horse.create","horse.edit","horse.archive","person.read","person.create","person.edit","person.verify","person.archive","pedigree.read","pedigree.edit","relationship.read","relationship.edit","registry.export","claim.create","claim.read_own","claim.review","change.create","change.read_own","change.review","quality.read","audit.read","maintenance.run","content.manage","user.read","user.manage","role.manage"]',
  'super_admin',
  1,
  'violet'
),
(
  'registrar_admin',
  'مدیر ثبت و انساب',
  'Registrar Admin',
  'مدیریت کامل اسب‌ها، افراد، شجره‌نامه و تأیید صف بررسی بدون تغییر ساختار نقش‌ها',
  'Full horse, human, pedigree, and review-queue authority without role-architecture management',
  '["horse.read","horse.create","horse.edit","horse.archive","person.read","person.create","person.edit","person.verify","person.archive","pedigree.read","pedigree.edit","relationship.read","relationship.edit","registry.export","claim.create","claim.read_own","claim.review","change.create","change.read_own","change.review","quality.read","audit.read","maintenance.run","content.manage","user.read"]',
  'admin',
  1,
  'emerald'
),
(
  'horse_human_editor',
  'ویرایشگر اسب و اشخاص',
  'Horse & Human Curator',
  'افزودن و ویرایش اسب‌ها، مالکان و شجره‌نامه بدون اجازه بایگانی یا حذف',
  'Add and edit horses, humans, and pedigree links without archive/delete access',
  '["horse.read","horse.create","horse.edit","person.read","person.create","person.edit","pedigree.read","pedigree.edit","relationship.read","relationship.edit","claim.create","claim.read_own","change.create","change.read_own","quality.read","audit.read"]',
  'editor',
  0,
  'emerald'
),
(
  'human_directory_specialist',
  'مسئول پرونده اشخاص و مالکان',
  'Human Directory Specialist',
  'دسترسی متمرکز برای ثبت، ویرایش و تأیید مالکان و پرورش‌دهندگان و مشاهده اسب‌ها',
  'Focused write & verification access for humans while reading horses and lineage',
  '["horse.read","pedigree.read","relationship.read","relationship.edit","person.read","person.create","person.edit","person.verify","quality.read"]',
  'editor',
  0,
  'indigo'
),
(
  'data_entry_clerk',
  'اپراتور ثبت اولیه',
  'Data Entry Assistant',
  'تنها مجاز به افزودن اسب یا شخص جدید و پیشنهاد اصلاح؛ بدون ویرایش مستقیم رکوردهای قبلی',
  'Can register new horses and humans or submit proposals, cannot alter existing records',
  '["horse.read","horse.create","person.read","person.create","pedigree.read","relationship.read","claim.create","claim.read_own","change.create","change.read_own"]',
  'editor',
  0,
  'amber'
),
(
  'auditor_viewer',
  'ناظر و بازرس (فقط خواندنی)',
  'Read-Only Auditor',
  'مشاهده پرونده‌ها، شاخص‌های کیفیت و تاریخچه کامل تغییرات بدون امکان ویرایش',
  'Inspect records, completeness metrics, and audit logs without write privileges',
  '["horse.read","person.read","pedigree.read","relationship.read","quality.read","audit.read","user.read"]',
  'editor',
  1,
  'slate'
);
