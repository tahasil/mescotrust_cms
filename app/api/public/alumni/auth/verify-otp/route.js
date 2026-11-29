import { connectDB } from "@/lib/db";
import AlumniOtp from "@/models/AlumniOtp";
import AlumniProfile from "@/models/AlumniProfile";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import {
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  VERIFY_OTP_FAILED_MESSAGE,
  getAlumniKey,
  isValidChallengeId,
  issueAlumniSession,
  otpMatches,
  toDigits,
} from "@/lib/alumni/alumniAuth";
import {
  alumniUnavailable,
  jsonNoStore,
  readJsonBody,
  setAlumniSessionCookie,
} from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

const checkIpRateLimit = createRateLimiter({ windowMs: 60_000, max: 10 });

function failed() {
  // One message for every failure, so a guess reveals nothing.
  return jsonNoStore({ error: VERIFY_OTP_FAILED_MESSAGE }, { status: 400 });
}

export async function POST(req) {
  if (!checkIpRateLimit(getClientIp(req))) {
    return jsonNoStore({ error: "Too many attempts. Please wait a minute and try again." }, { status: 429 });
  }

  const key = getAlumniKey();
  if (!key) return alumniUnavailable("NEXTAUTH_SECRET is not set");

  const body = await readJsonBody(req);
  const challengeId = String(body?.challengeId ?? "").trim().toLowerCase();
  const code = toDigits(body?.code);
  if (!isValidChallengeId(challengeId) || code.length !== OTP_LENGTH) return failed();

  try {
    await connectDB();
    const now = new Date();

    // Count the attempt atomically before comparing, so parallel guesses
    // can't get past the attempt limit.
    const otp = await AlumniOtp.findOneAndUpdate(
      {
        challengeId,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { $gt: now },
        attempts: { $lt: OTP_MAX_ATTEMPTS },
      },
      { $inc: { attempts: 1 } },
      { new: true },
    ).lean();

    if (!otp || !otpMatches(challengeId, code, otp.codeHash, key)) return failed();

    const consumed = await AlumniOtp.updateOne({ challengeId, consumedAt: null }, { $set: { consumedAt: now } });
    if (!consumed.modifiedCount) return failed();

    const profile = await AlumniProfile.findOneAndUpdate(
      { email: otp.email },
      { $set: { lastSignInAt: now } },
      { new: true },
    )
      .select("status")
      .lean();

    const res = jsonNoStore({ ok: true, email: otp.email, hasProfile: Boolean(profile), status: profile?.status || "" });
    return setAlumniSessionCookie(res, req, issueAlumniSession(otp.email, key));
  } catch (err) {
    console.error("[alumni] verify-otp failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't check that code right now. Please try again." }, { status: 500 });
  }
}
