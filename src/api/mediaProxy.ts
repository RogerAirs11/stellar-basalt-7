/**
 * Same-origin image proxy for allowlisted external hosts (Wikimedia).
 *
 * See src/contracts/media.ts for why this exists. The handler reads a bounded
 * upstream raster body with edge + browser caching and refuses anything
 * that is not an image, so it can never be used as an open proxy, an HTML
 * injection channel, or a private-network (SSRF) fetcher: targets must be
 * public https Wikimedia URLs validated against the shared allowlist.
 *
 * R59 (review fact-check #19): redirects are followed MANUALLY — each hop is
 * re-validated against the allowlist and limited in count, so an allowlisted
 * host can never bounce the proxy to an arbitrary origin. Response size is
 * capped to keep a hostile upstream from streaming an unbounded body through
 * the Worker.
 */
import { error } from "./http";
import { hasExpectedMediaSignature } from "./modules/mediaPolicy";
import { MEDIA_PROXY_CACHE_SECONDS, parseProxyableImageUrl } from "../contracts/media";

/** Wikimedia's user-agent policy requires a descriptive UA with contact info. */
const UPSTREAM_USER_AGENT = "HorseRegistry/1.0 (+https://horse-registry-nextgen.rogerfires10.workers.dev; image proxy for article covers)";

const MAX_REDIRECTS = 3;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_BODY_CHUNKS = 4096;
const UPSTREAM_DEADLINE_MS = 10_000;
// SVG can contain script or other active document content when navigated to.
// Keep this same-origin endpoint limited to inert raster media types.
const RASTER_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);

function discardBody(response: Response | null): void {
  if (response?.body && !response.body.locked) void response.body.cancel().catch(() => undefined);
}

export async function mediaProxyHandler(url: URL): Promise<Response> {
  const requested = parseProxyableImageUrl(url.searchParams.get("u") ?? "");
  if (!requested) {
    return error(400, "media_proxy_invalid_url", "Provide ?u=<https URL of an allowlisted image host (Wikimedia)>");
  }

  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new Error("media proxy deadline exceeded"));
    }, UPSTREAM_DEADLINE_MS);
  });
  let current = requested;
  let upstream: Response | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      upstream = await Promise.race([deadline, fetch(current.toString(), {
        method: "GET",
        headers: { accept: "image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.8", "user-agent": UPSTREAM_USER_AGENT },
        redirect: "manual",
        signal: controller.signal,
        cf: { cacheTtl: MEDIA_PROXY_CACHE_SECONDS, cacheEverything: true },
      })]);
      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        const location = upstream.headers.get("location");
        discardBody(upstream);
        upstream = null;
        if (!location) return error(502, "media_proxy_upstream", "The image host returned a redirect without a location");
        const validated = parseProxyableImageUrl(new URL(location, current).toString());
        if (!validated) return error(400, "media_proxy_redirect_off_allowlist", "The image host tried to redirect outside the allowed hosts");
        if (hop === MAX_REDIRECTS) return error(508, "media_proxy_too_many_redirects", "The image host redirected too many times");
        current = validated;
        continue;
      }
      break;
    }
    if (!upstream || !upstream.ok) {
      return error(upstream?.status === 404 ? 404 : 502, "media_proxy_upstream", "The image host did not return a successful response");
    }
    const contentType = (upstream.headers.get("content-type") ?? "").split(";", 1)[0]!.trim().toLowerCase();
    if (!RASTER_TYPES.has(contentType)) return error(415, "media_proxy_not_an_image", "The upstream URL did not return a supported raster image");
    const contentLength = Number(upstream.headers.get("content-length") ?? "0");
    if (contentLength > MAX_IMAGE_BYTES) return error(413, "media_proxy_too_large", "The upstream image exceeds the proxy size limit");
    if (!upstream.body) return error(502, "media_proxy_upstream", "The image host returned no body");

    // Read at most the limit plus one received chunk. Never concatenate or
    // retain an oversized chunk; cancel immediately instead of draining it.
    reader = upstream.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    let chunkCount = 0;
    while (true) {
      const { done, value } = await Promise.race([deadline, reader.read()]);
      if (done) break;
      if (++chunkCount > MAX_BODY_CHUNKS) return error(413, "media_proxy_too_large", "The upstream image exceeds the proxy stream limit");
      if (!value?.byteLength) continue;
      if (value.byteLength > MAX_IMAGE_BYTES - total) {
        return error(413, "media_proxy_too_large", "The upstream image exceeds the proxy size limit");
      }
      chunks.push(value);
      total += value.byteLength;
    }
    if (total === 0) return error(502, "media_proxy_upstream", "The image host returned an empty body");
    const buffer = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.byteLength; }
    if (!hasExpectedMediaSignature(buffer, contentType)) {
      return error(415, "media_proxy_not_an_image", "The upstream image does not match its media type");
    }
    const headers = new Headers({
      "content-type": contentType,
      "cache-control": `public, max-age=${MEDIA_PROXY_CACHE_SECONDS}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    });
    return new Response(buffer, { status: 200, headers });
  } catch {
    // Do not leak upstream exception text or URLs to public clients.
    return timedOut
      ? error(504, "media_proxy_timeout", "The image host exceeded the proxy deadline")
      : error(502, "media_proxy_unreachable", "The image host could not be reached");
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (reader) {
      void reader.cancel().catch(() => undefined);
      try { reader.releaseLock(); } catch { /* cancellation is already requested */ }
    } else discardBody(upstream);
    controller.abort();
  }
}
