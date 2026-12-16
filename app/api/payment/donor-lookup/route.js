import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import DonorProfile from "@/models/DonorProfile";
import { mobileStillValid, overlayProfile } from "@/lib/donations/donorProfile";
import { maskMobile } from "@/lib/donateNowConfig";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import { signToken, verifySignedToken } from "@/lib/donations/signedToken";
import { isEmailConfigured } from "@/lib/email";
import { CODE_PURPOSES, consumeEmailCode, issueEmailCode } from "@/lib/donations/emailCodes";
import { emailDonorCode } from "@/lib/donations/donorHistoryServer";
import {
  VERIFY_OTP_FAILED_MESSAGE,
  escapeRegex,
  getHistoryKey,
  getMobileVariants,
  isValidEmail,
  toDigits,
} from "@/lib/donations/donorHistoryAuth";

const SAFE_REUSABLE_FIELDS = [
  "name",
  "pan",
  "email",
  "mobile",
  "address",
  "city",
  "state",
  "country",
  "pincode",
];

const VERIFICATION_TTL_MS = 10 * 60 * 1000;
const checkLookupRateLimit = createRateLimiter({ windowMs: 60_000, max: 20 });
const checkVerifyRateLimit = createRateLimiter({ windowMs: 60_000, max: 12 });

function toTrimmedString(value) {
  return String(value ?? "").trim();
}

function getReusableFieldKeys(rawValue) {
  return String(rawValue ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => SAFE_REUSABLE_FIELDS.includes(item));
}

function getLookupOrConditions({
  email,
  lookupByEmail,
  mobileVariants,
  lookupByMobile,
}) {
  const conditions = [];
  if (lookupByEmail && email) {
    conditions.push({
      "donor.email": {
        $regex: new RegExp(`^${escapeRegex(email)}$`, "i"),
      },
    });
  }

  if (lookupByMobile && mobileVariants.length > 0) {
    conditions.push({ "donor.mobile": { $in: mobileVariants } });
    const national = mobileVariants.find((value) => value.length === 10);
    if (national) {
      // Flexible suffix fallback for records that may contain country code.
      conditions.push({
        "donor.mobile": {
          $regex: new RegExp(`${escapeRegex(national)}$`),
        },
      });
    }
  }
  return conditions;
}

function maskTail(value = "", keepLast = 4) {
  const raw = toTrimmedString(value);
  if (!raw) return "";
  if (raw.length <= keepLast) return "*".repeat(Math.max(4, raw.length));
  return `${"*".repeat(Math.max(4, raw.length - keepLast))}${raw.slice(-keepLast)}`;
}

function maskEmailStrict(value = "") {
  const email = toTrimmedString(value).toLowerCase();
  if (!email.includes("@")) return "";
  const [local, domain] = email.split("@");
  if (!local || !domain) return "";

  const tldMatch = domain.match(/(\.[^.]+)$/);
  const tld = tldMatch ? tldMatch[1] : "";
  const domainMain = tld ? domain.slice(0, -tld.length) : domain;
  const maskedLocal =
    local.length <= 2
      ? `${local[0] || "*"}*`
      : `${local.slice(0, 2)}${"*".repeat(Math.max(2, local.length - 2))}`;
  const maskedDomain = "*".repeat(Math.max(6, domainMain.length));
  return `${maskedLocal}@${maskedDomain}${tld || ""}`;
}

function maskName(value = "") {
  const name = toTrimmedString(value);
  if (!name) return "";
  return name
    .split(/\s+/)
    .map((part) => {
      if (part.length <= 2) return `${part[0] || "*"}*`;
      if (part.length <= 5) return `${part.slice(0, 1)}***${part.slice(-1)}`;
      return `${part.slice(0, 2)}${"*".repeat(Math.max(3, part.length - 5))}${part.slice(-3)}`;
    })
    .join(" ");
}

function maskPan(value = "") {
  const pan = toTrimmedString(value).toUpperCase();
  return maskTail(pan, 4);
}

