import { HttpError } from '../api/http';

/** Validate the common read-result boundary. A fulfilled transport is not
 * evidence that a query succeeded. In particular, NULL, booleans, whitespace,
 * partial batches and malformed rows must not become legitimate empty data. */
export function nonnegativeInteger(value: unknown): number | undefined {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}
export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export function readUnavailable(code = 'registry_read_unavailable'): never {
  throw new HttpError(503, code, 'Registry information is temporarily unavailable.');
}
export function checkedReadRows(result: unknown, max: number, code?: string): Record<string, unknown>[] {
  if (!record(result) || result.success !== true || !Array.isArray(result.results) ||
      result.results.length > max || !result.results.every(record)) readUnavailable(code);
  return result.results;
}
export function checkedReadCount(result: unknown, key = 'count', code?: string): number {
  const rows = checkedReadRows(result, 1, code);
  const n = rows.length === 1 ? nonnegativeInteger(rows[0][key]) : undefined;
  if (n === undefined) readUnavailable(code);
  return n;
}
export function checkedReadBatch(batch: unknown, expected: number, code?: string): unknown[] {
  if (!Array.isArray(batch) || batch.length !== expected || batch.some(r => !record(r) || r.success !== true || !Array.isArray(r.results))) readUnavailable(code);
  return batch;
}
