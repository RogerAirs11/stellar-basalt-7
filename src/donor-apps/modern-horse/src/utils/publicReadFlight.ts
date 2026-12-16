/** Same-tab in-flight coalescing, NOT a response cache. Only explicitly public
 * anonymous horse subresources qualify. Never share authenticated fetches,
 * stored permission decisions, fulfilled data or failed responses. */
const pending = new Map<string,Promise<unknown>>();
const MAX_FLIGHTS=16;
const publicPath=/^\/api\/horses\/[1-9]\d*\/(?:competitions|racing|descendants\?depth=[1-7]|pedigree\/coefficients\?depth=[1-7])$/;
export async function readJSON<T>(url:string):Promise<T|null>{
  const eligible=publicPath.test(url);
  const read=async()=>{
    try{
      const res=await fetch(url,{signal:AbortSignal.timeout(15000),cache:'no-store',...(eligible?{credentials:'omit' as const}:{}),headers:{accept:'application/json'}});
      return res.ok?await res.json() as T:null;
    }catch{return null}
  };
  if(!eligible)return read();
  const existing=pending.get(url);if(existing)return existing as Promise<T|null>;
  if(pending.size>=MAX_FLIGHTS)return null;
  const flight=read();pending.set(url,flight);
  try{return await flight}finally{if(pending.get(url)===flight)pending.delete(url)}
}
