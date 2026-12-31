#!/usr/bin/env node
/**
 * Looks at every point of the requirements table again on the live site and says what changed.
 *
 *   node requirements.js <site address> --table <csv> --out <folder> [--only T3-04,DON-01]
 *
 * Run it from the project folder. Everything except GET is stopped inside the browser. For each point:
 * what it saw and a picture. The report puts first what the table calls Done and isn't, then what the
 * table calls open and now seems to work, then what only a person can judge from the picture. Points
 * without a check here are listed at the end: do those by hand.
 *
 * A "no" isn't proof. Look at the picture first: on 30 December 7 of 17 were the script's mistake.
 */
const fs = require("fs");
const path = require("path");
const { createRequire } = require("module");
const { publicPages } = require("./pages.js");

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : "");
const BASE = (args[0] || "").replace(/\/$/, "");
const [TABLE, OUT, ONLY] = [option("--table"), option("--out"), option("--only")];
if (!/^https?:\/\//.test(BASE) || !TABLE || !OUT) {
  console.error("Usage: node requirements.js <site address> --table <csv> --out <folder> [--only ref,ref]");
  process.exit(2);
}
const { chromium } = createRequire(path.join(process.cwd(), "package.json"))("@playwright/test");

/** CSV with quoted cells, as the table is saved. */
function readTable(file) {
  const rows = [[]];
  let cell = "";
  let quoted = false;
  const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted && c === '"' && text[i + 1] === '"') cell += text[++i];
    else if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "," || c === "\n")) {
      rows.at(-1).push(cell.replace(/\r$/, ""));
      cell = "";
      if (c === "\n") rows.push([]);
    } else cell += c;
  }
  rows.at(-1).push(cell);
  const [head, ...body] = rows.filter((row) => row.length > 1);
  const at = Object.fromEntries(["Ref", "Point", "Status"].map((name) => [name, head.indexOf(name)]));
  return body.map((row) => ({ ref: row[at.Ref], point: row[at.Point], status: row[at.Status] }));
}

/* ---- helpers for the checks ---- */

const D = [1366, 900];
const M = [390, 844];
const body = (p) => p.locator("body").innerText();
const press = (p, name) => p.getByRole("button", { name }).first().click();
const count = (p, selector) => p.locator(selector).count();
const html = async (p, page) => (await p.context().request.get(BASE + page)).text();
const jsonLd = (text) => [...text.matchAll(/"@type":"(\w+)"/g)].map((m) => m[1]);
const headings = async (p, selector = "h1,h2,h3") => (await p.locator(selector).allInnerTexts()).map((t) => t.trim()).filter(Boolean);
const scheme = (p, name) => p.locator("[data-scheme-card]").filter({ hasText: name }).first();
const chosen = (p) => count(p, '[data-scheme-card] [aria-pressed="true"]');
const choose = async (p, name) => {
  await scheme(p, name).locator("[aria-pressed]").first().click();
  await p.waitForTimeout(500);
};
/** Opens the first document. Each card has two View buttons, and only one of them is on show at this size. */
const openDocument = async (p) => {
  const card = await p.evaluateHandle(() => [...document.querySelectorAll('button[aria-label^="View"]')].find((e) => e.getClientRects().length));
  await card.asElement().focus();
  await p.keyboard.press("Enter");
};
const newDonor = async (p) => {
  await p.locator(".ant-select").filter({ hasText: "Select donor type" }).locator(".ant-select-selector").click();
  await p.locator(".ant-select-dropdown .ant-select-item-option").filter({ hasText: /new/i }).first().click();
  await p.waitForTimeout(500);
};
const notifications = async (p) => {
  await p.waitForTimeout(4000);
  return p.locator(".mesco-push-card").isVisible();
};
const outside = async (p, page) => {
  const hosts = new Set();
  p.on("request", (r) => hosts.add(new URL(r.url()).host));
  await p.goto(BASE + page, { waitUntil: "load" });
  await scroll(p);
  await p.waitForTimeout(1500);
  return [...hosts].filter((host) => host !== new URL(BASE).host);
};
async function scroll(p) {
  for (let i = 0; i < 60; i++) {
    const end = await p.evaluate(() => {
      window.scrollBy(0, 600);
      return innerHeight + scrollY >= document.body.scrollHeight - 5;
    });
    await p.waitForTimeout(120);
    if (end) break;
  }
}

/**
 * One line per point: refs in the table, size, page, check. A check gives [yes, no or null for "look at
 * the picture", what it saw, element to show in the picture]. `as` says what to leave alone first:
 * "new" keeps the cookie banner and popups, "top" doesn't scroll through the page.
 */
