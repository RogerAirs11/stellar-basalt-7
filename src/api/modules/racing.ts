/**
 * R140-G — the racing surfaces: the single biggest sleeping asset of the
 * registry becomes visible. racing_races (12,924) + racing_results (122,063)
 * were merged from asbdavani.app (the federation's official racing system)
 * and sat unserved by any API until this module.
 *
 * Serving doctrine:
 *  - IDENTITY CROSSWALK ONLY: a result is attached to a registry horse through
 *    racing_results.registry_horse_id (= horses.id, 14,083 linked horses).
 *    Name-only matching is deliberately NOT implemented — two different
 *    horses can share a name, and a national registry must never guess.
 *  - Every response is provenance-stamped: source "asbdavani", trust level
 *    "imported_unverified" until an issuer attests the rows. The client
 *    proposal (§3/§8) asks exactly for this honesty.
 *  - Read-only: no endpoint here writes. The tables are import-owned.
 *
 * Dialect: plain SQLite-style SQL — the Supabase compatibility layer
 * translates it to PostgreSQL in production; local dev/tests run the stock
 * SQLite engine with the migration-0104 parity schema.
 */
import { HttpError, json } from "../http";
import type { D1Database } from "@cloudflare/workers-types";
import { RACING_VISIBLE_RESULT_SQL } from "./racingVisibility";
import { publicRacingBrowseBatch } from "../../db/publicRacing";

export const RACING_DATA_SOURCE = "asbdavani";
export const RACING_TRUST_LEVEL = "imported_unverified";
export const RACING_IDENTITY_CROSSWALK_NOTE =
  "Results attach to registry horses via the archive identity crosswalk (registry_horse_id). Some historical links in horse_racing_stats used name and birth-year matching and should be independently verified.";
export const RACING_MAX_PAGE_SIZE = 50;
export const RACING_DEFAULT_PAGE_SIZE = 12;
export const RACING_MAX_OFFSET = 100_000;
export const RACING_MAX_RESULTS_PER_RACE = 40;
export const RACING_MAX_RESULTS_PER_HORSE = 120;

function pageSize(value: string | null): number {
  const n = Number(value ?? "");
  if (!Number.isFinite(n) || n <= 0) return RACING_DEFAULT_PAGE_SIZE;
  return Math.min(RACING_MAX_PAGE_SIZE, Math.trunc(n));
}

function safeOffset(value: string | null): number {
  const n = Number(value ?? "");
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(RACING_MAX_OFFSET, Math.trunc(n));
}

const RACE_COLUMNS = "race_id, week_id, week_name, week_date, week_number, league_id, season, location, location_city_code, round_no, race_name, status, plan_id, plan_name, distance_m, age_class, blood, breed, condition_name, condition_type, prize_name, prizes, primary_video_url, photo_finish_url, data_origin";

const RESULT_COLUMNS = "racehorse_id, race_id, week_id, week_date, season, location, round_no, plan_name, distance_m, number, rank, is_run, time_s, weight, carried_weight, tools_weight, entrance_rating, dl, registration_cost, owner_text, horse_id, horse_name, horse_sex, horse_birthdate, horse_starts, horse_p1, horse_p2, horse_p3, sire_id, sire_name, dam_id, dam_name, rider_id, rider_name, coach_id, coach_name, data_origin, registry_horse_id";

const QUALIFIED_RESULT_COLUMNS = RESULT_COLUMNS.split(", ").map(column => `rr.${column}`).join(", ");

// An import crosswalk must not re-publish an unavailable registry subject.
// Source-only/unlinked entries remain source records and never match by name.
const VISIBLE_RESULT = RACING_VISIBLE_RESULT_SQL;

// Public read-only race cards & archive listings carry zero user/session state
// and may safely be cached at the edge and in browsers to protect free-tier DB
// row-read quotas. Horse-scoped endpoints keep default `private, no-store` to
// preserve immediate soft-delete/revocation boundaries.
const PUBLIC_RACING_CACHE_INIT: ResponseInit = {
  headers: {
    "cache-control": "public, max-age=180, s-maxage=300, stale-while-revalidate=600",
  },
};