function maskAddress(value = "") {
  const address = toTrimmedString(value);
  if (!address) return "";
  const keep = Math.min(8, Math.max(4, Math.floor(address.length * 0.25)));
  if (address.length <= keep) return "*".repeat(address.length);
  return `${"*".repeat(address.length - keep)}${address.slice(-keep)}`;
}

function maskByField(fieldKey, value) {
  const normalized = toTrimmedString(value);
  if (!normalized) return "";
  if (fieldKey === "email") return maskEmailStrict(normalized);
  if (fieldKey === "mobile") return maskMobile(normalized);
  if (fieldKey === "pan") return maskPan(normalized);
  if (fieldKey === "name") return maskName(normalized);
  if (fieldKey === "address") return maskAddress(normalized);
  if (fieldKey === "pincode") return maskTail(toDigits(normalized), 4);
  return maskTail(normalized, 4);
}

function getVerificationSecret() {
  return process.env.NEXTAUTH_SECRET || "donor_lookup_secret";
}

// Token format is shared with verifyDonorProof in /api/payment/initiate, which
// still checks these tokens with the same key, so keep the two in step.
function createVerificationToken(payload) {
  return signToken(payload, getVerificationSecret());
}

function verifyVerificationToken(token) {
  const payload = verifySignedToken(token, getVerificationSecret());
  if (!payload?.sid || !payload?.exp || Date.now() > Number(payload.exp)) {
    return null;
  }
  return payload;
}

function logLookupDebug(stage, payload = {}) {
  if (process.env.NODE_ENV === "production") return;
  console.info("[donor-lookup]", stage, payload);
}

/**
 * Auto-fill lookup with masked donor data only.
 * Full donor details are returned only after verification (POST).
 */
export async function GET(req) {
  try {
    if (!checkLookupRateLimit(getClientIp(req))) {
      return NextResponse.json(
        { found: false, donor: null, error: "Too many requests" },
        { status: 429 },
      );
    }

    const { searchParams } = new URL(req.url);
    const q = toTrimmedString(searchParams.get("q"));
    const include = getReusableFieldKeys(searchParams.get("include"));

    if (!q || q.length < 3) {
      return NextResponse.json({ found: false, donor: null });
    }

    const email = q.toLowerCase();
    const mobileVariants = getMobileVariants(q);
    const lookupByEmail = isValidEmail(email);
    const lookupByMobile = mobileVariants.some(
      (value) => value.length >= 10 && value.length <= 15,
    );
    if (!lookupByEmail && !lookupByMobile) {
      return NextResponse.json({ found: false, donor: null });
    }

    await connectDB();
    const matchConditions = getLookupOrConditions({
      email,
      lookupByEmail,
      mobileVariants,
      lookupByMobile,
    });
    if (matchConditions.length === 0) {
      return NextResponse.json({ found: false, donor: null });
    }

    logLookupDebug("request", {
      q,
      lookupByEmail,
      lookupByMobile,
      mobileVariants,
    });

    let donation = await DonateNowSubmission.findOne({
      status: "success",
      $or: matchConditions,
    })
      .sort({ createdAt: -1 })
      .lean();

    // Fallback for donors with pending/failed/aborted but existing profile data.
    if (!donation) {
      donation = await DonateNowSubmission.findOne({
        $or: matchConditions,
      })
        .sort({ createdAt: -1 })
        .lean();
    }

    // A donor who has since saved a different number in My details is no
    // longer found by the old one (still on their past donations).
    if (donation && lookupByMobile && !lookupByEmail) {
      const owner = await DonorProfile.findOne({ email: toTrimmedString(donation?.donor?.email).toLowerCase() })
        .select("mobile updatedAt")
        .lean();
      if (!mobileStillValid(q, donation?.donor?.mobile, owner, donation.completedAt || donation.createdAt)) {
        donation = null;
      }
    }

    // A mobile the donor saved in My details (donor profile) finds them too.
    if (!donation && lookupByMobile) {
      const profile = mobileVariants.length
        ? await DonorProfile.findOne({ mobile: { $in: mobileVariants } }).sort({ updatedAt: -1 }).select("email").lean()
        : null;
      if (profile?.email) {
        donation = await DonateNowSubmission.findOne({ status: "success", "donor.email": profile.email })
          .sort({ createdAt: -1 })
          .lean();
      }
    }

    if (!donation) {
      logLookupDebug("not-found", {
        q,
        lookupByEmail,
        lookupByMobile,
        mobileVariants,
      });
      return NextResponse.json({ found: false, donor: null });
    }

    // Saved details (donor profile) over the latest donation's, still masked.
    const savedProfile = await DonorProfile.findOne({
      email: toTrimmedString(donation?.donor?.email).toLowerCase(),
    }).lean();
    const shownDonor = overlayProfile(donation?.donor || {}, savedProfile, donation?.completedAt || donation?.createdAt);

    const allowedFields = include.length > 0 ? include : SAFE_REUSABLE_FIELDS;
    const donorMasked = {};
    allowedFields.forEach((fieldKey) => {
      donorMasked[fieldKey] = maskByField(fieldKey, shownDonor?.[fieldKey] || "");
    });

    const verificationToken = createVerificationToken({
      sid: String(donation?._id || ""),
      exp: Date.now() + VERIFICATION_TTL_MS,
    });
    const hasPan = toTrimmedString(donation?.donor?.pan).length >= 4;

    return NextResponse.json({
      found: true,
      donorMasked,
      requiresVerification: true,
      requiresPanLast4: hasPan,
      verificationToken,
      matchedStatus: toTrimmedString(donation?.status || ""),
      masked: {
        email: maskEmailStrict(donation?.donor?.email || ""),
        mobile: maskMobile(shownDonor?.mobile || ""),
      },
      matchedSubmissionId: String(donation?._id || ""),
      lastDonation: {
        amount: donation?.amount || 0,
        purpose: toTrimmedString(donation?.purpose),
        schemes: Array.isArray(donation?.schemes) ? donation.schemes : [],
        studentsCount: toTrimmedString(donation?.studentsCount),
        createdAt: donation?.createdAt || null,
      },
    });
  } catch (err) {
    logLookupDebug("error", {
      message: err?.message || "Unknown error",
    });
    return NextResponse.json({ found: false, donor: null });
  }
}

