import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import DonateNowSubmission from "@/models/DonateNowSubmission";
import { createRateLimiter } from "@/lib/rateLimit";
import { saveCallbackOutcome } from "@/lib/donations/callbackSave";
import { issueReceiptForDonation } from "@/lib/donations/receipts";
import {
  completedAtFromStatus,
  decideStatusOutcome,
  fetchOrderStatus,
  isCcavenueDonation,
  paymentFromStatus,
} from "@/lib/donations/ccavenueStatus";

export const dynamic = "force-dynamic";

// PUT → submissions.edit (lib/rbac/catalog.js methodAction): the check can
// change the donation's status.
const checkLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 6 });

const DETAIL_FIELDS = "status completedAt payment receiptNumber receiptEmail";

/**
 * PUT { action: "check" } → asks CCAvenue what happened to a donation that
 * isn't marked successful, and saves the answer the way the browser callback
 * would have: a confirmed success gets its receipt number and email, a failed
 * or cancelled payment is marked so, anything else leaves it as it is.
 */
export async function PUT(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (body?.action !== "check") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  const id = String(params.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }
  if (!checkLimit(id)) {
    return NextResponse.json(
      { error: "This donation was checked a few times just now. Try again in 10 minutes." },
      { status: 429 },
    );
  }

  try {
    await connectDB();
    const donation = await DonateNowSubmission.findOne({ _id: id, isDeleted: { $ne: true } });
    if (!donation) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!isCcavenueDonation(donation)) {
      return NextResponse.json(
        { error: "This donation didn't go through CCAvenue, so it can't be checked there." },
        { status: 409 },
      );
    }
    if (donation.status === "success") {
      return NextResponse.json({ error: "This donation is already marked successful." }, { status: 409 });
    }

    let answer;
    try {
      answer = await fetchOrderStatus(donation.orderId);
    } catch (err) {
      console.error("[gateway status] request failed:", err?.message || err);
      return NextResponse.json(
        { error: err?.name === "AbortError" ? "CCAvenue didn't answer in time. Try again." : "Couldn't reach CCAvenue." },
        { status: 502 },
      );
    }
    if (!answer.ok) {
      return NextResponse.json({ error: answer.error }, { status: 502 });
    }
    if (!answer.found) {
      return NextResponse.json({
        ok: true,
        changed: false,
        message: `${answer.error}. The donor most likely left before paying. Nothing was changed.`,
      });
    }

    const outcome = decideStatusOutcome(donation, answer.result);
    if (!outcome.nextStatus || outcome.nextStatus === donation.status) {
      return NextResponse.json({
        ok: true,
        changed: false,
        gatewayStatus: outcome.gatewayStatus,
        message:
          outcome.nextStatus === donation.status
            ? `${outcome.message} The donation is already marked ${donation.status}.`
            : outcome.message,
      });
    }

    const now = new Date();
    donation.status = outcome.nextStatus;
    donation.completedAt = completedAtFromStatus(answer.result, now);
    donation.payment = paymentFromStatus(donation, answer.result, {
      by: session.email || "admin",
      at: now,
      nextStatus: outcome.nextStatus,
    });
    // A callback may have marked it successful while we were asking.
    const saved = await saveCallbackOutcome(donation);
    if (saved && outcome.nextStatus === "success") {
      await issueReceiptForDonation(donation._id);
    }

    const updated = await DonateNowSubmission.findById(donation._id).select(DETAIL_FIELDS).lean();
    const label = outcome.nextStatus === "success" ? "successful" : outcome.nextStatus;
    return NextResponse.json({
      ok: true,
      changed: saved,
      gatewayStatus: outcome.gatewayStatus,
      message: saved
        ? `${outcome.message} The donation is now marked ${label}${
            outcome.nextStatus === "success" ? " and the receipt has been issued" : ""
          }.`
        : "The donation was marked successful by a payment callback just now.",
      donation: updated,
    });
  } catch (err) {
    console.error("[gateway status] check failed:", err?.message || err);
    return NextResponse.json({ error: "Couldn't check this donation with CCAvenue" }, { status: 500 });
  }
}
