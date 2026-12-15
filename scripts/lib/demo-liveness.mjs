// Worker responsiveness, not readiness of the registry or its databases.
export async function demoResponding(base, transport=fetch) {
  const url = new URL('/api/liveness',base);
  if (url.protocol!=='http:' || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.username || url.password) {
    throw new Error('Local demo origin required');
  }
  const response = await transport(url, {signal:AbortSignal.timeout(3000),redirect:'error',cache:'no-store'});
  if (response.status!==200 || !response.headers.get('content-type')?.includes('application/json')) return false;
  const body=await response.json();
  return body?.alive===true && body.databaseChecked===false;
}
