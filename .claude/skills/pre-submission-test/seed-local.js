// Fills a local database for the admin step: the site's content from a backup, every person made up.
// Used by local-copy.sh. node seed-local.js <site copy> <backup's database folder> <mongodb://127.0.0.1...>
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { createRequire } = require("module");

const [site, backup, uri] = process.argv.slice(2);
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[a-z0-9]+$/.test(uri || "")) {
  console.error("This empties the database first: local addresses only.");
  process.exit(2);
}
const fromSite = createRequire(path.join(site, "package.json"));
const mongoose = fromSite("mongoose");
const bcrypt = fromSite("bcryptjs");
const { EJSON } = fromSite("bson");

// Content only. Donations, messages, applications, subscribers, staff and alumni in a backup are real people.
const CONTENT = new Set(
  `pages menus appearance themeconfigs components sitecomponentmetas sitesettings colors pageslugredirects
  sitefilesettings popups sliders faqs push_notification_settings chatbotsettings faq_chatbot_configs
  faq_chatbot_nodes faqnodes media galleries gallerycategories mediasettings teams testimonials testimonialitems
  blogs blogcategories events forms formcounters permissions rolepermissions adminroles donation_receipt_settings
  alumni_settings receipt_counters notices`.split(/\s+/),
);

const FIRST = ["Asha", "Ravi", "Fatima", "Imran", "Neha", "Joseph", "Sana", "Vikram", "Zoya", "Arjun"];
const LAST = ["Khan", "Kumar", "Shaikh", "D'Souza", "Patil", "Ansari"];
const person = (i) => ({
  name: `${FIRST[i % 10]} ${LAST[i % 6]}`,
  email: `test${i}@example.com`,
  phone: `98765${43000 + i}`,
});
const daysAgo = (days) => new Date(Date.now() - days * 864e5);
const APPLICATION = ["new", "reviewed", "shortlisted", "rejected", "archived"];

(async () => {
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  await db.dropDatabase();

  for (const file of fs.readdirSync(backup)) {
    const name = file.replace(/^\d+_/, "").replace(".ejsonl.gz", "");
    if (!CONTENT.has(name)) continue;
    const records = zlib
      .gunzipSync(fs.readFileSync(path.join(backup, file)))
      .toString()
      .split("\n")
      .filter(Boolean)
      .map((line) => EJSON.parse(line, { relaxed: false }))
      .filter((record) => !record.__manifest);
    if (records.length) await db.collection(name).insertMany(records);
  }

  // More than one page of everything: with 20 records every list looks right.
  async function add(model, count, make) {
    const loaded = fromSite(`./models/${model}.js`);
    const Model = loaded.default || loaded;
    for (let i = 0; i < count; i += 1) {
      const fields = make(i, person(i));
      const at = fields.createdAt || daysAgo(i * 1.3);
      const record = await new Model(fields).save();
      await Model.collection.updateOne({ _id: record._id }, { $set: { createdAt: at, updatedAt: at } });
    }
  }

  const password = await bcrypt.hash("Test-Admin-2026!", 10);
  await db.collection("users").insertMany(
    [["Super Admin", "super_admin"], ["Admin", "admin"], ["Editor", "editor"], ["Author", "author"]].map(([role, roleKey]) => ({
      name: `Test ${role}`, email: `${roleKey}@example.com`, password, role, roleKey,
      status: "active", permissionVersion: 1, sessionVersion: 1, createdAt: new Date(), updatedAt: new Date(),
    })),
  );

  await add("ContactSubmission", 260, (i, p) => {
    const source = i % 7 === 0 ? "footer-feedback" : "contact";
    const message = "Hello, I'd like to know more about your work. ".repeat(1 + (i % 5));
    return { payload: { ...p, subject: i % 3 ? "Scholarship" : "Volunteer", message, source }, ...(i % 7 ? {} : { source }) };
  });
  await add("CareerSubmission", 120, (i, { name, ...p }) => ({
    fullName: name, ...p, position: i % 2 ? "Programme Coordinator" : "Medical Officer", message: "Please find my CV.", status: APPLICATION[i % 5],
  }));
  await add("InternshipSubmission", 110, (i, { name, ...p }) => ({ fullName: name, ...p, role: "Content Writing", status: APPLICATION[i % 5] }));
  await add("Subscriber", 180, (i, p) => ({ email: p.email, status: i % 6 ? "active" : "unsubscribed" }));
  await add("DonateNowSubmission", 230, (i, p) => {
    const status = ["success", "success", "pending", "failed", "cancelled"][i % 5];
    const quantity = 1 + (i % 3);
    const amount = 9000 * quantity;
    const category = i % 2 ? "Zakat" : "Non-Zakat";
    const createdAt = daysAgo(i * 1.1);
    return {
      orderId: `DON_TEST_${1000 + i}`, amount, currency: "INR", purpose: "Sewing Machine Sponsorship",
      schemes: [{ schemeId: "sewing-machine-sponsorship", schemeName: "Sewing Machine Sponsorship", category, amount: 9000, quantity, subtotal: amount }],
      donationCategory: category, zakat: i % 2 ? "Yes" : "No", interestMoney: "No",
      donor: { name: p.name, email: p.email, mobile: p.phone, pan: "ABCDE1234F", address: "12 Hill Road", city: "Mumbai", state: "Maharashtra", country: "India", pincode: "400050" },
      status, createdAt,
      ...(status === "success" ? { completedAt: createdAt, receiptNumber: `2026${String(100 + i).padStart(5, "0")}`, receiptIssuedAt: createdAt } : {}),
    };
  });
  const event = await db.collection("events").findOne({ status: "published" });
  await add("EventRegistration", 210, (i, p) => ({
    eventId: event?._id, eventSlug: event?.slug, eventTitle: event?.title || "Camp", attendance: ["yes", "maybe", "no"][i % 3], payload: p, status: "new",
  }));
  await add("VolunteersFeedbackSubmission", 60, (i, p) => ({ payload: { ...p, message: "I enjoyed the camp and would gladly help again." } }));
  const blog = await db.collection("blogs").findOne({});
  if (blog) {
    await add("BlogComment", 60, (i, { name, email }) => ({ blogId: blog._id, name, email, comment: "Good to read.", status: ["pending", "approved", "rejected"][i % 3] }));
  }
  await add("AlumniProfile", 60, (i, { name, email }) => ({
    email, slug: `alum-${i}`, fullName: name, batchYear: 1970 + (i % 50), country: "India", status: ["approved", "pending"][i % 2],
    showInDirectory: true, consent: true, consentAt: new Date(),
  }));

  const counts = {};
  for (const { name } of await db.listCollections().toArray()) counts[name] = await db.collection(name).countDocuments();
  console.log(JSON.stringify(counts));
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
