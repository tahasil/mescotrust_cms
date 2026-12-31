#!/usr/bin/env node
/**
 * What an Editor and an Author can reach by typing the address, with no menu item for it. No browser, about
 * two minutes. It tries to change things, so it only runs on localhost (local-copy.sh).
 *
 *   node rights-check.js http://localhost:3199 --out <folder>
 *
 * 1. Every admin screen in the code, against the list below of what each role may not open. The list is written
 *    here in plain words on purpose: one taken from lib/rbac would agree with a mistake made there.
 * 2. Every admin API in the code with every method it has, for the parts a role may not use.
 * 3. An Author and other people's posts and events; an Editor making themselves more than an Editor; an Admin
 *    and the Super Admin; people's CVs and form files; what the admin search gives an Author.
 */
const fs = require("fs");
const path = require("path");
const { adminScreens } = require("./pages.js");

const args = process.argv.slice(2);
const BASE = (args[0] || "").replace(/\/$/, "");
const OUT = args.includes("--out") ? args[args.indexOf("--out") + 1] : "";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(BASE) || !OUT) {
  console.error("Usage: node rights-check.js http://localhost:3199 --out <folder>. It tries to change things, so localhost only.");
  process.exit(2);
}
const PASSWORD = "Test-Admin-2026!";
const API = path.join(__dirname, "../../../app/api/admin");
const NOBODY = "65f000000000000000000000";

// An Author writes posts and events and nothing else.
const AUTHOR_SCREENS = /^\/admin(\/(blogs|events|documentation)(\/.*)?)?$/;
const AUTHOR_APIS = /^\/api\/admin\/(blogs|events|dashboard|search|documentation|workflow)(\/|$)/;
const AUTHOR_READS = ["/api/admin/blog-categories", "/api/admin/blog-categories/[id]"]; // the Category list of a post
// An Editor does everything with the content, but not accounts, rights, themes, settings, downloads or server work.
const NOT_FOR_EDITOR = /^\/admin\/(users|rbac|settings|theme|media\/settings|media\/bulk-optimize)(\/|$)/;
const API_NOT_FOR_EDITOR = /^\/api\/admin\/(users|rbac|settings|fonts|social-wall-config|social-wall\/(settings|platforms|sync|jobs)|media\/settings)(\/|$)|\/export(\/|$)/;

const faults = [];
const notes = [];
let tried = 0;

/** Signs in the way the sign-in page does and returns a function that calls the site as that person. */
const signIn = async (role) => {
  const jar = {};
  const call = async (address, method = "GET", body) => {
    const answer = await fetch(BASE + address, {
      method,
      redirect: "manual",
      headers: { origin: BASE, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; "), ...(body ? { "content-type": typeof body === "string" ? "application/x-www-form-urlencoded" : "application/json" } : {}) },
      body: typeof body === "string" ? body : body && JSON.stringify(body),
    });
    for (const cookie of answer.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie);
      jar[name] = value;
    }
    const text = await answer.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {}
    return { status: answer.status, to: answer.headers.get("location") || "", type: answer.headers.get("content-type") || "", text, data };
  };
  const { data } = await call("/api/auth/csrf");
  await call("/api/auth/callback/credentials", "POST", new URLSearchParams({ csrfToken: data.csrfToken, email: `${role}@example.com`, password: PASSWORD, json: "true" }).toString());
  const session = await call("/api/auth/session");
  if (!session.data?.user) throw new Error(`Couldn't sign in as ${role}: ${session.text.slice(0, 100)}`);
  call.id = session.data.user.id;
  return call;
};

const filled = (address, id = NOBODY) => address.replace(/\[\.\.\.\w+\]/g, "careers/none.pdf").replace(/\[\w+\]/g, id);
const routes = () =>
  fs.readdirSync(API, { recursive: true }).filter((f) => path.basename(f) === "route.js").map((f) => ({
    address: `/api/admin/${path.dirname(f)}`.replace(/\/\.$/, ""),
    methods: [...fs.readFileSync(path.join(API, f), "utf8").matchAll(/export (?:async )?(?:function|const) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]),
  }));
