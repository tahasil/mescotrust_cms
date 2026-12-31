/** Offline tests for the round list and the shared rules: node --test .claude/skills/pre-submission-test/checks.test.js */
const assert = require("assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const { test, before, after } = require("node:test");
const { JSDOM } = require("jsdom");
const { lookAtFocus, lookOf, movesOn, withoutRing, blankPictures, faintText, onlyInTheBrowser, sameIcons, searchNoise, textSlips } = require("./in-page.js");

const home = fs.mkdtempSync(path.join(os.tmpdir(), "round-test-"));
let server, site;
const PAGES = ["/", "/donate-now", "/faq", "/blog/one", "/blog/two", "/blog/three"];

before(async () => {
  server = http.createServer((_, answer) => answer.end(PAGES.map((p) => `<loc>${site}${p}</loc>`).join("")));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  site = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(home, { recursive: true, force: true });
});

const run = (history, ...args) =>
  new Promise((done) => {
    execFile(process.execPath, [path.join(__dirname, "round.js"), ...args], { env: { ...process.env, ROUNDS_FILE: path.join(home, history) } }, (error, out, err) => done({ code: error ? error.code : 0, out: out + err }));
  });
const read = (folder) => JSON.parse(fs.readFileSync(path.join(folder, "round.json"), "utf8"));

/** A round where everything was looked at. */
async function fullRound(history, name, { left = [] } = {}) {
  const folder = path.join(home, name);
  assert.strictEqual((await run(history, "start", folder, site, "--build", "abc")).code, 0);
  const { pages, screens } = read(folder);
  const everything = [...pages, ...screens].flatMap((page) => ["phone", "computer", "keyboard", "google", "returning", "person"].map((situation) => ({ page, situation, by: "test" })));
  fs.mkdirSync(path.join(folder, "live"));
  fs.writeFileSync(path.join(folder, "live/coverage.json"), JSON.stringify(everything));
  const { out } = await run(history, "status", folder);
  for (const [, job] of out.matchAll(/Not done: ([\w-]+):/g)) {
    assert.strictEqual((await run(history, left.includes(job) ? "leave" : "tick", folder, job, "test")).code, 0);
  }
  return folder;
}

test("1. The list has every page, two of each long list, and every admin screen in the code", async () => {
  const folder = path.join(home, "list");
  await run("a", "start", folder, site, "--build", "abc");
  const { pages, screens } = read(folder);
  assert.deepStrictEqual(pages, ["/", "/donate-now", "/my-donations", "/alumni/account", "/search", "/faq", "/blog/one", "/blog/two"]);
  for (const screen of ["/admin", "/admin/blogs/[id]", "/admin/blogs/new", "/admin/settings/donation-receipt"]) assert.ok(screens.includes(screen), screen);
});

test("2. A page counts only when something looked at it, and a round with gaps can't be closed", async () => {
  const folder = path.join(home, "gaps");
  await run("b", "start", folder, site, "--build", "abc");
  fs.writeFileSync(path.join(folder, "coverage.json"), JSON.stringify([{ page: "/admin/blogs/65f0c0ffee", situation: "person", by: "office-staff" }, { page: "/search?q=x", situation: "google", by: "page check" }]));
  const status = await run("b", "status", folder);
  assert.match(status.out, /Not looked at \(public, phone\): 8/);
  assert.match(status.out, /Not looked at \(public, returning donor\): 2/);
  assert.match(status.out, /Not done: iphone/);
  const list = fs.readFileSync(path.join(folder, "coverage.md"), "utf8");
  assert.match(list, /\| \/admin\/blogs\/\[id\] \| \*\*no\*\* \| \*\*no\*\* \| \*\*no\*\* \| office-staff \|/);
  assert.match(list, /\| \/admin\/blogs\/new \| \*\*no\*\* \| \*\*no\*\* \| \*\*no\*\* \| \*\*no\*\* \|/);
  assert.match(list, /\| \/search \| .*page check/);
  const close = await run("b", "close", folder);
  assert.strictEqual(close.code, 1);
  assert.match(close.out, /isn't full/);
  assert.ok(!fs.existsSync(path.join(home, "b")), "nothing recorded");
});

test("3. Ready only after two clean rounds in a row; a new medium fault starts the count again", async () => {
  const h = "c";
  assert.match((await run(h, "close", await fullRound(h, "c1"))).out, /1 in a row[^]*NOT READY[^]*1 clean round in a row, 2 needed/);

  const bad = await fullRound(h, "c2");
  await run(h, "fault", bad, "medium", "code", "Menu cut off", "--where", "/");
  await run(h, "fixed", bad, "1", "--also", "footer menu", "--rule", "phone menu");
  assert.match((await run(h, "close", bad)).out, /Not a clean round[^]*NOT READY[^]*Menu cut off[^]*0 clean rounds/);

  const small = await fullRound(h, "c3");
  await run(h, "fault", small, "low", "code", "Odd spacing", "--where", "/faq");
  await run(h, "fault", small, "high", "content", "No student list", "--where", "/notices");
  assert.match((await run(h, "close", small)).out, /1 in a row[^]*NOT READY[^]*Tell MESCO[^]*No student list/);
  assert.match((await run(h, "close", await fullRound(h, "c4"))).out, /2 in a row\.\nREADY TO SEND/);
});

test("4. Two clean rounds aren't enough while an old fault is open or nobody has used a real phone", async () => {
  const h = "d";
  await run(h, "close", await fullRound(h, "d1"));
  const last = await fullRound(h, "d2", { left: ["iphone", "emails"] });
  await run(h, "fault", last, "medium", "code", "Known one", "--where", "/", "--known");
  const { out } = await run(h, "close", last);
  assert.match(out, /2 in a row/);
  assert.match(out, /NOT READY[^]*open, medium: Known one[^]*a person still has to do: A real iPhone/);
  assert.match(out, /Tell MESCO[^]*not tested: The email after each form/);
});

test("5. Closing the same round twice counts once", async () => {
  const folder = await fullRound("e", "e1");
  await run("e", "close", folder);
  assert.match((await run("e", "close", folder)).out, /1 in a row/);
});

test("6. A fault can't be called fixed without saying where else it was looked for and what catches it now", async () => {
  const folder = await fullRound("f", "f1");
  await run("f", "fault", folder, "high", "code", "Lost edits", "--where", "/admin/blogs");
  assert.strictEqual((await run("f", "fixed", folder, "1", "--also", "events")).code, 1);
  assert.ok(!read(folder).faults[0].fixed);
});

test("7. A tester's pages come from its log, not from its word", async () => {
  const folder = path.join(home, "seen");
  await run("g", "start", folder, site, "--build", "abc");
  const log = path.join(home, "session.log");
  fs.writeFileSync(log, `{"text":"### Page\\n- Page URL: ${site}/faq?x=1\\n- Page Title"}\n{"text":"- Page URL: https://elsewhere.example/donate-now\\n"}\n{"text":"I also opened /donate-now"}`);
  assert.match((await run("g", "seen", folder, "help-seeker", log)).out, /opened 1 of/);
  const unseen = (await run("g", "unseen", folder)).out.trim().split("\n");
  assert.ok(!unseen.includes("/faq") && unseen.includes("/donate-now"));
  fs.writeFileSync(log, "nothing");
  assert.strictEqual((await run("g", "seen", folder, "phone-donor", log)).code, 1, "an unreadable log is said out loud");
});

test("8. As Google sees it: text that only appears in the browser is found, text the server sent isn't", () => {
  const compare = (sent, shown) => {
    const { window } = new JSDOM(`<main>${shown}</main>`);
    const before = { document: global.document, DOMParser: global.DOMParser };
    Object.assign(global, { document: window.document, DOMParser: window.DOMParser });
    try {
      return onlyInTheBrowser(`<html><body><main>${sent}</main><script>"Asha Khan, President"</script></body></html>`);
    } finally {
      Object.assign(global, before);
    }
  };
  const people = "<h1>Our Team</h1><h3>Asha Khan</h3><p>President of the trust</p>";
  assert.deepStrictEqual(compare("<h1>Our Team</h1>", people).missing, ["Asha Khan", "President of the trust"]);
  assert.deepStrictEqual(compare("<h1>Image Gallery</h1>", '<h1>Image Gallery</h1><a href="/x"><span>Career Expo 2026</span></a>').missing, ["Career Expo 2026"], "a title in a plain span");
  assert.deepStrictEqual(compare("<h1>Image Gallery</h1>", '<h1>Image Gallery</h1><button><img alt=""><span>Career Expo 2026</span></button><button>Load more photos</button>').missing, ["Career Expo 2026"], "a card that is a button, but not a plain button");
  assert.strictEqual(compare("<h1>Blog</h1><div>Loading blog details...</div>", "<h1>Blog</h1>").loading, "Loading blog details");
  const same = compare("<h1>Our Team</h1><h3>Asha <!-- -->Khan</h3><p>President of the <b>trust</b></p>", people);
  assert.deepStrictEqual([same.missing, same.loading, same.total], [[], "", 3]);
});

test("9. Search results: settings, sample text and file addresses are found, ordinary sentences aren't", () => {
  for (const excerpt of ["... easeInOut start 0.4 ...", "What is Lorem Ipsum?", "/uploads/form5a.pdf", "Please enter your name", "background #FF00AA here"]) assert.ok(searchNoise({ type: "page", title: "Home", excerpt }), excerpt);
  for (const excerpt of ["MESCO gives scholarships to students from Class 5.", "Our YouTube and iPhone guide", "A form is required for each student."]) assert.strictEqual(searchNoise({ type: "page", title: "Scholarship", excerpt }), "", excerpt);
  assert.strictEqual(searchNoise({ type: "report", title: "56th Annual Report", excerpt: "the trustThe committee" }), "", "words a PDF ran together");
});

test("10. Wording: tags shown as text, a button twice and cut-off text are found, and one icon on every card", () => {
  const read = (rule, html) => {
    const { window } = new JSDOM(`<main>${html}</main>`);
    const before = { document: global.document, Node: global.Node, getComputedStyle: global.getComputedStyle };
    Object.assign(global, { document: window.document, Node: window.Node, getComputedStyle: window.getComputedStyle.bind(window) });
    try {
      return rule();
    } finally {
      Object.assign(global, before);
    }
  };
  assert.match(read(textSlips, "<p>&lt;em&gt;Supporting education since 1997&lt;/em&gt;</p>")[0], /HTML shown as text/);
  assert.match(read(textSlips, '<div><a href="/a">Become a Volunteer</a><a href="/b">Become a Volunteer</a></div>')[0], /both say "Become a Volunteer"/);
  assert.match(read(textSlips, "<p>edicated to creating positive social change through education and health</p>")[0], /starts in the middle/);
  assert.deepStrictEqual(read(textSlips, '<p>Pass marks were &lt; 40 and &gt; 20</p><p>mescotrust@mescotrust.org</p><div><a href="/a">Become a Donor</a><a href="/b">Become a Volunteer</a></div>'), []);
  const cards = (...pictures) => pictures.map((src, i) => `<article><img src="/${src}"><h3>Card ${i}</h3></article>`).join("");
  assert.strictEqual(read(sameIcons, cards("dots", "dots", "dots", "dots")).length, 1);
  assert.deepStrictEqual(read(sameIcons, cards("a", "b", "c", "d")), []);
  assert.strictEqual(read(sameIcons, cards("dots", "dots", "dots", "dots").replace(/<h3>/g, '<h3 class="card-title">')).length, 1, "a heading with card in its own class name");
  assert.deepStrictEqual(read(sameIcons, `<article><img src="/a"><h3>One</h3><p>x</p><h3>Two</h3><h3>Three</h3><h3>Four</h3></article>`), [], "a post with one picture and four headings");
});

test("11. A picture that's nearly blank is found, a pale report cover isn't", () => {
  const { window } = new JSDOM('<main><img alt="Careers" src="/faded"><img alt="Alumni" src="/faded"><img alt="55th Annual Report" src="/cover"><img alt="" src="/faded"></main>');
  for (const img of window.document.images) {
    Object.defineProperties(img, { complete: { value: true }, naturalWidth: { value: 800 } });
    img.getBoundingClientRect = () => ({ width: 300, height: 160 });
  }
  // The faded banner spreads about 3 around 248, the palest report cover about 31.
  const pixels = (img) => Array.from({ length: 6400 }, (_, i) => (i % 4 === 3 ? 255 : (img.src.includes("faded") ? [245, 251] : [190, 255])[(i >> 2) % 2]));
  const before = global.document;
  global.document = window.document;
  try {
    assert.deepStrictEqual(blankPictures(pixels), ["2 with /faded (Careers, Alumni)"]);
  } finally {
    global.document = before;
  }
});

test("12. Faint text on a dark banner is found even under a glow, readable and hidden text isn't", () => {
  const banner = (inside) => new JSDOM(`<div style="background-color: rgb(33, 30, 48)">${inside}</div>`).window;
  const read = (window) => {
    const before = { document: global.document, getComputedStyle: global.getComputedStyle };
    Object.assign(global, { document: window.document, getComputedStyle: window.getComputedStyle.bind(window) });
    try {
      return faintText();
    } finally {
      Object.assign(global, before);
    }
  };
  const nav = (colour) => `<nav class="crumb" style="opacity: 0.8; font-size: 13.5px"><a style="color: ${colour}">Home</a><span aria-hidden="true" style="color: rgb(60, 60, 60)">/</span></nav>`;
  assert.match(read(banner(nav("rgba(251, 250, 247, 0.52)")))[0], /^3\.\d to 1 in crumb: "Home"/);
  assert.deepStrictEqual(read(banner(nav("rgb(251, 250, 247)"))), []);
  assert.deepStrictEqual(read(banner('<p style="opacity: 0; color: rgb(40, 40, 40)">Still fading in</p>')), []);
  assert.deepStrictEqual(read(new JSDOM('<div style="background-image: url(/photo.jpg)"><p style="color: rgb(200, 200, 200)">Over a photo</p></div>').window), []);
  // A photo behind a button with its own colour doesn't hide the button. A photo between text and colour does.
  const stacked = (html, order) => {
    const { window } = new JSDOM(html);
    window.document.elementsFromPoint = () => order.map((name) => window.document.querySelector(name));
    window.Element.prototype.scrollIntoView = () => {};
    window.Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, width: 100, height: 40 });
    return read(window);
  };
  const slide = '<main style="background-color: rgb(255, 255, 255)"><img src="/photo.jpg"><a class="slide-button" style="color: rgb(255, 255, 255); background-color: rgb(224, 60, 51); font-size: 15.5px">Donate Now</a><p style="color: rgb(200, 200, 200)">Caption</p></main>';
  assert.deepStrictEqual(stacked(slide, ["a", "img", "main"]), ['4.3 to 1 in slide-button: "Donate Now"']);
  assert.deepStrictEqual(stacked(slide.replace(/<a.*<\/a>/, ""), ["p", "img", "main"]), []);
});

