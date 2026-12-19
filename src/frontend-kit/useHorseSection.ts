import { useEffect, useState } from "react";

export type HorseSection<T> = {
  phase: "idle" | "loading" | "ready" | "error";
  data: T | null;
  retry: () => void;
};

/** Route-owned read for a bounded public section. Tabs consume the same result
 * instead of refetching on mount. Nothing survives a horse ID or reader change. */
export function useHorseSection<T>(horseId: number | null, read: (id: number, signal: AbortSignal) => Promise<T>): HorseSection<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    horseId: number; read: typeof read; attempt: number; data: T | null; phase: "ready" | "error";
  }>();
  useEffect(() => {
    if (horseId == null) return;
    const controller = new AbortController();
    const { signal } = controller;
    const fail = () => setResult({ horseId, read, attempt, phase: "error", data: null });
    const timer = setTimeout(() => { fail(); controller.abort(); }, 18_000);
    void Promise.resolve().then(async () => {
      if (signal.aborted) return;
      const data = await read(horseId, signal);
      if (!signal.aborted) setResult({ horseId, read, attempt, phase: "ready", data });
    }).catch(() => { if (!signal.aborted) fail(); }).finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer); controller.abort(); };
  }, [horseId, read, attempt]);

  const current = result?.horseId === horseId && result.read === read && result.attempt === attempt ? result : null;
  return { phase: current?.phase ?? (horseId == null ? "idle" : "loading"), data: current?.data ?? null, retry: () => setAttempt(n => n + 1) };
}