const CHECKS = [
  /* Testing 1 */
  ["T1-Pages", D, "/no-such-page", async (p, r) => {
    const pages = await publicPages(BASE);
    const bad = [];
    for (const page of pages) {
      const status = (await p.context().request.get(BASE + page)).status();
      if (status !== 200) bad.push(`${page} ${status}`);
    }
    return [!bad.length && r.status() === 404, `${pages.length} pages, not 200: ${bad.join(", ") || "none"}; unknown address ${r.status()}`];
  }, "top"],
  ["T1-Layout", [820, 1180], "/", async (p) => {
    const wide = [];
    for (const page of await publicPages(BASE)) {
      await p.goto(BASE + page, { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(500);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 1) wide.push(`${page} +${over}px`);
    }
    return [!wide.length, `wider than an 820 px tablet: ${wide.join(", ") || "none"} (phone and desktop: page check)`];
  }, "top"],
  ["T1-3", D, "/", async (p) => {
    const [menu, slider] = await p.evaluate(() => [document.querySelector("header").getBoundingClientRect().bottom, document.querySelector('[aria-label="Home highlights"]').getBoundingClientRect().top].map(Math.round));
    return [slider >= menu - 1, `menu ends at ${menu}px, slider starts at ${slider}px`];
  }, "new"],
  ["T1-4", D, "/", async (p) => {
    const h = p.getByRole("heading", { name: /partner/i }).first();
    const filter = await h.evaluate((e) => [...(e.closest("section") || e.parentElement.parentElement).querySelectorAll("img")].map((i) => getComputedStyle(i).filter));
    return [filter.length > 0 && filter.every((f) => !/grayscale\((1|100%)\)/.test(f)), `${filter.length} logos, grey ones ${filter.filter((f) => /grayscale\((1|100%)\)/.test(f)).length}`, h];
  }],
  ["T1-6", D, "/", async (p) => {
    const h = p.getByRole("heading", { name: /be someone.s tomorrow/i }).first();
    await h.scrollIntoViewIfNeeded();
    const heights = new Set();
    for (let i = 0; i < 16; i++) {
      heights.add(await h.evaluate((e) => Math.round((e.closest("section") || e).getBoundingClientRect().height)));
      await p.waitForTimeout(250);
    }
    return [heights.size === 1, `section height over 4 seconds: ${[...heights].join(", ")}px`, h];
  }],
  ["T1-13", D, "/about-us/our-team", async (p) => [(await p.getByRole("button", { name: /view profile/i }).count()) > 5, `${await p.getByRole("button", { name: /view profile/i }).count()} people`, p.getByRole("button", { name: /view profile/i }).first()]],
  ["T1-16", D, "/", async (p) => {
    await p.evaluate(() => scrollTo(0, 2500));
    await p.waitForTimeout(1500);
    const from = await p.evaluate(() => scrollY);
    await p.waitForTimeout(6000);
    const to = await p.evaluate(() => scrollY);
    return [Math.abs(from - to) < 3, `position ${from}, six seconds later ${to}`];
  }],
  ["T1-18", D, "/donate-now", async (p) => {
    await choose(p, "Sewing Machine");
    const card = scheme(p, "Sewing Machine");
    await card.getByRole("button", { name: /^increase/i }).focus();
    await p.keyboard.press("Enter");
    await p.waitForTimeout(500);
    const text = (await card.innerText()).replace(/\s+/g, " ");
    return [(await chosen(p)) === 1 && /\b2\b/.test(text), `after + with the keyboard: ${text.slice(0, 160)}`, card];
  }],
  ["T1-19", D, "/donate-now", async (p) => [(await p.getByText(/existing donor|returning donor|donated before/i).count()) > 0, "existing donor part is on the page (the lookup itself sends a request: local copy)", p.getByText(/existing donor|returning donor|donated before/i).first()]],
  ["T1-22", D, "/media/newsletter", async (p) => [(await count(p, 'button[aria-label^="View"]')) > 5, `${(await count(p, 'button[aria-label^="View"]')) / 2} issues`]],
  ["T1-23, A7", D, "/no-such-page-x", async (p, r) => [r.status() === 404, `status ${r.status()}, ${(await headings(p)).slice(0, 2).join(" / ")}`], "top"],
  ["T1-25", D, "/faq", async (p) => {
    await press(p, /scroll to top|back to top/i);
    await p.waitForTimeout(1500);
    const y = await p.evaluate(() => scrollY);
    return [y < 5, `position after pressing it: ${y}`];
  }],

  /* Testing 2: website */
  ["WEB-01", D, "/media/ex-student-directory", async (p) => {
    await openDocument(p);
    await p.waitForTimeout(4000);
    const open = await count(p, "[role=dialog]:visible");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(1500);
    const left = await p.evaluate(() => [...document.querySelectorAll('[class*="load" i]')].filter((e) => {
      const [style, box] = [getComputedStyle(e), e.getBoundingClientRect()];
      return style.visibility !== "hidden" && +style.opacity > 0.05 && box.width > innerWidth * 0.8 && box.height > innerHeight * 0.8;
    }).length);
    return [open > 0 && !left, `opened ${open > 0}, full-screen loaders after closing ${left}`];
  }],
  ["WEB-02, UI-02", D, "/our-works/study-centre", async (p, r) => {
    const links = await p.evaluate(() => [...new Set([...document.querySelectorAll("a")].filter((a) => /study cent/i.test(a.textContent)).map((a) => a.getAttribute("href")))]);
    return [r.status() === 200 && links.every((l) => /study-centre/.test(l)), `page ${r.status()}, links ${links.join(", ")}`];
  }],
  ["WEB-03, BRD-05, T3-11", D, "/", async (p) => {
    const h = p.getByRole("heading", { name: /moments from the field/i }).first();
    await h.scrollIntoViewIfNeeded();
    await p.waitForTimeout(1500);
    const photos = await h.evaluate((e) => [...(e.closest("section") || e.parentElement.parentElement.parentElement).querySelectorAll("img")].filter((i) => i.naturalWidth > 0).length);
    return [photos > 0, `${photos} photos`, h];
  }],
  ["WEB-05", M, "/", async (p) => [null, JSON.stringify(await p.evaluate(() => [...document.querySelectorAll("video")].map((v) => `${(v.currentSrc || v.querySelector("source")?.src || "").split("/").pop()} ${v.videoWidth}x${v.videoHeight}`)))], "top"],
  ["WEB-07", D, "/media/annual-reports", async (p) => {
    const covers = await p.evaluate(() => [...document.querySelectorAll("main img")].filter((i) => i.naturalWidth > 50 && i.naturalHeight > i.naturalWidth).length);
    return [covers > 4, `${covers} upright covers`, p.locator('button[aria-label^="View"]').first()];
  }],
  ["DON-01", D, "/donate-now", async (p) => [(await count(p, "[data-scheme-card]")) > 5, `${await count(p, "[data-scheme-card]")} cards, first: ${(await p.locator("[data-scheme-card]").first().innerText()).replace(/\s+/g, " ").slice(0, 120)}`, p.locator("[data-scheme-card]").first()]],
  ["DON-02, DON-04", D, "/donate-now", async (p) => {
    const high = () => p.locator("[data-scheme-card]").filter({ hasText: /High Cost Education/i }).count();
    const zakat = await high();
    await press(p, /non-?zakat/i);
    await p.waitForTimeout(600);
    const other = await high();
    return [zakat === 0 && other === 1, `High Cost Education under Zakat ${zakat}, under Non-Zakat ${other}`, p.locator("[data-scheme-card]").filter({ hasText: /High Cost Education/i }).first()];
  }],
  ["DON-03", M, "/donate-now", async (p) => {
    await choose(p, "Sewing Machine");
    return [await p.getByText(/view summary/i).first().isVisible(), "chosen card, and a bar with the total on a phone"];
  }],
  ["DON-05", D, "/my-donations", async (p, r) => [r.status() === 200 && (await count(p, "main input")) > 0 && null, "asks for email or mobile (the code: local copy)"], "top"],
  ["NEW-01", D, "/search?q=coffee+table+book", async (p) => [/coffee table/i.test((await p.locator("main a").allInnerTexts()).join(" ")), (await p.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 200)], "top"],
  ["NEW-02", D, "/membership", async (p, r) => {
    const links = await count(p, 'header a[href*="membership"]:visible, header button:visible:has-text("Membership")');
    return [r.status() === 200 && links > 0, `page ${r.status()}, header buttons ${links}`];
  }, "top"],
  ["NEW-03, T3-09", D, "/get-involved/careers", async (p) => {
    const list = p.locator("form select, form .ant-select").first();
    await list.scrollIntoViewIfNeeded();
    let choices = await list.evaluate((e) => (e.tagName === "SELECT" ? [...e.options].map((o) => o.text) : []));
    if (!choices.length) {
      await list.click();
      await p.waitForTimeout(500);
      choices = await p.locator(".ant-select-item-option").allInnerTexts();
    }
    return [choices.length > 0 && choices.length < 8 && choices.some((c) => /other/i.test(c)), `list: ${choices.join(" / ")}`, list];
  }],
  ["NEW-04, BRD-03, BRD-04", D, "/faq", async (p) => {
    const types = jsonLd(await html(p, "/faq"));
    return [types.includes("FAQPage") && types.includes("BreadcrumbList") && (await count(p, 'main input[placeholder*="earch"]')) > 0, `in the first HTML: ${[...new Set(types)].join(", ")}, ${types.filter((t) => t === "Question").length} questions`];
  }, "top"],
  ["NEW-05", D, "/media/ex-student-directory", async (p) => [null, `${(await count(p, 'button[aria-label^="View"]')) / 2} card(s)`, p.locator('button[aria-label^="View"]').first()]],
  ["NEW-06", D, "/events/personality-development-pd-camp-for-boys", async (p) => {
    const buttons = await p.getByRole("button", { name: /^(yes|maybe|no)\b/i }).allInnerTexts();
    return [buttons.length >= 3, `reply buttons: ${buttons.join(", ") || "none"}`];
  }],
  ["NEW-07", D, "/", async (p) => {
    await p.waitForTimeout(5000);
    const open = await p.getByRole("dialog").allInnerTexts();
    return [open.some((t) => /cause/i.test(t)), `popups after 7 seconds: ${open.map((t) => t.replace(/\s+/g, " ").slice(0, 60)).join(" || ") || "none"}`];
  }, "new"],

  /* Testing 2: look and wording */
  ["UI-01", D, "/", async (p) => {
    const [file, left] = await p.evaluate(() => [document.querySelector("header img").currentSrc.split("/").pop(), Math.round(document.querySelector("header img").getBoundingClientRect().left)]);
    return [left < 200, `${file}, ${left}px from the left`];
  }, "top"],
  ["UI-03", D, "/about-us/our-founding-story", async (p) => {
    const align = [];
    for (const page of ["/about-us/our-founding-story", "/our-works/relief-of-poverty", "/our-works/school-adoption"]) {
      await p.goto(BASE + page, { waitUntil: "load" });
      align.push(...(await p.evaluate(() => [...document.querySelectorAll("main p, main li")].filter((e) => e.innerText.length > 160 && !/hero/.test(e.className)).map((e) => getComputedStyle(e).textAlign))));
    }
    return [align.includes("justify") && !align.some((a) => /left|start/.test(a)), `long texts on three pages: ${align.filter((a) => a === "justify").length} justified, ${align.filter((a) => a === "center").length} centred intros, ${align.filter((a) => /left|start/.test(a)).length} not`];
  }],
  ["UI-04, T3-07", D, "/our-works/educational-support", async (p) => {
    const [bullets, numbers] = await p.evaluate(() => ["ul", "ol"].map((list) => [...document.querySelectorAll(`main ${list} li`)].filter((e) => !e.closest("nav") && e.innerText.length > 25).length));
    return [bullets > 3 && !numbers, `${bullets} bullets, ${numbers} numbered lines`, p.locator("main ul li").first()];
  }],
  ["UI-05", D, "/our-works/old-newspaper-units", async (p) => [!/lorem|ipsum/i.test(await body(p)), "no placeholder text on the page"]],
  ["UI-06", D, "/", async (p) => {
    const two = await p.evaluate(() => {
      const found = [...document.querySelectorAll("main h2")].filter((h) => h.innerText.trim() && !h.innerText.includes("\n") && h.getBoundingClientRect().height > parseFloat(getComputedStyle(h).lineHeight) * 1.6);
      found[0]?.setAttribute("data-two-lines", "");
      return found.map((h) => h.innerText);
    });
    return [two.length ? null : true, `headings on two lines (fine in a narrow column beside a list): ${two.join(" / ") || "none"}`, two.length ? p.locator("[data-two-lines]") : null];
  }],
  ["UI-07", D, "/impact/donor-testimonials-stories", async (p) => [(await p.locator("main").getByText(/become a donor/i).count()) > 0, "button says Become a Donor", p.locator("main").getByText(/become a donor/i).first()]],
  ["UI-08", D, "/get-involved/contact-us", async (p) => {
    const numbers = [...new Set((await body(p)).match(/\+?\(?\d{2,3}\)?[ -]\d[\d -]{6,14}\d/g) || [])];
    return [null, `numbers: ${numbers.join(" | ")}; WhatsApp links ${await count(p, 'a[href*="wa.me"], a[href*="whatsapp"]')}`];
  }],
  ["UI-09, T3-03 Donate", M, "/", async (p) => {
    const shown = await p.evaluate(() => [...document.querySelectorAll("header a, header button")].filter((e) => {
      const box = e.getBoundingClientRect();
      return box.width && box.left >= 0 && box.right <= innerWidth && box.top < 80 && getComputedStyle(e).visibility !== "hidden";
    }).map((e) => (e.innerText || e.getAttribute("aria-label") || "").trim()));
    return [shown.some((s) => /donate now/i.test(s)) && shown.some((s) => /menu/i.test(s)), `phone header: ${shown.join(" | ")}`];
  }, "top"],

  /* Testing 2: business requirements */
  ["BRD-01", D, "/", async (p) => [null, `measurement ID ${(await html(p, "/")).match(/G-[A-Z0-9]{8,}/)?.[0]} (before and after consent: N-34)`], "top"],
  ["BRD-02", D, "/", async (p) => [await notifications(p), "the notifications card opens after the cookie choice"], "top"],
  ["BRD-06, C1.1", D, "/about-us/our-founding-story", async (p, r) => [r.status() === 200, (await headings(p)).slice(0, 4).join(" / ")]],
  ["BRD-07, C2.1", D, "/about-us/milestones", async (p) => [/milestone/i.test((await headings(p, "h1")).join()), `main heading: ${(await headings(p, "h1")).join(" / ")}`], "top"],
  ["BRD-08, C4.1 to C4.5", D, "/campaigns", async (p, r) => [r.status() === 200, `/campaigns answers ${r.status()}`], "top"],
  ["BRD-09", D, "/about-us/volunteer", async (p) => {
    const contacts = await p.evaluate(() => [...new Set([...document.querySelectorAll('main a[href^="mailto:"], main a[href^="tel:"]')].map((a) => a.textContent.trim()))]);
    return [null, `contacts on the page: ${contacts.join(", ") || "none"}`, p.locator('main a[href^="mailto:"]').first()];
  }],
  ["BRD-10, C5.1, C5.3", D, "/get-involved/contact-us", async (p) => {
    const h = p.getByRole("heading", { name: /department contacts/i }).first();
    const links = await h.evaluate((e) => [...(e.closest("section") || e.parentElement.parentElement).querySelectorAll('a[href^="mailto:"], a[href^="tel:"]')].map((a) => a.textContent.trim()));
    return [new Set(links).size > 5, `${links.length} contact links, ${new Set(links).size} different`, h];
  }],
  ["BRD-11, N-28", D, "/", async (p) => {
    await p.locator("footer").getByText(/feedback/i).first().click();
    await p.waitForTimeout(700);
    const box = await p.locator("dialog[open], [role=dialog]:has(textarea)").first().boundingBox();
    return [box && Math.abs(box.x * 2 + box.width - D[0]) < 40 && box.y > 10, `feedback box at ${JSON.stringify(box)}`];
  }],
  ["BRD-12", D, "/search?q=scholarship", async (p) => {
    const kinds = await p.locator("main button").filter({ hasText: /^(all|pages|events|blogs|news|annual reports)/i }).allInnerTexts();
    return [kinds.length > 4, `one button per kind: ${kinds.join(", ").replace(/\s+/g, " ")}`];
  }, "top"],
  ["BRD-13, C3.1 to C3.3", D, "/about-us/mission-vision", async (p, r) => [r.status() === 200, (await headings(p)).slice(0, 5).join(" / ")]],
  ["BRD-14, C7.1", D, "/about-us/advisors-sub-committees-volunteers", async (p) => [(await headings(p)).some((h) => /^volunteers?$/i.test(h)), (await headings(p)).slice(0, 12).join(" / ")]],
  ["BRD-15, C9.2", D, "/", async (p) => [(await count(p, 'header a[href*="testimonials"]')) > 0, "Testimonials in the menu"], "top"],
  ["BRD-16, C8.1, T3-10", D, "/get-involved/careers", async (p) => {
    const link = p.locator('main a[href*="internships"]').first();
    const opening = await html(p, "/get-involved/internships");
    return [(await link.count()) > 0 && /apply/i.test(opening), "Careers links to Internships, openings listed there", link];
  }],
  ["BRD-17", M, "/", async (p) => {
    const [text, opacity, top] = await p.evaluate(() => {
      const h = document.querySelector("h1") || document.querySelector("h2");
      let o = 1;
      for (let e = h; e; e = e.parentElement) o *= +getComputedStyle(e).opacity;
      return [h.innerText, o, Math.round(h.getBoundingClientRect().top)];
    });
    return [opacity > 0.9 && top < M[1], `"${text}" at ${top}px, opacity ${opacity}, two seconds after loading`];
  }, "new"],
  ["BRD-18, A1", D, `/search?q=${encodeURIComponent('"><img src=x onerror=alert(1)>')}`, async (p) => [!p.alerted && !(await count(p, 'img[src="x"]')) && null, "markup typed in the search box shows as text (the rest: our tests on a copy)"], "top"],
  ["BRD-21, T3-14, N-42", D, "/alumni", async (p) => {
    const test = await p.getByText("Askari").count();
    return [(await count(p, 'a[href*="/alumni/account"]')) > 0 && !test, `join links ${await count(p, 'a[href*="/alumni/account"]')}, test member shown ${test > 0}`];
  }],
  ["A3", D, "/blog", async (p) => {
    const pages = await publicPages(BASE);
    const found = [];
    for (const page of pages) if (/lorem|ipsum/i.test(await html(p, page))) found.push(page);
    return [!found.length, `lorem ipsum sent by: ${found.join(", ") || "none"}`];
  }, "top"],
  ["A4, C10.1", D, "/about-us/awards-recognition", async (p) => [null, `cards: ${(await headings(p, "h3,h4")).slice(0, 12).join(" / ")}`]],
  ["A6, Gap 7", D, "/", async (p) => [(await count(p, 'a[href*="instagram.com/p/"], iframe[src*="instagram"]')) > 0, `Instagram posts on the home page ${await count(p, 'a[href*="instagram.com/p/"]')}`]],
  ["A8", D, "/donate-now", async (p) => {
    const label = () => p.evaluate(() => [...document.querySelectorAll("label")].find((l) => /PAN/.test(l.textContent))?.innerText);
    await newDonor(p);
    await choose(p, "Education Adoption Scheme");
    const below = await label();
    await scheme(p, "Education Adoption Scheme").getByRole("button", { name: /^increase/i }).click();
    await p.waitForTimeout(500);
    const above = await label();
    return [!/\*/.test(below) && /\*/.test(above), `PAN field at 30,000 "${below}", at 60,000 "${above}"`, p.locator("label").filter({ hasText: "PAN" }).first()];
  }],
  ["C6.3", D, "/our-works/medical-aid", async (p) => [(await p.locator("main").getByText(/how do i|how can i/i).count()) > 0, "questions on a programme page"]],

  /* Test 3 */
  ["T3-01", M, "/", async (p) => {
    await p.reload({ waitUntil: "load" });
    await p.waitForTimeout(2500);
    const moved = await p.evaluate(() => new Promise((done) => {
      let sum = 0;
      new PerformanceObserver((list) => list.getEntries().forEach((e) => (sum += e.hadRecentInput ? 0 : e.value))).observe({ type: "layout-shift", buffered: true });
      setTimeout(() => done(+sum.toFixed(3)), 600);
    }));
    return [moved < 0.1, `movement while reloading on a phone: ${moved} (good is under 0.1)`];
  }, "new"],
  ["T3-02", D, "/", async (p) => {
    await p.locator("header").getByText("About Us", { exact: true }).first().hover();
    await p.waitForTimeout(500);
    await p.locator("header").getByText("Institute").first().hover();
    await p.waitForTimeout(700);
    const links = await p.evaluate(() => [...document.querySelectorAll("header a")].filter((a) => /nursery|vocational|ecce/i.test(a.textContent) && a.getClientRects().length).map((a) => a.getBoundingClientRect()).map((r) => [Math.round(r.right), Math.round(r.bottom)]));
    return [links.length > 0 && links.every(([right, bottom]) => right <= D[0] && bottom <= D[1]), `right and bottom of the links: ${JSON.stringify(links)}`];
  }, "top"],
  ["T3-03 panel", M, "/", async (p) => [null, "cards on a phone", p.getByRole("heading", { name: /four ways we serve/i }).first()]],
  ["T3-04", M, "/", async (p) => {
    const height = await p.evaluate(() => Math.round(document.querySelector('[class*="home-slider"]').getBoundingClientRect().height));
    return [height < 780, `slider ${height} of 844px`];
  }, "new"],
  ["T3-06", M, "/about-us/our-team", async (p) => {
    const rows = await p.evaluate(() => {
      const tops = {};
      for (const i of document.querySelectorAll("main img")) {
        const box = i.getBoundingClientRect();
        if (box.width > 100 && box.width < 220) tops[Math.round(box.top)] = (tops[Math.round(box.top)] || 0) + 1;
      }
      return Object.values(tops);
    });
    return [rows.some((n) => n === 2) && rows.every((n) => n <= 2), `people per row: ${rows.slice(0, 8).join(", ")}`, p.getByRole("button", { name: /view profile/i }).first()];
  }],
  ["T3-12", D, "/events", async (p) => {
    const across = await p.evaluate(() => new Set([...document.querySelectorAll('main a[href^="/events/"]')].map((a) => Math.round((a.closest("article,li,.ant-card") || a).getBoundingClientRect().left / 50))).size);
    return [across > 1, `cards start at ${across} different places across`];
  }],
  ["T3-20", D, "/media/newsletter", async (p) => {
    await openDocument(p);
    await p.waitForTimeout(7000);
    const [drawn, search] = [await count(p, "[role=dialog] canvas"), await p.locator("[role=dialog]").getByRole("button", { name: /search|find/i }).count()];
    return [drawn > 1 && search > 0, `${drawn} pages drawn, search buttons ${search}`];
  }],
  ["T3-25", D, "/", async (p) => {
    await p.context().route(/googletagmanager|google-analytics|doubleclick|facebook|recaptcha/, (r) => r.abort("blockedbyclient"));
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message.slice(0, 100)));
    for (const page of ["/", "/donate-now", "/get-involved/contact-us", "/blog"]) {
      await p.goto(BASE + page, { waitUntil: "load" });
      await p.waitForTimeout(1500);
    }
    return [!errors.length, `errors with an ad blocker's rules on: ${errors.join(" | ") || "none"}`];
  }, "top"],

  /* Donation report, 28 December (the fields themselves: page check) */
  ["P-2, P-7", M, "/donate-now", async (p) => {
    await p.waitForTimeout(3000);
    return [!(await p.locator(".mesco-push-card").isVisible()) && (await p.getByRole("dialog", { name: /cookie/i }).isVisible()), "only the cookie banner is open at first"];
  }, "new"],
  ["P-6", D, "/donate-now", async (p) => [(await chosen(p)) === 0, `${await chosen(p)} chosen on opening`], "new"],
  ["P-8", D, "/donate-now", async (p) => {
    await p.getByRole("button", { name: /^donate( now)?\b/i }).last().click();
    await p.waitForTimeout(700);
    const said = (await p.getByRole("alert").allInnerTexts()).filter(Boolean);
    return [said.length > 0, `pressing Donate with nothing chosen says: ${said.slice(0, 3).join(" / ") || "nothing"}`];
  }],

  /* Our own checks */
  ["N-2", D, "/get-involved/careers", async (p) => {
    await p.getByRole("button", { name: /^apply now/i }).or(p.getByRole("link", { name: /^apply now/i })).first().click();
    await p.waitForTimeout(1800);
    const at = await p.evaluate(() => [document.activeElement.name || document.activeElement.id, Math.round(document.activeElement.getBoundingClientRect().width)]);
    return [/name/i.test(at[0]) && at[1] > 100, `cursor goes to "${at[0]}", ${at[1]}px wide`];
  }],
  ["N-3", D, "/get-involved/notices", async (p) => {
    const links = await p.evaluate(() => [...document.querySelectorAll("main a, main button")].filter((e) => /list/i.test(e.innerText)).map((e) => `${e.innerText.trim().slice(0, 50)} -> ${e.getAttribute("href") || "button"}`));
    return [null, links.join(" | ") || "no list on the page"];
  }],
  ["N-5", D, "/", async (p) => {
    const same = {};
    for (const page of await publicPages(BASE)) (same[(await html(p, page)).match(/name="description" content="([^"]*)/)?.[1] || "none"] ||= []).push(page);
    const most = Object.entries(same).sort((a, b) => b[1].length - a[1].length)[0];
    return [!same.none && !Object.keys(same).some((d) => /content management/i.test(d)), `${Object.keys(same).length} different descriptions, the commonest on ${most[1].length} pages`];
  }, "top"],
  ["N-6", D, "/get-involved/contact-us", async (p) => {
    const hosts = await outside(p, "/get-involved/contact-us");
    return [!hosts.some((h) => /maps|google\.com/.test(h)), `before the cookie choice it loads from: ${hosts.join(", ")}`];
  }, "new"],
  ["N-12", D, "/", async (p) => {
    const hosts = [...(await outside(p, "/")), ...(await outside(p, "/media/video-gallery"))];
    return [!hosts.some((h) => /youtu|ytimg/.test(h)), `before the cookie choice it loads from: ${[...new Set(hosts)].join(", ")}`];
  }, "new"],
  ["N-34", D, "/", async (p) => {
    await p.goto(`${BASE}/faq`, { waitUntil: "load" });
    const sent = [];
    p.on("request", (r) => /google-analytics|\/g\/collect/.test(r.url()) && sent.push(r.url()));
    await p.goto(`${BASE}/blog`, { waitUntil: "load" });
    await p.waitForTimeout(3000);
    return [!sent.length, `${sent.length} sent to Google Analytics after Reject`];
  }, "top"],
  ["N-7", D, "/donate-now", async (p) => {
    await choose(p, "Sewing Machine");
    await p.goto(`${BASE}/faq`, { waitUntil: "load" });
    await p.goBack({ waitUntil: "load" });
    await p.waitForTimeout(2500);
    return [(await chosen(p)) > 0, `${await chosen(p)} still chosen after going to another page and back`];
  }],
  ["N-11", D, "/", async (p) => [!/New Slide/.test(await html(p, "/")), "no slide called 'New Slide'"], "top"],
  ["N-15", D, "/donate-now", async (p) => {
    await choose(p, "Sewing Machine");
    await scheme(p, "Sewing Machine").getByRole("button", { name: /^increase/i }).click();
    const summary = async () => (await p.getByLabel("Your donation", { exact: true }).first().innerText()).replace(/\s+/g, " ");
    const before = await summary();
    await newDonor(p);
    const purpose = p.locator("label:has-text('Purpose of Donation')").locator("..").locator(".ant-select");
    await purpose.locator(".ant-select-selector").click();
    await p.waitForTimeout(500);
    await p.locator('.ant-select-dropdown .ant-select-item-option[title="Educate An Orphan"]').click();
    await p.waitForTimeout(600);
    const after = await summary();
    return [/zakat/i.test(after) && !/non-zakat/i.test(after) && /2/.test(after), `before: ${before.slice(0, 120)} | after: ${after.slice(0, 120)}`, purpose];
  }],
  ["N-20", M, "/", async (p) => {
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await p.waitForTimeout(800);
    const [footer, banner] = await p.evaluate(() => [[...document.querySelectorAll("footer a, footer button")].filter((e) => e.offsetParent).at(-1).getBoundingClientRect().bottom, document.querySelector('[role=dialog][aria-label="Cookie consent"]').getBoundingClientRect().top].map(Math.round));
    return [footer <= banner + 1, `last footer link ends at ${footer}px, the cookie banner starts at ${banner}px`];
  }, "new"],
  ["N-23", M, "/", async (p) => [null, "phone menu: covered by the page check's rule 'phone menu'"], "top"],
  ["N-29", D, "/", async (p) => [null, "arrows over the cards", p.getByRole("heading", { name: /impact|stories/i }).first()]],
  ["N-32", D, "/faq", async (p) => {
    const link = p.locator("footer").getByText(/cookie settings/i).first();
    await link.focus();
    await p.keyboard.press("Enter");
    await p.waitForTimeout(700);
    const inside = await p.evaluate(() => Boolean(document.activeElement.closest('[aria-label="Cookie consent"]')));
    return [inside, `keyboard is in the banner: ${inside}`];
  }],
  ["N-35", D, "/donate-now", async (p) => [(await count(p, 'main a[href*="refund"], main a[href*="privacy"], main a[href*="terms"]')) > 0, "link to the refund or privacy policy by the Donate button"]],
  ["N-36", D, "/faq", async (p) => [!(await notifications(p)), "notifications card on an ordinary page after the cookie choice"], "top"],
  ["N-72", D, "/search?q=where+is+clinic", async (p) => {
    const first = async (words) => (await (await p.request.get(`${BASE}/api/public/search?limit=5&q=${encodeURIComponent(words)}`)).json()).items?.[0]?.title || "nothing";
    const found = [await first("dialysis"), await first("where is clinic")];
    return [found[0] === "Medical Aid" && found[1] === "Clinics", `first result for dialysis: ${found[0]}, for "where is clinic": ${found[1]}`];
  }],
  ["N-75", D, "/our-works/study-centre", async (p) => [!/alt="Managing Committee"/.test(await html(p, "/our-works/study-centre")), "no photo described as 'Managing Committee'"], "top"],
  ["N-37", D, "/robots.txt", async (p) => {
    const robots = await html(p, "/robots.txt");
    return [/^disallow: \/\s*$/im.test(robots), robots.replace(/\s+/g, " ").slice(0, 160)];
  }, "new"],
];

