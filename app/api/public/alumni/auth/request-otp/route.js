import { connectDB } from "@/lib/db";
import AlumniOtp from "@/models/AlumniOtp";
import AlumniProfile from "@/models/AlumniProfile";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import { isEmailConfigured } from "@/lib/email";
import {
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS_PER_WINDOW,
  OTP_RESEND_COOLDOWN_MS,
  OTP_SEND_WINDOW_MS,
  OTP_TTL_MS,
  generateChallengeId,
  generateOtp,
  getAlumniKey,
  hashOtp,
  maskEmailForDisplay,
} from "@/lib/alumni/alumniAuth";
import { isValidEmail, normalizeEmail } from "@/lib/alumni/alumniRules";
import {
  alumniUnavailable,
  jsonNoStore,
  loadAlumniSettings,
  readJsonBody,
  sendAlumniNotice,
} from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

const checkIpRateLimit = createRateLimiter({ windowMs: 60_000, max: 6 });

const seconds = (ms) => Math.max(1, Math.ceil(ms / 1000));
const minutes = (ms) => Math.max(1, Math.ceil(ms / 60_000));

/**
 * Sends a sign-in code to any valid email: new alumni need one to register.
 * The per-IP limit plus the per-email cooldown and hourly cap keep it from
 * being used to flood someone's inbox. Same rules as the donor history codes.
 */
export async function POST(req) {
  if (!checkIpRateLimit(getClientIp(req))) {
    return jsonNoStore({ error: "Too many requests. Please wait a minute and try again." }, { status: 429 });
  }

  // A typo is the visitor's to fix, so it's answered before any setup check.
  const body = await readJsonBody(req);
  const email = normalizeEmail(body?.email);
  if (!isValidEmail(email)) {
    return jsonNoStore({ error: "Enter a valid email address." }, { status: 400 });
  }

  const key = getAlumniKey();
  if (!key) return alumniUnavailable("NEXTAUTH_SECRET is not set");
  if (!isEmailConfigured()) return alumniUnavailable("no mail provider configured");

  try {
    await connectDB();
    const settings = await loadAlumniSettings();
    if (!settings.registrationOpen) {
      const existing = await AlumniProfile.exists({ email });
      if (!existing) {
        return jsonNoStore(
          { error: "New alumni sign-ups are closed at the moment. Please check back later." },
          { status: 403 },
        );
      }
    }

    const now = Date.now();
    const sentTo = maskEmailForDisplay(email);
    const recent = await AlumniOtp.find({ email, createdAt: { $gt: new Date(now - OTP_SEND_WINDOW_MS) } })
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
    const cooldownLeftMs = latest ? new Date(latest.createdAt).getTime() + OTP_RESEND_COOLDOWN_MS - now : 0;
    const capReached = recent.length >= OTP_MAX_SENDS_PER_WINDOW;
    const capLeftMs = capReached
      ? new Date(recent[recent.length - 1].createdAt).getTime() + OTP_SEND_WINDOW_MS - now
      : 0;

    if (cooldownLeftMs > 0 || capReached) {
      const waitMs = Math.max(cooldownLeftMs, capLeftMs);
      if (latestIsActive) {
        return jsonNoStore({
          ok: true,
          challengeId: latest.challengeId,
          sentTo,
          message: capReached
            ? `You've asked for several codes in the last hour. Use the latest code we emailed to ${sentTo}; you can ask for a new one in about ${minutes(waitMs)} minute(s).`
            : `We emailed a code to ${sentTo} less than a minute ago. Enter it below.`,
          resendAfterSeconds: seconds(waitMs),
        });
      }
      return jsonNoStore(
        {
          error: capReached
            ? `You've asked for several codes in the last hour. Please try again in about ${minutes(waitMs)} minute(s).`
            : `Please wait ${seconds(waitMs)} seconds before asking for another code.`,
          retryAfterSeconds: seconds(waitMs),
        },
        { status: 429 },
      );
    }

    const challengeId = generateChallengeId();
    const code = generateOtp();
    await AlumniOtp.create({
      challengeId,
      email,
      codeHash: hashOtp(challengeId, code, key),
      expiresAt: new Date(now + OTP_TTL_MS),
      purgeAt: new Date(now + OTP_SEND_WINDOW_MS),
    });

    const result = await sendAlumniNotice({ to: email, kind: "code", code, validMinutes: minutes(OTP_TTL_MS) });
    if (!result.delivered) {
      // The person never got this code, so it shouldn't count as their active one.
      await AlumniOtp.updateOne({ challengeId }, { $set: { invalidatedAt: new Date() } });
      return jsonNoStore(
        { error: "We couldn't send the email right now. Please try again in a few minutes." },
        { status: 502 },
      );
    }

    // Only the newest code works.
    await AlumniOtp.updateMany(
      { email, challengeId: { $ne: challengeId }, consumedAt: null, invalidatedAt: null },
      { $set: { invalidatedAt: new Date() } },
    );

    return jsonNoStore({
      ok: true,
      challengeId,
      sentTo,
      message: `We've emailed a 6-digit code to ${sentTo}. It expires in ${minutes(OTP_TTL_MS)} minutes.`,
      resendAfterSeconds: seconds(OTP_RESEND_COOLDOWN_MS),
    });
  } catch (err) {
    console.error("[alumni] request-otp failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't send a code right now. Please try again." }, { status: 500 });
  }
}
