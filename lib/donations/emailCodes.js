import DonorHistoryOtp from "../../models/DonorHistoryOtp.js";
import {
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS_PER_WINDOW,
  OTP_RESEND_COOLDOWN_MS,
  OTP_SEND_WINDOW_MS,
  OTP_TTL_MS,
  generateChallengeId,
  generateOtp,
  hashOtp,
  isValidChallengeId,
  maskEmailForDisplay,
  normalizeEmail,
  otpMatches,
  toDigits,
} from "./donorHistoryAuth.js";

/**
 * One-time email codes for donors, shared by My Donations
 * (/api/public/donor-history) and the Donate form's existing donor check
 * (/api/payment/donor-lookup). A code only works for the purpose it was sent
 * for. Relative imports only, so the contract tests can `require` it.
 */

export const CODE_PURPOSES = Object.freeze({
  history: "donor-history",
  donateForm: "donate-form",
});

const seconds = (ms) => Math.max(1, Math.ceil(ms / 1000));
const minutes = (ms) => Math.max(1, Math.ceil(ms / 60_000));

/**
 * Sends a new code, or explains why it can't yet. When a usable code was
 * already sent, its challenge is returned so the donor can still enter it.
 * `send({ email, code, validMinutes })` delivers it and returns
 * `{ delivered, error }`. Returns `{ status, body }` for the route.
 */
export async function issueEmailCode({ email: rawEmail, purpose, key, send }) {
  const email = normalizeEmail(rawEmail);
  const now = Date.now();
  const sentTo = maskEmailForDisplay(email);
  const recent = await DonorHistoryOtp.find({
    email,
    purpose,
    createdAt: { $gt: new Date(now - OTP_SEND_WINDOW_MS) },
  })
    .sort({ createdAt: -1 })
    .select({ challengeId: 1, createdAt: 1, expiresAt: 1, consumedAt: 1, invalidatedAt: 1, attempts: 1 })
    .lean();

  const latest = recent[0];
  const latestIsActive =
    latest &&
    !latest.consumedAt &&
    !latest.invalidatedAt &&
    new Date(latest.expiresAt).getTime() > now &&
    Number(latest.attempts || 0) < OTP_MAX_ATTEMPTS;
  const cooldownLeftMs = latest
    ? new Date(latest.createdAt).getTime() + OTP_RESEND_COOLDOWN_MS - now
    : 0;
  const capReached = recent.length >= OTP_MAX_SENDS_PER_WINDOW;
  const capLeftMs = capReached
    ? new Date(recent[recent.length - 1].createdAt).getTime() + OTP_SEND_WINDOW_MS - now
    : 0;

  if (cooldownLeftMs > 0 || capReached) {
    const waitMs = Math.max(cooldownLeftMs, capLeftMs);
    if (latestIsActive) {
      return {
        status: 200,
        body: {
          ok: true,
          challengeId: latest.challengeId,
          sentTo,
          message: capReached
            ? `You've asked for several codes in the last hour. Use the latest code we emailed to ${sentTo}; you can ask for a new one in about ${minutes(waitMs)} minute(s).`
            : `We emailed a code to ${sentTo} less than a minute ago. Please use that one.`,
          resendAfterSeconds: seconds(waitMs),
          expiresInSeconds: seconds(new Date(latest.expiresAt).getTime() - now),
        },
      };
    }
    return {
      status: 429,
      body: {
        error: capReached
          ? `You've asked for several codes in the last hour. Please try again in about ${minutes(waitMs)} minute(s).`
          : `Please wait ${seconds(waitMs)} seconds before asking for another code.`,
        retryAfterSeconds: seconds(waitMs),
      },
    };
  }

  const challengeId = generateChallengeId();
  const code = generateOtp();
  await DonorHistoryOtp.create({
    challengeId,
    email,
    purpose,
    codeHash: hashOtp(challengeId, code, key),
    expiresAt: new Date(now + OTP_TTL_MS),
    purgeAt: new Date(now + OTP_SEND_WINDOW_MS),
  });

  const result = await send({ email, code, validMinutes: minutes(OTP_TTL_MS) });

  if (!result?.delivered) {
    console.error(`[${purpose}] code email not delivered:`, result?.error || "no mail provider");
    // The donor never got this code, so it shouldn't count as their active one.
    await DonorHistoryOtp.updateOne({ challengeId }, { $set: { invalidatedAt: new Date() } });
    return {
      status: 502,
      body: { error: "We couldn't send the email right now. Please try again in a few minutes." },
    };
  }

  // Only the newest code works.
  await DonorHistoryOtp.updateMany(
    { email, purpose, challengeId: { $ne: challengeId }, consumedAt: null, invalidatedAt: null },
    { $set: { invalidatedAt: new Date() } },
  );

  return {
    status: 200,
    body: {
      ok: true,
      challengeId,
      sentTo,
      message: `We've emailed a ${OTP_LENGTH}-digit code to ${sentTo}. It expires in ${minutes(OTP_TTL_MS)} minutes.`,
      resendAfterSeconds: seconds(OTP_RESEND_COOLDOWN_MS),
      expiresInSeconds: seconds(OTP_TTL_MS),
    },
  };
}

/**
 * Checks a code and uses it up. Returns the email it was sent to, or "" for
 * every kind of failure (unknown, wrong, expired, used, locked, sent for
 * another purpose or, when `email` is given, to another address).
 */
export async function consumeEmailCode({ challengeId: rawChallengeId, code: rawCode, purpose, key, email }) {
  const challengeId = String(rawChallengeId ?? "").trim().toLowerCase();
  const code = toDigits(rawCode);
  if (!key || !isValidChallengeId(challengeId) || code.length !== OTP_LENGTH) return "";

  const now = new Date();
  // Count the attempt atomically before comparing, so parallel guesses can't
  // get past the attempt limit.
  const otp = await DonorHistoryOtp.findOneAndUpdate(
    {
      challengeId,
      purpose,
      ...(email === undefined ? {} : { email: normalizeEmail(email) }),
      consumedAt: null,
      invalidatedAt: null,
      expiresAt: { $gt: now },
      attempts: { $lt: OTP_MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { new: true },
  ).lean();
  if (!otp || !otpMatches(challengeId, code, otp.codeHash, key)) return "";

  const consumed = await DonorHistoryOtp.updateOne(
    { challengeId, consumedAt: null },
    { $set: { consumedAt: now } },
  );
  return consumed.modifiedCount ? otp.email : "";
}