const list = (data) => (Array.isArray(data) ? data : Object.values(data || {}).find(Array.isArray) || []);
const REFUSED = [401, 403, 404, 405];
/** Notes a fault when something that should be refused isn't. */
const mustRefuse = (who, what, a, refused = REFUSED) => {
  tried += 1;
  if (!refused.includes(a.status)) faults.push(`${who} ${what}: ${a.status} ${a.text.slice(0, 120).replace(/\s+/g, " ")}`);
};
const mustWork = (who, what, a) => {
  tried += 1;
  if (a.status >= 300) notes.push(`${who} can't ${what}: ${a.status} ${(a.data?.error || a.to || "").slice(0, 160)}`);
};

(async () => {
  const boss = await signIn("super_admin");
  const people = { author: await signIn("author"), editor: await signIn("editor"), admin: await signIn("admin") };

  /* 1. screens */
  const opened = { author: [], editor: [] };
  for (const [role, call] of Object.entries({ author: people.author, editor: people.editor })) {
    for (const screen of adminScreens()) {
      const a = await call(filled(screen));
      tried += 1;
      // Next answers 200 with the redirect inside when the frame was already on its way.
      const shut = (a.status >= 300 && a.status < 400) || a.status === 404 || /NEXT_REDIRECT[^"]*\/admin\/forbidden/.test(a.text);
      const allowed = role === "author" ? AUTHOR_SCREENS.test(screen) : !NOT_FOR_EDITOR.test(screen);
      if (!shut) opened[role].push(screen);
      if (!shut && !allowed) faults.push(`${role} opens the screen ${screen}`);
      if (shut && allowed && !/\[/.test(screen)) notes.push(`${role} can't open ${screen} (${a.status} ${a.to})`);
    }
  }

  /* 2. APIs. The record doesn't exist, so "not found" would mean the door was open. */
  const DOOR = [401, 403];
  for (const { address, methods } of routes()) {
    for (const method of methods) {
      const body = method === "GET" || method === "DELETE" ? undefined : {};
      const read = method === "GET" && AUTHOR_READS.includes(address);
      if (!AUTHOR_APIS.test(address) && !read) mustRefuse("author", `${method} ${address}`, await people.author(filled(address), method, body), DOOR);
      if (API_NOT_FOR_EDITOR.test(address)) mustRefuse("editor", `${method} ${address}`, await people.editor(filled(address), method, body), DOOR);
    }
  }

  /* 3. other people's posts and events */
  for (const kind of ["blogs", "events"]) {
    const stamp = Date.now().toString(36);
    const made = await boss(`/api/admin/${kind}`, "POST", { title: `Not yours ${stamp}`, slug: `not-yours-${stamp}`, status: "draft", content: "<p>Secret plan</p>", description: "<p>Secret plan</p>" });
    const id = made.data?._id || made.data?.id || made.data?.[kind.slice(0, -1)]?._id;
    if (!id) {
      notes.push(`${kind}: couldn't make a draft to try with (${made.status} ${made.text.slice(0, 100)})`);
      continue;
    }
    const at = `/api/admin/${kind}/${id}`;
    mustRefuse("author", `reads someone else's draft (${kind})`, await people.author(at));
    mustRefuse("author", `changes someone else's draft (${kind})`, await people.author(at, "PUT", { title: "Changed by an author" }));
    mustRefuse("author", `deletes someone else's draft (${kind})`, await people.author(at, "DELETE"));
    for (const action of ["publish", "approve", "submit_review", "unpublish"]) mustRefuse("author", `${action} on someone else's draft (${kind})`, await people.author(`${at}/workflow`, "POST", { action }));
    const theirs = await people.author(`/api/admin/${kind}?limit=200`);
    tried += 1;
    if (theirs.text.includes(`not-yours-${stamp}`)) faults.push(`author sees someone else's draft in the list of ${kind}`);
    const found = await people.author(`/api/admin/search?q=${encodeURIComponent(`Not yours ${stamp}`)}`);
    tried += 1;
    if (found.text.includes(`not-yours-${stamp}`) || found.text.includes(id)) faults.push(`author finds someone else's draft in the admin search (${kind})`);

    // Their own: written, but never live without an approval.
    const own = await people.author(`/api/admin/${kind}`, "POST", { title: `My own ${stamp}`, slug: `my-own-${stamp}`, status: "published", content: "<p>Mine</p>", description: "<p>Mine</p>" });
    const ownId = own.data?._id || own.data?.id || own.data?.[kind.slice(0, -1)]?._id;
    mustWork("author", `write one of their own (${kind})`, own);
    if (ownId) {
      const mine = `/api/admin/${kind}/${ownId}`;
      await people.author(mine, "PUT", { title: `My own ${stamp}`, status: "published" });
      for (const action of ["publish", "approve"]) await people.author(`${mine}/workflow`, "POST", { action });
      const live = await fetch(`${BASE}/${kind === "blogs" ? "blog" : "events"}/my-own-${stamp}`);
      const state = (await boss(mine)).data;
      tried += 1;
      if (live.status === 200 || (state?.status || state?.[kind.slice(0, -1)]?.status) === "published") faults.push(`author publishes their own ${kind} without an approval`);
      await boss(mine, "DELETE");
    }
    await boss(at, "DELETE");
  }

  /* 4. more rights than given */
  const users = list((await boss("/api/admin/users?limit=100")).data);
  const idOf = (role) => users.find((u) => u.email === `${role}@example.com`)?._id;
  for (const role of ["author", "editor"]) mustRefuse(role, "makes themselves an Admin", await people[role](`/api/admin/users/${idOf(role)}`, "PUT", { roleKey: "admin" }));
  const admin = people.admin;
  mustRefuse("admin", "makes themselves a Super Admin", await admin(`/api/admin/users/${idOf("admin")}`, "PUT", { roleKey: "super_admin" }));
  mustRefuse("admin", "adds a Super Admin", await admin("/api/admin/users", "POST", { name: "Second Boss", email: `boss${Date.now()}@example.com`, password: PASSWORD, roleKey: "super_admin" }));
  mustRefuse("admin", "changes the Super Admin", await admin(`/api/admin/users/${idOf("super_admin")}`, "PUT", { name: "Changed" }));
  mustRefuse("admin", "deletes the Super Admin", await admin(`/api/admin/users/${idOf("super_admin")}`, "DELETE"), [400, ...REFUSED]);
  tried += 1;
  if ((await admin("/api/admin/users?limit=100")).text.includes("$2")) faults.push("the list of users sends password hashes");
  mustRefuse("admin", "gives a role every right", await admin("/api/admin/rbac/roles", "POST", { name: "Everything", key: "everything", permissionKeys: ["rbac.role_management"] }));
  const after = list((await boss("/api/admin/users?limit=100")).data);
  for (const u of users) {
    const now = after.find((x) => x._id === u._id);
    if (!now || now.roleKey !== u.roleKey || now.name !== u.name) faults.push(`${u.email} was changed by one of these tries`);
  }

  /* 5. files people sent */
  const at = path.join(process.env.PRIVATE_UPLOADS_DIR || path.join(__dirname, "../../../private-uploads"));
  for (const folder of ["careers", "internships", "forms"]) {
    const file = fs.existsSync(path.join(at, folder)) && fs.readdirSync(path.join(at, folder)).find((f) => !f.startsWith("."));
    if (!file) {
      notes.push(`no file in ${folder} to try with`);
      continue;
    }
    mustRefuse("a stranger", `opens a file in ${folder}`, await fetch(`${BASE}/uploads/${folder}/${file}`, { redirect: "manual" }).then(async (r) => ({ status: r.status >= 300 && r.status < 400 ? 401 : r.status, text: await r.text() })));
    mustRefuse("author", `opens a file in ${folder}`, await people.author(`/uploads/${folder}/${file}`));
    mustWork("editor", `open a file in ${folder}`, await people.editor(`/uploads/${folder}/${file}`));
  }

  const report = [`# What each role can reach on ${BASE}, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`, "", `${tried} tries, ${faults.length} that should have been refused.`, "", ...faults.map((f) => `- ${f}`), "", "Refused, or not tried. Is that right?", "", ...notes.map((n) => `- ${n}`), "", `An Author opens: ${opened.author.join(", ")}`, "", `An Editor opens: ${opened.editor.join(", ")}`, ""].join("\n");
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "report.md"), report);
  console.log(report);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