/**
 * Verification before exposing full donor details, in two steps:
 *   1. `{ token, email, mobile }`: both must match the donor's record; a
 *      6-digit code is emailed and `{ verified: false, codeSent: true,
 *      challengeId }` comes back, with no donor details.
 *   2. The same plus `{ challengeId, code }`: the full details and the proof
 *      that payment initiate needs to accept edited details.
 */
export async function POST(req) {
  try {
    if (!checkVerifyRateLimit(getClientIp(req))) {
      return NextResponse.json(
        { verified: false, error: "Too many requests. Please try again." },
        { status: 429 },
      );
    }

    const body = await req.json();
    const token = toTrimmedString(body?.token);
    const email = toTrimmedString(body?.email).toLowerCase();
    const mobile = toTrimmedString(body?.mobile);
    const challengeId = toTrimmedString(body?.challengeId);
    const include = getReusableFieldKeys(body?.include);

    const tokenPayload = verifyVerificationToken(token);
    if (!tokenPayload?.sid) {
      return NextResponse.json(
        { verified: false, error: "Verification expired. Please lookup again." },
        { status: 401 },
      );
    }

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { verified: false, error: "Please enter a valid email for verification." },
        { status: 400 },
      );
    }
    const mobileVariants = getMobileVariants(mobile);
    if (!mobileVariants.some((value) => value.length >= 10 && value.length <= 15)) {
      return NextResponse.json(
        { verified: false, error: "Please enter a valid mobile for verification." },
        { status: 400 },
      );
    }

    await connectDB();
    const donation = await DonateNowSubmission.findById(tokenPayload.sid).lean();
    if (!donation) {
      return NextResponse.json(
        { verified: false, error: "Donor record not found." },
        { status: 404 },
      );
    }

    const donorEmail = toTrimmedString(donation?.donor?.email).toLowerCase();
    const savedProfile = donorEmail ? await DonorProfile.findOne({ email: donorEmail }).lean() : null;
    const emailMatch = donorEmail && donorEmail === email;
    const donatedAt = donation?.completedAt || donation?.createdAt;
    // The donation's mobile, or the one saved in My details. Once the donor
    // saves a different number there, the old one stops counting.
    const mobileMatch = mobileVariants.some((value) => mobileStillValid(value, donation?.donor?.mobile, savedProfile, donatedAt));

    if (!emailMatch || !mobileMatch) {
      logLookupDebug("verify-failed", {
        sid: tokenPayload.sid,
        emailMatch,
        mobileMatch,
      });
      return NextResponse.json(
        {
          verified: false,
          error:
            "Verification failed. Please check your registered email and mobile number.",
        },
        { status: 401 },
      );
    }

    const key = getHistoryKey();
    if (!challengeId) {
      if (!key || !isEmailConfigured()) {
        console.error("[donor-lookup] can't send codes: NEXTAUTH_SECRET or mail provider missing");
        return NextResponse.json(
          {
            verified: false,
            error:
              "We can't email a code right now. You can still donate with the details we have on file.",
          },
          { status: 503 },
        );
      }
      const { status, body: result } = await issueEmailCode({
        email: donorEmail,
        purpose: CODE_PURPOSES.donateForm,
        key,
        send: (message) => emailDonorCode({ ...message, purpose: CODE_PURPOSES.donateForm }),
      });
      return NextResponse.json(
        {
          ...result,
          verified: false,
          codeSent: status === 200,
          // A fresh token, so the lookup doesn't expire before the code does.
          ...(status === 200
            ? {
                verificationToken: createVerificationToken({
                  sid: tokenPayload.sid,
                  exp: Date.now() + VERIFICATION_TTL_MS,
                }),
              }
            : {}),
        },
        { status },
      );
    }

    const codeEmail = await consumeEmailCode({
      challengeId,
      code: body?.code,
      purpose: CODE_PURPOSES.donateForm,
      key,
      email: donorEmail,
    });
    if (!codeEmail) {
      return NextResponse.json(
        { verified: false, error: VERIFY_OTP_FAILED_MESSAGE },
        { status: 400 },
      );
    }

    const allowedFields = include.length > 0 ? include : SAFE_REUSABLE_FIELDS;
    const verifiedDonor = overlayProfile(donation?.donor || {}, savedProfile, donatedAt);
    const donor = {};
    allowedFields.forEach((fieldKey) => {
      donor[fieldKey] = toTrimmedString(verifiedDonor?.[fieldKey] || "");
    });

    return NextResponse.json({
      verified: true,
      donor,
      matchedSubmissionId: String(donation?._id || ""),
      matchedStatus: toTrimmedString(donation?.status || ""),
      lastDonation: {
        amount: donation?.amount || 0,
        purpose: toTrimmedString(donation?.purpose),
        schemes: Array.isArray(donation?.schemes) ? donation.schemes : [],
        studentsCount: toTrimmedString(donation?.studentsCount),
        donationCategory: toTrimmedString(donation?.donationCategory),
        zakat: toTrimmedString(donation?.zakat),
        interestMoney: toTrimmedString(donation?.interestMoney),
        createdAt: donation?.createdAt || null,
      },
      verificationProof: createVerificationToken({
        sid: String(donation?._id || ""),
        verified: true,
        email: donorEmail,
        // The number the donor is known by now (My details over the donation).
        mobile: toDigits(verifiedDonor?.mobile).slice(-10),
        exp: Date.now() + VERIFICATION_TTL_MS,
      }),
    });
  } catch (err) {
    logLookupDebug("verify-error", {
      message: err?.message || "Unknown error",
    });
    return NextResponse.json(
      { verified: false, error: "Verification failed. Please try again." },
      { status: 500 },
    );
  }
}
