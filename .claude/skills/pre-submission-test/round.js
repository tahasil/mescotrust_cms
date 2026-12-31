#!/usr/bin/env node
/**
 * One round of the pre-submission check: what has to be looked at, what was, what was found, and
 * whether the site can be sent.
 *
 *   round.js start  <round folder> <site address> --build <commit>
 *   round.js status <round folder>                  writes coverage.md and says what's still missing
 *   round.js tick   <round folder> <job> "<how it was tested>"
 *   round.js tick   <round folder> <page> <phone|computer|keyboard|google|returning|person> "<how>"
 *   round.js leave  <round folder> <job> "<why it can't be tested>"      goes in the message to MESCO
 *   round.js fault  <round folder> <high|medium|low> <code|content|decision> "<what>" --where "<page>" [--known]
 *   round.js fixed  <round folder> <fault number> --also "<where else it was looked for>" --rule "<check or test that catches it now>"
 *   round.js close  <round folder>
 *
 * The checks and testers write coverage.json files in the round's folder; `status` adds them up, so a
 * page counts only when something really opened it. --known: already raised in an earlier round.
 * Closed rounds are kept in .claude/context/pre-submission-rounds.json.
 */
const fs = require("fs");
const path = require("path");
const { adminScreens, matching, pathOf, publicPages } = require("./pages.js");

const PROJECT = path.resolve(__dirname, "../../..");
const HISTORY = process.env.ROUNDS_FILE || path.join(PROJECT, ".claude/context/pre-submission-rounds.json");
const CLEAN_ROUNDS_NEEDED = 2;

const SITUATIONS = {
  phone: "Phone",
  computer: "Computer",
  keyboard: "Keyboard only",
  google: "As Google sees it",
  returning: "Returning donor",
  person: "Opened by a tester",
};
const RETURNING_DONOR_PAGES = ["/donate-now", "/my-donations"];
const JOBS = {
  requirements: "Every row of the requirements table looked at again on the live site",
  "admin-rights": "Signed in as Editor and as Author, and tried addresses they have no menu item for",
  "admin-saves": "Every section added to a draft and saved, and every existing page saved unchanged",
  "returning-donor-code": "Existing donor on Donate and My Donations after the emailed code: details, past donations, receipt",
  "server-log": "The server's own error log since the last round, every repeated line explained",
  packages: "npm audit and the Next.js security notes read, nothing serious open",
  doors: "What a stranger can open without signing in (doors.js): files, admin screens and APIs, what the public APIs send",
  payment: "Payment page: paid, refused, cancelled and closed halfway",
  receipts: "Receipt email and PDF after a payment, and sent again from the admin",
  emails: "The email after each form, to the visitor and to the office",
  uploads: "CVs on Careers and Internships, alumni photo, admin media",
  "alumni-signed-in": "Alumni sign-in with the emailed code, profile, post and reply",
  "event-reply": "Event reply, the link that changes it, and the calendar file",
  "form-page": "A form made in Form Builder, on its own page (/forms/<id>, not in the sitemap): stranger-check.js --pages, then sent and read in the admin",
  iphone: "A real iPhone with the browser's data cleared: Donate up to the payment page, Contact, Careers, menu",
  android: "A real Android phone, the same",
};
// Nothing is sent before a person has done these.
const NEEDS_A_PERSON = ["payment", "iphone", "android"];

const [command, folder, ...rest] = process.argv.slice(2);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
const flags = {};
const words = [];
for (let i = 0; i < rest.length; i += 1) {
  if (!rest[i].startsWith("--")) words.push(rest[i]);
  else if (rest[i] === "--known") flags.known = true;
  else flags[rest[i].slice(2)] = rest[(i += 1)];
}
if (!command || !folder) fail("Usage: round.js start|status|tick|leave|fault|fixed|close|seen|unseen <round folder> ... (see the top of round.js)");
const FILE = path.join(folder, "round.json");
const load = () => (fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : fail(`No round in ${folder}. Start one with: round.js start ${folder} <site> --build <commit>`));
const save = (round) => fs.writeFileSync(FILE, JSON.stringify(round, null, 1));
const history = () => (fs.existsSync(HISTORY) ? JSON.parse(fs.readFileSync(HISTORY, "utf8")) : []);

/** The listed page or screen an address belongs to. */
const entryFor = (round, address) => matching([...round.pages, ...round.screens], address);

const applies = (round, page, situation) => {
  if (situation === "returning") return RETURNING_DONOR_PAGES.includes(page);
  if (situation === "google") return round.pages.includes(page);
  return true;
};

/** { page: { situation: "who or what did it" } }, from every coverage.json and the ticks made by hand. */
function coverage(round) {
  const done = {};
  const mark = ({ page, situation, by }) => {
    const entry = entryFor(round, page);
    if (entry) (done[entry] ||= {})[situation] ||= by;
  };
  for (const file of fs.readdirSync(folder, { recursive: true })) {
    if (path.basename(file) === "coverage.json") JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")).forEach(mark);
  }
  round.ticks.filter((t) => t.situation).forEach(mark);
  return done;
}

