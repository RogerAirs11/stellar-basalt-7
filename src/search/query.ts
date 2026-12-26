import { normalizeText, quoteFtsPhrase, tokens } from "./normalize";
import { phoneticSkeletonToken } from "./phonetic";

export type SearchField = "name" | "father" | "mother" | "owner" | "breeder" | "importer" | "passportReceiver" | "year" | "breed" | "place" | "color" | "strain" | "imported" | "id";

export interface ParsedQuery {
  raw: string;
  normalized: string;
  freeTokens: string[];
  fields: Partial<Record<SearchField, string[]>>;
}

const FIELD_ALIASES: Record<string, SearchField> = {
  name: "name", horse: "name", "نام": "name", "اسب": "name",
  sire: "father", father: "father", "پدر": "father", "سیلمی": "father",
  dam: "mother", mother: "mother", "مادر": "mother", "مادیان": "mother",
  owner: "owner", "مالک": "owner",
  breeder: "breeder", "تولیدکننده": "breeder",
  importer: "importer", "واردکننده": "importer",
  passport: "passportReceiver", passportreceiver: "passportReceiver", passport_receiver: "passportReceiver",
  year: "year", born: "year", "سال": "year", "تولد": "year",
  breed: "breed", "نژاد": "breed",
  place: "place", city: "place", province: "place", ostan: "place", "شهر": "place", "استان": "place", "محل": "place",
  color: "color", colour: "color", "رنگ": "color",
  strain: "strain", bloodline: "strain", "تیره": "strain",
  imported: "imported", origin: "imported", "وارداتی": "imported",
  id: "id", no: "id", "کد": "id", "شناسه": "id",
};

