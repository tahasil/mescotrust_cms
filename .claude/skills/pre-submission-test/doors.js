#!/usr/bin/env node
/**
 * What a stranger can open without signing in. Only reads (GET), no browser, about two minutes:
 *
 *   node doors.js <site address> --out <folder>
 *
 * 1. Files and helpers that must stay shut: .git, .env, old CVs, the picture resizer that fetches any address.
 * 2. Every admin screen and every admin API in the code, as it is and with the header that once skipped the
 *    middleware (CVE-2025-29927). An answer of 200 is a fault.
 * 3. What the public APIs send: field names nobody outside should see, and email addresses to look over.
 *
 * On 30 December three faults were of this kind (CVs open to anyone, the skipped middleware, every setting in
 * every page) and nothing looked for them.
 */
const fs = require("fs");
const path = require("path");
const { adminScreens } = require("./pages.js");

const [site, ...rest] = process.argv.slice(2);
if (!site) throw new Error("Usage: node doors.js <site address> --out <folder>");
const BASE = site.replace(/\/$/, "");
const OUT = rest[rest.indexOf("--out") + 1];
const API = path.join(__dirname, "../../../app/api");

const SHUT = [
  "/.git/config", "/.git/HEAD", "/.env", "/.env.example", "/.env.local", "/package.json", "/next.config.js", "/server.js", "/.next/BUILD_ID",
  "/private-uploads/", "/uploads/", "/backup.sql", "/api/cron/social-wall",
  `/_next/image?url=${encodeURIComponent("https://placehold.co/64.png")}&w=64&q=75`,
];
const SKIP_HEADER = { "x-middleware-subrequest": Array(5).fill("middleware").join(":") };
const PRIVATE_KEY = /"(password\w*|\w*secret\w*|\w*api_?key|access_?token|refresh_?token|working_?key|pan(Number)?|createdBy\w*|updatedBy\w*|submittedBy\w*|approvedBy\w*|review(er|ed|Note)\w*|moderat(ionNote|edBy|orNote)\w*|rejection\w*|pendingRevision|ipAddress|userAgent)"\s*:\s*(?!null|""|\{\}|\[\])/gi;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g;

const routes = (folder) =>
  fs.readdirSync(path.join(API, folder), { recursive: true }).filter((f) => path.basename(f) === "route.js").map((f) => {
    const address = `/api/${folder}/${path.dirname(f)}`.replace(/\/\.$/, "");
    return { address, code: fs.readFileSync(path.join(API, folder, f), "utf8") };
  });
const filled = (address) => address.replace(/\[\.\.\.\w+\]/g, "careers/none.pdf").replace(/\[\w+\]/g, "65f000000000000000000000");

const open = async (address, headers = {}) => {
  const answer = await fetch(BASE + address, { redirect: "manual", headers });
  return { status: answer.status, to: answer.headers.get("location") || "", type: answer.headers.get("content-type") || "", text: await answer.text() };
};

(async () => {
  const faults = [];
  const look = [];
  let tried = 0;
  for (const address of SHUT) {
    const a = await open(address);
    tried += 1;
    if (a.status === 200) faults.push(`${address} opens (${a.type}): ${a.text.slice(0, 60).replace(/\s+/g, " ")}`);
  }

  const admin = [...adminScreens().map(filled), ...routes("admin").map((r) => filled(r.address))];
  for (const address of admin) {
    for (const headers of [{}, SKIP_HEADER]) {
      const a = await open(address, headers);
      tried += 1;
      // A screen that got past the door still sends its empty frame. An API that did answers with its data.
      const shut = [401, 403, 404, 405].includes(a.status) || (a.status >= 300 && a.status < 400 && a.to.includes("/admin/login"));
      if (!shut) faults.push(`${address}${headers === SKIP_HEADER ? " with the header that skips the middleware" : ""} answers ${a.status} ${a.to}`);
    }
  }

  // Someone else's file, shown under the site's own address.
  for (const { address } of routes("public").map((r) => ({ address: filled(r.address) }))) {
    for (const file of ["https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf", "https://placehold.co/64.png"]) {
      const given = encodeURIComponent(file);
      const a = await open(`${address}?src=${given}&url=${given}&file=${given}`);
      tried += 1;
      if (a.status === 200 && /pdf|image|octet/.test(a.type)) faults.push(`${address} fetches a file from any website and shows it here (${file})`);
    }
  }

  const open_to_all = [...routes("public"), ...routes("theme"), ...routes("events")].filter((r) => /export (async )?function GET|export const GET/.test(r.code) && !r.address.includes("["));
  for (const { address } of open_to_all) {
    const a = await open(address);
    tried += 1;
    if (a.status !== 200 || !a.type.includes("json")) continue;
    const keys = [...new Set([...a.text.matchAll(PRIVATE_KEY)].map((m) => m[1]))];
    if (keys.length) faults.push(`${address} sends ${keys.join(", ")}`);
    const emails = [...new Set(a.text.match(EMAIL) || [])];
    if (emails.length) look.push(`${address} sends these addresses: ${emails.slice(0, 8).join(", ")}`);
  }

  const report = [`# What a stranger can open on ${BASE}`, "", `${tried} addresses tried, ${faults.length} open that shouldn't be.`, "", ...faults.map((f) => `- ${f}`), "", look.length ? "Look over by eye:" : "", ...look.map((l) => `- ${l}`), ""].join("\n");
  if (OUT && rest.includes("--out")) {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, "report.md"), report);
  }
  console.log(report);
})();
