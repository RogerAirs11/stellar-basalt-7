import {it,expect,vi,afterEach,beforeEach} from 'vitest';
import {startMetadataBoot} from '../../src/web/metadataBoot';
import {PlatformClientError} from '../../src/frontend-kit/errors';
beforeEach(()=>{vi.useFakeTimers()});
afterEach(()=>vi.useRealTimers());
it('bounds hung transports and ignores late completions',async()=>{
  let resolve!: (n:number)=>void;
  const pending = new Promise<number>(done=>{resolve=done});
  const read=vi.fn(()=>pending), ready=vi.fn(), failed=vi.fn();
  startMetadataBoot(read,ready,failed);
  await vi.advanceTimersByTimeAsync(17500);
  expect(read).toHaveBeenCalledTimes(2);
  expect(failed).toHaveBeenCalledTimes(1);
  resolve(1);await pending;
  expect(ready).not.toHaveBeenCalled();
});
it('stops on rate limit and supports manual retry',async()=>{
  const read=vi.fn().mockRejectedValueOnce(new PlatformClientError(429,'limit','limit')).mockResolvedValueOnce(3);
  const failed=vi.fn(),ready=vi.fn();
  startMetadataBoot(read,ready,failed);
  await vi.runAllTimersAsync();
  expect(failed).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledTimes(1);
  startMetadataBoot(read,ready,failed);await vi.runAllTimersAsync();
  expect(ready).toHaveBeenCalledWith(3);
});
it('clears retry on unmount',async()=>{
  const read=vi.fn().mockRejectedValue(new TypeError());
  const stop=startMetadataBoot(read,vi.fn(),vi.fn());
  await vi.advanceTimersByTimeAsync(500);stop();await vi.runAllTimersAsync();
  expect(read).toHaveBeenCalledTimes(1);
});
