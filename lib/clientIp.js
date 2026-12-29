/**
 * The visitor's IP address, for rate limits. Pure and dependency-free, so the
 * middleware (edge runtime) and the API routes share it.
 *
 * nginx on the server sets `X-Real-IP` to the address it saw and *appends*
 * that address to whatever `X-Forwarded-For` the browser sent. So the first
 * `X-Forwarded-For` entry is whatever the visitor typed, and reading it let
 * anyone dodge a limit with a made-up header. Read `X-Real-IP` first, then
 * the last `X-Forwarded-For` entry (the one our own proxy added).
 */
export function clientIpFromHeaders(headers) {
  const get = (name) => {
    if (!headers) return "";
    if (typeof headers.get === "function") return headers.get(name) || "";
    return headers[name] || headers[name.toLowerCase()] || "";
  };
  const realIp = String(get("x-real-ip")).trim();
  if (realIp) return realIp;
  const forwarded = String(get("x-forwarded-for"))
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return forwarded[forwarded.length - 1] || "unknown";
}
