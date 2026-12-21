// Shared Iranian place & breed localization helpers (zero runtime dependencies).
// Used by both Modern Horse and Heritage surfaces to avoid raw English registry
// codes leaking directly into Persian RTL views, and to flag Latin-only proper names.

const IRAN_PROVINCE_CODE_MAP: Record<string, [string, string]> = {
  TE: ['Tehran', 'تهران'],
  ES: ['Isfahan', 'اصفهان'],
  FA: ['Fars', 'فارس'],
  KR: ['Razavi Khorasan', 'خراسان رضوی'],
  KN: ['North Khorasan', 'خراسان شمالی'],
  KJ: ['South Khorasan', 'خراسان جنوبی'],
  KZ: ['Khuzestan', 'خوزستان'],
  GK: ['Golestan', 'گلستان'],
  GO: ['Golestan', 'گلستان'],
  YA: ['Yazd', 'یزد'],
  KS: ['Kermanshah', 'کرمانشاه'],
  AL: ['Alborz', 'البرز'],
  AE: ['East Azerbaijan', 'آذربایجان شرقی'],
  AW: ['West Azerbaijan', 'آذربایجان غربی'],
  CM: ['Chaharmahal & Bakhtiari', 'چهارمحال و بختیاری'],
  HD: ['Hamadan', 'همدان'],
  KE: ['Kerman', 'کرمان'],
  LO: ['Lorestan', 'لرستان'],
  AR: ['Ardabil', 'اردبیل'],
  MZ: ['Markazi', 'مرکزی'],
  MN: ['Mazandaran', 'مازندران'],
  KD: ['Kurdistan', 'کردستان'],
  QZ: ['Qazvin', 'قزوین'],
  QM: ['Qom', 'قم'],
  GI: ['Gilan', 'گیلان'],
  SM: ['Semnan', 'سمنان'],
  ZA: ['Zanjan', 'زنجان'],
  IL: ['Ilam', 'ایلام'],
  KB: ['Kohgiluyeh & Boyer-Ahmad', 'کهگیلویه و بویراحمد'],
  BU: ['Bushehr', 'بوشهر'],
  HO: ['Hormozgan', 'هرمزگان'],
  SB: ['Sistan & Baluchestan', 'سیستان و بلوچستان'],
};

const IRAN_CITY_MAP: Record<string, [string, string]> = {
  'tehran': ['Tehran', 'تهران'],
  'mashhad': ['Mashhad', 'مشهد'],
  'esfahan': ['Isfahan', 'اصفهان'],
  'isfahan': ['Isfahan', 'اصفهان'],
  'shiraz': ['Shiraz', 'شیراز'],
  'tabriz': ['Tabriz', 'تبریز'],
  'yazd': ['Yazd', 'یزد'],
  'kermanshah': ['Kermanshah', 'کرمانشاه'],
  'ahwaz': ['Ahvaz', 'اهواز'],
  'ahvaz': ['Ahvaz', 'اهواز'],
  'karaj': ['Karaj', 'کرج'],
  'alborz': ['Alborz', 'البرز'],
  'kordan': ['Kordan', 'کردان'],
  'golestan': ['Golestan', 'گلستان'],
  'gorgan': ['Gorgan', 'گرگان'],
  'gonbad kavus': ['Gonbad Kavus', 'گنبد کاووس'],
  'gonbad': ['Gonbad Kavus', 'گنبد کاووس'],
  'bandar torkaman': ['Bandar Torkaman', 'بندر ترکمن'],
  'aq ghala': ['Aq Qala', 'آق‌قلا'],
  'aq qala': ['Aq Qala', 'آق‌قلا'],
  'kalaleh': ['Kalaleh', 'کلاله'],
  'bojnourd': ['Bojnurd', 'بجنورد'],
  'bojnurd': ['Bojnurd', 'بجنورد'],
  'jargalan': ['Jargalan', 'جرگلان'],
  'susa': ['Shush', 'شوش'],
  'shush': ['Shush', 'شوش'],
  'shushtar': ['Shushtar', 'شوشتر'],
  'dezful': ['Dezful', 'دزفول'],
  'khusistan': ['Khuzestan', 'خوزستان'],
  'khuzestan': ['Khuzestan', 'خوزستان'],
  'shahre kord': ['Shahrekord', 'شهرکرد'],
  'shahrekord': ['Shahrekord', 'شهرکرد'],
  'hamedan': ['Hamadan', 'همدان'],
  'hamadan': ['Hamadan', 'همدان'],
  'kerman': ['Kerman', 'کرمان'],
  'rafsanjan': ['Rafsanjan', 'رفسنجان'],
  'sirjan': ['Sirjan', 'سیرجان'],
  'meybod': ['Meybod', 'میبد'],
  'ashkezar': ['Ashkezar', 'اشکذر'],
  'ardakan': ['Ardakan', 'اردکان'],
  'shahriar': ['Shahriar', 'شهریار'],
  'khoram abad': ['Khorramabad', 'خرم‌آباد'],
  'khorramabad': ['Khorramabad', 'خرم‌آباد'],
  'urmia': ['Urmia', 'ارومیه'],
  'ardabil': ['Ardabil', 'اردبیل'],
  'arak': ['Arak', 'اراک'],
  'sanandaj': ['Sanandaj', 'سنندج'],
  'qazvin': ['Qazvin', 'قزوین'],
  'qom': ['Qom', 'قم'],
  'rasht': ['Rasht', 'رشت'],
  'sari': ['Sari', 'ساری'],
  'amol': ['Amol', 'آمل'],
  'babol': ['Babol', 'بابل'],
  'semnan': ['Semnan', 'سمنان'],
  'zanjan': ['Zanjan', 'زنجان'],
  'ilam': ['Ilam', 'ایلام'],
  'yasuj': ['Yasuj', 'یاسوج'],
  'bushehr': ['Bushehr', 'بوشهر'],
  'bandar abbas': ['Bandar Abbas', 'بندرعباس'],
  'zahedan': ['Zahedan', 'زاهدان'],
  'birjand': ['Birjand', 'بیرجند'],
  'neyshabur': ['Nishapur', 'نیشابور'],
  'sabzevar': ['Sabzevar', 'سبزوار'],
  'varamin': ['Varamin', 'ورامین'],
  'kashan': ['Kashan', 'کاشان'],
  'najafabad': ['Najafabad', 'نجف‌آباد'],
  'maragheh': ['Maragheh', 'مراغه'],
  'khoy': ['Khoy', 'خوی'],
  'malayer': ['Malayer', 'ملایر'],
  'borujerd': ['Borujerd', 'بروجرد'],
  'ramhormoz': ['Ramhormoz', 'رامهرمز'],
  'behbahan': ['Behbahan', 'بهبهان'],
  'abadan': ['Abadan', 'آبادان'],
  'khorramshahr': ['Khorramshahr', 'خرمشهر'],
  'fars': ['Fars', 'فارس'],
  'khorasan': ['Khorasan', 'خراسان'],
  'razavi khorasan': ['Razavi Khorasan', 'خراسان رضوی'],
};

