import { requireSameOriginMutation } from "../security/origin";
import { readTextBody } from "../api/http";

/** Browser recovery invokes the same reset command as the JSON API. GET never
 * claims a token. No external assets, scripts or browser storage. */
export const isPasswordResetForm = (request: Request): boolean =>
  request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() === "application/x-www-form-urlencoded";
/** No-referrer form navigation can send Origin: null. Permit that only for
 * an explicitly same-origin browser navigation to this single-use-token form. */
export function requirePasswordResetOrigin(request: Request): void {
  if (isPasswordResetForm(request) && request.headers.get("origin") === "null" && request.headers.get("sec-fetch-site") === "same-origin" && request.headers.get("sec-fetch-mode") === "navigate") return;
  requireSameOriginMutation(request);
}
const validLinkToken = (token: string): boolean => /^[a-f0-9]{64}$/i.test(token);

export function passwordResetPage(token: string, state: "form" | "invalid" | "mismatch" | "success" = "form"): Response {
  const safeToken = validLinkToken(token) ? token : "";
  if ((state === "form" || state === "mismatch") && !safeToken) state = "invalid";
  const title = state === "success" ? "Password updated" : state === "invalid" ? "Invalid or expired reset link" : "Reset your password";
  const faTitle = state === "success" ? "رمز عبور به‌روزرسانی شد" : state === "invalid" ? "پیوند نامعتبر یا منقضی شده" : "بازنشانی رمز عبور";
  const inputStyle = "box-sizing:border-box;width:100%;min-height:44px;padding:10px;font:inherit;border:1px solid #74796e;border-radius:8px;color:#172019;background:#fff";
  const form = `<form method="post" action="/api/auth/recover/confirm" autocomplete="on" style="display:grid;gap:16px">
    <input type="hidden" name="token" value="${safeToken}">
    <label for="new_password">New password / <span lang="fa" dir="rtl">رمز عبور جدید</span></label>
    <input id="new_password" type="password" name="new_password" required minlength="8" maxlength="512" autocomplete="new-password" style="${inputStyle}">
    <label for="confirm_password">Repeat password / <span lang="fa" dir="rtl">تکرار رمز عبور</span></label>
    <input id="confirm_password" type="password" name="confirm_password" required minlength="8" maxlength="512" autocomplete="new-password" style="${inputStyle}">
    <button type="submit" style="min-height:44px;border:0;border-radius:8px;background:#234734;color:#fff;font:inherit;padding:10px">Update password / <span lang="fa" dir="rtl">به‌روزرسانی رمز</span></button>
    </form>`;
  const content = state === "success"
    ? '<p role="status">Your previous sign-ins have been revoked. Sign in again. / <span lang="fa" dir="rtl">نشست‌های قبلی لغو شدند. دوباره وارد شوید.</span></p>'
    : state === "invalid"
      ? '<p role="alert">Request a new password reset link from the sign-in page. / <span lang="fa" dir="rtl">از صفحه ورود، پیوند جدید درخواست کنید.</span></p>'
      : `${state === "mismatch" ? '<p role="alert">Passwords must match and have 8–512 characters. / <span lang="fa" dir="rtl">رمزها باید یکسان و دارای ۸ تا ۵۱۲ نویسه باشند.</span></p>' : ''}${form}`;
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;color:#172019;background:#f4f5f0;margin:0;padding:24px;line-height:1.5"><main style="box-sizing:border-box;max-width:420px;margin:32px auto;padding:24px;background:#fff;border:1px solid #ccd2c9;border-radius:12px"><h1 style="font-size:1.5rem;margin-top:0">${title}</h1><p lang="fa" dir="rtl">${faTitle}</p>${content}<p><a href="/" style="color:#234734">Return to the registry / <span lang="fa" dir="rtl">بازگشت به سامانه</span></a></p></main></body></html>`, {
    status: state === "invalid" || state === "mismatch" ? 400 : 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow, noarchive", "content-security-policy": "default-src 'none'; style-src-attr 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" },
  });
}

/** Return a validation response instead of echoing either submitted password. */
export async function readPasswordResetForm(request: Request): Promise<{ token: string; new_password: string } | Response> {
  const params = new URLSearchParams(await readTextBody(request, 16 * 1024));
  const token = params.get("token") ?? "";
  const password = params.get("new_password") ?? "";
  if (!validLinkToken(token) || params.getAll("token").length !== 1) return passwordResetPage("", "invalid");
  if (params.getAll("new_password").length !== 1 || params.getAll("confirm_password").length !== 1 || password.length < 8 || password.length > 512 || password !== params.get("confirm_password")) {
    return passwordResetPage(token, "mismatch");
  }
  return { token, new_password: password };
}