function lex(raw: string): string[] {
  const out: string[] = [];
  const re = /(?:[^\s"]+?:)?"[^"]*"|\S+/g;
  for (const match of raw.matchAll(re)) out.push(match[0]);
  return out;
}

function unquote(value: string): string {
  return value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
}

export function parseSearchQuery(raw: string): ParsedQuery {
  const normalized = normalizeText(raw);
  const fields: ParsedQuery["fields"] = {};
  const freeTokens: string[] = [];
  for (const part of lex(raw)) {
    const colon = part.indexOf(":");
    if (colon > 0) {
      const maybeField = FIELD_ALIASES[normalizeText(part.slice(0, colon))];
      const value = normalizeText(unquote(part.slice(colon + 1)));
      if (maybeField && value) {
        (fields[maybeField] ??= []).push(value);
        continue;
      }
    }
    freeTokens.push(...tokens(unquote(part)));
  }
  return { raw, normalized, freeTokens, fields };
}

function quoteFts(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function prefixPhrase(value: string): string {
  const parts = tokens(value);
  return parts.map((t) => `${quoteFts(t)}*`).join(" AND ");
}

export function toFtsExpression(parsed: ParsedQuery): string | null {
  const clauses: string[] = [];
  for (const token of parsed.freeTokens) {
    if (/^[\p{L}\p{N}-]+$/u.test(token)) clauses.push(`all_text:${quoteFts(token)}*`);
  }
  const fieldMap: Partial<Record<SearchField, string[]>> = {
    name: ["name_latin", "name_native"],
    father: ["father_name"],
    mother: ["mother_name"],
    owner: ["owners"],
    breeder: ["breeders"],
    importer: ["all_text"],
    passportReceiver: ["all_text"],
    breed: ["breed"],
    place: ["places"],
    color: ["all_text"],
    strain: ["breed"],
    imported: ["places"],
  };
  for (const [field, values] of Object.entries(parsed.fields) as [SearchField, string[]][]) {
    const columns = fieldMap[field];
    if (!columns) continue;
    const alternatives: string[] = [];
    for (const value of values) {
      const expr = prefixPhrase(value);
      if (!expr) continue;
      alternatives.push(columns.length === 1 ? `${columns[0]}:(${expr})` : `(${columns.map((c) => `${c}:(${expr})`).join(" OR ")})`);
    }
    if (alternatives.length) clauses.push(`(${alternatives.join(" OR ")})`);
  }
  return clauses.length ? clauses.join(" AND ") : null;
}

/** Build a cross-script phonetic FTS5 expression matching ph_<skeleton> tokens in all_text. */
export function toPhoneticFtsExpression(parsed: ParsedQuery): string | null {
  const clauses: string[] = [];
  const seen = new Set<string>();
  const sourceTokens = [
    ...parsed.freeTokens,
    ...Object.entries(parsed.fields)
      .filter(([field]) => field !== "id" && field !== "year")
      .flatMap(([, vals]) => (vals ?? []).flatMap((v) => tokens(v))),
  ];
  for (const tok of sourceTokens) {
    if (tok.length < 2 || /^\d+$/.test(tok)) continue;
    const sk = phoneticSkeletonToken(tok);
    if (sk.length < 2 || seen.has(sk)) continue;
    seen.add(sk);
    const phrase = quoteFtsPhrase(`ph_${sk}`);
    if (phrase) clauses.push(`all_text:${phrase}`);
    if (clauses.length >= 6) break;
  }
  // When a 2-word free query splits a compound name (e.g. "ali reza" / "علی رضا"
  // or "khorram abad"), add its joined skeleton so it finds "Alireza" / "خرم‌آباد".
  if (parsed.freeTokens.length === 2 && clauses.length < 6) {
    const joined = phoneticSkeletonToken(parsed.freeTokens[0]! + parsed.freeTokens[1]!);
    if (joined.length >= 3 && !seen.has(joined)) {
      const phrase = quoteFtsPhrase(`ph_${joined}`);
      if (phrase) {
        if (clauses.length === 0) clauses.push(`all_text:${phrase}`);
        else if (parsed.freeTokens.some((t) => phoneticSkeletonToken(t).length < 2)) {
          return `all_text:${phrase}`;
        }
      }
    }
  }
  return clauses.length ? clauses.join(" AND ") : null;
}

/** Build a cross-script phonetic PostgreSQL tsquery matching ph_<skeleton> tokens in all_text. */
export function toPhoneticPostgresTsQuery(parsed: ParsedQuery): string | null {
  const parts: string[] = [];
  const seen = new Set<string>();
  const sourceTokens = [
    ...parsed.freeTokens,
    ...Object.entries(parsed.fields)
      .filter(([field]) => field !== "id" && field !== "year")
      .flatMap(([, vals]) => (vals ?? []).flatMap((v) => tokens(v))),
  ];
  for (const tok of sourceTokens) {
    if (tok.length < 2 || /^\d+$/.test(tok)) continue;
    const sk = phoneticSkeletonToken(tok).replace(/[^a-z0-9]/g, "");
    if (sk.length < 2 || seen.has(sk)) continue;
    seen.add(sk);
    parts.push(`ph_${sk}`);
    if (parts.length >= 6) break;
  }
  // Same 2-word joined skeleton support on PostgreSQL tsquery ("ali reza" -> ph_lrz).
  if (parsed.freeTokens.length === 2 && parts.length < 6) {
    const joined = phoneticSkeletonToken(parsed.freeTokens[0]! + parsed.freeTokens[1]!).replace(/[^a-z0-9]/g, "");
    if (joined.length >= 3 && !seen.has(joined)) {
      if (parts.length === 0) parts.push(`ph_${joined}`);
      else if (parsed.freeTokens.some((t) => phoneticSkeletonToken(t).replace(/[^a-z0-9]/g, "").length < 2)) {
        return `(${parts.join(" & ")}) | ph_${joined}`;
      }
    }
  }
  return parts.length ? parts.join(" & ") : null;
}
/** Safely quote a string for FTS5 trigram MATCH. */
export function toSafeTrigramPhrase(input: string): string | null {
  const phrase = quoteFtsPhrase(input);
  return phrase.length >= 5 ? phrase : null; // at least 3 chars + 2 quotes
}
