import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import ThemeConfig from "@/models/ThemeConfig";
import { encrypt } from "@/lib/ccavenue";
import * as razorpay from "@/lib/razorpay";
import {
  hasWords,
  isValidCity,
  isValidIndianMobile,
  isValidPan,
  isValidPincode,
  isValidRegion,
} from "@/lib/formValidation";
import { PAYMENT_TTL_MS, readLookupRef, readVerificationProof } from "@/lib/donations/donorLookupRef";
import DonorProfile from "@/models/DonorProfile";
import { mobileStillValid, normalizeProfileMobile, overlayProfile } from "@/lib/donations/donorProfile";
import {
  CCAVENUE,
  RAZORPAY,
  generateOrderId,
  getActiveGateway,
  getGatewayLabel,
  getSiteUrl,
} from "@/lib/paymentGateway";
import {
  isPanRequiredForAmount,
  PAN_REQUIRED_MESSAGE,
  PAN_REQUIRED_VERIFY_MESSAGE,
} from "@/lib/donateNowConfig";
import {
  resolveDonationCategory,
  verifyDonationRequest,
} from "@/lib/donations/donationRequest";
import {
  isNonZakatOnlyOnPage,
  loadNonZakatRulesForPage,
} from "@/lib/donations/donateNowPageRules";

function toSafeString(value, maxLength = 500) {
  return String(value ?? "").trim().slice(0, maxLength);
}


function toDigits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

function getGatewayUrl(configuredUrl) {
  const url = new URL(configuredUrl);
  if (!url.pathname || url.pathname === "/") {
    url.pathname = "/transaction/transaction.do";
  }
  url.searchParams.set("command", "initiateTransaction");
  return url.toString();
}

/**
 * The purpose rule snapshot is persisted for audit, but the purpose's own `id`
 * (Purpose ID) must never be stored. Rebuild the object without `id` while
 * keeping the rest of the rule definition intact.
 */
function sanitizePurposeRuleSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return {};
  const { purpose, ...rest } = snapshot;
  if (!purpose || typeof purpose !== "object" || Array.isArray(purpose)) return rest;
  const { id: _omittedPurposeId, ...purposeWithoutId } = purpose;
  return { ...rest, purpose: purposeWithoutId };
}

// Phones type a curly apostrophe (D’Souza); the payment page gets a plain one.
function donorName(donor) {
  return toSafeString(donor?.name).replace(/\u2019/g, "'");
}

// Address, city, state and country are optional; when given, the last three can't contain digits.
function donorPlaceError(donor) {
  const address = toSafeString(donor?.address);
  if (address && !hasWords(address)) return "Please enter your address in words";
  const city = toSafeString(donor?.city);
  if (city && !isValidCity(city)) return "Please enter a city name without numbers";
  for (const field of ["state", "country"]) {
    const value = toSafeString(donor?.[field]);
    if (value && !isValidRegion(value)) return `Please enter a ${field} name without numbers`;
  }
  return "";
}