(async () => {
  const table = readTable(TABLE);
  const refs = (text) => text.split(/,\s*/);
  const wanted = ONLY && ONLY.split(",");
  fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  const browser = await chromium.launch();
  try {
    for (const [ref, [width, height], page, look, as] of CHECKS) {
      if (wanted && !refs(ref).some((r) => wanted.includes(r))) continue;
      const phone = width < 500;
      const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
      await context.route("**/*", (r) => (["GET", "HEAD", "OPTIONS"].includes(r.request().method()) ? r.continue() : r.abort("blockedbyclient")));
      // Headless Chromium says notifications are denied, which hides that popup.
      await context.addInitScript(() => {
        try {
          Object.defineProperty(Notification, "permission", { get: () => "default" });
        } catch {}
      });
      const p = await context.newPage();
      p.setDefaultTimeout(12000);
      p.on("dialog", (dialog) => {
        p.alerted = true;
        dialog.dismiss();
      });
      const result = { ref, page, phone, picture: `${ref.split(/\W/).slice(0, 2).join("-")}.png` };
      try {
        const answer = await p.goto(BASE + page, { waitUntil: "load", timeout: 60000 });
        await p.waitForTimeout(2000);
        if (as !== "new") await p.getByRole("button", { name: /^reject/i }).first().click({ timeout: 4000 }).catch(() => {});
        if (!as) {
          await p.locator(".mesco-push-close-btn").click({ timeout: 3000 }).catch(() => {});
          await scroll(p);
        }
        const [ok, saw, show] = await look(p, answer);
        Object.assign(result, { ok, saw: String(saw).replace(/\s+/g, " ").slice(0, 400) });
        if (show) await show.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
        await p.waitForTimeout(700);
      } catch (error) {
        Object.assign(result, { failed: true, saw: String(error).split("\n")[0].slice(0, 200) });
      }
      await p.screenshot({ path: path.join(OUT, result.picture) }).catch(() => {});
      await context.close();
      results.push(result);
      console.log(result.failed ? "FAILED" : result.ok === null ? "look  " : result.ok ? "yes   " : "no    ", ref, "|", result.saw);
      write(table, results, refs);
    }
  } finally {
    await browser.close();
  }
  console.log(`\nReport: ${path.join(OUT, "requirements.md")}`);
})();

function write(table, results, refs) {
  const groups = { "The table says Done, but not on the site today": [], "Couldn't be checked, do it by hand": [], "The table says open, but it seems to work": [], "Look at the picture": [], "As the table says": [], "No check for it: by hand, or in another step": [] };
  const [worse, failed, better, look, same, none] = Object.values(groups);
  const seen = new Set();
  for (const result of results) {
    for (const row of table.filter((r) => refs(r.ref).some((ref) => refs(result.ref).includes(ref)))) {
      seen.add(row);
      const good = /^done$/i.test(row.status);
      const line = `- ${row.ref} ${row.point} (${row.status}): ${result.saw}. ${result.picture}`;
      (result.failed ? failed : result.ok === null ? look : result.ok === good ? same : good ? worse : better).push(line);
    }
  }
  none.push(...table.filter((row) => !seen.has(row)).map((row) => `- ${row.ref} ${row.point} (${row.status})`));
  const text = Object.entries(groups).map(([title, lines]) => `## ${title} (${lines.length})\n\n${lines.join("\n")}\n`);
  fs.writeFileSync(path.join(OUT, "requirements.md"), `# Requirements on ${BASE}, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC\n\n${text.join("\n")}`);
}
