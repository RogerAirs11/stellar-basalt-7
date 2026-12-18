import type { HorsePersonLink } from "../contracts/platform";

type Name = { en: string; fa: string };
export type RegistryRole = { names: Name[]; ambiguous: boolean; fromLinks: boolean };

function name(en?: string | null, fa?: string | null): Name | null {
  const clean = (s?: string | null) => {
    const value = typeof s === "string" ? s.trim() : "";
    return /^(?:[-—–]+|unknown|نامشخص|ثبت نشده)$/i.test(value) ? "" : value;
  };
  const left = clean(en), right = clean(fa);
  return left || right ? { en: left || right, fa: right || left } : null;
}

const nameKey = (value: string) => value.normalize("NFKC").replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[\s\u200c]+/g, " ").toLowerCase();

/** Only the public registry relationship projection participates. A source's
 * race-day owner, or its current-looking header, is not a registry title claim. */
export function registryRole(
  links: readonly HorsePersonLink[], role: "owner" | "breeder", legacyEn?: string | null, legacyFa?: string | null, truncated = false,
): RegistryRole {
  const current = new Map<number, Name | null>();
  for (const link of links) {
    if (link && link.role === role && link.is_current === 1 && Number.isSafeInteger(link.id) && link.id > 0) {
      const label = name(link.name_latin, link.name_native);
      if (label || !current.has(link.id)) current.set(link.id, label);
    }
  }
  const names = [...current.values()].filter((value): value is Name => value !== null);
  const legacy = name(legacyEn, legacyFa);
  const conflict = !!legacy && names.length > 0 && !names.some(n => nameKey(n.en) === nameKey(legacy.en) || nameKey(n.fa) === nameKey(legacy.fa));
  if (legacy && (current.size === 0 || conflict)) names.push(legacy);
  return { names, ambiguous: truncated || current.size > 1 || current.size > names.length || conflict, fromLinks: current.size > 0 };
}
