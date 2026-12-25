import { describe, expect, it } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import workerDefault from "../../src/worker";
import { csvEscapeObservatoryCell } from "../../src/api/modules/databaseObservatory";
import { querySupabaseCatalogReadOnly } from "../../src/db/supabaseCompat";
import { authedRequest, makeSession, openRealDatabase, seedUser } from "../helpers/realDatabase";

const worker = workerDefault as unknown as {
  fetch(request: Request, env: unknown): Promise<Response>;
};

describe("Database Observatory (super_admin)", () => {
  it("neutralizes CSV formula injection and properly quotes special characters", () => {
    expect(csvEscapeObservatoryCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvEscapeObservatoryCell("+1+1")).toBe("'+1+1");
    expect(csvEscapeObservatoryCell("-10")).toBe("'-10");
    expect(csvEscapeObservatoryCell("@cmd")).toBe("'@cmd");
    expect(csvEscapeObservatoryCell('a, "b"\nc')).toBe('"a, ""b""\nc"');
    expect(csvEscapeObservatoryCell(42)).toBe("42");
    expect(csvEscapeObservatoryCell(null)).toBe("");
  });

  it("returns null for catalog helper on non-Supabase D1 adapters", async () => {
    const db = await openRealDatabase();
    const rows = await querySupabaseCatalogReadOnly(db, "SELECT 1 AS ok");
    expect(rows).toBeNull();
  });

  it("enforces existing session RBAC (401 unauth, 403 admin, 200 super_admin without separate passcode)", async () => {
    const db: D1Database = await openRealDatabase();
    await seedUser(db, "admin-1", "admin");
    await seedUser(db, "super-1", "super_admin");
    const adminSession = await makeSession(db, "admin-1");
    const superSession = await makeSession(db, "super-1");

    const env = {
      DB: db,
      DB_PROVIDER_MODE: "d1_only",
      APP_ENV: "production",
      SESSION_COOKIE_NAME: "hr_session",
      ASSETS: { fetch: async () => new Response("<html>") },
      PUBLIC_RATE_LIMITER: { limit: async () => ({ success: true }) },
      AUTH_RATE_LIMITER: { limit: async () => ({ success: true }) },
      AI_RATE_LIMITER: { limit: async () => ({ success: true }) },
    };

    const unauth = await worker.fetch(authedRequest("/api/admin/database-observatory", undefined), env);
    expect(unauth.status).toBe(401);

    const forbidden = await worker.fetch(
      authedRequest("/api/admin/database-observatory", undefined, { session: adminSession }),
      env,
    );
    expect(forbidden.status).toBe(403);

    const ok = await worker.fetch(
      authedRequest("/api/admin/database-observatory", undefined, { session: superSession }),
      env,
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    const body = (await ok.json()) as { provider: string; tables: unknown[] };
    expect(body.provider).toBe("d1_fallback");
    expect(Array.isArray(body.tables)).toBe(true);

    const csvForbidden = await worker.fetch(
      authedRequest("/api/admin/database-observatory/export-csv", undefined, { session: adminSession }),
      env,
    );
    expect(csvForbidden.status).toBe(403);

    const csvOk = await worker.fetch(
      authedRequest("/api/admin/database-observatory/export-csv", undefined, { session: superSession }),
      env,
    );
    expect(csvOk.status).toBe(200);
    expect(csvOk.headers.get("content-type")).toContain("text/csv");
    expect(await csvOk.text()).toContain("table_name,live_tuples");
  });
});
