#!/usr/bin/env node
/**
 * Gives receipt numbers to successful donations made before receipt
 * numbering existed, in completion-date order within each calendar year
 * (India time): 202600001, 202600002, ... restarting at 202700001.
 *
 *   node scripts/backfill-receipt-numbers.js            # dry run, changes nothing
 *   node scripts/backfill-receipt-numbers.js --apply    # writes the numbers
 *
 * Uses MONGODB_URI (the live database when run with the project .env), so
 * run it once at release, right after deploying, and only with approval.
 * Take a backup first (npm run backup-db).
 *
 * The receipt date printed on these is the donation's completion date (not
 * the day this runs), so 80G paperwork lines up. Donations from before
 * receipt emails were tracked are marked "untracked" (Admin > Donations shows
 * "Not tracked") rather than "Not sent", since the old sender did email them.
 *
 * Numbers already issued are never changed. If a year already has
 * numbered donations that are newer than unnumbered ones, the older ones get
 * the next numbers after them (out of date order); the dry run reports this
 * so it can be decided before applying.
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { MongoClient } = require("mongodb");
const { formatReceiptNumber, receiptNumberPattern, receiptYearOf } = require("../lib/donations/receiptNumbers.js");

const APPLY = process.argv.includes("--apply");

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  const client = await MongoClient.connect(uri);
  const db = client.db();
  const donations = db.collection("donate_now_submissions");
  const counters = db.collection("receipt_counters");

  const pending = await donations
    .find(
      { status: "success", isDeleted: { $ne: true }, receiptNumber: { $exists: false } },
      { projection: { orderId: 1, completedAt: 1, createdAt: 1 } },
    )
    .sort({ completedAt: 1, createdAt: 1, _id: 1 })
    .toArray();

  const byYear = new Map();
  for (const doc of pending) {
    const year = receiptYearOf(doc.completedAt || doc.createdAt);
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push(doc);
  }

  console.log(`${APPLY ? "APPLY" : "DRY RUN"}: ${pending.length} successful donation(s) without a receipt number.`);
  let written = 0;
  for (const [year, docs] of [...byYear].sort(([a], [b]) => a.localeCompare(b))) {
    const counter = await counters.findOne({ _id: year });
    const start = (counter?.seq || 0) + 1;
    const oldestNumbered = await donations
      .find({ receiptNumber: { $regex: receiptNumberPattern(year) } }, { projection: { completedAt: 1 } })
      .sort({ completedAt: 1 })
      .limit(1)
      .toArray();
    const oldestPending = docs[0].completedAt || docs[0].createdAt;
    const outOfOrder = oldestNumbered.length && oldestNumbered[0].completedAt && oldestPending < oldestNumbered[0].completedAt;
    console.log(
      `  ${year}: ${docs.length} to number, from ${formatReceiptNumber(year, start)} to ${formatReceiptNumber(year, start + docs.length - 1)}` +
        (outOfOrder ? "  WARNING: some already-numbered donations in this year are newer than these." : ""),
    );
    if (!APPLY) continue;
    for (const doc of docs) {
      const { seq } = await counters.findOneAndUpdate(
        { _id: year },
        { $inc: { seq: 1 }, $setOnInsert: { createdAt: new Date() }, $set: { updatedAt: new Date() } },
        { upsert: true, returnDocument: "after" },
      );
      const result = await donations.updateOne(
        { _id: doc._id, receiptNumber: { $exists: false } },
        { $set: { receiptNumber: formatReceiptNumber(year, seq), receiptIssuedAt: doc.completedAt || doc.createdAt || new Date() } },
      );
      written += result.modifiedCount;
    }
  }
  // Older donations (no receipt tracking at the time and never claimed by the
  // new payment flow) say "Not tracked" instead of "Not sent".
  const untrackedFilter = {
    status: "success",
    isDeleted: { $ne: true },
    receiptNumberClaimedAt: { $exists: false },
    $and: [
      { $or: [{ "receiptEmail.status": { $exists: false } }, { "receiptEmail.status": "not_sent" }] },
      { $or: [{ "receiptEmail.sendCount": { $exists: false } }, { "receiptEmail.sendCount": 0 }] },
    ],
  };
  const untracked = await donations.countDocuments(untrackedFilter);
  console.log(`  ${untracked} older donation(s) to mark as "Not tracked" for receipt emails.`);
  if (APPLY && untracked) {
    const marked = await donations.updateMany(untrackedFilter, { $set: { "receiptEmail.status": "untracked" } });
    console.log(`Marked ${marked.modifiedCount} donation(s) as not tracked.`);
  }
  if (APPLY) console.log(`Wrote ${written} receipt number(s).`);
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