function raceProvenance() {
  return { source: RACING_DATA_SOURCE, trust_level: RACING_TRUST_LEVEL, identity_crosswalk: RACING_IDENTITY_CROSSWALK_NOTE };
}

/** GET /api/horses/:id/racing — one horse's served racing history + honest summary. */
export async function horseRacing(db: D1Database, horseId: number): Promise<Response> {
  const [horseResult, summaryResult, rowsResult, dopingResult, coOwnersResult] = await db.batch([
    db.prepare("SELECT id,name_latin,name_native FROM horses WHERE id=? AND deleted_at IS NULL AND is_active=1").bind(horseId),
    db.prepare(`
      SELECT COUNT(*) AS entries,
             SUM(CASE WHEN is_run=1 THEN 1 ELSE 0 END) AS starts,
             SUM(CASE WHEN is_run=1 AND ((rank IS NOT NULL AND rank > 0) OR (time_s IS NOT NULL AND time_s > 0)) THEN 1 ELSE 0 END) AS finalized_starts,
             SUM(CASE WHEN is_run=1 AND (rank IS NULL OR rank = 0) AND (time_s IS NULL OR time_s = 0) THEN 1 ELSE 0 END) AS pending_entries,
             SUM(CASE WHEN is_run=0 THEN 1 ELSE 0 END) AS non_runners,
             SUM(CASE WHEN is_run IS NULL OR is_run NOT IN (0,1) THEN 1 ELSE 0 END) AS unknown_run_status,
             SUM(CASE WHEN is_run=1 AND rank=1 THEN 1 ELSE 0 END) AS wins,
             SUM(CASE WHEN is_run=1 AND rank=2 THEN 1 ELSE 0 END) AS second_places,
             SUM(CASE WHEN is_run=1 AND rank=3 THEN 1 ELSE 0 END) AS third_places,
             MIN(CASE WHEN is_run=1 THEN week_date ELSE NULL END) AS first_race_date,
             MAX(CASE WHEN is_run=1 THEN week_date ELSE NULL END) AS last_race_date,
             COUNT(DISTINCT CASE WHEN is_run=1 THEN season ELSE NULL END) AS seasons_count
      FROM racing_results WHERE registry_horse_id=?
    `).bind(String(horseId)),
    db.prepare(`
      SELECT ${QUALIFIED_RESULT_COLUMNS},
             r.week_number, r.week_name, r.race_name, r.condition_name, r.status AS race_status,
             r.age_class, r.blood, r.breed, r.condition_type, r.prize_name, r.prizes,
             r.location_city_code, r.primary_video_url AS video_url, r.photo_finish_url,
             d.doping_status, d.drugs_fa AS doping_drugs_fa, d.drugs_en AS doping_drugs_en,
             d.suspension_weeks AS doping_suspension_weeks, d.url_verified AS doping_url_verified
      FROM racing_results rr
      LEFT JOIN racing_races r ON r.race_id=rr.race_id
      LEFT JOIN racing_doping_cases d ON d.race_id=rr.race_id AND d.registry_horse_id=?
      WHERE rr.registry_horse_id=?
      ORDER BY rr.week_date DESC, rr.race_id DESC, rr.rank ASC, rr.racehorse_id ASC
      LIMIT ${RACING_MAX_RESULTS_PER_HORSE}
    `).bind(horseId, String(horseId)),
    db.prepare(`
      SELECT case_id, race_id, season, jalali_year, week_label, race_no_int, rank_label,
             race_date_iso, location_raw, location_city_code, drugs_fa, drugs_en,
             suspension_weeks, fine_rial, ethics_referral, doping_status, source_system,
             source_url, url_verified
      FROM racing_doping_cases
      WHERE registry_horse_id=?
      ORDER BY COALESCE(race_date_iso, '') DESC, case_id ASC
    `).bind(horseId),
    db.prepare(`
      SELECT owner_order, owner_name_native, owner_name_latin, share_percent, share_status,
             observed_date, source, raw_combined_text
      FROM horse_co_owners
      WHERE horse_id=?
      ORDER BY owner_order ASC
    `).bind(horseId),
  ]);
  const horse = horseResult.results?.[0];
  if (!horse) throw new HttpError(404, "not_found", "Horse not found");
  const summary = (summaryResult.results?.[0] ?? {}) as Record<string, unknown>;
  return json({
    horse,
    summary: {
      entries: Number(summary.entries ?? 0),
      starts: Number(summary.starts ?? 0),
      non_runners: Number(summary.non_runners ?? 0),
      unknown_run_status: Number(summary.unknown_run_status ?? 0),
      finalized_starts: Number(summary.finalized_starts ?? 0),
      pending_entries: Number(summary.pending_entries ?? 0),
      wins: Number(summary.wins ?? 0),
      second_places: Number(summary.second_places ?? 0),
      third_places: Number(summary.third_places ?? 0),
      first_race_date: (summary.first_race_date as string | null) ?? null,
      last_race_date: (summary.last_race_date as string | null) ?? null,
      seasons_count: Number(summary.seasons_count ?? 0),
    },
    results: rowsResult.results ?? [],
    doping_cases: dopingResult.results ?? [],
    co_owners: coOwnersResult.results ?? [],
    provenance: raceProvenance(),
  });
}

