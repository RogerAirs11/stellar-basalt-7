import type { D1Database } from "@cloudflare/workers-types";

/**
 * T13 / packet finding F17: compare-and-set consumption. ONE conditional
 * UPDATE claims and consumes the token atomically — concurrent double-clicks,
 * prefetchers and replays cannot both win (the loser's UPDATE matches zero
 * rows). Scope is signup verification only; password-reset tokens are
 * consumed exclusively by their own endpoint with the same CAS doctrine.
 */
export const CLAIM_EMAIL_VERIFICATION_SQL = `
  UPDATE email_verifications
  SET consumed_at=CURRENT_TIMESTAMP, consumed_operation_id=?
  WHERE token_hash=? AND purpose='signup'
    AND consumed_at IS NULL
    AND datetime(expires_at)>datetime('now')
    AND EXISTS(SELECT 1 FROM users u WHERE u.id=email_verifications.user_id AND u.is_active=1)
  RETURNING user_id
`;

export const VERIFY_USER_FOR_EMAIL_CLAIM_SQL = `
  UPDATE users
  SET email_verified_at=COALESCE(email_verified_at,CURRENT_TIMESTAMP), updated_at=CURRENT_TIMESTAMP
  WHERE id=(SELECT user_id FROM email_verifications
    WHERE token_hash=? AND purpose='signup' AND consumed_operation_id=?)
`;

export async function consumeEmailToken(db: D1Database, token: string): Promise<boolean> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  const operationId = crypto.randomUUID();
  // Both statements commit or roll back together. The second statement can
  // only affect the user for THIS claim, never a losing/replayed request.
  const results = await db.batch([
    db.prepare(CLAIM_EMAIL_VERIFICATION_SQL).bind(operationId, tokenHash),
    db.prepare(VERIFY_USER_FOR_EMAIL_CLAIM_SQL).bind(tokenHash, operationId),
  ]);
  return Number(results[0]?.meta.changes ?? 0) === 1 && Number(results[1]?.meta.changes ?? 0) === 1;
}
