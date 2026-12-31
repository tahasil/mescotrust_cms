/**
 * Public testimonial data, shared by /api/public/testimonials/<shortcode>,
 * /api/public/testimonial-items and the server render of testimonial
 * shortcodes (lib/serverBlockData.js), so all three return the same shape.
 */
import mongoose from "mongoose";
import Testimonial from "@/models/Testimonial";
import TestimonialItem from "@/models/TestimonialItem";

/** The group as the public API returns it, or null when missing, draft or archived. */
export async function loadPublicTestimonial(shortcode) {
  const key = String(shortcode || "").trim().toLowerCase();
  if (!key) return null;
  const query = mongoose.Types.ObjectId.isValid(key)
    ? { $or: [{ _id: key }, { shortcode: key }] }
    : { shortcode: key };
  const doc = await Testimonial.findOne(query).lean();
  if (!doc || doc.status === "draft" || doc.status === "archived") return null;
  return toPublicTestimonial(doc);
}

export function toPublicTestimonial(doc) {
  const items = Array.isArray(doc.items)
    ? [...doc.items].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    : [];
  const effectiveSubTitle =
    doc.subTitle || (doc.style === "slider" && !doc.mainTitle ? "Donor Testimonials" : doc.subTitle || "");
  // Who created or edited it is admin information, not for the public page.
  const { createdBy: _createdBy, updatedBy: _updatedBy, ...rest } = doc;
  return { ...rest, subTitle: effectiveSubTitle, items };
}

/** The shared pool every testimonial group renders. */
export async function loadTestimonialPool() {
  const items = await TestimonialItem.find({}).sort({ order: 1, updatedAt: -1 }).lean();
  return items.map((item) => ({
    quote: item.quote,
    name: item.name,
    role: item.role || "",
    showInSlider: item.showInSlider === true,
  }));
}