/** GET /api/racing/races — race-card browse (offset pagination, like competitions). */
export async function racesList(db: D1Database, url: URL): Promise<Response> {
  const limit = pageSize(url.searchParams.get("limit"));
  const offset = safeOffset(url.searchParams.get("offset"));
  const season = (url.searchParams.get("season") ?? "").trim().slice(0, 40);
  const location = (url.searchParams.get("location") ?? "").trim().slice(0, 120);
  const weekId = (url.searchParams.get("week_id") ?? "").trim().slice(0, 64);
  const status = (url.searchParams.get("status") ?? "").trim().toUpperCase().slice(0, 32);
  const blood = (url.searchParams.get("blood") ?? "").trim().toUpperCase().slice(0, 32);
  const breed = (url.searchParams.get("breed") ?? "").trim().toUpperCase().slice(0, 32);
  const ageClass = (url.searchParams.get("age_class") ?? "").trim().toUpperCase().slice(0, 40);
  const conditionType = (url.searchParams.get("condition_type") ?? "").trim().toUpperCase().slice(0, 40);
  const distanceRaw = (url.searchParams.get("distance_m") ?? "").trim();
  const distanceM = /^[1-9]\d{2,4}$/.test(distanceRaw) ? Number(distanceRaw) : null;

  const where: string[] = [];
  const binds: unknown[] = [];
  if (season) { where.push("season=?"); binds.push(season); }
  if (location) { where.push("location=?"); binds.push(location); }
  if (weekId) { where.push("week_id=?"); binds.push(weekId); }
  if (status && /^[A-Z_]+$/.test(status)) { where.push("status=?"); binds.push(status); }
  if (blood && /^[A-Z_]+$/.test(blood)) {
    if (blood === "THOROUGHBRED" || blood === "THOROUGHBREAD" || blood === "THORUGHBREAD") {
      where.push("blood IN ('THOROUGHBRED','THOROUGHBREAD','THORUGHBREAD')");
    } else {
      where.push("blood=?"); binds.push(blood);
    }
  }
  if (breed && /^[A-Z_]+$/.test(breed)) { where.push("breed=?"); binds.push(breed); }
  if (ageClass && /^[A-Z0-9_]+$/.test(ageClass)) { where.push("age_class=?"); binds.push(ageClass); }
  if (conditionType && /^[A-Z0-9_]+$/.test(conditionType)) {
    if (conditionType === "RESTRICTED" || conditionType === "RESTRIKATED") {
      where.push("condition_type IN ('RESTRICTED','RESTRIKATED')");
    } else {
      where.push("condition_type=?"); binds.push(conditionType);
    }
  }
  if (distanceM !== null) { where.push("distance_m=?"); binds.push(distanceM); }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [countResult, rowsResult] = await publicRacingBrowseBatch(
    db,
    db.prepare(`SELECT COUNT(*) AS total FROM racing_races ${whereSql}`).bind(...binds),
    db.prepare(`
      WITH page_races AS MATERIALIZED (
        SELECT ${RACE_COLUMNS}
        FROM racing_races ${whereSql}
        ORDER BY week_date DESC, race_id ASC LIMIT ${limit} OFFSET ${offset}
      ),
      page_counts AS (
        SELECT rr.race_id,
          COUNT(*) AS entries_count,
          SUM(CASE WHEN rr.is_run=1 THEN 1 ELSE 0 END) AS starters_count,
          SUM(CASE WHEN rr.is_run=1 AND rr.rank=1 THEN 1 ELSE 0 END) AS decided_count
        FROM racing_results rr
        WHERE rr.race_id IN (SELECT race_id FROM page_races) AND ${VISIBLE_RESULT}
        GROUP BY rr.race_id
      )
      SELECT pr.*,
        COALESCE(pc.entries_count, 0) AS entries_count,
        COALESCE(pc.starters_count, 0) AS starters_count,
        COALESCE(pc.decided_count, 0) AS decided_count
      FROM page_races pr
      LEFT JOIN page_counts pc ON pc.race_id=pr.race_id
      ORDER BY pr.week_date DESC, pr.race_id ASC
    `).bind(...binds),
    where.length === 0,
  );
  return json({
    total: Number((countResult.results?.[0] as { total?: number } | undefined)?.total ?? 0),
    limit,
    offset,
    races: rowsResult.results ?? [],
    provenance: raceProvenance(),
  }, PUBLIC_RACING_CACHE_INIT);
}

