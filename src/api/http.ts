export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  // R96-N07: every API JSON response is user/resource-scoped — shared caches
  // must never hold it, and referrers must never leak the URL origin-side.
  if (!headers.has("cache-control")) headers.set("cache-control", "private, no-store");
  if (!headers.has("referrer-policy")) headers.set("referrer-policy", "no-referrer");
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function error(status: number, code: string, message: string, details?: unknown): Response {
  // Central D09 policy: every 429 response carries Retry-After: 60. Attached here so no
  // route or limiter has to duplicate the header logic.
  const headers = status === 429 ? new Headers({ "retry-after": "60" }) : undefined;
  return json({ error: { code, message, ...(details === undefined ? {} : { details }) } }, { status, ...(headers ? { headers } : {}) });
}

/** Read at most maxBytes, including when Content-Length is absent or dishonest. */
export async function readTextBody(request: Request, maxBytes = 256 * 1024, deadlineMs = 30_000): Promise<string> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    void request.body?.cancel("body_too_large").catch(() => undefined);
    throw new HttpError(413, "body_too_large", `Request body exceeds ${maxBytes} bytes`, { maxBytes });
  }
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0, count = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abortRead: (() => void) | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new HttpError(408, "body_timeout", "Request body timed out.")), deadlineMs);
    abortRead = () => reject(new HttpError(408, 'body_aborted', 'Request body was interrupted.'));
    request.signal?.addEventListener('abort', abortRead, {once:true});
  });
  try {
    // Use one deadline for the entire body. Empty or tiny chunks must not
    // permit an unbounded loop or an unbounded array of references.
    while (true) {
      if (request.signal?.aborted) throw new HttpError(408, 'body_aborted', 'Request body was interrupted.');
      const { value, done } = await Promise.race([reader.read(), deadline]);
      if (done) break;
      if (++count > 4096) throw new HttpError(413, "body_too_complex", "Request body has too many chunks.");
      if (!value?.byteLength) continue;
      total += value.byteLength;
      if (total > maxBytes) throw new HttpError(413, "body_too_large", `Request body exceeds ${maxBytes} bytes`, { maxBytes });
      chunks.push(value);
    }
  } catch (cause) {
    // Cancellation of one tee branch can wait for its sibling. Never await it.
    void reader.cancel("body_rejected").catch(() => undefined);
    throw cause;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (abortRead) request.signal?.removeEventListener('abort', abortRead);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new HttpError(400, "invalid_body", "Request body must be valid UTF-8"); }
}

export async function readJson<T>(request: Request, maxBytes = 256 * 1024): Promise<T> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().includes("application/json")) {
    throw new HttpError(415, "unsupported_media_type", "Expected application/json request body");
  }
  try { return JSON.parse(await readTextBody(request, maxBytes)) as T; }
  catch (cause) {
    if (cause instanceof HttpError && cause.code !== "invalid_body") throw cause;
    throw new HttpError(400, "invalid_json", "Request body is not valid JSON");
  }
}

export function requestId(request: Request): string {
  const incoming = request.headers.get("cf-ray") || request.headers.get("x-request-id");
  return incoming?.slice(0, 128) || crypto.randomUUID();
}
