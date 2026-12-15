import {isPlatformClientError} from './errors';

export type BootState = {phase:'loading'|'failed'|'ready'; retryAt:number};

/** Initial public metadata only. Never repeat authentication or business commands.
 * One retry for a dropped connection, timeout or transient server error. Quota
 * and explicit wait responses require a fresh user action once the wait ends. */
export function startMetadataBoot<T>(read:(signal:AbortSignal)=>Promise<T>,
  onReady:(value:T)=>void, onState:(state:BootState)=>void,
  timeoutMs=8000, backoffMs=1500) {
  let stopped=false;
  let current:AbortController|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  function run(attempt:number) {
    if(stopped)return;
    const controller=current=new AbortController();
    const pending=new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>{controller.abort();reject(new Error('metadata_timeout'));},timeoutMs);
    });
    const load=Promise.resolve().then(()=>{
      if(stopped || controller.signal.aborted)throw new Error('metadata_cancelled');
      return read(controller.signal);
    });
    void Promise.race([load,pending]).then(value=>{
      if(stopped)return;
      clearTimeout(timer);
      onState({phase:'ready',retryAt:0});
      onReady(value);
    },error=>{
      if(stopped)return;
      clearTimeout(timer);
      const status=isPlatformClientError(error)?error.status:0;
      const hint=isPlatformClientError(error)?(error.details as {retry_after_seconds?:unknown}|undefined)?.retry_after_seconds:undefined;
      const wait=typeof hint==='number' && Number.isSafeInteger(hint) && hint>=0 ? hint : undefined;
      if(attempt===0 && wait===undefined && [0,408,500,502,503,504].includes(status)) {
        timer=setTimeout(()=>run(1),backoffMs);
        return;
      }
      const seconds=wait??(status===429?60:0);
      onState({phase:'failed',retryAt:Date.now()+Math.min(seconds,86400)*1000});
    });
  }
  onState({phase:'loading',retryAt:0});
  run(0);
  return ()=>{stopped=true;clearTimeout(timer);current?.abort();};
}
