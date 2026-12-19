import type { HorseCompetitionsResponse, HorseRacingResponse } from "../contracts/platform";

/** Only for explicitly public profile endpoints, never viewer-scoped documents,
 * clinical records, or claims. No credentials or automatic retries. */
export async function fetchPublicProfileJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, credentials: "omit", headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Public profile request failed");
  return await response.json() as T;
}

export function checkedHorseHistory<T extends HorseRacingResponse | HorseCompetitionsResponse>(id: number, value: T): T {
  if (Number(value?.horse?.id) !== id || !Array.isArray(value.results) || !Number.isInteger(value.summary?.starts)) {
    throw new Error("Invalid or mismatched horse history");
  }
  return value;
}
