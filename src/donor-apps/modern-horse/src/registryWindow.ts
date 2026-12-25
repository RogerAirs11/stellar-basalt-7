// A single network window covers 1, 2, 4 or 8 full UI pages. Never fetch
// the entire registry just because a visitor opens the explorer.
export const WINDOW_SIZE = 96;
export function registryWindow(sort:string, direction:1|-1, lang:string, page:number, size:number, breed?:string) {
  const column = ({completeness:'completeness',recent:'id',age:'year',name:'name',breed:'breed',location:'place'} as Record<string,string>)[sort];
  if (!column) return null;
  const descending = column==='completeness'||column==='id'||column==='year';
  const dir = descending === (direction===1) ? 'desc' : 'asc';
  const offset = Math.floor(page*size/WINDOW_SIZE)*WINDOW_SIZE;
  const language = column==='name' && lang==='fa' ? '&lang=fa' : '';
  const breedParam = breed && breed.trim() ? `&breed=${encodeURIComponent(breed.trim())}` : '';
  return {offset, url:`/api/horses?sort=${column}&dir=${dir}&limit=${WINDOW_SIZE}&offset=${offset}${language}${breedParam}`};
}
export function normalizePublicQuery(text:string) {
  return text.trim().replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)%16)).replace(/^#(?=\d+$)/,'');
}
export function validWindow(data:{total:number;offset:number;rows:{id:string|number}[]}, offset:number) {
  if(!data || !Number.isSafeInteger(data.total)||data.total<0||data.offset!==offset||!Array.isArray(data.rows))return false;
  if (!Number.isSafeInteger(offset) || offset < 0 || data.rows.length > WINDOW_SIZE) return false;
  const ids = data.rows.map(row => {
    const id = row?.id;
    return typeof id === 'number' || (typeof id === 'string' && /^[0-9]+$/.test(id)) ? Number(id) : NaN;
  });
  return ids.length===Math.min(WINDOW_SIZE,Math.max(0,data.total-offset)) && ids.every(id=>Number.isSafeInteger(id)&&id>0) && new Set(ids).size===ids.length;
}
