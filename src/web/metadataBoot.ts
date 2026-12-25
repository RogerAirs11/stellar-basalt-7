import { PlatformClientError } from '../frontend-kit/errors';

/** A fresh signal bypasses transport deduplication. Only the latest mounted host can commit. */
export function startMetadataBoot<T>(
  read: (signal: AbortSignal) => Promise<T>,
  ready: (value: T) => void,
  unavailable: () => void,
) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  let current: AbortController | undefined;
  function attempt(first: boolean) {
    const controller = new AbortController();
    current = controller;
    let settled = false;
    function failed(error?: unknown) {
      if (stopped || settled) return;
      settled = true;
      clearTimeout(timer);
      const transient = !(error instanceof PlatformClientError) || [502, 503, 504].includes(error.status);
      if (first && transient) timer = setTimeout(() => attempt(false), 1500);
      else unavailable();
    }
    timer = setTimeout(() => { controller.abort(); failed(); }, 8000);
    read(controller.signal).then(value => {
      if (stopped || settled) return;
      settled = true;
      clearTimeout(timer);
      ready(value);
    }, failed);
  }
  attempt(true);
  return () => { stopped = true; clearTimeout(timer); current?.abort(); };
}
