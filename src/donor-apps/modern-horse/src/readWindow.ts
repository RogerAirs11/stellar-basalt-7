import { validWindow } from './registryWindow';
import type { RegistryRow } from './live';

type WindowData = { rows: RegistryRow[]; total: number; offset: number };

function backoff(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new Error('Cancelled')); };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, 900);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}

/** One deadline covers both attempts, backoff and reading the response body. */
export async function readWindow(url: string, offset: number, parent?: AbortSignal): Promise<WindowData> {
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort();
  const deadline = setTimeout(cancel, 25_000);
  parent?.addEventListener('abort', cancel, { once: true });
  try {
    if (parent?.aborted) throw new Error('Cancelled');
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await backoff(signal);
      if (signal.aborted) throw new Error('Cancelled');
      let response: Response;
      try {
        response = await fetch(url, { credentials: 'omit', cache: 'no-store', signal, headers: { accept: 'application/json' } });
      } catch (err) {
        if (signal.aborted || attempt || !(err instanceof TypeError)) throw err;
        continue;
      }
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if (!attempt && [502, 503, 504].includes(response.status) && !response.headers.has('Retry-After')) continue;
        throw new Error('Registry unavailable');
      }
      const data: WindowData = await response.json();
      if (signal.aborted || !validWindow(data, offset)) throw new Error('Invalid registry window');
      return data;
    }
    throw new Error('Registry unavailable');
  } finally {
    clearTimeout(deadline);
    parent?.removeEventListener('abort', cancel);
  }
}
