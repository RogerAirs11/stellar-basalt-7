import {it, expect, vi, afterEach, beforeEach} from 'vitest';
import {readWindow} from '../../src/donor-apps/modern-horse/src/readWindow';

const fetcher=vi.fn();
const page={rows:[{id:'1'}],total:1,offset:0};
beforeEach(()=>{vi.useFakeTimers();vi.stubGlobal('fetch',fetcher.mockReset());});
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
it.each([400,401,403,404,429,500])('stops after %i',async status=>{
  fetcher.mockResolvedValue(new Response(null,{status}));
  await expect(readWindow('/',0)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('leaves scheduled retries to the caller',async()=>{
  fetcher.mockResolvedValue(new Response(null,{status:503,headers:{'Retry-After':'60'}}));
  await expect(readWindow('/',0)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it.each([true,'1e1','0xF',0,null,{},[1]])('rejects malformed id %j',async id=>{
  fetcher.mockResolvedValue(Response.json({...page,rows:[{id}]}));
  await expect(readWindow('/',0)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('recovers once on network failure',async()=>{
  fetcher.mockRejectedValueOnce(new TypeError()).mockResolvedValueOnce(Response.json(page));
  const result=readWindow('/',0);
  await vi.advanceTimersByTimeAsync(900);
  expect(await result).toEqual(page);
  expect(vi.getTimerCount()).toBe(0);
});
it('stops repeated upstream failure',async()=>{
  fetcher.mockResolvedValue(new Response(null,{status:502}));
  const check=expect(readWindow('/',0)).rejects.toThrow();
  await vi.runAllTimersAsync();await check;
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it('cancels superseded windows during backoff',async()=>{
  const parent=new AbortController();
  fetcher.mockResolvedValueOnce(new Response(null,{status:504}));
  const check=expect(readWindow('/',0,parent.signal)).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(100);
  parent.abort();await check;
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});
it('expires the second request at the original deadline and permits manual retry',async()=>{
  fetcher.mockResolvedValueOnce(new Response(null,{status:503}))
    .mockImplementationOnce((_,{signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('expired')))))
    .mockResolvedValueOnce(Response.json(page));
  const check=expect(readWindow('/',0)).rejects.toThrow('expired');
  await vi.advanceTimersByTimeAsync(25000);await check;
  expect(await readWindow('/',0)).toEqual(page);
});
