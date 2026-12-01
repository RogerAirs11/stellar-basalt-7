/**
 * A racing crosswalk is TEXT while horses.id is an INTEGER primary key.
 * Casting horses.id to text in the sole join condition prevents SQLite from
 * using that key: every result scans the active horse book (95k rows).
 *
 * Convert the source side instead, with a portable, non-throwing signed-int64
 * guard. PostgreSQL rejects malformed/overflowing casts; SQLite silently
 * truncates them. Both must withhold those links, not guess an identity.
 * Keep the original exact text comparison as well: '001', '+1', whitespace,
 * decimals and exponents must NOT gain access to horse 1 through coercion.
 * No stored data, visibility rules, or shared-cache policy is changed.
 */
const sourceId = "rr.registry_horse_id";
const magnitude = `(CASE WHEN SUBSTR(${sourceId},1,1)='-' THEN SUBSTR(${sourceId},2) ELSE ${sourceId} END)`;
const nonDigits = [..."0123456789"].reduce((sql, digit) => `REPLACE(${sql},'${digit}','')`, magnitude);
const safeInteger = `(CASE
  WHEN LENGTH(${magnitude}) BETWEEN 1 AND 19
   AND ${nonDigits}=''
   AND (LENGTH(${magnitude})<19 OR ${magnitude}<=
     CASE WHEN SUBSTR(${sourceId},1,1)='-' THEN '9223372036854775808' ELSE '9223372036854775807' END)
  THEN CAST(${sourceId} AS BIGINT) ELSE NULL END)`;

export const RACING_VISIBLE_RESULT_SQL = `(${sourceId} IS NULL OR ${sourceId}='' OR EXISTS(
  SELECT 1 FROM horses visible_horse
  WHERE visible_horse.id=${safeInteger}
    AND CAST(visible_horse.id AS TEXT)=${sourceId}
    AND visible_horse.deleted_at IS NULL AND visible_horse.is_active=1
))`;