test("13. Every rule the page check uses has a description, or its report would leave it out", () => {
  const code = fs.readFileSync(path.join(__dirname, "stranger-check.js"), "utf8");
  const rules = code.slice(code.indexOf("const RULES = {"), code.indexOf("const SENSITIVE"));
  const used = [...code.matchAll(/\badd\(\s*page,\s*\w+,\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 20);
  for (const rule of used) assert.ok(rules.includes(`  "${rule}": `) || rules.includes(`  ${rule}: `), rule);
});

test("14. tabbing through a page finds stops nobody hears, stops under something, and links without a ring", async () => {
  const { window } = new JSDOM(`<body><a href="/a" style="outline-style: solid; outline-width: 2px">Ring</a><a href="/b" style="outline: none; outline-style: none">No ring</a>
    <div aria-hidden="true"><a href="/c" style="outline-style: solid; outline-width: 2px">Copy</a></div><button id="low" style="outline-style: solid; outline-width: 2px">Chat</button><div id="banner"></div></body>`, { pretendToBeVisual: true });
  const { document } = window;
  const links = [...document.querySelectorAll("a, button")];
  links.forEach((e, i) => { e.getClientRects = () => [{ left: 0, right: 100, top: i * 50, bottom: i * 50 + 40, width: 100, height: 40 }]; e.innerText = e.textContent; });
  document.elementFromPoint = (_, y) => (y >= 150 ? document.getElementById("banner") : links[Math.floor(y / 50)]);
  const old = { window: global.window, document: global.document };
  Object.assign(global, { window, document, innerWidth: 1000, innerHeight: 800, scrollY: 0, getComputedStyle: window.getComputedStyle.bind(window) });
  window.__look = lookOf;
  try {
    const seen = [];
    for (const e of links) {
      e.focus();
      seen.push((await lookAtFocus()).wrong[0] || "fine");
    }
    assert.deepStrictEqual(seen, ["fine", "fine", "stop nobody hears", "focus out of sight"]);
    links[0].focus();
    assert.ok((await lookAtFocus()).seenBefore, "back at the start");
    assert.deepStrictEqual(await withoutRing(), ["No ring"]);
  } finally {
    Object.assign(global, old);
  }
});

test("15. a slider that moves on under the keyboard is found, one that waits isn't", async () => {
  const slider = (name) => `<div aria-roledescription="carousel" aria-label="${name}"><div class="slide"><a href="/a">One</a></div><div class="slide" aria-hidden="true"><a href="/b">Two</a></div></div>`;
  const { window } = new JSDOM(`<body>${slider("Moves")}${slider("Waits")}</body>`, { pretendToBeVisual: true });
  const { document } = window;
  for (const e of document.querySelectorAll("*")) {
    e.scrollIntoView = () => {};
    e.getClientRects = () => [1];
  }
  const old = { document: global.document };
  Object.assign(global, { document });
  const [moves, waits] = document.querySelectorAll("[aria-label]");
  const next = (s) => s.querySelectorAll(".slide").forEach((e) => (e.getAttribute("aria-hidden") ? e.removeAttribute("aria-hidden") : e.setAttribute("aria-hidden", "true")));
  const timer = setInterval(() => {
    next(moves);
    if (!waits.contains(document.activeElement)) next(waits);
  }, 70);
  try {
    assert.deepStrictEqual(await movesOn(400), ["Moves"]);
  } finally {
    clearInterval(timer);
    Object.assign(global, old);
  }
});
