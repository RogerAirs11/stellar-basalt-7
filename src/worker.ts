import { databaseAtlasResponse } from "./research/atlas";
import { safeErrorCategory } from "./security/logging";
import { withSecurityHeaders } from "./security/responseHeaders";
import { routeApi } from "./api/routes";
import { error, HttpError, json } from "./api/http";
import { enforceAccountLoginLimit, enforceRateLimit } from "./security/rateLimit";
import { classifyApiRateLimit } from "./security/classify";
import { releaseDatabaseForRequest, resolveDatabaseForRequest, resolveReadFallbackAfterFailure } from "./db/provider";
import { scheduledNotificationDrain } from "./notifications/worker";
import { enqueueDueTaskReminders } from "./workspaces/reminders";
import { serviceRetentionSweep } from "./services/privacy";

// Durable Object registered by wrangler.jsonc (durable_objects.migrations).
// Must be exported from the entrypoint module; see src/ai/providers/gemini/relay.ts
// for why the Gemini relay exists (deterministic US-East egress).
export { GeminiRelay } from "./ai/providers/gemini/relay";

export default {
  async fetch(request: Request, env: Env, _ctx?: ExecutionContext): Promise<Response> {
    try {
      const url = new URL(request.url);
      const atlas = databaseAtlasResponse(request);
      if (atlas) return withSecurityHeaders(atlas, request, env);
      if (url.pathname.startsWith("/api/")) {
        // Mutable public APIs must pass normal admission and read current
        // visibility. Do not read legacy shared cache copies or spawn refreshes.
        const kind = classifyApiRateLimit(url.pathname, request.method);
        if (kind === "auth") {
          await enforceRateLimit(request, env, "auth");
          await enforceAccountLoginLimit(request, env);
        } else {
          await enforceRateLimit(request, env, kind);
        }
        // Liveness is only evidence that the Worker can answer after edge
        // admission. Never probe a provider or imply database readiness here.
        if (url.pathname === "/api/liveness" && (request.method === "GET" || request.method === "HEAD")) {
          const response = json({ alive: true, databaseChecked: false });
          return withSecurityHeaders(request.method === "HEAD" ? new Response(null, { status: 200, headers: response.headers }) : response, request, env);
        }
        let databaseEnv: Env | undefined;
        let fallbackEnv: Env | undefined;
        try {
          databaseEnv = await resolveDatabaseForRequest(request, env);
          let response: Response;
          let responseEnv = databaseEnv;
          try {
            response = await routeApi(request, databaseEnv);
          } catch (cause) {
            // Only non-HTTP failures on canonical GET/HEAD reads are eligible for
            // a same-request retry. Hybrid AI turns are never replayed because AI
            // state/provider side effects may already have occurred.
            if (cause instanceof HttpError) throw cause;
            const resolvedFallback = await resolveReadFallbackAfterFailure(request, env, databaseEnv);
            if (!resolvedFallback) throw cause;
            fallbackEnv = resolvedFallback;
            responseEnv = fallbackEnv;
            console.warn("Retrying public read against eligible database fallback", {
              primary: databaseEnv.DB_RUNTIME?.active,
              fallback: fallbackEnv.DB_RUNTIME?.active,
              errorType: safeErrorCategory(cause),
            });
            try {
              response = await routeApi(request, fallbackEnv);
            } catch (fallbackCause) {
              if (fallbackCause instanceof HttpError) throw fallbackCause;
              const secondFallback = await resolveReadFallbackAfterFailure(request, env, fallbackEnv);
              if (!secondFallback) throw fallbackCause;
              if (fallbackEnv.DB !== databaseEnv.DB) await releaseDatabaseForRequest(fallbackEnv);
              fallbackEnv = secondFallback;
              responseEnv = fallbackEnv;
              console.warn("Retrying public read against secondary database fallback", {
                primary: databaseEnv.DB_RUNTIME?.active,
                fallback: fallbackEnv.DB_RUNTIME?.active,
                errorType: safeErrorCategory(fallbackCause),
              });
              response = await routeApi(request, fallbackEnv);
            }
          }
          const secured = withSecurityHeaders(response, request, responseEnv);
          // Do not close request-scoped Postgres/Supabase resources merely because
          // an SSE Response object was created. The AI may execute registry tools
          // later while that body is still streaming. Cleanup follows body EOF,
          // error, or cancellation instead.
          return responseWithDatabaseLifetime(secured, [fallbackEnv, databaseEnv]);
        } catch (cause) {
          if (fallbackEnv?.DB !== databaseEnv?.DB) await releaseDatabaseForRequest(fallbackEnv);
          await releaseDatabaseForRequest(databaseEnv);
          throw cause;
        }
      }
      const response = await env.ASSETS.fetch(request);
      return withSecurityHeaders(response, request, env);
    } catch (cause) {
      if (cause instanceof HttpError) return withSecurityHeaders(error(cause.status, cause.code, cause.message, cause.details), request, env);
      const traceId = crypto.randomUUID();
      console.error("Unhandled request error", { errorType: safeErrorCategory(cause), traceId });
      return withSecurityHeaders(error(500, "internal_error", "Unexpected server error", { traceId }), request, env);
    }
  },
  /**
   * R95-N09: the durable notification worker. A cron trigger (wrangler.jsonc
   * triggers.crons) drains the outbox over the canonical WRITABLE database
   * with bounded batches, renewable leases and honest provider routing. The
   * 5-minute cadence is the slowest bounded batch; it is not a delivery SLA.
   * R95-N12: the same scheduled run executes the service-request retention
   * sweep. Terminal leads older than the configured 365-day threshold are
   * minimized in bounded batches. Original note bytes are hashed when still
   * available; missing historic evidence is explicitly unavailable, not
   * reconstructed. Consent is zeroed and queued optional notices suppressed.
   * This product policy is not a legal retention/hold determination.
   */
  async scheduled(event: ScheduledController, env: Env, _ctx?: ExecutionContext): Promise<void> {
    // No unmetered HTTP cache warming. Keep the existing configured cron
    // cadence; retention/reminder discovery is hourly, dispatch on each tick.
    const hourly = new Date(event.scheduledTime).getUTCMinutes() < 5;
    // Lease writes are canonical writes: resolve the write primary the same
    // way a mutation request does (a synthetic canonical-write request), so
    // the worker never drains a stale replica.
    const synthetic = new Request("https://registry.internal/api/notifications/drain", { method: "POST" });
    const resolved = await resolveDatabaseForRequest(synthetic, env);
    try {
      const dbEnv = resolved as unknown as { DB: D1Database };
      // Privacy minimization precedes dispatch; the send adapter independently
      // rechecks current authority for every queued service notice.
      if (hourly) {
        const retention = await serviceRetentionSweep(dbEnv.DB, new Date().toISOString());
        if (retention.minimized_requests) console.log("service retention sweep", retention);
        const dueTasks = await enqueueDueTaskReminders(dbEnv.DB, new Date().toISOString());
        if (dueTasks.enqueued) console.log("workspace task reminders enqueued", dueTasks);
      }
      const summary = await scheduledNotificationDrain(dbEnv as never);
      console.log("notification worker drain", summary);
    } finally {
      await releaseDatabaseForRequest(resolved);
    }
  },
} satisfies ExportedHandler<Env>;

function responseWithDatabaseLifetime(response: Response, envs: Array<Env | undefined>): Response {
  const unique = envs.filter((value, index, all): value is Env =>
    Boolean(value) && all.findIndex((candidate) => candidate?.DB === value?.DB) === index,
  );
  let released = false;
  const release = async () => {
    if (released) return;
    released = true;
    for (const resolved of unique) await releaseDatabaseForRequest(resolved);
  };

  if (!response.body) {
    void release();
    return response;
  }

  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (done) {
          await release();
          controller.close();
          return;
        }
        if (value) controller.enqueue(value);
      } catch (cause) {
        await release();
        controller.error(cause);
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason);
      } finally {
        await release();
      }
    },
  });
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}
