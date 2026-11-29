import crypto from "crypto";
import { signToken, verifySignedToken } from "../donations/signedToken.js";
import { normalizeEmail, isValidEmail } from "./alumniRules.js";

/**
 * Alumni sign-in (UAT3 T3-14): a 6-digit code to the member's email, then a
 * signed session cookie. Same code rules as the donation history page
 * (lib/donations/donorHistoryAuth.js, whose code helpers are reused), with its
 * own signing key so a donor history session can never open the alumni portal
 * or the other way round.
 *
 * The cookie only proves the email. Every route looks the profile up again,
 * so archiving or rejecting a member takes effect on their next request.
 *
 * Builtin and relative imports only, so the contract tests can require it.
 */

export {
  OTP_LENGTH,
  OTP_TTL_MS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_SEND_WINDOW_MS,
  OTP_MAX_SENDS_PER_WINDOW,
  generateOtp,
  generateChallengeId,
  isValidChallengeId,
  hashOtp,
  otpMatches,
  maskEmailForDisplay,
  toDigits,
  isSecureRequest,
} from "../donations/donorHistoryAuth.js";

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_COOKIE_NAME = "mesco_alumni";
// "/" so the server-rendered profile and post pages can tell a member apart
// from a visitor when the directory or board is members-only.
export const SESSION_COOKIE_PATH = "/";
export const SESSION_PURPOSE = "alumni";

export const VERIFY_OTP_FAILED_MESSAGE =
  "That code is incorrect or has expired. Check the latest email from us or request a new code.";

const KEY_CONTEXT = "mesco:alumni:v1";

/** Derived signing key, or "" when NEXTAUTH_SECRET is missing (callers fail closed). */
export function getAlumniKey(env = process.env) {
  const secret = String(env?.NEXTAUTH_SECRET || "").trim();
  if (!secret) return "";
  return crypto.createHmac("sha256", secret).update(KEY_CONTEXT).digest("hex");
}

export function issueAlumniSession(email, key, now = Date.now()) {
  return signToken(
    {
      purpose: SESSION_PURPOSE,
      email: normalizeEmail(email),
      iat: now,
      exp: now + SESSION_TTL_MS,
    },
    key,
  );
}

/** `{ email, exp }` for a valid, unexpired alumni session, else null. */
export function readAlumniSession(token, key, now = Date.now()) {
  const payload = verifySignedToken(token, key);
  if (!payload || payload.purpose !== SESSION_PURPOSE) return null;
  const email = normalizeEmail(payload.email);
  const exp = Number(payload.exp);
  if (!isValidEmail(email) || !Number.isFinite(exp) || now > exp) return null;
  return { email, exp };
}

export function getAlumniCookieOptions({ secure = false, maxAgeSeconds } = {}) {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(secure),
    path: SESSION_COOKIE_PATH,
    maxAge: maxAgeSeconds ?? Math.floor(SESSION_TTL_MS / 1000),
  };
}

/** Viewer flags used by the visibility rules in alumniRules.js. */
export function toViewer(session, profile) {
  return {
    signedIn: Boolean(session?.email),
    member: Boolean(session?.email && profile && profile.status === "approved"),
    profileId: profile?._id ? String(profile._id) : "",
  };
}