function gapsIn(round) {
  const done = coverage(round);
  const pages = [];
  for (const page of [...round.pages, ...round.screens]) {
    const missing = Object.keys(SITUATIONS).filter((s) => applies(round, page, s) && !done[page]?.[s]);
    if (missing.length) pages.push({ page, missing });
  }
  const jobs = Object.keys(JOBS).filter((job) => !round.ticks.some((t) => t.job === job) && !round.left[job]);
  return { done, pages, jobs };
}

function writeCoverage(round, { done }) {
  const cell = (page, s) => (!applies(round, page, s) ? "n/a" : done[page]?.[s] || "**no**");
  const table = (title, list, columns) => [
    `## ${title}`, "",
    `| | ${columns.map((s) => SITUATIONS[s]).join(" | ")} |`,
    `|---|${columns.map(() => "---").join("|")}|`,
    ...list.map((page) => `| ${page} | ${columns.map((s) => cell(page, s)).join(" | ")} |`), "",
  ];
  const lines = [
    `# What was looked at: ${round.site}`, "",
    `Build ${round.build}, started ${round.started}. "no" means nobody has looked yet.`, "",
    ...table("Public pages", round.pages, Object.keys(SITUATIONS)),
    ...table("Admin screens", round.screens, ["phone", "computer", "keyboard", "person"]),
    "## Jobs", "", "| Job | |", "|---|---|",
    ...Object.entries(JOBS).map(([job, text]) => {
      const tick = round.ticks.find((t) => t.job === job);
      return `| ${job}: ${text} | ${tick ? tick.by : round.left[job] ? `Not tested: ${round.left[job]}` : "**no**"} |`;
    }), "",
    "## Faults", "", "| No. | Severity | Kind | What | Where | New | Also looked at | Caught from now on by |", "|---|---|---|---|---|---|---|---|",
    ...round.faults.map((f) => `| ${f.no} | ${f.severity} | ${f.kind} | ${f.what} | ${f.where || ""} | ${f.known ? "no" : "yes"} | ${f.also || (f.kind === "code" ? "**no**" : "")} | ${f.rule || (f.kind === "code" ? "**no**" : "")} |`),
  ];
  fs.writeFileSync(path.join(folder, "coverage.md"), `${lines.join("\n")}\n`);
}

