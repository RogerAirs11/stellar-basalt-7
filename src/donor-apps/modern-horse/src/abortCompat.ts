/**
 * Compatibility helpers for older mobile browsers (missing AbortSignal.timeout
 * or AbortSignal.any) and bounded LRU insertion for module-level caches.
 */

export function composeAbortSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  let cleaned = false;

  const onExternalAbort = () => {
    if (!controller.signal.aborted) {
      controller.abort(externalSignal?.reason);
    }
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer =
    !controller.signal.aborted && timeoutMs > 0
      ? setTimeout(() => {
          if (!controller.signal.aborted) {
            controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
          }
        }, timeoutMs)
      : undefined;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (timer !== undefined) clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  };

  return { signal: controller.signal, cleanup };
}

export function boundedMapSet<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  maxSize: number,
  pinned?: ReadonlySet<K>,
): void {
  if (maxSize <= 0) return;
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  if (map.size <= maxSize) return;
  for (const existing of map.keys()) {
    if (map.size <= maxSize) break;
    if (existing === key) continue;
    if (pinned && pinned.has(existing)) continue;
    map.delete(existing);
  }
}
