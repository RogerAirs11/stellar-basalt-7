import { normalizeText, hasPersianScript, tokens } from "./normalize";

const PERSIAN_TO_LATIN_DRAFT: Record<string, string> = {
  "آ": "a", "ا": "a", "ب": "b", "پ": "p", "ت": "t", "ث": "s",
  "ج": "j", "چ": "ch", "ح": "h", "خ": "kh", "د": "d", "ذ": "z",
  "ر": "r", "ز": "z", "ژ": "zh", "س": "s", "ش": "sh", "ص": "s",
  "ض": "z", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f",
  "ق": "gh", "ک": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n",
  "و": "o", "ه": "h", "ی": "i",
};

const PERSIAN_TO_SKELETON: Record<string, string> = {
  "آ": "", "ا": "", "ب": "b", "پ": "p", "ت": "t", "ث": "s",
  "ج": "j", "چ": "C", "ح": "h", "خ": "k", "د": "d", "ذ": "z",
  "ر": "r", "ز": "z", "ژ": "j", "س": "s", "ش": "s", "ص": "s",
  "ض": "z", "ط": "t", "ظ": "z", "ع": "", "غ": "g", "ف": "f",
  "ق": "g", "ک": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n",
  "ه": "h",
};

export function phoneticSkeletonToken(raw: string): string {
  const norm = normalizeText(raw);
  if (!norm) return "";
  if (/^\d+$/.test(norm)) return norm;

  const isPersian = hasPersianScript(norm);
  let s = "";
  for (let i = 0; i < norm.length; i += 1) {
    const ch = norm[i]!;
    const prev = i > 0 ? (norm[i - 1] ?? "") : "";
    const next = norm[i + 1] ?? "";
    if (ch === "و") {
      // Treat و as consonantal 'v' at word start, before vowels (ا/آ/ی), or
      // after long alef (داود/داوود/کاوه/کاووس/سیاوش) while keeping یوسف/محمود/مسعود vocalic.
      if (i === 0 || next === "ا" || next === "آ" || next === "ی" || ((prev === "ا" || prev === "آ") && next !== "")) {
        s += "v";
      }
      continue;
    }
    if (ch === "ی") {
      if (i === 0 || next === "ا" || next === "آ" || next === "و") s += "y";
      continue;
    }
    if (ch in PERSIAN_TO_SKELETON) s += PERSIAN_TO_SKELETON[ch];
    else if (/[a-z0-9]/.test(ch)) s += ch;
  }

  if (isPersian) {
    s = s.replace(/C/g, "c");
  } else {
    s = s
      .replace(/tsh|tch|ch/g, "C")
      .replace(/kh/g, "k")
      .replace(/gh|qh/g, "g")
      .replace(/sh/g, "s")
      .replace(/zh|dj/g, "j")
      .replace(/ph/g, "f")
      .replace(/ck/g, "k")
      .replace(/q/g, "g")
      .replace(/w/g, "v")
      .replace(/x/g, "ks")
      .replace(/c(?=[eiy])/g, "s")
      .replace(/c/g, "k")
      .replace(/C/g, "c");
  }

  s = s.replace(/[aeiou]/g, "");

  // Drop non-initial 'y' in Latin so Seyed/Sayed/Seyyed↔سید, Heydari↔حیدری,
  // Teymour↔تیمور, Meysam↔میثم, Keivan↔کیوان, Shahriar↔شهریار match identically.
  // Leading 'y' (Yousef, Yazd, Yorit, Yaser, Yasin) is preserved.
  if (!isPersian) s = s.replace(/(?<=.)y/g, "");
  if (s.length > 2 && s.endsWith("h")) s = s.slice(0, -1);
  s = s.replace(/([a-z])\1+/g, "$1");
  return s;
}

export function phoneticSkeletonText(input: unknown): string {
  const parts = tokens(input);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const sk = phoneticSkeletonToken(part);
    if (sk.length >= 2 && !seen.has(sk)) {
      seen.add(sk);
      out.push(sk);
    }
  }
  if (parts.length === 2) {
    const joined = phoneticSkeletonToken(parts[0]! + parts[1]!);
    if (joined.length >= 3 && !seen.has(joined)) out.push(joined);
  }
  return out.join(" ");
}

export function phoneticSkeletonMatch(a: string, b: string): number {
  if (!a || !b) return 0;
  const sa = phoneticSkeletonToken(a);
  const sb = phoneticSkeletonToken(b);
  if (!sa || !sb || sa.length < 2 || sb.length < 2) return 0;
  if (sa === sb) return 1;
  if (sa.length >= 3 && sb.startsWith(sa)) return 0.85;
  if (sb.length >= 3 && sa.startsWith(sb)) return 0.8;
  return 0;
}

export function draftTransliteratePersian(input: string): string {
  const norm = normalizeText(input);
  if (!norm || !hasPersianScript(norm)) return input.trim();
  const words = norm.split(" ").filter(Boolean).map((word) => {
    let out = "";
    for (const ch of word) out += PERSIAN_TO_LATIN_DRAFT[ch] ?? ch;
    return out ? out[0]!.toUpperCase() + out.slice(1) : "";
  });
  return words.join(" ").trim();
}

export function isLikelyScriptMismatch(nameLatin: string | null | undefined, nameNative: string | null | undefined): boolean {
  if (!nameLatin || !nameNative) return false;
  const latTokens = tokens(nameLatin).filter((t) => t.length >= 2 && !/^(mr|mrs|ms|dr|s|seyed|sayed|haji|haj|eng|irn|uae|qa|ru|de|fr|gb|it|tr|pl|usa|aus)$/.test(t));
  const natTokens = tokens(nameNative).filter((t) => t.length >= 2 && !/^(خانم|اقای|آقای|دکتر|سید|مهندس|حاج|سرکار|اقا|آقا|استاد)$/.test(t));
  if (!latTokens.length || !natTokens.length) return false;
  const latSkels = latTokens.map(phoneticSkeletonToken).filter((s) => s.length >= 2);
  const natSkels = natTokens.map(phoneticSkeletonToken).filter((s) => s.length >= 2);
  if (!latSkels.length || !natSkels.length) return false;
  let hits = 0;
  for (const ls of latSkels) {
    if (natSkels.some((ns) => ls === ns || (ls.length >= 3 && ns.length >= 3 && (ls.startsWith(ns.slice(0, 3)) || ns.startsWith(ls.slice(0, 3)))) || (ls.length >= 2 && ns.length >= 2 && ls.slice(0, 2) === ns.slice(0, 2) && Math.abs(ls.length - ns.length) <= 1))) {
      hits += 1;
    }
  }
  const required = Math.min(latSkels.length, natSkels.length) <= 2 ? 1.0 : 0.66;
  return hits / Math.min(latSkels.length, natSkels.length) < required;
}
