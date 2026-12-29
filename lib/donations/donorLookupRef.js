import crypto from "crypto";

/**
 * The two tokens the Donate form's returning-donor check hands to the
 * browser. Both are encrypted (AES-256-GCM), so the browser never sees the ID
 * of the donation the donor was found by; only the server can read them.
 *
 * - Lookup reference: `/api/payment/donor-lookup` GET creates it (masked
 *   details only). Its POST reads it for the emailed code (`VERIFY_TTL_MS`),
 *   and `/api/payment/initiate` reads it (`PAYMENT_TTL_MS`) to link the
 *   donation to the donor, so a donor who takes a while over the form can
 *   still pay as the donor they were found as.
 * - Verification proof: given once the emailed code is right. Payment
 *   initiate needs it (`PROOF_TTL_MS`) to accept details the donor edited.
 *
 * Each has its own key, so one can't be passed off as the other. Only builtin
 * imports here, so the contract tests can import it.
 */

export const VERIFY_TTL_MS = 10 * 60 * 1000;
export const PROOF_TTL_MS = 30 * 60 * 1000;
export const PAYMENT_TTL_MS = 2 * 60 * 60 * 1000;

const LOOKUP_PURPOSE = "donor-lookup-ref";
const PROOF_PURPOSE = "donor-lookup-proof";

function keyFor(purpose, secret) {
  return crypto.createHash("sha256").update(`${purpose}:${secret}`).digest();
}

function defaultSecret() {
  return process.env.NEXTAUTH_SECRET || "donor_lookup_secret";
}

function seal(purpose, payload, { secret = defaultSecret(), now = Date.now() } = {}) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyFor(purpose, secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ ...payload, iat: now }), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

// The payload, or null when the token is missing, altered, made with another
// key or purpose, or older than `maxAgeMs`.
function open(purpose, token, { maxAgeMs, secret = defaultSecret(), now = Date.now() } = {}) {
  try {
    const raw = Buffer.from(String(token || ""), "base64url");
    if (raw.length < 12 + 16 + 2) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyFor(purpose, secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const payload = JSON.parse(text);
    const iat = Number(payload?.iat);
    if (!payload?.sid || !Number.isFinite(iat) || iat > now + 60_000 || now - iat > maxAgeMs) return null;
    return payload;
  } catch {
    return null;
  }
}

export function createLookupRef(submissionId, options) {
  return seal(LOOKUP_PURPOSE, { sid: String(submissionId || "") }, options);
}

/** The submission ID inside a lookup reference, or "". */
export function readLookupRef(token, { maxAgeMs = VERIFY_TTL_MS, ...options } = {}) {
  return String(open(LOOKUP_PURPOSE, token, { maxAgeMs, ...options })?.sid || "");
}

/** `{ sid, email, mobile }`: the donation and the details the code proved. */
export function createVerificationProof({ sid, email, mobile }, options) {
  return seal(PROOF_PURPOSE, { sid: String(sid || ""), email: String(email || ""), mobile: String(mobile || "") }, options);
}

/** The proof's `{ sid, email, mobile }`, or null. */
export function readVerificationProof(token, { maxAgeMs = PROOF_TTL_MS, ...options } = {}) {
  const payload = open(PROOF_PURPOSE, token, { maxAgeMs, ...options });
  return payload ? { sid: String(payload.sid), email: payload.email, mobile: payload.mobile } : null;
}