const commands = {
  async start() {
    const [site] = words;
    if (!/^https?:\/\//.test(site || "") || !flags.build) fail("Usage: round.js start <round folder> <site address> --build <commit>");
    if (fs.existsSync(FILE)) fail(`There's already a round in ${folder}.`);
    fs.mkdirSync(folder, { recursive: true });
    const base = site.replace(/\/$/, "");
    const pages = [...new Set((await publicPages(base)).map(pathOf))];
    save({ site: base, build: flags.build, started: new Date().toString().slice(0, 21), pages, screens: adminScreens(), ticks: [], left: {}, faults: [] });
    console.log(`Round started: ${pages.length} public pages, ${adminScreens().length} admin screens, ${Object.keys(JOBS).length} jobs.`);
  },

  status() {
    const round = load();
    const gaps = gapsIn(round);
    writeCoverage(round, gaps);
    const per = {};
    for (const { page, missing } of gaps.pages) for (const s of missing) (per[`${round.screens.includes(page) ? "admin" : "public"}, ${SITUATIONS[s].toLowerCase()}`] ||= []).push(page);
    for (const [what, pages] of Object.entries(per)) console.log(`Not looked at (${what}): ${pages.length}: ${pages.slice(0, 6).join(", ")}${pages.length > 6 ? " ..." : ""}`);
    for (const job of gaps.jobs) console.log(`Not done: ${job}: ${JOBS[job]}`);
    if (!gaps.pages.length && !gaps.jobs.length) console.log("Everything on the list has been looked at.");
    const bad = round.faults.filter((f) => f.kind === "code" && f.severity !== "low" && !f.known);
    console.log(`Faults: ${round.faults.length}, ${bad.length} of them new high or medium faults in the code. ${path.join(folder, "coverage.md")}`);
  },

  tick() {
    const round = load();
    if (words[0]?.startsWith("/")) {
      const [page, situation, by] = words;
      if (!SITUATIONS[situation] || !by) fail(`Usage: round.js tick <round folder> <page> <${Object.keys(SITUATIONS).join("|")}> "<how>"`);
      if (!entryFor(round, page)) fail(`${page} isn't on this round's list.`);
      round.ticks.push({ page, situation, by });
    } else {
      const [job, by] = words;
      if (!JOBS[job] || !by) fail(`Usage: round.js tick <round folder> <${Object.keys(JOBS).join("|")}> "<how it was tested>"`);
      delete round.left[job];
      round.ticks.push({ job, by });
    }
    save(round);
  },

  leave() {
    const round = load();
    const [job, why] = words;
    if (!JOBS[job] || !why) fail(`Usage: round.js leave <round folder> <${Object.keys(JOBS).join("|")}> "<why it can't be tested>"`);
    round.left[job] = why;
    save(round);
  },

  fault() {
    const round = load();
    const [severity, kind, what] = words;
    if (!["high", "medium", "low"].includes(severity) || !["code", "content", "decision"].includes(kind) || !what) fail('Usage: round.js fault <round folder> <high|medium|low> <code|content|decision> "<what>" --where "<page>" [--known]');
    const no = round.faults.length + 1;
    round.faults.push({ no, severity, kind, what, where: flags.where, known: Boolean(flags.known), also: flags.also, rule: flags.rule });
    save(round);
    console.log(`Fault ${no} noted.`);
  },

  fixed() {
    const round = load();
    const fault = round.faults.find((f) => f.no === Number(words[0]));
    if (!fault || !flags.also || !flags.rule) fail('Usage: round.js fixed <round folder> <fault number> --also "<where else it was looked for>" --rule "<check or test that catches it now>"');
    Object.assign(fault, { fixed: true, also: flags.also, rule: flags.rule });
    save(round);
  },

  close() {
    const round = load();
    const gaps = gapsIn(round);
    writeCoverage(round, gaps);
    if (gaps.pages.length || gaps.jobs.length) fail(`This round isn't full: ${gaps.pages.length} pages or screens and ${gaps.jobs.length} jobs not looked at. See: round.js status ${folder}`);
    const isNewCodeFault = (f) => f.kind === "code" && f.severity !== "low" && !f.known;
    const newOnes = round.faults.filter(isNewCodeFault);
    const rounds = history().filter((r) => r.folder !== path.resolve(folder));
    rounds.push({ folder: path.resolve(folder), site: round.site, build: round.build, closed: new Date().toString().slice(0, 21), newHighOrMediumInCode: newOnes.length, clean: !newOnes.length });
    fs.writeFileSync(HISTORY, JSON.stringify(rounds, null, 1));

    let streak = 0;
    while (streak < rounds.length && rounds[rounds.length - 1 - streak].clean) streak += 1;
    const reasons = [];
    for (const f of round.faults.filter((x) => x.kind === "code" && x.severity !== "low")) reasons.push(`${f.fixed ? "fixed, to be seen on the next build" : `open, ${f.severity}`}: ${f.what}`);
    if (streak < CLEAN_ROUNDS_NEEDED) reasons.push(`${streak} clean round${streak === 1 ? "" : "s"} in a row, ${CLEAN_ROUNDS_NEEDED} needed`);
    for (const job of NEEDS_A_PERSON) if (round.left[job]) reasons.push(`a person still has to do: ${JOBS[job]}`);
    console.log(newOnes.length ? `Not a clean round: ${newOnes.length} new high or medium faults in the code.` : `A clean round, ${streak} in a row.`);
    console.log(reasons.length ? `NOT READY\n- ${reasons.join("\n- ")}` : "READY TO SEND");
    const tell = [...round.faults.filter((f) => f.kind !== "code" || !f.fixed).map((f) => `${f.kind}: ${f.what}`), ...Object.entries(round.left).map(([job, why]) => `not tested: ${JOBS[job]} (${why})`)];
    if (tell.length) console.log(`Tell MESCO:\n- ${tell.join("\n- ")}`);
  },

  /** seen <round folder> <role> <the tester's log>: the pages its browser really had open. */
  seen() {
    const round = load();
    const [role, log] = words;
    const origin = flags.site ? new URL(flags.site).origin : round.site;
    const opened = new Set();
    for (const [, address] of fs.readFileSync(log, "utf8").matchAll(/Page URL: (https?:\/\/[^\s"\\]+)/g)) {
      if (address.startsWith(origin)) opened.add(entryFor(round, address.slice(origin.length) || "/"));
    }
    opened.delete(undefined);
    const out = path.join(folder, "testers", role);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, "coverage.json"), JSON.stringify([...opened].map((page) => ({ page, situation: "person", by: role })), null, 1));
    console.log(`${role} opened ${opened.size} of the listed pages.`);
    if (!opened.size) fail("None at all: the log's format may have changed, look at it before going on.");
  },

  /** unseen <round folder>: public pages no tester has opened yet. */
  unseen() {
    const round = load();
    const done = coverage(round);
    console.log(round.pages.filter((page) => !done[page]?.person).join("\n"));
  },
};

if (!commands[command]) fail(`No such command: ${command}`);
Promise.resolve(commands[command]()).catch((error) => fail(error.message));
