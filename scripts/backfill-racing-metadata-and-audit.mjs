#!/usr/bin/env node
/**
 * Safe dry-run-by-default audit & backfill SQL generator for:
 *  1) Backfilling NULL location / week_number / season clues embedded inside
 *     racing_races.week_name on `asbdavani:2026-12-03` rows.
 *  2) Flagging all `provenance='demo'` competitions rows with terminology,
 *     mixed-script name_latin, or mixed-calendar defects for quarantine/replacement.
 *  3) Auditing live racing archive rows via the public Worker API when no DB
 *     credentials are supplied.
 *
 * Usage:
 *   node scripts/backfill-racing-metadata-and-audit.mjs [--base-url https://asb-ir.rogerfires10.workers.dev] [--emit-sql out.sql]
 *
 * NEVER modifies production data automatically. Review generated SQL before
 * running it under an approved maintenance window.
 */
import fs from "node:fs";

const args = process.argv.slice(2);
const baseUrlIdx = args.indexOf("--base-url");
const baseUrl = baseUrlIdx >= 0 ? args[baseUrlIdx + 1] : "https://asb-ir.rogerfires10.workers.dev";
const sqlIdx = args.indexOf("--emit-sql");
const emitSqlPath = sqlIdx >= 0 ? args[sqlIdx + 1] : null;

const normalizeFa = (s) => String(s ?? "")
  .normalize("NFKC")
  .replace(/\u064A/g, "\u06CC")
  .replace(/\u0643/g, "\u06A9")
  .replace(/\u200c\s+/g, "\u200c")
  .replace(/\s+\u200c/g, "\u200c")
  .replace(/\s+/g, " ")
  .trim();

const toAsciiDigits = (s) => s
  .replace(/[۰-۹]/g, ch => String("۰۱۲۳۴۵۶۷۸۹".indexOf(ch)))
  .replace(/[٠-٩]/g, ch => String("٠١٢٣٤٥٦٧٨٩".indexOf(ch)));

function parseWeekName(weekName) {
  const raw = toAsciiDigits(normalizeFa(weekName));
  const m = raw.match(/^هفته\s*(\d{1,2})\s+(.+?)\s+(1[34]\d{2})$/);
  if (!m) return null;
  return {
    weekNumber: Number(m[1]),
    location: m[2].trim().replace("گنبد کاووس", "گنبدکاووس").replace("بندر ترکمن", "بندرترکمن").replace("آق قلا", "آق‌قلا"),
    year: Number(m[3]),
  };
}

function sqlQuote(v) {
  return `'${String(v).replaceAll("'", "''")}'`;
}

async function fetchJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.json();
}

const defects = [];
const sqlLines = [
  "-- Generated DRY-RUN backfill SQL (review before executing!)",
  "-- Source: " + baseUrl,
  "",
];

// 1. Inspect recent racing rows missing metadata
let offset = 0;
let inspectedRaces = 0;
let backfillCandidates = 0;
while (offset < 200) {
  const page = await fetchJson(`${baseUrl}/api/racing/races?limit=50&offset=${offset}`);
  const rows = page.races ?? [];
  if (!rows.length) break;
  for (const r of rows) {
    inspectedRaces++;
    if ((r.location == null || r.week_number == null) && r.week_name) {
      const parsed = parseWeekName(r.week_name);
      if (parsed) {
        backfillCandidates++;
        sqlLines.push(
          `UPDATE racing_races SET location = COALESCE(location, ${sqlQuote(parsed.location)}), week_number = COALESCE(week_number, ${parsed.weekNumber}) WHERE race_id = ${sqlQuote(r.race_id)} AND (location IS NULL OR week_number IS NULL);`,
        );
      }
    }
  }
  if (rows.length < 50) break;
  offset += 50;
}

// 2. Inspect demo competitions for bad terminology / Persian inside name_latin
const compRes = await fetchJson(`${baseUrl}/api/competitions?limit=100`);
const compRows = compRes.rows ?? [];
const demoRows = compRows.filter(r => r.provenance === "demo");
const badPatterns = [
  ["قائل", "typo: قائل → تیره"],
  ["پرش با مانع", "term: پرش با مانع → پرش با اسب"],
  ["اسبکرد", "spacing: اسبکرد → اسب کُرد"],
  ["اسبدوانی", "ZWNJ/term: اسبدوانی → اسب‌دوانی / مجموعه سوارکاری"],
  ["champions", "mixed-script English inside Persian name"],
];
for (const c of demoRows) {
  const flags = [];
  if (/[\u0600-\u06FF]/.test(c.name_latin ?? "")) flags.push("Persian script inside name_latin");
  for (const [pat, reason] of badPatterns) {
    if (`${c.name_native ?? ""} ${c.name_latin ?? ""} ${c.venue ?? ""} ${c.organizer ?? ""}`.includes(pat)) {
      flags.push(reason);
    }
  }
  if (flags.length) defects.push({ id: c.id, name_native: c.name_native, flags });
}

if (demoRows.length) {
  sqlLines.push("");
  sqlLines.push(`-- Quarantine preview: ${demoRows.length} demo competition rows detected`);
  sqlLines.push(`-- SELECT id, name_native, discipline, season FROM competitions WHERE provenance = 'demo' ORDER BY id;`);
}

console.log(JSON.stringify({
  baseUrl,
  inspectedRaces,
  backfillCandidates,
  totalCompetitionsFetched: compRows.length,
  demoCompetitions: demoRows.length,
  flaggedDemoDefects: defects.length,
  sampleDefects: defects.slice(0, 10),
}, null, 2));

if (emitSqlPath) {
  fs.writeFileSync(emitSqlPath, sqlLines.join("\n") + "\n", "utf8");
  console.log(`Wrote DRY-RUN SQL (${backfillCandidates} UPDATE statements) to ${emitSqlPath}`);
}