/** GET /api/racing/races/:raceId — the race card with its ordered results. */
export async function raceDetail(db: D1Database, raceId: string): Promise<Response> {
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(raceId)) throw new HttpError(400, "invalid_race_id", "The race id has an unexpected shape");
  const [raceResult, rowsResult, mediaResult, dopingResult] = await db.batch([
    db.prepare(`SELECT ${RACE_COLUMNS} FROM racing_races WHERE race_id=?`).bind(raceId),
    db.prepare(`
      SELECT ${RESULT_COLUMNS}
      FROM racing_results rr WHERE race_id=? AND ${VISIBLE_RESULT}
      ORDER BY CASE WHEN rank IS NULL THEN 1 ELSE 0 END ASC, rank ASC, number ASC
      LIMIT ${RACING_MAX_RESULTS_PER_RACE}
    `).bind(raceId),
    db.prepare(`
      SELECT asset_type, provider, url, title, camera_name
      FROM race_media_assets
      WHERE race_id=?
      ORDER BY id ASC
    `).bind(raceId),
    db.prepare(`
      SELECT case_id, registry_horse_id, horse_name_fa, coach_name_fa, drugs_fa, drugs_en,
             suspension_weeks, fine_rial, ethics_referral, doping_status, source_url, url_verified
      FROM racing_doping_cases
      WHERE race_id=?
      ORDER BY case_id ASC
    `).bind(raceId),
  ]);
  const race = raceResult.results?.[0];
  if (!race) throw new HttpError(404, "not_found", "Race not found");
  return json({
    race,
    results: rowsResult.results ?? [],
    media_assets: mediaResult.results ?? [],
    doping_cases: dopingResult.results ?? [],
    provenance: raceProvenance(),
  }, PUBLIC_RACING_CACHE_INIT);
}
