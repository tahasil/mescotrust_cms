/**
 * Saves what a payment callback found, unless another callback has already
 * marked the donation successful in the meantime.
 *
 * Both gateway callbacks read the donation, check the gateway and then save.
 * Two callbacks for one order can overlap: without this, a late "failed" one
 * that read the donation while it was still pending would overwrite the
 * success the other one just saved (and numbered and emailed).
 *
 * @returns {Promise<boolean>} true when saved, false when it was already successful.
 */
export async function saveCallbackOutcome(donation) {
  donation.$where = { status: { $ne: "success" } };
  try {
    await donation.save();
    return true;
  } catch (err) {
    if (err?.name === "DocumentNotFoundError") return false;
    throw err;
  } finally {
    donation.$where = undefined;
  }
}
