// FolkDance shared video API helpers. Never send FOLKDANCE_ADMIN_PASSWORD to the browser.
export const MAX_BYTES = 50 * 1024 * 1024;
export const PREFIX = "samples/";
export const MEDIA_TYPES = {"video/mp4": "mp4", "video/webm": "webm"};
export const VIDEO_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:mp4|webm)$/i;

export function apiJson(value, status = 200) {
  return new Response(JSON.stringify(value), {status, headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"
  }});
}
export function sameOrigin(req) {
  const origin = req.headers.get("origin");
  return !origin || origin === new URL(req.url).origin;
}
export function cleanHeader(header, limit) {
  try { return decodeURIComponent(header || "").trim().slice(0, limit); }
  catch { return ""; }
}
export async function checkAdmin(env, request) {
  const expected = env.FOLKDANCE_ADMIN_PASSWORD;
  const provided = request.headers.get("x-folkdance-admin-key") || "";
  if (!expected || expected.length < 12) return {ok:false, code:503, error:"Chưa cấu hình Secret FOLKDANCE_ADMIN_PASSWORD (ít nhất 12 ký tự) trong Cloudflare Pages."};
  if (!provided || provided.length > 256) return {ok:false, code:401, error:"Cần nhập mật khẩu quản trị giáo viên."};
  // Hash both secrets and compare every byte, rather than early-exiting character comparisons.
  const bytes = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", bytes.encode(expected)),
    crypto.subtle.digest("SHA-256", bytes.encode(provided))
  ]);
  const aa = new Uint8Array(a), bb = new Uint8Array(b);
  let mismatch = 0;
  for (let i = 0; i < aa.length; i++) mismatch |= aa[i] ^ bb[i];
  return mismatch === 0 ? {ok:true} : {ok:false, code:401, error:"Sai mật khẩu quản trị."};
}
export function requireBucket(env) {
  return env.VIDEO_BUCKET ? null : apiJson({error:"Chưa tìm thấy binding VIDEO_BUCKET ở bản Production."},503);
}
