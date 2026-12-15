/** Opaque tokens stay in memory. Retain a bounded back window and an
 * absolute page number; never invent a missing continuation from an offset. */
export const MAX_CURSOR_HISTORY = 64;
export type CursorTrail = { page:number; tokens:string[] };
export function firstPage():CursorTrail { return {page:1,tokens:['']}; }
export function nextPage(trail:CursorTrail, token:string):CursorTrail {
  if (!token || trail.tokens.includes(token)) return trail;
  return {page:trail.page+1,tokens:[...trail.tokens,token].slice(-MAX_CURSOR_HISTORY)};
}
export function previousPage(trail:CursorTrail):CursorTrail {
  if (trail.tokens.length===1) return trail;
  return {page:trail.page-1,tokens:trail.tokens.slice(0,-1)};
}
