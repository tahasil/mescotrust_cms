/**
 * Published FAQs as the public site sees them. Shared by GET /api/public/faqs
 * and the server render of FAQ sections (lib/serverBlockData.js), so the
 * questions, and the FAQPage data Google reads, are in the first HTML.
 */
import Faq from "@/models/Faq";
import { DEFAULT_FAQS, DEFAULT_FAQ_CATEGORIES } from "@/lib/faqDefaults";

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A fresh install gets the baseline FAQs, as before. */
async function ensureDefaultFaqs() {
  const count = await Faq.countDocuments();
  if (count === 0) {
    try {
      await Faq.insertMany(DEFAULT_FAQS, { ordered: false });
    } catch (err) {
      console.error("[faqs] Error inserting default FAQs:", err);
    }
  }
}

/** `{ faqs, categories }` for one category ("" or "all" for every category). */
export async function loadPublicFaqs({ category = "", search = "", limit = 100 } = {}) {
  await ensureDefaultFaqs();
  const query = { status: "published" };
  const cleanCategory = String(category || "").trim();
  if (cleanCategory && cleanCategory.toLowerCase() !== "all") {
    query.category = { $regex: `^${escapeRegex(cleanCategory)}$`, $options: "i" };
  }
  const cleanSearch = String(search || "").trim();
  if (cleanSearch) {
    const pattern = escapeRegex(cleanSearch);
    query.$or = [
      { question: { $regex: pattern, $options: "i" } },
      { answer: { $regex: pattern, $options: "i" } },
      { tags: { $regex: pattern, $options: "i" } },
    ];
  }
  const max = Math.min(Math.max(1, Number(limit) || 100), 200);
  const [faqs, distinctCategories] = await Promise.all([
    Faq.find(query)
      .sort({ order: 1, createdAt: 1 })
      .limit(max)
      .select("question answer category order tags isFeatured createdAt")
      .lean(),
    Faq.distinct("category", { status: "published" }),
  ]);
  return {
    faqs: faqs.map((f) => ({
      _id: String(f._id),
      question: f.question,
      answer: f.answer,
      category: f.category,
      order: f.order,
      tags: f.tags || [],
      isFeatured: Boolean(f.isFeatured),
    })),
    categories: Array.from(new Set([...distinctCategories, ...DEFAULT_FAQ_CATEGORIES].filter(Boolean))),
  };
}