export async function POST(req) {
  try {
    const body = await req.json();
    const { note, donor, purpose, purposeId } = body;

    const categoryResult = resolveDonationCategory(body);
    if (categoryResult.error) {
      return NextResponse.json({ error: categoryResult.error }, { status: 400 });
    }
    // Which schemes can take Zakat is the admin "Zakat Scheme" switch on the
    // published Donate Now section (all but HCES by default). Only needed when
    // part of the donation is Zakat or Interest Money.
    const lineTypes = [
      categoryResult.category,
      ...(Array.isArray(body?.schemes) ? body.schemes.map((item) => item?.category) : []),
    ];
    const needsZakatRules = lineTypes.some((value) =>
      ["zakat", "interest money"].includes(String(value || "").trim().toLowerCase()),
    );
    const nonZakatRules = needsZakatRules
      ? await loadNonZakatRulesForPage(body?.pagePath)
      : null;
    const checked = verifyDonationRequest(body, {
      category: categoryResult.category,
      isNonZakatOnly: (scheme) => isNonZakatOnlyOnPage(nonZakatRules, scheme),
    });
    if (checked.error) {
      return NextResponse.json({ error: checked.error }, { status: 400 });
    }
    // "Zakat + Non-Zakat" when the schemes are split across types; each scheme
    // line records its own type.
    const resolvedCategory = checked.donationCategory;
    const effectiveZakat = checked.zakat;
    const effectiveInterestMoney = checked.interestMoney;
    const verifiedSchemes = checked.schemes;
    const normalizedAmount = checked.amount;
    const effectivePurpose = checked.purpose;
    const resolvedStudentsCount = checked.studentsCount;

    // PAYMENT_GATEWAY decides which provider collects this donation.
    const activeGateway = getActiveGateway();

    const merchantId = process.env.CCAVENUE_MERCHANT_ID;
    const accessCode = process.env.CCAVENUE_ACCESS_CODE;
    const workingKey = process.env.CCAVENUE_WORKING_KEY;
    const gatewayUrl = process.env.CCAVENUE_GATEWAY_URL;

    const gatewayConfigured =
      activeGateway === RAZORPAY
        ? razorpay.isConfigured()
        : Boolean(merchantId && accessCode && workingKey && gatewayUrl);

    if (!gatewayConfigured) {
      return NextResponse.json(
        { error: "Payment gateway not configured" },
        { status: 500 }
      );
    }

    let resolvedGatewayUrl = "";
    let siteUrl;
    try {
      if (activeGateway === CCAVENUE) {
        resolvedGatewayUrl = getGatewayUrl(gatewayUrl);
      }
      siteUrl = getSiteUrl();
    } catch {
      return NextResponse.json(
        { error: "Payment gateway URL configuration is invalid" },
        { status: 500 },
      );
    }

    await connectDB();

    const donorType =
      toSafeString(body?.donorType).toLowerCase() === "existing"
        ? "existing"
        : "new";

    const lookupMeta =
      body?.lookup && typeof body.lookup === "object"
        ? {
            query: toSafeString(body.lookup.query),
            method: ["email", "mobile"].includes(body.lookup.method)
              ? body.lookup.method
              : "none",
            matched: Boolean(body.lookup.matched),
            // Read from the lookup's encrypted reference: the browser never
            // gets the donation's ID, so it can't send one.
            matchedSubmissionId: readLookupRef(toSafeString(body.lookup.lookupToken, 2000), {
              maxAgeMs: PAYMENT_TTL_MS,
            }),
          }
        : {
            query: "",
            method: "none",
            matched: false,
            matchedSubmissionId: "",
          };

    let normalizedDonor = null;
    // False only for a returning donor who hasn't proved the email code: their
    // details come from the database, so none of them go back to the browser.
    let donorDetailsTyped = true;

    if (donorType === "existing") {
      const linkedId = lookupMeta.matchedSubmissionId;
      if (!mongoose.Types.ObjectId.isValid(linkedId)) {
        return NextResponse.json(
          {
            error: "Your returning donor check has expired. Please enter your email or mobile number again.",
            code: "LOOKUP_EXPIRED",
          },
          { status: 400 },
        );
      }

      const linkedDonation = await DonateNowSubmission.findById(linkedId).lean();
      if (!linkedDonation) {
        return NextResponse.json(
          { error: "Existing donor record not found" },
          { status: 404 },
        );
      }

      const lookupQuery = lookupMeta.query.toLowerCase();
      const linkedEmail = toSafeString(linkedDonation?.donor?.email).toLowerCase();
      // Details the donor saved in My details (donor profile), if any.
      const savedProfile = linkedEmail ? await DonorProfile.findOne({ email: linkedEmail }).lean() : null;
      const donatedAt = linkedDonation?.completedAt || linkedDonation?.createdAt;

      const emailMatches = Boolean(lookupQuery && lookupQuery === linkedEmail);
      const mobileMatches = mobileStillValid(lookupMeta.query, linkedDonation?.donor?.mobile, savedProfile, donatedAt);
      const linkMatches = lookupMeta.method === "email" ? emailMatches : mobileMatches;

      if (!linkedDonation || !lookupMeta.matched || (!linkMatches && !emailMatches && !mobileMatches)) {
        return NextResponse.json(
          { error: "Existing donor verification could not be confirmed" },
          { status: 400 },
        );
      }

      // A donor who verified with the emailed code sends the proof, and their
      // edited details are used. A proof that has run out is refused rather
      // than quietly paying with the saved details instead of their edits.
      const sentProof = toSafeString(body?.lookup?.verificationProof, 2000);
      const donorProof = sentProof ? readVerificationProof(sentProof) : null;
      if (sentProof && donorProof?.sid !== linkedId) {
        return NextResponse.json(
          {
            error:
              "Your verification has expired. Please verify again with an emailed code, or donate with the details we have on file.",
            code: "VERIFICATION_EXPIRED",
          },
          { status: 401 },
        );
      }
      const isVerified = Boolean(donorProof);

      if (isVerified) {
        const normEmail = toSafeString(donor?.email, 254).toLowerCase();
        const normMobile = normalizeProfileMobile(donor?.mobile);
        const normName = donorName(donor);

        if (!normName || !normEmail || !normMobile) {
          return NextResponse.json(
            { error: "Name, email, and mobile are required" },
            { status: 400 },
          );
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
          return NextResponse.json(
            { error: "A valid email is required" },
            { status: 400 },
          );
        }
        // Ten digits is an Indian number; overseas numbers from My details
        // keep their country code.
        if (
          normMobile.length < 10 ||
          normMobile.length > 15 ||
          (normMobile.length === 10 && !isValidIndianMobile(normMobile))
        ) {
          return NextResponse.json(
            { error: "A valid mobile number is required" },
            { status: 400 },
          );
        }
        const placeError = donorPlaceError(donor);
        if (placeError) return NextResponse.json({ error: placeError }, { status: 400 });
        const typedPincode = toDigits(donor?.pincode);
        if (typedPincode && !isValidPincode(typedPincode)) {
          return NextResponse.json(
            { error: "A valid 6-digit pincode is required" },
            { status: 400 },
          );
        }

        normalizedDonor = {
          name: normName,
          email: normEmail,
          mobile: normMobile,
          pan: toSafeString(donor?.pan).toUpperCase(),
          address: toSafeString(donor?.address),
          city: toSafeString(donor?.city),
          state: toSafeString(donor?.state),
          country: toSafeString(donor?.country || "India"),
          pincode: toSafeString(donor?.pincode),
        };
      } else {
        donorDetailsTyped = false;
        // Saved details over the linked donation's; email and PAN stay as donated.
        const linkedProfile = overlayProfile(linkedDonation?.donor || {}, savedProfile, donatedAt);
        const normEmail = toSafeString(linkedProfile.email, 254).toLowerCase();
        const normMobile = toDigits(linkedProfile.mobile);
        const normName = toSafeString(linkedProfile.name);

        if (!normName || !normEmail || !normMobile) {
          return NextResponse.json(
            { error: "Linked donor record is missing name, email, or mobile" },
            { status: 400 },
          );
        }

        normalizedDonor = {
          name: normName,
          email: normEmail,
          mobile: normMobile,
          pan: toSafeString(linkedProfile.pan).toUpperCase(),
          address: toSafeString(linkedProfile.address),
          city: toSafeString(linkedProfile.city),
          state: toSafeString(linkedProfile.state),
          country: toSafeString(linkedProfile.country || "India"),
          pincode: toSafeString(linkedProfile.pincode),
        };
      }
    } else {
      const normEmail = toSafeString(donor?.email, 254).toLowerCase();
      const normMobile = normalizeProfileMobile(donor?.mobile);
      const normName = donorName(donor);

      if (!normName || !normEmail || !normMobile) {
        return NextResponse.json(
          { error: "Name, email, and mobile are required" },
          { status: 400 },
        );
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
        return NextResponse.json(
          { error: "A valid email is required" },
          { status: 400 },
        );
      }
      if (!isValidIndianMobile(normMobile)) {
        return NextResponse.json(
          { error: "A valid 10-digit mobile number starting with 6, 7, 8 or 9 is required" },
          { status: 400 },
        );
      }
      const placeError = donorPlaceError(donor);
      if (placeError) return NextResponse.json({ error: placeError }, { status: 400 });

      // Enforced server-side too: the client checks are bypassable, and a PAN
      // drives 80G tax exemption, so a malformed one must never be stored.
      const normPan = toSafeString(donor?.pan).toUpperCase();
      if (normPan && !isValidPan(normPan)) {
        return NextResponse.json(
          { error: "A valid PAN (e.g. ABCDE1234F) is required" },
          { status: 400 },
        );
      }

      const normPincode = toDigits(donor?.pincode);
      if (normPincode && !isValidPincode(normPincode)) {
        return NextResponse.json(
          { error: "A valid 6-digit pincode is required" },
          { status: 400 },
        );
      }

      normalizedDonor = {
        name: normName,
        email: normEmail,
        mobile: normMobile,
        pan: normPan,
        address: toSafeString(donor?.address),
        city: toSafeString(donor?.city),
        state: toSafeString(donor?.state),
        country: toSafeString(donor?.country || "India"),
        pincode: normPincode,
      };

      lookupMeta.matched = false;
      lookupMeta.matchedSubmissionId = "";
    }

    // Checked on the amount actually charged and after every donor path, so a
    // returning donor can't skip it. An unverified one uses the PAN on file.
    if (isPanRequiredForAmount(normalizedAmount) && !isValidPan(normalizedDonor.pan)) {
      return NextResponse.json(
        {
          error:
            donorType === "existing"
              ? PAN_REQUIRED_VERIFY_MESSAGE
              : PAN_REQUIRED_MESSAGE,
        },
        { status: 400 },
      );
    }

    const orderId = generateOrderId();
    const normalizedAdditionalFields =
      body?.additionalFields && typeof body.additionalFields === "object"
        ? body.additionalFields
        : {};
    const studentsCount = toSafeString(body?.studentsCount);
    const interestMoney = toSafeString(body?.interestMoney || "No");
    const pagePath = toSafeString(body?.pagePath);

    const redirectUrl = `${siteUrl}/api/payment/callback`;
    const cancelUrl = `${siteUrl}/api/payment/callback`;

    // Save donate-now submission with pending status
    const donation = await DonateNowSubmission.create({
      orderId,
      amount: normalizedAmount,
      currency: "INR",
      purpose: toSafeString(effectivePurpose),
      schemes: verifiedSchemes,
      donationCategory: resolvedCategory,
      zakat: effectiveZakat,
      interestMoney: effectiveInterestMoney,
      studentsCount: resolvedStudentsCount,
      note: toSafeString(note),
      donor: normalizedDonor,
      additionalFields: normalizedAdditionalFields,
      termsAccepted: Boolean(body?.termsAccepted),
      purposeRuleSnapshot: sanitizePurposeRuleSnapshot(body?.purposeRuleSnapshot),
      paymentSettingsSnapshot:
        body?.paymentSettingsSnapshot &&
        typeof body.paymentSettingsSnapshot === "object"
          ? body.paymentSettingsSnapshot
          : {},
      lookup: lookupMeta,
      donorType,
      source: toSafeString(body?.source || "DonateNow"),
      pagePath,
      status: "pending",
      initiatedAt: new Date(),
      payment: {
        gateway: getGatewayLabel(activeGateway),
        amount: normalizedAmount,
        currency: "INR",
      },
    });

    if (activeGateway === RAZORPAY) {
      let razorpayOrder;
      try {
        razorpayOrder = await razorpay.createOrder({
          amount: normalizedAmount,
          currency: "INR",
          receipt: orderId,
          notes: {
            orderId,
            purpose: toSafeString(purpose, 200),
            purposeId: toSafeString(purposeId, 100),
            donationCategory: toSafeString(resolvedCategory, 100),
            zakat: toSafeString(effectiveZakat || "No", 20),
            pan: normalizedDonor.pan,
            note: toSafeString(note, 200),
          },
        });
      } catch (orderErr) {
        console.error("Razorpay order creation failed:", orderErr?.message || orderErr);
        donation.status = "failed";
        donation.completedAt = new Date();
        donation.payment.verificationMessage = `Razorpay order creation failed: ${
          orderErr?.message || "unknown error"
        }`;
        await donation.save().catch(() => {});
        return NextResponse.json(
          { error: "Failed to initiate payment" },
          { status: 502 },
        );
      }

      // Razorpay callbacks identify the order by its own id, not ours.
      donation.payment.gatewayOrderId = razorpayOrder.id;
      await donation.save();

      const theme = await ThemeConfig.findOne({}).select("siteTitle").lean();

      return NextResponse.json({
        provider: RAZORPAY,
        orderId,
        keyId: razorpay.getCredentials().keyId,
        razorpayOrderId: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        callbackUrl: `${siteUrl}/api/payment/razorpay/callback`,
        name: toSafeString(theme?.siteTitle, 100) || "Donation",
        description: toSafeString(purpose, 200) || "Donation",
        // Only details the visitor typed themselves (or proved with the email
        // code) are prefilled; an unverified returning donor's stored details
        // never reach the browser. The PAN never does.
        prefill: donorDetailsTyped
          ? {
              name: normalizedDonor.name,
              email: normalizedDonor.email,
              contact: normalizedDonor.mobile,
            }
          : {},
        notes: { orderId },
      });
    }

    // Build CCAvenue request parameters
    const params = new URLSearchParams({
      merchant_id: merchantId,
      order_id: orderId,
      currency: "INR",
      amount: normalizedAmount.toFixed(2),
      redirect_url: redirectUrl,
      cancel_url: cancelUrl,
      language: "EN",
      billing_name: normalizedDonor.name,
      billing_email: normalizedDonor.email,
      billing_tel: normalizedDonor.mobile,
      billing_address: normalizedDonor.address,
      billing_city: normalizedDonor.city,
      billing_state: normalizedDonor.state,
      billing_zip: normalizedDonor.pincode,
      billing_country: normalizedDonor.country || "India",
      merchant_param1: toSafeString(effectivePurpose || purpose, 100),
      merchant_param2: toSafeString(effectiveZakat || "No"),
      merchant_param3: normalizedDonor.pan,
      merchant_param4: toSafeString(note),
      merchant_param5: toSafeString(purposeId),
    }).toString();

    const encRequest = encrypt(params, workingKey);

    return NextResponse.json({
      provider: CCAVENUE,
      encRequest,
      accessCode,
      gatewayUrl: resolvedGatewayUrl,
      orderId,
    });
  } catch (err) {
    console.error("Payment initiate error:", err);
    return NextResponse.json(
      { error: "Failed to initiate payment" },
      { status: 500 }
    );
  }
}
