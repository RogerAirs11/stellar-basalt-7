import {useEffect,useState} from 'react';
import type {PlatformClient} from '../contracts/platform';

/** Conceal rather than unmount a draft during a tab switch. The host keys
 * private children by principal, so an identity change replaces the tree. */
export function useSessionRecheck(platform:PlatformClient,initial=false){
 const [phase,set]=useState<'ready'|'checking'|'failed'>(initial?'checking':'ready');
 useEffect(()=>{
  let ticket=0;
  let active:AbortController|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const cancel=()=>{ticket++;active?.abort();clearTimeout(timer)};
  const check=()=>{
   cancel();set('checking');
   if(document.hidden)return;
   const current=ticket;
   const request=new AbortController();active=request;
   timer=setTimeout(()=>request.abort(),12000);
   const read=async()=>{
    try{
     await platform.auth.me({signal:request.signal});
     if(current===ticket){clearTimeout(timer);set('ready')}
    }catch(error){
     if(current!==ticket)return;
     const status=(error as {status?:number})?.status;
     if(status===409&&!request.signal.aborted){setTimeout(()=>{if(current===ticket)void read()},350);return}
     clearTimeout(timer);set('failed');
    }
   };
   void read();
  };
  const restored=(event:PageTransitionEvent)=>{if(event.persisted)check()};
  window.addEventListener('pageshow',restored);
  document.addEventListener('visibilitychange',check);
  if(initial)check();
  return ()=>{cancel();window.removeEventListener('pageshow',restored);document.removeEventListener('visibilitychange',check)};
 },[platform,initial]);
 return phase;
}
