// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { PlatformClient, RegistryBrowseParams } from '../../src/contracts/platform';
import { asCursorQuery, useRegistryPages } from '../../src/frontend-kit/useRegistryPages';
import { PlatformClientError } from '../../src/frontend-kit/errors';

it('does not discard filters when choosing the ID paging path',()=>{
  expect(asCursorQuery({limit:25,offset:0,breed:'Arabian',dir:'desc'})).toEqual({limit:25,breed:'Arabian',dir:'desc'});
  for(const params of [{hasSire:false},{offset:1},{limit:50},{sort:'year' as const},{breed:'A',color:'B'},{yearFrom:2000},{q:'test'}]) {
    expect(asCursorQuery(params)).toBeNull();
  }
});

it('coalesces typing and suppresses stale responses after directory filters change',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  vi.useFakeTimers();
  const host=document.createElement('div');
  const root=createRoot(host);
  const queries:string[]=[];
  let complete!:()=>void;
  let oldSignal:AbortSignal|undefined;
  const browse:PlatformClient['registry']['browse']=async(params,options)=>{
    const value=params?.q??'';
    queries.push(value);
    if(value==='old'){
      oldSignal=options?.signal;
      await new Promise<void>(resolve=>{complete=resolve;});
    }
    return {rows:[],total:0,limit:12,offset:0,nextOffset:null,previousOffset:null,sort:'name',dir:'asc',filter:value};
  };
  const cursor:PlatformClient['registry']['cursorPage']=async()=>{throw Error('unexpected cursor request');};
  function Directory({q}:{q:string}){
    const page=useRegistryPages(browse,cursor,{q,sort:'name',limit:12},true,false,180);
    return <div>{page.data && 'filter' in page.data ? page.data.filter : page.status}</div>;
  }
  async function render(q:string){await act(async()=>{root.render(<Directory q={q}/>);});}
  async function tick(ms:number){await act(async()=>{await vi.advanceTimersByTimeAsync(ms);});}
  try{
    await render('o');await tick(100);await render('old');await tick(180);
    expect(queries).toEqual(['old']);
    await render('new');expect(oldSignal?.aborted).toBe(true);
    await tick(180);expect(host.textContent).toBe('new');
    await act(async()=>{complete();});expect(host.textContent).toBe('new');
    expect(queries).toEqual(['old','new']);
  }finally{await act(async()=>root.unmount());vi.useRealTimers();vi.unstubAllGlobals();}
});

it('follows signed cursors, resets on query changes, and never silently retries a rejected page using offset',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  const host=document.createElement('div');
  const root=createRoot(host);
  const history:string[]=[];
  let reject=false;
  const browse:PlatformClient['registry']['browse']=async params=>{
    history.push(`legacy:${params?.q??''}`);
    return {rows:[],total:0,limit:24,offset:0,nextOffset:null,previousOffset:null,sort:'id',dir:'asc',filter:''};
  };
  const cursor:PlatformClient['registry']['cursorPage']=async params=>{
    history.push(`${params?.breed??'all'}:${params?.cursor??'start'}`);
    if(reject)throw new PlatformClientError(409,'browse_cursor_reset','restart');
    return {rows:[],pageMode:'cursor-v1',limit:24,total:null,totalKind:'unknown',sort:'id',dir:'asc',dataRevision:1,hasMore:!params?.cursor,nextCursor:params?.cursor?null:'second'};
  };
  function View({params,enabled=true}:{params:RegistryBrowseParams;enabled?:boolean}){
    const page=useRegistryPages(browse,cursor,params,enabled,false);
    return <button onClick={page.status==='error'?page.restart:page.canNext?page.next:page.previous}>{page.status}:{page.pageNumber}</button>;
  }
  const render=async(params:RegistryBrowseParams,enabled=true)=>{await act(async()=>{root.render(<View params={params} enabled={enabled}/>);});};
  const click=async()=>{await act(async()=>{host.querySelector('button')!.click();});};
  try {
    await render({limit:24});await click();expect(host.textContent).toBe('ready:2');
    await click();expect(host.textContent).toBe('ready:1');
    await click();await render({breed:'A',limit:24});expect(host.textContent).toBe('ready:1');
    reject=true;await click();expect(host.textContent).toBe('error:2');
    reject=false;await click();expect(host.textContent).toBe('ready:1');
    await render({q:'exact'});await render({},false);
    expect(history).toEqual(['all:start','all:second','all:start','all:second','A:start','A:second','A:start','legacy:exact','legacy:']);
  } finally {await act(async()=>root.unmount());vi.unstubAllGlobals();}
});
