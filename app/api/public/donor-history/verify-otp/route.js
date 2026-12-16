import { connectDB } from "@/lib/db";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import { CODE_PURPOSES, consumeEmailCode } from "@/lib/donations/emailCodes";
import {
  VERIFY_OTP_FAILED_MESSAGE,
  getHistoryKey,
  issueHistorySession,
} from "@/lib/donations/donorHistoryAuth";
import {
  historyUnavailable,
  jsonNoStore,
  readJsonBody,
  setHistorySessionCookie,
} from "@/lib/donations/donorHistoryServer";

export const dynamic = "force-dynamic";

const checkIpRateLimit = createRateLimiter({ windowMs: 60_000, max: 10 });

function failed() {
  // One message for every failure (unknown challenge, wrong code, expired,
  // locked out), so a guess reveals nothing about whether a code exists.
  return jsonNoStore({ error: VERIFY_OTP_FAILED_MESSAGE }, { status: 400 });
}

export async function POST(req) {
  if (!checkIpRateLimit(getClientIp(req))) {
    return jsonNoStore(
      { error: "Too many attempts. Please wait a minute and try again." },
      { status: 429 },
    );
  }

  const key = getHistoryKey();
  if (!key) return historyUnavailable("NEXTAUTH_SECRET is not set");

  const body = await readJsonBody(req);

  try {
    await connectDB();
    const email = await consumeEmailCode({
      challengeId: body?.challengeId,
      code: body?.code,
      purpose: CODE_PURPOSES.history,
      key,
    });
    if (!email) return failed();

    const res = jsonNoStore({ ok: true, email });
    return setHistorySessionCookie(res, req, issueHistorySession(email, key));
  } catch (err) {
    console.error("[donor-history] verify-otp failed:", err?.message || err);
    return jsonNoStore(
      { error: "We couldn't check that code right now. Please try again." },
      { status: 500 },
    );
  }
}
