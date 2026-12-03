'use strict';
(() => {
  const COPY = {
  "title": [
    "اطلس طرح‌وارهٔ پایگاه داده | سامانهٔ ثبت اسب",
    "Database Schema Atlas | Equine Registry"
  ],
  "brand": [
    "سامانهٔ ثبت اسب",
    "Equine Registry"
  ],
  "subbrand": [
    "مرجع فنی · معماری داده",
    "TECHNICAL REFERENCE · DATA ARCHITECTURE"
  ],
  "skip": [
    "رفتن به محتوای اصلی",
    "Skip to main content"
  ],
  "snapshot": [
    "تصویر ساختاری · فقط‌خواندنی",
    "STRUCTURAL SNAPSHOT · READ ONLY"
  ],
  "print": [
    "چاپ / PDF",
    "Print / PDF"
  ],
  "navLabel": [
    "بخش‌های اطلس",
    "Atlas sections"
  ],
  "navOverview": [
    "نمای کلی",
    "Overview"
  ],
  "navModel": [
    "نقشهٔ روابط",
    "Relationship map"
  ],
  "navDictionary": [
    "کاوش طرح‌واره",
    "Schema explorer"
  ],
  "navEvidence": [
    "شواهد و محدودیت‌ها",
    "Evidence & limits"
  ],
  "navMethod": [
    "روش و واژه‌نامه",
    "Methods & glossary"
  ],
  "sideTitle": [
    "ساختار روشن؛ ادعای سنجیده.",
    "Visible structure. Measured claims."
  ],
  "sideNote": [
    "این مرجع عمومی است؛ پیوندِ فهرست‌نشده به معنای دسترسی خصوصی نیست.",
    "This reference is public. An unlisted URL is not private access."
  ],
  "json": [
    "دریافت طرح‌واره · JSON",
    "Download schema · JSON"
  ],
  "csv": [
    "دریافت فرهنگ داده · CSV",
    "Download dictionary · CSV"
  ],
  "eyebrow": [
    "اطلس پایگاه داده",
    "THE DATABASE ATLAS"
  ],
  "edition": [
    "نمایش ۰۳ · ساختار D1 / SQLite",
    "INTERFACE 03 · D1 / SQLite STRUCTURE"
  ],
  "headline": [
    "پشت صحنهٔ داده‌ها، بدون ابهام.",
    "Behind the data. Without the guesswork."
  ],
  "intro": [
    "مرجعی برای پژوهشگران و متخصصان: جدول‌ها، ستون‌ها، کلیدها و روابطِ اظهارشده را بررسی کنید؛ با تفکیک صریحِ ساختار، شواهد و واقعیتِ تأییدشده.",
    "A reference for researchers and engineers: inspect tables, columns, keys and declared relationships—with structure, evidence and verified facts kept explicitly separate."
  ],
  "tagStructure": [
    "فقط فرادادهٔ ساختاری",
    "Structural metadata only"
  ],
  "tagNoRows": [
    "بدون نمایش رکوردها",
    "No registry records"
  ],
  "tagOffline": [
    "بدون پرس‌وجو از پایگاه زنده",
    "No live database queries"
  ],
  "statTables": [
    "جدول در دامنهٔ ثبت‌شده",
    "TABLES IN CAPTURED SCOPE"
  ],
  "statColumns": [
    "ستون",
    "COLUMNS"
  ],
  "statFk": [
    "پیوند ستونیِ کلید خارجی",
    "FK COLUMN LINKS"
  ],
  "statDomains": [
    "حوزهٔ موضوعی",
    "SUBJECT DOMAINS"
  ],
  "loading": [
    "در حال بارگذاری تصویر ساختاری تاریخ‌دار…",
    "Loading the versioned structural snapshot…"
  ],
  "modelKicker": [
    "۰۱ / مدل و روابط",
    "01 / MODEL & RELATIONSHIPS"
  ],
  "modelTitle": [
    "یک هویت؛ چند لایهٔ شواهد.",
    "One identity. Several layers of evidence."
  ],
  "modelText": [
    "این نقشه گزیده‌ای از کلیدهای خارجیِ اظهارشده است، نه نمودار کامل موجودیت–رابطه. وجود رابطهٔ والد–فرزند، اثبات نسب زیستی نیست.",
    "This is a selection of declared foreign keys, not a complete entity–relationship diagram. A parent–child edge does not prove biological parentage."
  ],
  "graphTitle": [
    "روابط منتخب پیرامون جدول horses",
    "Selected relationships around horses"
  ],
  "graphDesc": [
    "جدول horses برای father_id و mother_id به خودش ارجاع می‌دهد. شواهد هویتی، پیوند اشخاص، نتایج رقابت، مشاهدات منبع و آزمون‌های ژنتیکی به horses ارجاع دارند. جدول horse_people به people نیز ارجاع دارد.",
    "horses references itself through father_id and mother_id. Identifiers, people links, competition results, source observations and genetic tests reference horses. horse_people also references people."
  ],
  "graphCaption": [
    "پیکان از جدولِ ارجاع‌دهنده به جدولِ مقصد می‌رود. نمودار گزینشی است؛ همهٔ پیوندها در کاوشگر آمده‌اند. در گوشی، نقشه را درون کادر به چپ و راست پیمایش کنید.",
    "Arrows run from referencing table to referenced target. This map is selective; open a table for its full declared relationship inventory."
  ],
  "dictKicker": [
    "۰۲ / فرهنگ دادهٔ تعاملی",
    "02 / INTERACTIVE DATA DICTIONARY"
  ],
  "dictTitle": [
    "از نام ستون تا رابطهٔ دقیق.",
    "From a column name to its exact relationship."
  ],
  "dictText": [
    "نام‌های فنی بدون ترجمه حفظ می‌شوند. توضیح‌های فارسی برای تفسیر ساختارند، نه گواهِ وجود داده یا صحت محتوای آن.",
    "Technical identifiers stay unchanged. Explanations interpret structure; they do not certify data population or correctness."
  ],
  "searchLabel": [
    "جست‌وجوی جدول یا ستون",
    "Find a table or column"
  ],
  "searchPlaceholder": [
    "مثلاً horses، ریزتراشه، birth_year…",
    "Try horses, microchip_no, birth_year…"
  ],
  "domainLabel": [
    "حوزهٔ موضوعی",
    "Subject domain"
  ],
  "allDomains": [
    "همهٔ حوزه‌ها",
    "All domains"
  ],
  "tableSelectLabel": [
    "رفتن مستقیم به جدول",
    "Jump to a table"
  ],
  "tableBrowser": [
    "فهرست جدول‌ها",
    "Table list"
  ],
  "listHint": [
    "فهرست درون همین کادر پیمایش می‌شود؛ انتخاب جدول، جزئیات را باز می‌کند.",
    "Scroll inside this list; choose a table to inspect its details."
  ],
  "noJs": [
    "برای کاوش تعاملی، JavaScript را فعال کنید. فایل JSON بدون آن نیز قابل دریافت است. این صفحه به سرویس خارجی وابسته نیست.",
    "Enable JavaScript for the explorer. The JSON remains downloadable without it. This page does not require external services."
  ],
  "evidenceKicker": [
    "۰۳ / شواهد، نه قطعیتِ ساختگی",
    "03 / EVIDENCE, NOT FALSE CERTAINTY"
  ],
  "evidenceTitle": [
    "کامل بودن، یک عدد نیست.",
    "Completeness is not one number."
  ],
  "evidenceIntro": [
    "اعداد زیر مشاهداتِ ممیزیِ تاریخ‌دار هستند، نه شمارندهٔ زنده. توضیح منشأ یک اختلاف، تأیید تصمیم تاریخی نیست.",
    "The figures below are dated audit observations, not live counters. Explaining a discrepancy does not validate a historical decision."
  ],
  "driftLabel": [
    "اختلاف دسترس‌پذیری",
    "AVAILABILITY DISAGREEMENTS"
  ],
  "driftText": [
    "۱٬۱۲۳ شناسهٔ مشترک در D1 عمومی و در مقایسهٔ ذخیره‌شدهٔ Supabase غیردردسترس بودند. ردّ آن‌ها در گزارش ادغام‌های تاریخی یافت شد؛ صحت تک‌تک ادغام‌ها هنوز احراز نشده است.",
    "1,123 common IDs were public in D1 but unavailable in the saved Supabase comparison. Historical merge logs explain their origin; they do not validate every merge."
  ],
  "factsLabel": [
    "مشاهدهٔ منسوب به منبع",
    "ATTRIBUTED SOURCE FACTS"
  ],
  "factsText": [
    "۸٬۰۰۰ مشاهده برای ۴٬۰۴۳ اسب، با خواندنِ مجددِ دقیق پس از ورود. این یک بخش از داده‌هاست؛ مشاهدات ۱۸–۱۹ اکتبرند، نه تضمین تازگی امروز یا حقیقتِ مرجع.",
    "8,000 observations for 4,043 horses, with exact import readback. This is a partial batch from October 18–19, not a current-source or canonical-truth certificate."
  ],
  "findingsLabel": [
    "یافتهٔ باز برای بررسی",
    "OPEN REVIEW FINDINGS"
  ],
  "findingsText": [
    "۱٬۱۲۳ موردِ دسترس‌پذیری به‌علاوهٔ ۲ موردِ مادری. این عدد، کل خطاهای کیفیت پایگاه نیست. از روی نامِ مشترک، ادغام خودکار انجام نمی‌دهیم.",
    "1,123 availability cases plus two maternal cases. This is not the total count of all database quality issues. Shared names do not authorize automatic merges."
  ],
  "limitsTitle": [
    "محدودیت‌های شناخته‌شده",
    "Known limitations"
  ],
  "limitsText": [
    "اختلاف‌های والد و تاریخ، ۱٬۰۲۵ شناسهٔ فقط در Turso و احراز تازگیِ محتوای جست‌وجو و تحلیل‌ها همچنان نیازمند بررسی‌اند. برابری تعداد رکوردها، برابری محتوا نیست. این اطلس، مجوز انتشار دادهٔ خصوصی یا ابزار همگام‌سازی نیست.",
    "Parent/date differences, 1,025 Turso-only IDs and search/analytics content freshness remain under review. Equal row counts do not establish equal content. This atlas is neither permission to publish private data nor a synchronization tool."
  ],
  "methodKicker": [
    "۰۴ / روش، دامنه و بازتولیدپذیری",
    "04 / METHODS, SCOPE & REPRODUCIBILITY"
  ],
  "methodTitle": [
    "چه چیزی را می‌توان نتیجه گرفت؟",
    "What can you actually conclude?"
  ],
  "methodATitle": [
    "ساختار اندازه‌گیری‌شده",
    "Measured structure"
  ],
  "methodAText": [
    "فرادادهٔ sqlite_master از D1 ثبت و آفلاین در SQLite بازسازی شده است. ستون‌ها، کلیدهای خارجی و نمایه‌ها با PRAGMA بررسی می‌شوند. مولد در برابر DDL پشتیبانی‌نشده متوقف می‌شود؛ ستون فرضی نمی‌سازد.",
    "Captured D1 sqlite_master metadata is reconstructed offline in SQLite. PRAGMA supplies columns, foreign keys and indexes. Unsupported DDL stops the generator; it does not invent columns."
  ],
  "methodBTitle": [
    "دامنهٔ صریح، نه پوششِ ادعایی",
    "Explicit scope, not implied coverage"
  ],
  "methodBText": [
    "جدول‌های برنامه و جدول‌های مجازی در دامنه‌اند. اجزای داخلی ارائه‌دهنده، آثار مهاجرت/آزمون، جدول‌های سایهٔ FTS، نماها و بدنهٔ تریگرها حذف شده‌اند. شرطِ نمایهٔ جزئی و عبارتِ نمایه نمایش داده نمی‌شود؛ نام آن به‌تنهایی راهبرد بهینه‌سازی را ثابت نمی‌کند.",
    "Application and virtual tables are included. Provider internals, migration/test artifacts, FTS shadow tables, views and trigger bodies are excluded. Partial-index predicates and index expressions are not shown; index names alone do not prove an optimization strategy."
  ],
  "methodCTitle": [
    "ساختار عمومی؛ رکوردها خصوصی می‌مانند",
    "Public structure; records remain outside this page"
  ],
  "methodCText": [
    "هیچ مقدارِ رکورد اسب، مالک، پزشکی، حساب یا اعتبارنامه در این صفحه نیست. اتصال مستقیم، کنسول SQL و درون‌نگری دلخواه وجود ندارد. فهرست‌نشده بودنِ پیوند، کنترل دسترسی نیست.",
    "No horse, owner, medical, account or credential row values are included. There is no direct database connection, SQL console or arbitrary introspection. An unlisted URL is not access control."
  ],
  "methodDTitle": [
    "تصویر تاریخ‌دار، نه پایگاه زنده",
    "Dated snapshot, not live introspection"
  ],
  "methodDText": [
    "هش ساختاری، همین فراداده را شناسایی می‌کند؛ نه رکوردها را. وجود جدول به معنای پیاده‌سازی یا پُر بودن قابلیت نیست. کلید خارجیِ اظهارشده، اثبات اجرای قید در همهٔ مسیرها یا صحت نسب زیستی نیست.",
    "The structural hash identifies this metadata, not row contents. A table does not prove a feature is populated or operational. A declared FK does not prove enforcement on every write path or biological accuracy."
  ],
  "glossaryTitle": [
    "واژه‌نامهٔ فنی کوتاه",
    "Technical glossary"
  ],
  "glossaryPK": [
    "کلید اصلی (PK): شناسهٔ ردیف؛ ترتیبِ اجزای کلید مرکب جداگانه نمایش داده می‌شود.",
    "Primary key (PK): row identity; composite-key component order is shown separately."
  ],
  "glossaryFK": [
    "کلید خارجی (FK): ارجاعِ اظهارشده از ستونِ مبدأ به مقصد. عدد ۲۵۳ شمارِ پیوندهای ستونی است، نه لزوماً تعداد قیدها یا روابط مستقل.",
    "Foreign key (FK): a declared source-to-target reference. 253 counts column links, not necessarily independent constraints or relationships."
  ],
  "glossaryIndex": [
    "نمایه (Index): ساختار کمکیِ دسترسی؛ unique یکتایی و partial جزئی بودن را نشان می‌دهد. وجود نمایه، استفادهٔ واقعی در برنامهٔ اجرای پرس‌وجو را ثابت نمی‌کند.",
    "Index: an access structure; unique and partial describe its declaration. Presence does not prove that a query planner uses it."
  ],
  "glossaryNull": [
    "NULL یعنی مقدارِ ناموجود/نامعلوم، نه رشتهٔ خالی یا صفر. ستون NOT NULL فقط پرچمِ اظهارشده را نشان می‌دهد؛ قواعد کلید اصلی در SQLite مستقل و وابسته به نوع جدول‌اند.",
    "NULL is missing/unknown, not an empty string or zero. NOT NULL shows the declared flag; SQLite primary-key nullability has separate table/type-dependent rules."
  ],
  "capturedLabel": [
    "زمان ثبت فراداده · میلادی / UTC",
    "METADATA CAPTURE · UTC"
  ],
  "engineLabel": [
    "موتورِ ثبت‌شده",
    "CAPTURED ENGINE"
  ],
  "hashLabel": [
    "هش ساختاری · SHA-256",
    "STRUCTURAL HASH · SHA-256"
  ],
  "exclusions": [
    "اشیای داخلی/فیزیکیِ خارج از دامنه",
    "Excluded physical/internal objects"
  ],
  "footer": [
    "ساختار مشاهده‌پذیر است؛ حقیقت به شواهد نیاز دارد.",
    "Structure is observable. Truth needs evidence."
  ],
  "loadingDetail": [
    "جزئیات جدول پس از بارگذاری نمایش داده می‌شود.",
    "Table details will appear after loading."
  ],
  "retry": [
    "تلاش دوباره",
    "Retry"
  ],
  "clear": [
    "پاک کردن جست‌وجو",
    "Clear search"
  ]
};
  const $ = (id) => document.getElementById(id);
  const domainsFa = ['ثبت و تبارنامه','مسابقه و رقابت','شواهد و کیفیت','جست‌وجو و تحلیل','مراقبت و ژنتیک','اعتماد و دسترسی','رسانه و انتشار','تجارت و خدمات','حساب‌ها و عملیات'];
  const descriptionsFa = {
    horses:'گره‌های هویتِ مرجع و تبارنامه. father_id و mother_id به همین جدول ارجاع می‌دهند؛ این پیوند به‌تنهایی اثبات نسب زیستی نیست.',
    horse_public_source_details:'مشاهدات محدود و منسوب به منبع؛ جدا از فیلدهای پذیرفته‌شدهٔ مرجع نگه‌داری می‌شوند.',
    horse_public_source_basis:'ردهٔ بررسی‌شدهٔ پیوند با نمایهٔ منبع؛ مقدارِ شناسه‌های خصوصی در یادداشت عمومی منتشر نمی‌شود.',
    horse_identifiers:'شواهد هویتی با فضای نام مشخص. مقدارِ شناسه‌ها جزو این اطلس نیست.',
    horse_merges:'منشأ ادغام‌های برگشت‌پذیر. ممکن است کارهای گروهی قدیمی در این دفتر ثبت نشده باشند.',
    horse_lifecycle_events:'مدل رویدادهای چرخهٔ حیات؛ وجود طرح‌واره، پوشش تاریخی داده‌ها را تضمین نمی‌کند.',
    source_imports:'دفتر منشأ، هش و وضعیت تکمیلِ هر بستهٔ ورود. تکمیل یک بسته به معنای کامل بودن همهٔ منابع نیست.',
    asb_rating_event_evidence:'شواهد منسوب به منبعِ رویدادهای امتیازدهی، بدون حذف اطلاعات؛ متمایز از سابقهٔ پذیرفته‌شدهٔ حرفه‌ای.',
    asb_rating_event_occurrences:'نگاشت رخدادهای ردیفِ منبع؛ تکرارها حفظ می‌شوند و شواهد در هم ادغام نمی‌شوند.',
    horse_search_source:'اسناد مشتق‌شدهٔ جست‌وجو. برابری تعداد ردیف‌ها، تازگی محتوای سند را احراز نمی‌کند.',
    registry_serving_counts:'شتاب‌دهندهٔ شمارش با نگه‌داری تراکنشی؛ گواهِ تازگی محتوا یا منبع نیست.',
    registry_public_facet_state:'حافظهٔ نهانِ فیلترهای عمومی با بازبینیِ ابطالِ تراکنشی و شناسهٔ دورهٔ نصب؛ گواهِ تازگی تحلیل‌ها یا جست‌وجوی عمومی نیست.',
    registry_state:'نشان‌های نسل داده. پرچم قدیمیِ تازگی باید با کنترل‌های جاریِ مخاطب و محتوا سنجیده شود.',
    users:'مدل حساب کاربری. این مرجع فقط ساختار را نشان می‌دهد؛ نه رکورد حساب یا اعتبارنامه.'
  };
  const words = {
    columns:['ستون','columns'],links:['پیوند ستونی FK','FK column links'],indexes:['نمایه','indexes'],physical:['جدول فیزیکی','Physical table'],virtual:['جدول مجازی','Virtual table'],
    columnHead:['ستون / کلید','Column / key'],typeHead:['نوعِ اظهارشده','Declared type'],nullHead:['NOT NULL¹','NOT NULL¹'],defaultHead:['پیش‌فرض²','Default²'],
    yes:['بله','Yes'],no:['خیر','No'],untyped:['بدون نوع اظهارشده','untyped'],omitted:['عبارت/مقدار حذف شده','literal/expression omitted'],
    outgoing:['ارجاع‌های خروجی','OUTGOING RELATIONSHIPS'],incoming:['ارجاع‌های ورودی','INCOMING RELATIONSHIPS'],indexHeading:['نمایه‌های اظهارشده','DECLARED INDEXES'],
    noOutgoing:['کلید خارجی‌ای در این دامنه اظهار نشده است؛ پیوندهای سطح برنامه همچنان ممکن‌اند.','No declared foreign keys in this scope. Application-level links may still exist.'],
    noIncoming:['ارجاع ورودیِ اظهارشده‌ای در دامنهٔ ثبت‌شده نیست.','No declared incoming foreign keys in the captured scope.'],
    noIndexes:['نمایهٔ جداگانه‌ای گزارش نشده است. INTEGER PRIMARY KEY ممکن است از درخت rowid استفاده کند؛ نمایه‌گذاری جدول مجازی وابسته به موتور است.','No separate indexes reported. INTEGER PRIMARY KEY may use the rowid B-tree; virtual-table indexing is engine-specific.'],
    columnNote:['¹ پرچمِ اظهارشدهٔ NOT NULL است، نه نتیجه‌گیری دربارهٔ تهی‌پذیریِ کلید اصلی. قواعد INTEGER PRIMARY KEY / rowid، جدول WITHOUT ROWID و کلید مرکب در SQLite متفاوت‌اند. ² «—» یعنی پیش‌فرض صریح وجود ندارد؛ مقدارها/عبارت‌های غیرساختاری حذف شده‌اند.','¹ Declared NOT NULL flag, not an inference about primary-key nullability. SQLite INTEGER PRIMARY KEY / rowid, WITHOUT ROWID tables and composite keys differ. ² — means no explicit default; non-structural literals/expressions are omitted.'],
    empty:['جدولی مطابق جست‌وجو نیست. نام ستون یا حوزهٔ دیگری را امتحان کنید.','No matching tables. Try another column name or domain.'],
    unavailable:['تصویر ساختاری در دسترس نیست.','The snapshot is unavailable.'],
    failed:['بارگذاری تصویر ساختاری ناموفق بود. از دریافت JSON یا دکمهٔ تلاش دوباره استفاده کنید.','The schema snapshot could not be loaded. Use the JSON download or retry.'],
    noLiveFallback:['این صفحه برای جبران خطا به پایگاه زنده پرس‌وجو نمی‌فرستد.','This page does not fall back to querying the live database.'],
    generic:['توضیح حوزه‌ای: مدلِ این حوزه در برنامه. از ساختار، وجود رکورد یا عمومی بودن آن نتیجه نمی‌شود.','Domain-level description: an application model in this subject area. Structure does not imply population or public accessibility.']
  };
  let locale = 'fa', snapshot = null, selected = 'horses', failed = false, loading = false;
  // Persian by default, independent of browser locale. Only an explicit URL choice
  // selects English. No cookies/localStorage; language stays in the shareable URL.
  try { if (new URL(location.href).searchParams.get('lang') === 'en') locale = 'en'; } catch { /* keep Persian */ }
  const idx = () => locale === 'fa' ? 0 : 1;
  const t = (key) => (COPY[key] || words[key])[idx()];
  const number = (value) => new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US').format(value);
  const domainName = (domain) => locale === 'fa' ? domainsFa[snapshot.domains.indexOf(domain)] || domain : domain;
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text != null) n.textContent = String(text); if (cls) n.className = cls; return n; };
  const option = (label, value) => { const n = document.createElement('option'); n.textContent = label; n.value = value; return n; };
  const identifier = (text) => { const n=el('bdi',text);n.dir='ltr';return n; };
  const normalize = (text) => String(text).toLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\u200c\u200e\u200f]/g,' ').replace(/\s+/g,' ').trim();
  function updateUrl(hash) {
    try {
      const url = new URL(location.href);url.searchParams.set('lang',locale);if(hash !== undefined)url.hash=hash;
      history.replaceState(null,'',url.pathname+url.search+url.hash);
    } catch { /* Opaque-origin/offline previews may forbid History API; keep the UI usable. */ }
  }
  function choose(name, focus = false) {
    if (!snapshot.tables.some(table => table.name === name)) return;
    selected=name; updateUrl('table/'+encodeURIComponent(name)); renderList();renderDetail();$('table-select').value=selected;
    if(focus){ if(matchMedia('(max-width: 760px)').matches)$('table-browser').open=false; const detail=$('table-detail');detail.focus({preventScroll:true});detail.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'}); }
  }
  function tableLink(name,label) {
    if (!snapshot.tables.some(table=>table.name===name))return identifier(label||name);
    const b=el('button',label||name,'relation-link');b.type='button';b.dir='ltr';b.addEventListener('click',()=>choose(name,true));return b;
  }
  function renderList() {
    const q=normalize($('search').value),domain=$('domain').value;
    const aliases={'ریزتراشه':'microchip','میکروچیپ':'microchip','پدر':'father','مادر':'mother','سال تولد':'birth_year','شناسه':'identifier','کیفیت':'quality','تبارنامه':'pedigree','منبع':'source'};
    const technical=aliases[q]||q;
    const rows=snapshot.tables.filter(table=>(!domain||table.domain===domain)&&(!q||normalize(table.name+' '+table.columns.map(c=>c.name).join(' ')).includes(technical)||normalize(domainName(table.domain)+' '+(descriptionsFa[table.name]||'')).includes(q)));
    $('result-count').textContent=locale==='fa'?number(rows.length)+' از '+number(snapshot.tables.length)+' جدول':number(rows.length)+' of '+number(snapshot.tables.length)+' tables';
    $('table-list').replaceChildren();
    if(!rows.length)$('table-list').append(el('p',t('empty'),'empty'));
    for(const table of rows){const b=el('button');b.type='button';b.setAttribute('aria-current',String(table.name===selected));b.append(identifier(table.name),el('small',number(table.columns.length)+' '+t('columns')+' · '+number(table.foreignKeys.length)+' '+t('links')));b.addEventListener('click',()=>choose(table.name,true));$('table-list').append(b);}
  }
  function renderDetail() {
    const table=snapshot.tables.find(x=>x.name===selected),detail=$('table-detail');detail.replaceChildren();
    const title=el('h3');title.append(identifier(table.name));
    detail.append(el('span',domainName(table.domain),'table-domain'),title,el('p',locale==='fa'?(descriptionsFa[table.name]||t('generic')):table.description));
    const meta=el('div',null,'table-meta');[number(table.columns.length)+' '+t('columns'),number(table.foreignKeys.length)+' '+t('links'),number(table.indexes.length)+' '+t('indexes'),t(table.virtual?'virtual':'physical')].forEach(label=>meta.append(el('span',label)));detail.append(meta,el('h4',t('columns')));
    const scroll=el('div',null,'data-scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label',locale==='fa'?'ستون‌های '+table.name:'Columns of '+table.name);
    const grid=el('table',null,'columns'),head=el('thead'),headings=el('tr');
    for(const key of ['columnHead','typeHead','nullHead','defaultHead']){const th=el('th',t(key));th.scope='col';headings.append(th);}head.append(headings);grid.append(head);const body=el('tbody');
    for(const col of table.columns){const row=el('tr'),name=el('td'),code=el('code',col.name);code.dir='ltr';name.append(code);
      if(col.primaryKeyOrder)name.append(el('span','PK '+col.primaryKeyOrder,'badge pk'));
      if(table.foreignKeys.some(f=>f.from===col.name))name.append(el('span','FK','badge'));
      const type=el('td');type.append(identifier(col.type||t('untyped')));
      const def=el('td');if(col.default===null)def.textContent='—';else if(col.default==='[literal/expression omitted]')def.textContent=t('omitted');else def.append(identifier(col.default));
      row.append(name,type,el('td',t(col.notNull?'yes':'no')),def);body.append(row);
    }
    grid.append(body);scroll.append(grid);detail.append(scroll,el('p',t('columnNote'),'caption'),el('h4',t('outgoing')));
    if(!table.foreignKeys.length)detail.append(el('p',t('noOutgoing')));
    for(const fk of table.foreignKeys){const row=el('div',null,'relationship');row.dir='ltr';row.append(identifier(fk.from+' → '),tableLink(fk.table,fk.table+'.'+(fk.to||'[PK]')),el('small','ON DELETE '+fk.onDelete+' · ON UPDATE '+fk.onUpdate+' · constraint '+fk.id+' · sequence '+fk.sequence));detail.append(row);}
    detail.append(el('h4',t('incoming')));const incoming=snapshot.tables.flatMap(source=>source.foreignKeys.filter(fk=>fk.table===table.name).map(fk=>({source,fk})));
    if(!incoming.length)detail.append(el('p',t('noIncoming')));
    for(const {source,fk} of incoming){const row=el('div',null,'relationship');row.dir='ltr';row.append(tableLink(source.name,source.name+'.'+fk.from),identifier(' → '+table.name+'.'+(fk.to||'[PK]')));detail.append(row);}
    detail.append(el('h4',t('indexHeading')));if(!table.indexes.length)detail.append(el('p',t('noIndexes')));
    for(const index of table.indexes){const row=el('div',null,'index-row');row.dir='ltr';row.append(identifier(index.name),el('small',index.columns.join(', ')+' · '+(index.unique?'UNIQUE':'non-unique')+(index.partial?' · partial (predicate omitted)':'')+' · origin '+index.origin));detail.append(row);}
  }
  function renderFailure(){ $('load-state').textContent=t('failed');$('result-count').textContent=t('unavailable');$('table-detail').replaceChildren(el('h3',t('unavailable')),el('p',t('noLiveFallback')));$('retry').hidden=false; }
  function applyLanguage() {
    document.documentElement.lang=locale;document.documentElement.dir=locale==='fa'?'rtl':'ltr';document.title=t('title');
    document.querySelectorAll('[data-i18n]').forEach(n=>{n.textContent=t(n.dataset.i18n);});
    document.querySelectorAll('[data-i18n-aria]').forEach(n=>n.setAttribute('aria-label',t(n.dataset.i18nAria)));
    $('language').textContent=locale==='fa'?'English':'فارسی';$('language').lang=locale==='fa'?'en':'fa';$('language').setAttribute('aria-label',locale==='fa'?'Switch to English':'تغییر زبان به فارسی');
    $('search').placeholder=t('searchPlaceholder');$('clear-search').setAttribute('aria-label',t('clear'));$('csv').textContent=t('csv');$('retry').textContent=t('retry');
    $('table-list').setAttribute('aria-label',locale==='fa'?'جدول‌های طرح‌واره':'Schema tables');$('stats').setAttribute('aria-label',locale==='fa'?'خلاصهٔ ساختار':'Structural summary');
    if(!snapshot){$('load-state').textContent=t('loading');if(failed)renderFailure();return;}
    const chosenDomain=$('domain').value;$('domain').replaceChildren(option(t('allDomains'),''));
    for(const domain of snapshot.domains)$('domain').append(option(domainName(domain),domain));$('domain').value=chosenDomain;
    $('table-select').replaceChildren();for(const table of snapshot.tables)$('table-select').append(option(table.name,table.name));$('table-select').value=selected;$('table-select').disabled=false;
    const stats=[snapshot.tables.length,snapshot.tables.reduce((n,t)=>n+t.columns.length,0),snapshot.tables.reduce((n,t)=>n+t.foreignKeys.length,0),snapshot.domains.length];$('stats').querySelectorAll('strong').forEach((n,i)=>n.textContent=number(stats[i]));
    // UTC/Gregorian is explicit, so dates never silently change calendar across locales.
    $('captured').textContent=new Date(snapshot.capturedAt).toISOString().replace('T',' ').replace('Z',' UTC');$('fingerprint').textContent=snapshot.sha256;
    $('load-state').textContent=locale==='fa'?'فرادادهٔ تاریخ‌دار بارگذاری شد · '+number(snapshot.tables.length)+' جدول · بدون پرس‌وجوی رکوردهای زنده.':'Versioned metadata loaded · '+number(snapshot.tables.length)+' tables · no live registry records queried.';
    $('excluded-count').textContent='('+number(snapshot.excludedObjects.length)+')';$('excluded-list').textContent=snapshot.excludedObjects.join(', ');$('csv').disabled=false;renderList();renderDetail();
  }
  $('language').addEventListener('click',()=>{locale=locale==='fa'?'en':'fa';updateUrl();applyLanguage();});
  $('print').addEventListener('click',()=>window.print());
  $('search').addEventListener('input',()=>{if(snapshot){$('table-browser').open=true;renderList();}});
  $('clear-search').addEventListener('click',()=>{$('search').value='';$('search').focus();if(snapshot){$('table-browser').open=true;renderList();}});
  $('domain').addEventListener('change',()=>{if(snapshot){$('table-browser').open=true;renderList();}});
  $('table-select').addEventListener('change',()=>snapshot&&choose($('table-select').value,true));
  document.querySelectorAll('[data-table]').forEach(node=>{const activate=()=>snapshot&&choose(node.dataset.table,true);node.addEventListener('click',activate);node.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}});});
  window.addEventListener('hashchange',()=>{if(snapshot&&location.hash.startsWith('#table/')){try{choose(decodeURIComponent(location.hash.slice(7)),true);}catch{/* Ignore malformed anchors; never construct HTML or selectors from them. */}}});
  $('csv').addEventListener('click',()=>{
    if(!snapshot)return;
    // Stable machine-readable headers/identifiers in BOTH UI languages. Escape
    // formula prefixes even when preceded by whitespace/control characters.
    const quote=value=>{const text=String(value??'');return '"'+(/^[\s]*[=+@-]/u.test(text)?"'"+text:text).replaceAll('"','""')+'"';};
    const rows=[['table','domain','column','declared_type','declared_not_null','primary_key_order','default','foreign_key_targets']];
    for(const table of snapshot.tables)for(const col of table.columns)rows.push([table.name,table.domain,col.name,col.type,col.notNull,col.primaryKeyOrder,col.default,table.foreignKeys.filter(f=>f.from===col.name).map(f=>f.table+'.'+(f.to||'[PK]')).join('; ')]);
    const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const link=el('a');link.href=url;link.download='equine-registry-data-dictionary.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  function loadSnapshot(){
    if(loading||snapshot)return;loading=true;failed=false;$('retry').hidden=true;$('load-state').textContent=t('loading');
    fetch('/research/database-atlas/schema.json',{credentials:'omit',cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Snapshot unavailable');return r.json();}).then(data=>{
      if(data.formatVersion!==1||!Array.isArray(data.tables)||!data.tables.length||!Array.isArray(data.domains)||!Array.isArray(data.excludedObjects)||!/^[a-f0-9]{64}$/.test(data.sha256)||!Number.isFinite(Date.parse(data.capturedAt)))throw Error('Unsupported snapshot');
      snapshot=data;if(location.hash.startsWith('#table/')){try{const name=decodeURIComponent(location.hash.slice(7));if(data.tables.some(t=>t.name===name))selected=name;}catch{/* Safe default */}}
      applyLanguage();if(location.hash.startsWith('#table/'))$('dictionary').scrollIntoView();
    }).catch(()=>{snapshot=null;failed=true;$('csv').disabled=true;$('table-select').disabled=true;renderFailure();}).finally(()=>{loading=false;});
  }
  $('retry').addEventListener('click',loadSnapshot);applyLanguage();loadSnapshot();
})();