const BREED_LABEL_MAP: Record<string, [string, string]> = {
  'arabian': ['Arabian', 'عرب'],
  'part bred': ['Part Bred', 'پارت‌برد (نیمه‌خون)'],
  'part-bred': ['Part Bred', 'پارت‌برد (نیمه‌خون)'],
  'thoroughbred': ['Thoroughbred', 'تروبرد'],
  'turkoman': ['Turkoman', 'ترکمن'],
  'kurdish': ['Kurdish', 'کرد'],
  'sport horses': ['Sport Horses', 'اسپورت'],
  'sport horse': ['Sport Horse', 'اسپورت'],
  'caspian': ['Caspian', 'کاسپین'],
  'persian plateau': ['Persian Plateau', 'فلات ایران'],
  'darehshouri': ['Darehshouri', 'دره‌شوری'],
  'dareshuri': ['Darehshouri', 'دره‌شوری'],
  'friesian': ['Friesian', 'فریزین'],
  'akhal-teke': ['Akhal-Teke', 'آخال‌تکه'],
  'akhal teke': ['Akhal-Teke', 'آخال‌تکه'],
  'warmblood': ['Warmblood', 'خون‌گرم'],
  'quarter horse': ['Quarter Horse', 'کوارتر'],
  'pony': ['Pony', 'پونی'],
};

function isBlankOrSentinel(raw: string): boolean {
  const s = raw.trim();
  if (!s) return true;
  if (/^-{2,}$/.test(s)) return true;
  if (/^sheyhe\s*:\s*(none|null)?$/i.test(s)) return true;
  if (/^(unknown|n\/a|none|null|-)$/i.test(s)) return true;
  return false;
}

export function localizeIranPlace(raw: string | null | undefined, locale: string): string {
  if (!raw || isBlankOrSentinel(raw)) return '';
  const cleaned = raw.trim();
  const fa = locale === 'fa';
  // If already contains Persian/Arabic characters, preserve as-is.
  if (/[\u0600-\u06FF]/.test(cleaned)) return cleaned;

  const m = cleaned.match(/^([^,]+),\s*([A-Z]{2})$/);
  if (m) {
    const cityKey = m[1].trim().toLowerCase();
    const code = m[2].trim().toUpperCase();
    const cityPair = IRAN_CITY_MAP[cityKey];
    const provPair = IRAN_PROVINCE_CODE_MAP[code];
    if (fa) {
      if (cityPair && provPair) {
        return cityPair[1] === provPair[1] ? cityPair[1] : `${cityPair[1]}، ${provPair[1]}`;
      }
      if (cityPair) return cityPair[1];
      if (provPair) return `${m[1].trim()}، ${provPair[1]}`;
    } else {
      if (cityPair && provPair) {
        return cityPair[0] === provPair[0] ? cityPair[0] : `${cityPair[0]}, ${provPair[0]}`;
      }
      if (cityPair) return `${cityPair[0]}, ${code}`;
    }
    return cleaned;
  }

  const single = IRAN_CITY_MAP[cleaned.toLowerCase()];
  if (single) return fa ? single[1] : single[0];
  return cleaned;
}

export function localizeBreedLabel(raw: string | null | undefined, locale: string): string {
  if (!raw || !raw.trim()) return '—';
  const cleaned = raw.trim();
  if (/[\u0600-\u06FF]/.test(cleaned)) return cleaned;
  const hit = BREED_LABEL_MAP[cleaned.toLowerCase()];
  if (!hit) return cleaned;
  return locale === 'fa' ? hit[1] : hit[0];
}

export function isLatinOnlyText(value: string | null | undefined): boolean {
  if (!value) return false;
  const s = value.trim();
  if (!s || s === '—') return false;
  return /[A-Za-z]/.test(s) && !/[\u0600-\u06FF]/.test(s);
}
