// End-to-end browser checks. Needs the app running (`npm run build && npm start`) and a local Chrome (set CHROME_PATH if not on macOS).
import { mkdirSync } from "node:fs";
import puppeteer from "puppeteer-core";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const API = BASE;                                      // the API is served by the same Next.js app
const DATASET = new URL("../../synthetic_dataset/", import.meta.url).pathname.replace(/%20/g, " ");
mkdirSync(new URL("./shots/", import.meta.url), { recursive: true });
process.chdir(new URL("./", import.meta.url).pathname.replace(/%20/g, " "));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--no-first-run"] });
const results = [];
const ok = (name, pass, extra = "") => { results.push([pass ? "PASS" : "FAIL", name, extra]); };
const errors = [];
async function newPage(viewport, reduce = false) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  // The opening animation plays on every page load; tests turn it off, except the block that tests it.
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem("esm-intro", "off"); } catch {} });
  // Tests run in the light theme whatever this machine's appearance setting is; the theme block below switches explicitly.
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }, ...(reduce ? [{ name: "prefers-reduced-motion", value: "reduce" }] : [])]);
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${page.url()} :: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${page.url()} :: pageerror ${e.message}`));
  return page;
}
const desktop = { width: 1440, height: 900 }, mobile = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const text = (page) => page.evaluate(() => document.body.innerText);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// --- every route, desktop and mobile -----------------------------------
for (const [name, vp] of [["desktop", desktop], ["mobile", mobile]]) {
  const page = await newPage(vp);
  for (const route of ["/", "/methodology", "/lab", "/review", "/resources"]) {
    const res = await page.goto(BASE + route, { waitUntil: "networkidle0" });
    await wait(600);
    ok(`${name} ${route} loads`, [200, 304].includes(res.status()), `status=${res.status()}`);
    ok(`${name} ${route} no horizontal overflow`, (await overflow(page)) <= 1, `overflow=${await overflow(page)}`);
    await page.screenshot({ path: `shots/${name}${route.replace(/\//g, "_") || "_home"}.png`, fullPage: false });
  }
  await page.close();
}

// --- landing content -----------------------------------------------------
{
  const page = await newPage(desktop);
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const t = await text(page);
  ok("hero heading", t.replace(/\s+/g, " ").includes("Beyond text similarity. Towards clinically meaningful EMR evaluation."));
  ok("proposal status visible", t.includes("Proposed framework under review"));
  ok("hero stage chips link to the methodology", (await page.$$eval('nav[aria-label="The four ESM stages"] a', (a) => a.map((x) => x.getAttribute("href")).join())) === "/methodology#gate,/methodology#matching,/methodology#fields,/methodology#aggregation");
  ok("overview order: setting, problem, today's checks, the record, the idea, the scores, audience, slides, explore", (await page.$$eval("main section[id]", (s) => s.map((x) => x.id).join())) === "about,motivation,today,record,white-paper-tldr,scores,audience,presentation,plans,next");
  ok("next steps: five planned pieces of work, incl. the SNOMED CT check; record-type names kept to the engineers\u2019 lines", await page.$eval("#plans ol[data-plans]", (l) => l.children.length === 5 && /one clinical rater/.test(l.textContent) && /SNOMED CT check|SNOMED CT codes/.test(l.textContent) && /open review/i.test(l.children[0].textContent) && /DiagnosticReportRecord and WellnessRecord/.test(l.querySelector("li:last-child [data-engineers]").textContent)) && (await page.$('#plans a[href="/documents/ESM_White_Paper_v1.3.pdf#page=12"]')) !== null);
  ok("each section has eyebrow + modest heading; alignment varies on one grid", await page.evaluate(() => {
    const a = (id) => getComputedStyle(document.querySelector(`#${id} h2`)).textAlign;
    return [a("about"), a("motivation"), a("today"), a("record"), a("white-paper-tldr"), a("scores"), a("audience")].join() === "center,left,center,right,center,left,center" && [...document.querySelectorAll("main h2")].every((h) => h.previousElementSibling && parseFloat(getComputedStyle(h).fontSize) <= 36);
  }));
  ok("alignments share one grid (left edges of the two left headings; right edges of the examples and the right heading)", await page.evaluate(() => {
    const r = (sel) => document.querySelector(sel).getBoundingClientRect();
    return Math.abs(r("#motivation h2").left - r("#scores h2").left) < 2 && Math.abs(r("#motivation h2").left - r("#record [data-explainer]").left) < 2 && Math.abs(r("#motivation .space-y-4").right - r("#record h2").right) < 2;
  }));
  ok("the headings alone tell the story, in plain words", await page.evaluate(() => { const h = [...document.querySelectorAll("main h2")].map((x) => x.textContent); return h.join(" | ") === "AI now writes the medical record | One wrong digit can change the treatment | Today’s checks compare words, not meaning | A medical record is a list of facts | ESM checks every fact, like a clinician | Three scores show what was missed or made up | Made for clinicians and AI teams | The method in eight slides | What we plan to do next | See it for yourself" && !h.some((x) => /FHIR|ABDM|OPConsult|resource/i.test(x)); }));
  ok("EMR is spelled out before it is abbreviated, and FHIR terms are confined to the lines for engineers", /electronic medical record \(EMR\)/.test(t) && await page.evaluate(() => { const strip = (root) => { const c = root.cloneNode(true); c.querySelectorAll("[data-engineers], #audience, table, #presentation").forEach((n) => n.remove()); return c.textContent; }; return !/FHIR|OPConsultRecord|Composition|ResourceType/.test(strip(document.querySelector("main"))); }));
  ok("four explainers, one per idea: consultation to record, the three levels, fact by fact, the three scores", (await page.$$eval("main [data-explainer]", (n) => n.map((x) => `${x.closest("section").id}:${x.dataset.explainer}`).join())) === "about:scribe,record:anatomy,white-paper-tldr:facts,scores:scores");
  ok("the record explainer names Section, entity and field in plain words; the comparison shows the four results", await page.evaluate(() => { const a = document.querySelector('[data-explainer="anatomy"]').textContent, f = document.querySelector('[data-explainer="facts"]').textContent; return ["Section", "Entity", "Field", "A heading in the record", "One detail of that item"].every((w) => a.includes(w)) && ["Same item", "Wrong dose", "Missed", "Fabricated"].every((w) => f.includes(w)); }));
  {
    await page.$eval('[data-explainer="scores"]', (n) => n.scrollIntoView({ block: "center" }));
    const seen = new Set(); let moved = false;
    for (let i = 0; i < 24; i++) { const [title, widths] = await page.$eval('[data-explainer="scores"]', (n) => [n.querySelector("ol li.bg-teal-soft")?.textContent, [...n.querySelectorAll("dd span")].map((s) => s.style.width)]); seen.add(title); if (title === "Something missed" && widths[0] !== "100%" && widths[1] === "100%") moved = true; await wait(500); }
    ok("the score explainer plays by itself: a missed item lowers Recall only", seen.size >= 3 && moved, [...seen].join(","));
  }
  ok("three plain cards introduce today's checks; two cards say who the site is for", (await page.$$("#today [data-checks] > li")).length === 3 && (await page.$$("#audience li li")).length === 6 && /If you are a clinician/.test(t) && /If you build or evaluate AI/.test(t));
  ok("About is one paragraph with no sub-headings; Motivation has none either", (await page.$$("#about h3, #motivation h3, #motivation dl")).length === 0 && (await page.$$("#about [data-lead] p")).length === 1);
  ok("motivation shows the animated edit examples and the approach matrix", t.includes("A ten-fold dose error") && t.includes("LLM-as-a-judge") && (await page.$$("#today table td")).length === 40);
  const sourceLinks = await page.$$eval("#today table a[data-source]", (links) => links.map((link) => ({ href: link.getAttribute("href"), target: link.target, rel: link.rel })));
  ok("every cited approach links to its source", sourceLinks.length === 7 && sourceLinks.every((link) => link.href.startsWith("https://") && link.target === "_blank" && link.rel.includes("noopener")) && sourceLinks.some((link) => link.href === "https://doi.org/10.2196/54419"), JSON.stringify(sourceLinks));
  ok("removed items stay removed", !t.includes("What is asked") && !t.includes("The walkthrough shows 8 of the 13 slides") && !/sections weighted/i.test(t) && (await page.$$("#about ul")).length === 0);
  ok("four-stage strip present in the TL;DR", (await page.$$eval('#white-paper-tldr ol[aria-label="The four stages"] li', (l) => l.length)) === 4);
  ok("header shows the TANUH, Ministry of Education and IISc logos", (await page.$$eval("header img", (i) => i.filter((x) => x.complete && x.naturalWidth > 0).length)) === 3);
  ok("no embedded PDF on the overview", (await page.$$("canvas")).length === 0);
  ok("white paper is a small link opening in a new tab", (await page.$('#white-paper-tldr a[target="_blank"][href="/documents/ESM_White_Paper_v1.3.pdf"]')) !== null);
  ok("presentation PDF link and written summary", (await page.$('#presentation a[target="_blank"][href="/documents/EMR_Evaluation_Metric_v1.3.pdf"]')) !== null && t.includes("Summary") && !(await page.$eval("#presentation ol", (list) => /0\.458|0\.46|diabetes/i.test(list.textContent))));
  ok("idea cards and slide summaries are bullet lists", (await page.$$eval("#white-paper-tldr ul[data-idea] > li ul", (u) => u.length === 4 && u.every((x) => x.children.length >= 2))) && (await page.$$eval("#presentation ol > li ul", (u) => u.length === 5 && u.every((x) => x.children.length >= 3))) && !t.includes("A ten-fold dose error still costs"));
  {
    const fig = await page.$("#presentation figure"); await fig.scrollIntoView(); await wait(800);
    const first = await page.$eval("#presentation figure img", (i) => i.getAttribute("src"));
    const loaded = await page.$eval("#presentation figure img", (i) => i.complete && i.naturalWidth === 1600);
    await page.click('#presentation button[aria-label="Next slide"]'); await wait(900);
    const second = await page.$$eval("#presentation figure img", (n) => n[n.length - 1].getAttribute("src"));
    ok("slideshow shows slide images and steps in order (2 → 4)", loaded && first.endsWith("slide-02.webp") && second.endsWith("slide-04.webp"), `${first} ${second}`);
    await page.click('#presentation button[aria-label="Go to Example · the final score (slide 11)"]'); await wait(600);
    await page.click('#presentation button[aria-label="Next slide"]'); await wait(900);
    ok("slideshow loops back to the first slide", (await page.$$eval("#presentation figure img", (n) => n[n.length - 1].getAttribute("src"))).endsWith("slide-02.webp"));
    const voiceButton = await page.$("#presentation button[data-voice]");
    if (voiceButton) {
      const before = await voiceButton.evaluate((b) => b.getAttribute("aria-pressed"));
      await voiceButton.click(); await wait(1500);
      const on = await voiceButton.evaluate((b) => b.getAttribute("aria-pressed"));
      const clips = await page.evaluate(async () => (await Promise.all([2, 4, 5, 7, 8, 9, 11, 12].map((n) => fetch(`/audio/slides/slide-${String(n).padStart(2, "0")}.m4a`, { method: "HEAD" })))).every((r) => r.ok && /audio/.test(r.headers.get("content-type") ?? "")));
      ok("every walkthrough slide has a recorded narration clip", clips);
      await voiceButton.click(); await wait(300);
      const off = await voiceButton.evaluate((b) => b.getAttribute("aria-pressed"));
      ok("slideshow voice explanation is off by default and toggles", before === "false" && on === "true" && off === "false", [before, on, off].join());
    } else ok("slideshow voice explanation is off by default and toggles", false, "no voice button (speech synthesis unavailable in this browser)");
    ok("slideshow autoplays with a pause control", (await page.$eval('#presentation figcaption button[aria-pressed]', (b) => b.getAttribute("aria-pressed"))) === "true");
  }
  await page.click('a[href="/methodology#matching"]');
  await page.waitForFunction(() => location.pathname === "/methodology");
  ok("hero stage chip navigates to methodology#matching", page.url().endsWith("/methodology#matching"));
  await page.close();
}

// --- methodology --------------------------------------------------------------
{
  const page = await newPage(desktop);
  await page.goto(BASE + "/methodology", { waitUntil: "networkidle0" });
  const t = await text(page);
  ok("methodology: levels, four stages, then scope", (await page.$$eval("main section[id]", (s) => s.map((x) => x.id).join())) === "levels,gate,matching,fields,aggregation,limitations");
  ok("methodology: the stage-by-stage walkthrough animation is back at the top", (await page.$('[aria-label="Animated walk-through of the ESM worked example"]')) !== null && /illustrative example from esm v1.3/i.test(t));
  await page.waitForFunction(() => document.querySelectorAll('[aria-label="Animated walk-through of the ESM worked example"] button[aria-pressed="true"]').length === 1, { timeout: 5000 }).catch(() => {});
  const phaseA = await page.$eval('[aria-label="Animated walk-through of the ESM worked example"] button[aria-pressed="true"]', (b) => b.textContent);
  await wait(3200);
  const phaseB = await page.$eval('[aria-label="Animated walk-through of the ESM worked example"] button[aria-pressed="true"]', (b) => b.textContent);
  ok("methodology: the walkthrough advances through the stages by itself", phaseA !== phaseB, `${phaseA} → ${phaseB}`);
  ok("methodology: the walkthrough has no play or pause control and shows flowing links", await page.evaluate(() => { const box = document.querySelector('[aria-label="Animated walk-through of the ESM worked example"]'); return ![...box.querySelectorAll("button")].some((b) => /play|pause/i.test(b.textContent + (b.getAttribute("aria-label") ?? ""))); }) && (await page.waitForFunction(() => document.querySelectorAll('[aria-label="Animated walk-through of the ESM worked example"] [data-flow] animateMotion').length >= 3, { timeout: 12000 }).then(() => true).catch(() => false)));
  ok("methodology: plain page header, not a second hero (white background, modest title, no call-to-action buttons)", await page.evaluate(() => {
    const h1 = document.querySelector("h1"), sec = h1.closest("section");
    return !sec.className.includes("hero") && parseFloat(getComputedStyle(h1).fontSize) <= 36 && sec.querySelectorAll("a.btn, a.btn-primary").length === 0 && !document.querySelector(".hero-light") && getComputedStyle(sec).backgroundImage === "none";
  }));
  ok("methodology: every stage has the same parts (question, one paragraph, example, technical detail, references)", await page.evaluate(() => ["gate", "matching", "fields", "aggregation"].every((id) => { const s = document.querySelector(`#${id}`); return s.querySelector("h2") && s.querySelectorAll("[data-example]").length === 1 && [...s.querySelectorAll("button[aria-expanded]")].some((b) => b.textContent.includes("More from the white paper")) && s.querySelector('a[href*="/resources?doc="]'); })));
  ok("methodology: one paragraph per stage", await page.evaluate(() => ["gate", "matching", "fields", "aggregation"].every((id) => document.querySelectorAll(`#${id} [data-lead] p`).length === 1)));
  ok("methodology: classes and types are bullet lists, with almost no tables", ["A record is blocked when", "Three possible results", "Four outcomes", "Metformin, field by field", "Bottom-up, in four steps"].every((x) => t.toLowerCase().includes(x.toLowerCase())) && (await page.$$("main table")).length === 0);
  ok("methodology: the stage name is the large heading and its question the small line", await page.evaluate(() => ["gate", "matching", "fields", "aggregation"].every((id) => { const h = document.querySelector(`#${id} h2`), q = document.querySelector(`#${id} [data-question]`); return /^Stage \d · /.test(h.textContent) && q.textContent.trim().endsWith("?") && parseFloat(getComputedStyle(h).fontSize) > 2 * parseFloat(getComputedStyle(q).fontSize); })));
  ok("methodology: every stage heading is centred on the page", await page.evaluate(() => ["gate", "matching", "fields", "aggregation", "limitations"].every((id) => { const h = document.querySelector(`#${id} h2`), r = h.getBoundingClientRect(); return getComputedStyle(h).textAlign === "center" && Math.abs((r.left + r.right) / 2 - window.innerWidth / 2) < 12; })));
  ok("methodology: the two columns under every stage heading are level (within 30 px, centred)", await page.evaluate(() => ["gate", "matching", "fields", "aggregation"].every((id) => {
    const [a, b] = [...document.querySelector(`#${id} [data-columns]`).children].map((c) => c.getBoundingClientRect());
    return Math.abs(a.height - b.height) <= 30 && Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 2;
  })), JSON.stringify(await page.evaluate(() => ["gate", "matching", "fields", "aggregation"].map((id) => [...document.querySelector(`#${id} [data-columns]`).children].map((c) => Math.round(c.getBoundingClientRect().height)).join("/")))));
  await page.evaluate(() => { const b = [...document.querySelectorAll("#aggregation button")].find((x) => x.textContent.includes("The five equations")); if (b && b.getAttribute("aria-expanded") !== "true") b.click(); }); await wait(300);
  await page.evaluate(() => [...document.querySelectorAll("#aggregation button[aria-expanded='false']")].filter((b) => /Eq\. /.test(b.textContent)).forEach((b) => b.click())); await wait(400);
  ok("maths is typeset with real subscripts and superscripts, not written as x_y or x^y", await page.evaluate(() => { const box = document.querySelector("#aggregation"); return box.querySelectorAll(".mx sub").length > 10 && box.querySelectorAll(".mx-ss").length >= 8 && !/[A-Za-zα]_[a-z{]|[A-Za-zα]\^[A-Z]/.test(box.innerText); }));
  ok("methodology: nested-levels diagram sits before the stages", await page.evaluate(() => { const d = document.querySelector("#levels"), g = document.querySelector("#gate"); const r = [...d.querySelectorAll("svg [data-ring]")].map((x) => x.querySelector("circle").r.baseVal.value); return d.getBoundingClientRect().top < g.getBoundingClientRect().top && r.length === 4 && r.every((v, i) => i === 0 || v < r[i - 1]) && [...d.querySelectorAll("svg [data-ring] text:first-of-type")].map((x) => x.textContent).join() === "Artifact,Section,Entity,Field"; }));
  ok("methodology: ResourceType is explained as the kind of an entity, not a level", /ResourceType is not a fifth level/.test(await page.$eval("#levels [data-resource-type]", (n) => n.innerText)) && (await page.$eval("#levels", (n) => n.innerText)).includes("MedicationRequest"));
  {
    const first = await page.$eval('#levels svg [data-active="true"]', (n) => n.dataset.ring);
    await page.waitForFunction((f) => document.querySelector('#levels svg [data-active="true"]').dataset.ring !== f, { timeout: 6000 }, first).catch(() => {});
    const moved = (await page.$eval('#levels svg [data-active="true"]', (n) => n.dataset.ring)) !== first;
    await page.evaluate(() => [...document.querySelectorAll("#levels ol button")][3].click()); await wait(3200);
    ok("methodology: the highlight steps through the levels and stops when one is chosen", moved && (await page.$eval('#levels svg [data-active="true"]', (n) => n.dataset.ring)) === "field" && (await page.$eval('#levels ol button[aria-pressed="true"]', (n) => n.textContent)).startsWith("Field"));
  }
  ok("terminology: no stray variants of the white paper's terms on the page", !/resource type|\bentries\b|invented|left out|\bAI record\b/i.test(await page.$eval("main", (n) => n.innerText)));
  ok("methodology: no open-questions link under the scope section", (await page.$$('#limitations a[href*="open-questions"]')).length === 0);
  ok("methodology: three small diagrams only (levels, gate flow, diabetes code tree) plus the tree", (await page.$$('main [role="img"]')).length === 3 && (await page.$$("main svg[role=group]")).length === 1);
  await page.evaluate(() => [...document.querySelectorAll("#matching button[aria-expanded=false]")].find((b) => b.textContent.includes("More from the white paper")).click()); await wait(500);
  ok("methodology: extra detail from the paper is available on demand", (await text(page)).includes("One-way by design"));
  await page.evaluate(() => document.querySelector("#fields").scrollIntoView()); await wait(1600);
  ok("methodology: stepper follows the scroll position", (await page.$eval('nav[aria-label="Stages"] a[aria-current="step"]', (a) => a.getAttribute("href"))) === "#fields");
  await page.evaluate(() => document.querySelector("#aggregation svg[role=group]").scrollIntoView({ block: "center" }));
  await page.waitForFunction(() => /Level 1 · Field outcomes/.test(document.querySelector("#aggregation").innerText), { timeout: 6000 }).catch(() => {});
  const steps = '#aggregation ol[aria-label^="Aggregation levels"]';
  ok("methodology: tree starts at the bottom with a short label", /Level 1 · Field outcomes/.test(await text(page)) && (await text(page)).includes("doseQuantity"));
  await page.evaluate((s) => [...document.querySelectorAll(`${s} button`)][2].click(), steps); await wait(500);
  await wait(1500);
  ok("methodology: panel shows values on the left and the calculation on the right", await page.evaluate(() => { const p = document.querySelector("#aggregation [aria-live=polite]").innerText; return /VALUES/i.test(p) && /CALCULATION/i.test(p) && p.includes("v = 0.50") && p.includes("R = 0") && /R\s*s\s*=\s*Σ\s*v\s*·\s*R/.test(p) && !p.includes("ₛ") && !!document.querySelector("#aggregation [aria-live=polite] .mx sub") && p.includes("= 0.50 × 0.50 + 0.50 × 0") && p.includes("= 0.25"); }));
  await page.evaluate(() => document.querySelector('#aggregation svg [role="button"][aria-label^="g3 Metformin"]').dispatchEvent(new MouseEvent("click", { bubbles: true }))); await wait(1800);
  ok("methodology: an entity shows M, S and D with the formula worked through", await page.evaluate(() => { const p = document.querySelector("#aggregation [aria-live=polite]").innerText; return p.includes("M = 2") && p.includes("S = 1") && p.includes("D = 1") && p.includes("R = M / (M + S + D)") && p.includes("= 2 / (2 + 1 + 1)") && p.includes("= 0.50"); }));
  ok("methodology: Stage 4 text says what Precision and Recall mean", (await text(page)).includes("how much of what should be in the record is there") && (await text(page)).includes("how much of what the AI wrote is right"));
  await page.evaluate(() => document.querySelector('#aggregation svg [role="button"][aria-label^="a2 Foot swelling"]').dispatchEvent(new MouseEvent("click", { bubbles: true }))); await wait(500);
  await wait(1200);
  ok("methodology: any box can be selected (a fabricated entity shows P = 0)", await page.evaluate(() => { const p = document.querySelector("#aggregation [aria-live=polite]").innerText; return p.includes("No match in the ground truth") && p.includes("P = 0 for a fabricated entity"); }));
  {
    const lvl = () => page.$eval(`${steps} [aria-current="step"]`, (b) => b.textContent.replace(/\d/, "").trim());
    const press = (label) => page.evaluate((l) => [...document.querySelectorAll('#aggregation [aria-label="Animation controls"] button')].find((b) => (b.getAttribute("aria-label") || b.textContent).includes(l)).click(), label);
    await page.evaluate((s) => [...document.querySelectorAll(`${s} button`)][0].click(), steps); await wait(300);
    const seen = [await lvl()];
    for (let i = 0; i < 4; i++) { await press("Next level"); await wait(250); seen.push(await lvl()); }
    ok("methodology: Next walks Fields → Entities → Sections → Record → ESM", seen.join() === "Fields,Entities,Sections,Record,ESM", seen.join());
    await press("Previous level"); await wait(250);
    ok("methodology: Previous steps back one level", (await lvl()) === "Record");
    ok("methodology: levels above the selected one are outlines without values (ESM not yet shown at Record)", await page.$eval("#aggregation svg[role=group]", (s) => !s.textContent.includes("0.46") && s.textContent.includes("0.458")));
    await press("Replay"); await wait(600);
    const afterReplay = await lvl();
    await page.waitForFunction((s) => document.querySelector(`${s} [aria-current="step"]`).textContent.includes("Entities"), { timeout: 8000 }, steps).catch(() => {});
    ok("methodology: Replay restarts from Fields and plays on", afterReplay === "Fields" && (await lvl()) === "Entities", `${afterReplay} → ${await lvl()}`);
    await press("Pause"); await wait(200);
    ok("methodology: each level states what it shows", /Level 2 · Entity Precision and Recall/.test(await text(page)));
    await page.evaluate((s) => [...document.querySelectorAll(`${s} button`)][4].click(), steps); await wait(1800);
    ok("methodology: the worked example still ends at P 0.458, R 0.458, ESM 0.46", await page.evaluate(() => { const svg = document.querySelector("#aggregation svg[role=group]").textContent, p = document.querySelector("#aggregation [aria-live=polite]").innerText; return svg.includes("0.46") && (svg.match(/0\.458/g) || []).length === 2 && p.includes("= 2 × 0.458 × 0.458 / (0.458 + 0.458)") && p.includes("= 0.46"); }));
  }
  ok("methodology: the tree is drawn large and values flow up its branches", await page.evaluate(() => { const svg = document.querySelector("#aggregation svg[role=group]"); return svg.getBoundingClientRect().width >= 1150 && svg.querySelectorAll("[data-flow] animateMotion").length >= 6; }));
  ok("methodology: tree and its explanation fit on one screen together", await page.evaluate(() => { const c = document.querySelector("#aggregation svg[role=group]").closest(".rounded-2xl"); return c.getBoundingClientRect().height <= window.innerHeight - 100; }));   // the tree was enlarged on request; it still fits under the sticky header
  await page.evaluate(() => [...document.querySelectorAll("#aggregation button[aria-expanded=false]")].find((b) => b.textContent.includes("The five equations"))?.click()); await wait(500);
  ok("methodology: the equations are available as written in the paper", (await text(page)).includes("P = M / (M + S + I)") && (await text(page)).includes("Section level (Eq. 1)") && (await text(page)).includes("ESM (Eq. 5)"));
  ok("methodology: no horizontal overflow", (await overflow(page)) <= 1);
  ok("methodology: limitations list the four boundaries", ["Agreement, not correctness", "Not the audio or transcript", "Not reasoning or narrative quality", "One artifact, as specified"].every((x) => t.includes(x)));
  for (const [name, vp] of [["laptop", { width: 1280, height: 800 }], ["tablet", { width: 820, height: 1180 }], ["mobile", mobile]]) {
    await page.setViewport(vp); await page.reload({ waitUntil: "networkidle0" }); await page.evaluate(() => window.scrollTo(0, 0)); await wait(600);
    const fits = await page.evaluate(() => { const pills = document.querySelector('#aggregation ol[aria-label^="Aggregation levels"]').getBoundingClientRect(); const head = document.querySelector("header").getBoundingClientRect(); const h1 = document.querySelector("h1").getBoundingClientRect(); return pills.right <= window.innerWidth + 1 && pills.left >= 0 && h1.top >= head.bottom - 1; });
    ok(`methodology at ${name} width: no overflow, level selector fits, header does not cover the title`, (await overflow(page)) <= 1 && fits);
  }
  await page.close();
}

// --- mobile nav ------------------------------------------------------------
{
  const page = await newPage(mobile);
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.click('button[aria-controls="mobile-nav"]');
  await page.waitForSelector("#mobile-nav a");
  await wait(400);
  ok("mobile menu opens with 5 links + CTA", (await page.$$eval("#mobile-nav a", (a) => a.length)) === 6);
  await page.screenshot({ path: "shots/mobile_menu.png" });
  await page.keyboard.press("Escape");
  await wait(400);
  ok("Escape closes mobile menu", (await page.$("#mobile-nav")) === null);
  await page.close();
}

// --- lab: dropdown picker, ten synthetic patients, three comparison views ------
{
  const page = await newPage(desktop);
  await page.goto(BASE + "/lab", { waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.querySelectorAll("#pair-select option").length > 10);
  ok("lab: a dropdown lists twenty-five synthetic patients and the white-paper pairs", await page.evaluate(() => { const g = [...document.querySelectorAll("#pair-select optgroup")]; return g[0].label === "Synthetic patients" && g[0].children.length === 25 && g.length === 3 && g[1].children.length === 1 && g[2].children.length === 21; }));
  ok("lab: says synthetic data only and that ESM is proposed", /synthetic data only/i.test(await text(page)) && (await text(page)).includes("proposed metric"));
  const pick = async (value) => { await page.select("#pair-select", value); await page.waitForFunction((v) => document.querySelector("[data-scores]") && document.querySelector("#pair-select").value === v && !document.querySelector('[aria-busy="true"]'), { timeout: 60000 }, value); await wait(300); };
  const shown = () => page.$$eval("[data-score]", (n) => Object.fromEntries(n.map((x) => [x.dataset.score, x.textContent])));
  const api = async (id) => (await (await fetch(API + "/api/evaluations/dataset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ case_id: id, variant_id: "ai-generated" }) })).json()).artifact_scores;
  const panel = () => page.$eval('aside[aria-label="Calculation for the selected box"]', (n) => n.innerText);

  await pick("ESM-SYN-009/ai-generated");
  const s9 = await api("ESM-SYN-009"), on = await shown();
  ok("lab: the scores on screen are the service's scores", on.ESM === s9.esm.toFixed(3) && on.Recall === s9.recall.toFixed(3) && on.Precision === s9.precision.toFixed(3), JSON.stringify(on));
  ok("lab: gate result, code and field counts are stated", (await text(page)).includes("Gate passed") && (await text(page)).includes("11 matched · 2 missed · 1 fabricated"));
  ok("lab: four views", (await page.$$eval('[role="tablist"][aria-label="Comparison view"] [role="tab"]', (n) => n.map((x) => x.textContent).join())) === "Side-by-side FHIR,Field details,Metric tree,Note");
  await page.click('button[aria-label="How ESM is calculated"]'); await wait(300);
  ok("lab: (i) on ESM shows the working and the reference", (await text(page)).includes("ESM = 2PR / (P + R)") && (await text(page)).includes("White Paper Eq. 5"));
  await page.keyboard.press("Escape"); await wait(150);

  // 1 · Side-by-side FHIR
  let t = await text(page);
  ok("side-by-side: one row per resource pair, grouped by Section, collapsed", await page.evaluate(() => document.querySelectorAll("#view-panel [data-row]").length === 14 && document.querySelectorAll("#view-panel pre").length === 0 && document.querySelectorAll("#view-panel section").length === 6));
  ok("side-by-side: short tags only; no scores written on the strips", t.includes("same code") && t.includes("parent code") && t.includes("missed") && t.includes("fabricated") && !/not in ground truth|\bmissing\b/.test(await page.$eval("#view-panel", (n) => n.innerText)) && t.includes("no counterpart") && !/R 0\.\d{3} · P 0\.\d{3}/.test(await page.$eval("#view-panel", (n) => n.innerText)) && !/field error/.test(await page.$eval("#view-panel", (n) => n.innerText)));
  ok("side-by-side: every strip is a single line of the same height", (await page.$$eval("#view-panel [data-strip], #view-panel [data-placeholder]", (n) => [...new Set(n.map((x) => Math.round(x.getBoundingClientRect().height)))].join())) === "40");
  ok("side-by-side: one (i) per row", (await page.$$eval('#view-panel button[aria-label^="How the score for"]', (n) => n.length)) === 14);
  await page.evaluate(() => [...document.querySelectorAll('#view-panel button[aria-label^="How the score for"]')].find((b) => b.getAttribute("aria-label").includes("Metformin")).click()); await wait(300);
  t = await page.$eval('[role="dialog"]', (n) => n.innerText);
  ok("side-by-side: (i) shows Recall, Precision, the counts and the field errors", t.includes("R 0.800 · P 0.800") && t.includes("M 4 · S 1 · D 0 · I 0") && t.includes("Recall = 4 / (4 + 1 + 0)") && t.includes("1 field error: doseQuantity (substitution)") && t.includes("identical code"));
  await page.keyboard.press("Escape"); await wait(150);
  await page.evaluate(() => [...document.querySelectorAll('#view-panel button[aria-label^="How the score for"]')].find((b) => b.getAttribute("aria-label").includes("HbA1c")).click()); await wait(300);
  ok("side-by-side: (i) on a missed entity explains Recall 0", (await page.$eval('[role="dialog"]', (n) => n.innerText)).includes("R 0.000") && (await page.$eval('[role="dialog"]', (n) => n.innerText)).includes("Recall = 0"));
  await page.keyboard.press("Escape"); await wait(150);
  await page.evaluate(() => [...document.querySelectorAll("#view-panel [data-row='pair'] [data-strip] > button")].find((b) => b.textContent.includes("Metformin")).click()); await wait(250);
  t = await text(page);
  ok("side-by-side: opening a row shows both resources as JSON with coloured fields", (await page.$$eval("#view-panel pre", (n) => n.length)) === 2 && t.includes('"value": 500') && t.includes('"value": 850') && (await page.$$eval('#view-panel pre [data-outcome="S"]', (n) => n.length)) > 0 && (await page.$$eval('#view-panel pre [data-code="match"]', (n) => n.length)) > 0);
  ok("side-by-side: hovering a coloured field explains the comparison", /doseQuantity · Q1 · Substitution/.test(await page.$eval('#view-panel pre [data-outcome="S"]', (n) => n.title)));
  await page.evaluate(() => [...document.querySelectorAll("#view-panel label")].find((l) => l.textContent.includes("differences only")).querySelector("input").click()); await wait(200);
  ok("side-by-side: differences only", (await page.$$eval("#view-panel [data-row]", (n) => n.length)) === 5 && (await text(page)).includes("Everything in this Section matches."));
  await page.evaluate(() => [...document.querySelectorAll("#view-panel button")].find((b) => b.textContent === "expand all").click()); await wait(250);
  ok("side-by-side: expand all and collapse all", (await page.$$eval("#view-panel pre", (n) => n.length)) === 7);
  await page.evaluate(() => [...document.querySelectorAll("#view-panel button")].find((b) => b.textContent === "collapse all").click()); await wait(200);
  await page.select('#view-panel select[aria-label="Section filter"]', "medications"); await wait(200);
  ok("side-by-side: Section filter", (await page.$$eval("#view-panel section", (n) => n.length)) === 1 && (await page.$$eval("#view-panel pre", (n) => n.length)) === 0);
  await page.screenshot({ path: "shots/lab_sbs.png", fullPage: true });

  // 2 · Field details
  await page.click("#view-table"); await wait(300);
  const rows = (sel = "") => page.$$eval(`#view-panel table[data-table="fields"] tbody tr${sel}`, (n) => n.length);
  t = await text(page);
  ok("field details: a code row per entity and a row per field", (await rows("[data-code-row]")) === 14 && (await rows()) === Number(/of (\d+) rows/.exec(t)[1]) && (await rows()) > 40);
  ok("field details: each Section and each entity is written once, in a merged cell", await page.evaluate(() => { const tb = document.querySelector('#view-panel table[data-table="fields"]'); const s = [...tb.querySelectorAll("[data-section-cell]")], e = [...tb.querySelectorAll("[data-entity-cell]")]; return s.length === 6 && new Set(s.map((x) => x.textContent)).size === 6 && e.length === 14 && s.some((x) => x.rowSpan > 5) && e.some((x) => x.rowSpan > 3); }));
  ok("field details: a Calculation column replaces the Reason column", await page.evaluate(() => { const tb = document.querySelector('#view-panel table[data-table="fields"]'); const heads = [...tb.querySelectorAll("thead th")].map((x) => x.textContent); const calc = [...tb.querySelectorAll("[data-calc-cell]")]; return heads.includes("Calculation") && !heads.includes("Reason") && calc.length === 14 && calc.some((c) => /R\s*= 4 \/ \(4 \+ 1 \+ 0\) = 0\.800/.test(c.innerText)) && calc.some((c) => /^R\s*= 0$/.test(c.innerText.trim())) && calc.some((c) => /^P\s*= 0$/.test(c.innerText.trim())); }));
  ok("field details: codes are compared with both SNOMED codes; the reason is on the outcome tag", t.includes("433144002 · Chronic kidney disease stage 3") && t.includes("709044004 · Chronic kidney disease") && (await page.$eval('#view-panel table[data-table="fields"] tr[data-code-row] span[title]', (n) => n.title)).includes("is the parent of ground-truth code 433144002"));
  ok("field details: outcomes shown as tags", (await rows('[data-op="substitution"]')) === 1 && (await rows('[data-op="deletion"]')) === 1 && (await rows('[data-op="missed"]')) === 2 && (await rows('[data-op="matched"]')) === 11 && (await rows('[data-op="fabricated"]')) === 1);
  await page.select('#view-panel select[aria-label="Outcome filter"]', "substitution"); await wait(200);
  ok("field details: outcome filter", (await rows()) === 1 && (await page.$eval('#view-panel table[data-table="fields"] tbody', (n) => n.innerText)).includes("850 mg"));
  await page.select('#view-panel select[aria-label="Outcome filter"]', "all"); await wait(200);
  ok("field details: only white-paper terms, at two levels, and no metric ids", await page.evaluate(() => { const tb = document.querySelector('#view-panel table[data-table="fields"]'); const heads = [...tb.querySelectorAll("thead th")].map((x) => x.textContent); const tags = new Set([...tb.querySelectorAll("tbody tr")].map((r) => (r.hasAttribute("data-code-row") ? "E:" : "F:") + r.querySelector("span[title]").textContent)); const terms = document.querySelector("#view-panel [data-terms]").innerText; return !heads.includes("Metric") && !/\b(M1|Q[1-4])\b/.test(tb.innerText) && !document.querySelector('#view-panel select[aria-label="Metric filter"]') && [...tags].every((x) => ["E:Matched pair", "E:Missed", "E:Fabricated", "F:Match", "F:Substitution", "F:Deletion", "F:Insertion"].includes(x)) && tags.has("E:Missed") && tags.has("E:Fabricated") && tags.has("F:Deletion") && /Entity/.test(terms) && /Field of a matched pair/.test(terms) && /in the ground truth only/.test(terms); }));
  ok("field details: four numbered steps lead to ESM", (await page.$$eval("#view-panel [data-step]", (n) => n.map((x) => x.querySelector("h3").textContent).join(" | "))) === "1Fields → entity | 2Entities → Section | 3Sections → record | 4ESM");
  const med = await page.evaluate(() => [...document.querySelectorAll('#view-panel table[data-table="entities"] tbody')].find((b) => b.textContent.includes("Medical history")).innerText.replace(/\s+/g, " "));
  ok("step 2: every entity shows w, v, its score and v × score, summing to the Section result", /Type 2 diabetes mellitus 5 0\.500 0\.000 0\.000 – – – –/.test(med) && /Essential hypertension 5 0\.500 1\.000 0\.500 5 0\.500 1\.000 0\.500/.test(med) && /= 10/.test(med) && /= 0\.500/.test(med), med);
  const rec = await page.$eval('#view-panel table[data-table="record"]', (n) => n.innerText.replace(/\s+/g, " "));
  ok("step 3: every Section shows W, m, W·m, α, its result and α × result, summing to R and P", /Medical history 3 10 30 0\.142 0\.500 0\.071 10 30 0\.147 0\.500 0\.074/.test(rec) && rec.includes(`= ${on.Recall}`) && rec.includes(`= ${on.Precision}`) && /Record total 212 1/i.test(rec), rec.slice(-260));
  ok("tables: proper grid with a labelled total row per Section and for the record", await page.evaluate(() => { const c = getComputedStyle(document.querySelector('#view-panel table[data-table="entities"] tbody td')); return c.borderTopWidth === "1px" && c.borderLeftWidth === "1px" && document.querySelectorAll('#view-panel table[data-table="entities"] tr[data-section-total]').length === 6 && /section total/i.test(document.querySelector("#view-panel tr[data-section-total]").innerText) && /record total/i.test(document.querySelector('#view-panel table[data-table="record"] tfoot').innerText); }));
  ok("(i) on every column header: 8 in step 2 and 11 in step 3", (await page.$$eval('#view-panel table[data-table="entities"] thead button[aria-label^="How "]', (n) => n.length)) === 8 && (await page.$$eval('#view-panel table[data-table="record"] thead button[aria-label^="How "]', (n) => n.length)) === 11);
  await page.click('#view-panel table[data-table="entities"] thead button[aria-label*="Entity share v_g"]'); await wait(300);
  let pop = await page.$eval('[role="dialog"]', (n) => n.innerText.replace(/\s+/g, " "));
  ok("header (i) explains the weight and gives its formula", /Entity share/.test(pop) && /FORMULA/i.test(pop) && pop.includes("share of its Section") && pop.includes("White Paper Eq. 2") && !!(await page.$('[role="dialog"] .mx-ss')));
  await page.keyboard.press("Escape"); await wait(150);
  ok("(i) on every v, m, α, Section result and record result", await page.evaluate(() => { const n = (sel) => document.querySelectorAll(sel).length; return n('#view-panel table[data-table="entities"] tbody button[aria-label*="the share of"]') === 13 + 12 && n('#view-panel table[data-table="entities"] tbody button[aria-label*="-side mass of"]') === 12 && n('#view-panel table[data-table="entities"] tbody button[aria-label*="Section Recall for"], #view-panel table[data-table="entities"] tbody button[aria-label*="Section Precision for"]') === 12 && n('#view-panel table[data-table="record"] tbody button[aria-label*="weight of"]') === 12 && n('#view-panel table[data-table="record"] tfoot button') === 2 && n("#view-panel [data-esm] button") === 1 && n('#view-panel table[data-table="fields"] [data-calc-cell] button') === 11 * 2 + 3; }));
  await page.evaluate(() => [...document.querySelectorAll('#view-panel table[data-table="entities"] tbody button[aria-label*="the share of Metformin on the Recall side"]')][0].click()); await wait(300);
  pop = await page.$eval('[role="dialog"]', (n) => n.innerText.replace(/\s+/g, " "));
  ok("value (i) on a share v shows its own numbers", pop.includes("= 4 / 13") && pop.includes("0.308"), pop.slice(0, 200));
  await page.keyboard.press("Escape"); await wait(150);
  await page.click('#view-panel table[data-table="entities"] tbody button[aria-label*="the Recall-side mass of Medications"]'); await wait(300);
  ok("value (i) on a Section mass m shows the weights added up", (await page.$eval('[role="dialog"]', (n) => n.innerText.replace(/\s+/g, " "))).includes("= 4 + 4 + 5"));
  await page.keyboard.press("Escape"); await wait(150);
  await page.click('#view-panel table[data-table="record"] tbody button[aria-label*="the Recall weight of Medical history"]'); await wait(300);
  ok("value (i) on α shows W × m over the total", (await page.$eval('[role="dialog"]', (n) => n.innerText.replace(/\s+/g, " "))).includes("= 3 × 10 / 212"));
  await page.keyboard.press("Escape"); await wait(150);
  ok("step 4: ESM is written out with the numbers", (await page.$eval("#view-panel [data-esm]", (n) => n.innerText.replace(/\s+/g, " "))).includes(`= 2 × ${on.Precision} × ${on.Recall} / (${on.Precision} + ${on.Recall})`) && (await page.$eval("#view-panel [data-esm]", (n) => n.innerText)).includes(`= ${on.ESM}`));
  ok("field details: symbols are typeset", (await page.$$eval("#view-panel table .mx-ss", (n) => n.length)) >= 10 && !/[a-zα]_[a-z]|\^[A-Z]/.test(await page.$eval("#view-panel", (n) => n.innerText)));
  await page.screenshot({ path: "shots/lab_fields.png", fullPage: true });

  // 4 · Note (the two notes mirrored, in plain language: values only)
  await page.click("#view-note"); await wait(500);
  {
    const note = await page.$eval("#view-panel", (n) => n.innerText);
    ok("note: Recall on the clinician's side, ESM in the middle, Precision on the AI's side, with the service's values", (await page.$("#view-panel table")) === null && await page.evaluate((on) => { const r = document.querySelector("#view-panel [data-record]"), x = (q) => r.querySelector(q).getBoundingClientRect(), mid = (b) => (b.left + b.right) / 2; return r.querySelector("[data-recall]").textContent === on.Recall && r.querySelector("[data-precision]").textContent === on.Precision && r.querySelector("[data-esm]").textContent.includes(on.ESM) && mid(x("[data-recall]")) < mid(x("[data-esm]")) && mid(x("[data-esm]")) < mid(x("[data-precision]")); }, on));
    ok("note: the layout is symmetric about the centre line", await page.evaluate(() => { const r = document.querySelector("#view-panel [data-record]").getBoundingClientRect(), centre = (r.left + r.right) / 2; const mids = [...document.querySelectorAll("#view-panel [data-esm], #view-panel [data-section] h3, #view-panel [data-detail] > :nth-child(2)")].map((n) => { const b = n.getBoundingClientRect(); return (b.left + b.right) / 2; }); return mids.length > 10 && mids.every((m) => Math.abs(m - centre) < 3); }));
    ok("note: every item is listed once, Section by Section", (await page.$$("#view-panel [data-item]")).length === 14 && (await page.$$("#view-panel [data-section]")).length >= 3);
    ok("note: plain words, no FHIR names, no formulas and no (i) buttons", !/MedicationRequest|AllergyIntolerance|ServiceRequest|doseQuantity|clinicalStatus|valueQuantity|onsetDateTime|Σ|α/.test(note) && /Prescription|Allergy|Finding|Condition/i.test(note) && /Dose|Status|Value/.test(note) && (await page.$$('#view-panel button[aria-label^="How"]')).length === 0);
    ok("note: missed and fabricated items leave a marked gap on the other side", (await page.$$('#view-panel [data-line="missed"], #view-panel [data-line="misfiled-g"]')).length === 2 && (await page.$$('#view-panel [data-line="fabricated"], #view-panel [data-line="misfiled-a"]')).length === 1 && note.includes("Not in the AI’s note") && note.includes("Not in the clinician’s note"));
    const allRows = (await page.$$("#view-panel [data-detail]")).length;
    await page.click('#view-panel input[type="checkbox"]'); await wait(300);
    const fewer = (await page.$$("#view-panel [data-detail]")).length;
    ok("note: 'differences only' hides the matching details but keeps every item", fewer < allRows && (await page.$$("#view-panel [data-item]")).length === 14 && (await page.$$('#view-panel [data-detail="M"]')).length === 0, `${allRows} → ${fewer}`);
    await page.click('#view-panel input[type="checkbox"]'); await wait(200);
    ok("note: no horizontal page overflow", (await overflow(page)) <= 1);
    await page.screenshot({ path: "shots/lab_note.png", fullPage: true });
  }

  // 3 · Metric tree (bottom-up aggregation)
  await page.click("#view-tree"); await wait(500);
  const ys = await page.evaluate(() => ["esm", "recall", "s:medical_history"].map((id) => document.querySelector(`[data-tree] [data-id="${id}"]`).getBoundingClientRect().top).concat([...document.querySelectorAll('[data-tree] [data-id^="r:"]')].slice(0, 1).map((n) => n.getBoundingClientRect().top), [document.querySelector('[data-tree] [data-id="f:code"]').getBoundingClientRect().top]));
  ok("metric tree: fields at the bottom, then entities, Sections, record, ESM at the top", ys.every((y, i) => i === 0 || y > ys[i - 1]), ys.map(Math.round).join(" < "));
  ok("metric tree: boxes for ESM, Recall, Precision and every Section, joined by arrows", await page.evaluate(() => document.querySelectorAll('[data-tree] [data-id^="s:"]').length === 6 && !!document.querySelector('[data-tree] [data-id="precision"]') && document.querySelectorAll("[data-tree] svg path[marker-end]").length >= 14));
  ok("metric tree: opens on a Section with an error and one of its entities", (await page.$$eval('[data-tree] [data-id^="r:"]', (n) => n.length)) === 3 && (await page.$$eval('[data-tree] [data-id^="f:"]', (n) => n.length)) >= 1);
  await page.click('[data-tree] [data-id="s:medications"]'); await wait(300);
  t = await panel();
  ok("metric tree: selecting a Section lists its entities and shows its calculation", (await page.$$eval('[data-tree] [data-id^="r:"]', (n) => n.length)) === 3 && t.includes("Medications") && /Section Recall/i.test(t) && /Recall weight/i.test(t));
  await page.evaluate(() => [...document.querySelectorAll('[data-tree] [data-id^="r:"]')].find((n) => n.textContent.includes("Metformin")).click()); await wait(300);
  ok("metric tree: selecting an entity lists its code and fields", (await page.$$eval('[data-tree] [data-id^="f:"]', (n) => n.length)) === 6 && (await panel()).includes("4 / (4 + 1 + 0)"));
  await page.click('[data-tree] [data-id="f:doseQuantity"]'); await wait(200);
  t = await panel();
  ok("metric tree: selecting a field shows both values and the comparator", t.includes("500 mg") && t.includes("850 mg") && /Comparator Q1/i.test(t));
  await page.click('[data-tree] [data-id="f:code"]'); await wait(200);
  ok("metric tree: the code box explains rule M1", (await panel()).includes("109081006") && (await panel()).includes("parent or grandparent"));
  await page.click('[data-tree] [data-id="recall"]'); await wait(200);
  ok("metric tree: Recall, Precision and ESM boxes show the record-level working", /Artifact Recall/i.test(await panel()) && (await panel()).includes("White Paper Eq. 3"));
  await page.screenshot({ path: "shots/lab_tree.png", fullPage: true });

  // every patient case runs and scores
  const all = [];
  for (let i = 1; i <= 10; i++) { await pick(`ESM-SYN-${String(i).padStart(3, "0")}/ai-generated`); all.push((await shown()).ESM); }
  ok("lab: all ten patient cases pass the gate and are scored", all.length === 10 && all.every((v) => /^[01]\.\d{3}$/.test(v)), all.join(" "));
  ok("lab: the reordered-only record scores 1.000", all[9] === "1.000");
  ok("lab: no horizontal overflow on a phone", await (async () => { await page.setViewport(mobile); await wait(300); const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); await page.setViewport(desktop); return o <= 1; })());
  await page.close();
}

// --- lab: white-paper examples, deep links, gate failure ------------------------
{
  await wait(61000);                                   // the API allows 20 evaluations a minute; let the window pass
  const page = await newPage(desktop);
  await page.goto(BASE + "/lab?case=ESM-RUN-001&variant=worked-example", { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-scores]", { timeout: 60000 });
  await page.evaluate(() => document.querySelector("details").setAttribute("open", "")); await wait(100);
  let t = await text(page);
  ok("running example: P 0.458, R 0.458, ESM 0.458", (await page.$$eval("[data-score]", (n) => n.map((x) => x.textContent).join())) === "0.458,0.458,0.458");
  ok("running example: the dropdown shows the chosen pair and the paper's value is cited", (await page.$eval("#pair-select", (n) => n.value)) === "ESM-RUN-001/worked-example" && t.includes("The white paper reports ESM 0.458") && t.includes("Table 3g"));
  await page.click('button[aria-label="How ESM is calculated"]'); await wait(300);
  ok("running example: (i) shows 2 × 0.458 × 0.458 / (0.458 + 0.458)", (await text(page)).includes("2 × 0.458 × 0.458 / (0.458 + 0.458)"));
  await page.keyboard.press("Escape");
  ok("running example, side-by-side: rows are pair, fabricated, pair, pair, missed", (await page.$$eval("#view-panel [data-row]", (n) => n.map((x) => x.dataset.row).join())) === "pair,fabricated,pair,pair,missed");
  await page.click("#view-table"); await wait(300);
  ok("running example, field details: codes compared (parent accepted, unrelated rejected)", (await page.$$eval('#view-panel table[data-table="fields"] tr[data-code-row]', (n) => n.map((x) => x.dataset.op).join())) === "matched,fabricated,matched,matched,missed" && (await page.$$eval('#view-panel table[data-table="fields"] tr[data-code-row] span[title]', (n) => n.map((x) => x.title).join(" | "))).includes("generated code 73211009 is the parent of ground-truth code 44054006") && (await page.$$eval('#view-panel table[data-table="fields"] tr[data-code-row] span[title]', (n) => n.map((x) => x.title).join(" | "))).includes("Codes 325259007 and 109081006 are unrelated") && (await text(page)).includes("44054006") && (await text(page)).includes("73211009"));
  ok("running example, field details: field outcomes match the white paper (Tables 3c-3e)", (await page.$$eval('#view-panel table[data-table="fields"] tr:not([data-code-row])[data-op]', (n) => n.map((x) => x.dataset.op[0].toUpperCase()).join(""))) === "SMMMMSIMMSD");
  await page.click("#view-tree"); await wait(500);
  ok("running example, metric tree: Medications Rₛ 0.250 and ESM 0.458 at the top", (await page.$eval('[data-tree] [data-id="s:medications"]', (n) => n.innerText)).includes("0.250") && (await page.$eval('[data-tree] [data-id="esm"]', (n) => n.innerText)).includes("0.458"));

  await page.goto(BASE + "/lab?case=ESM-A3-001&variant=H-missing-section", { waitUntil: "networkidle0" });
  await page.waitForSelector('[data-gate="failed"]', { timeout: 60000 });
  t = await text(page);
  ok("gate fail: not comparable, no score, reason names the Section", t.includes("Not comparable: no score is given") && t.includes("Allergies") && (await page.$("[data-scores]")) === null);
  ok("gate fail: no comparators, files shown as received", (await page.$('[role="tablist"]')) === null && (await page.$$eval('pre[aria-label$="file"]', (n) => n.length)) === 2);
  await page.screenshot({ path: "shots/lab_gatefail.png", fullPage: true });
  await page.select("#pair-select", "ESM-A3-001/E-misfiling");
  await page.waitForSelector("[data-scores]", { timeout: 60000 }); await wait(300);
  ok("misfiling scenario: P 0.899 R 0.923 ESM 0.911", (await page.$$eval("[data-score]", (n) => n.map((x) => x.textContent).join())) === "0.911,0.923,0.899");
  ok("misfiling scenario: the entity is flagged in both Sections", (await page.$$eval('#view-panel [data-row^="misfiled"]', (n) => n.length)) === 2 && (await text(page)).includes("missed · filed in another Section") && (await text(page)).includes("fabricated · belongs to another Section"));
  await page.close();
}

// --- upload flow ---------------------------------------------------------------
{
  await wait(61000);                                   // rate-limit window, as above
  const page = await newPage(desktop);
  await page.goto(BASE + "/lab?mode=upload", { waitUntil: "networkidle0" });
  const t = await text(page);
  ok("upload panel says records go through the validator", t.includes("ndhm.in#6.5.0"));
  ok("upload warning shown", t.includes("Upload synthetic or appropriately de-identified test records only. Do not upload real patient information."));
  const inputs = await page.$$('input[type="file"]');
  await inputs[0].uploadFile(DATASET + "ground_truth/ESM-RUN-001.json");
  await inputs[1].uploadFile(DATASET + "generated_variants/ESM-RUN-001/worked-example.json");
  await wait(300);
  const go = () => page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Compare this pair"));
  const disabledBefore = await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Compare this pair").disabled);
  await page.click('input[type="checkbox"]');
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Compare this pair").click());
  await page.waitForSelector("[data-scores]", { timeout: 60000 }); await wait(300);
  ok("upload requires confirmation, then scores 0.458 with all four views", disabledBefore && (await page.$$eval("[data-score]", (n) => n.map((x) => x.textContent).join())) === "0.458,0.458,0.458" && (await page.$$eval('[role="tablist"][aria-label="Comparison view"] [role="tab"]', (n) => n.map((x) => x.textContent).join())) === "Side-by-side FHIR,Field details,Metric tree,Note", JSON.stringify([disabledBefore, await page.$$eval("[data-score]", (n) => n.map((x) => x.textContent).join()), await page.$$eval('[role="tablist"][aria-label="Comparison view"] [role="tab"]', (n) => n.map((x) => x.textContent).join())]));
  await page.close();
}

// --- PDF viewers ------------------------------------------------------------------
for (const [name, vp] of [["desktop", desktop], ["mobile", mobile]]) {
  const page = await newPage(vp);
  await page.goto(BASE + "/resources", { waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.querySelectorAll("canvas").length >= 2, { timeout: 30000 }).catch(() => {});
  await wait(1500);
  const canvases = await page.$$eval("canvas", (c) => c.map((x) => [x.width, x.height]));
  ok(`${name} both PDFs render to canvas`, canvases.length >= 2 && canvases.every(([w, h]) => w > 100 && h > 100), JSON.stringify(canvases));
  const t = await text(page);
  ok(`${name} page counts 26 and 13`, t.includes("of 26") && t.includes("of 13"));
  ok(`${name} no horizontal overflow with viewer`, (await overflow(page)) <= 1);
  if (name === "desktop") {
    await page.click('#white-paper button[aria-label="Next page"]'); await wait(900);
    ok("next page → 2", (await page.$eval("#ESM_White_Paper_v1\\.3\\.pdf-page", (i) => i.value)) === "2");
    const before = await page.$eval("#white-paper canvas", (c) => c.width);
    await page.click('#white-paper button[aria-label="Zoom in"]'); await wait(900);
    const after = await page.$eval("#white-paper canvas", (c) => c.width);
    ok("zoom in enlarges page", after > before, `${before}→${after}`);
    await page.evaluate(() => [...document.querySelectorAll("#white-paper aside button")].find((b) => b.textContent.includes("Reference pseudocode")).click());
    await wait(900);
    ok("jump-to reference → page 25", (await page.$eval("#ESM_White_Paper_v1\\.3\\.pdf-page", (i) => i.value)) === "25");
    const dl = await page.$eval('#white-paper a[download]', (a) => [a.getAttribute("href"), a.getAttribute("download")]);
    const head = await page.evaluate(async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return [r.status, String.fromCharCode(...b.slice(0, 5)), b.length]; }, dl[0]);
    ok("download link serves the PDF", head[0] === 200 && head[1] === "%PDF-" && head[2] === 1494005, JSON.stringify(head));
    ok("open-in-new-tab link", await page.$eval('#white-paper a[target="_blank"]', (a) => a.getAttribute("href").startsWith("/documents/ESM_White_Paper_v1.3.pdf#page=")));
    ok("importance tables loaded from the API", /Section importance\s*W\s*s/.test(t) && !t.includes("W_s") && !t.includes("w_τ") && t.includes("MedicationRequest") && (await page.$$("[data-scores-table]")).length === 2 && (await page.$$eval("[data-scores-table] tbody tr", (r) => r.length === 21 && r.every((x) => x.title && x.children.length === 2))));
    ok("resources holds only the two documents and the scores", (await page.$$eval("main section[id]", (s) => s.map((x) => x.id).join())) === "white-paper,presentation,importance-scores" && !t.includes("Implementation") && !t.includes("open points") && !t.includes("Document details"));
  }
  await page.screenshot({ path: `shots/${name}_resources_viewer.png` });
  await page.close();
}
{
  const page = await newPage(desktop);
  await page.goto(BASE + "/resources?doc=presentation&page=11#presentation", { waitUntil: "networkidle0" });
  await wait(2500);
  ok("citation deep link opens slide 11", (await page.$eval("#EMR_Evaluation_Metric_v1\\.3\\.pdf-page", (i) => i.value)) === "11");
  await page.screenshot({ path: "shots/desktop_slide11.png" });
  // failure fallback
  await page.setRequestInterception(true);
  page.on("request", (r) => (r.url().endsWith(".pdf") ? r.respond({ status: 404, body: "missing" }) : r.continue()));
  await page.goto(BASE + "/resources", { waitUntil: "networkidle0" });
  await wait(1500);
  const t = await text(page);
  ok("PDF failure shows error and fallback links", t.includes("This document could not be displayed here.") && t.includes("Open the PDF in a new tab") && t.includes("Research documents"));
  errors.length = errors.filter((e) => !e.includes("404")).length === errors.length ? errors.length : (errors.splice(0, errors.length, ...errors.filter((e) => !e.includes("status of 404"))), errors.length);
  await page.close();
}

// --- animated stage diagrams -------------------------------------------------------------------
{
  const page = await newPage(desktop);
  await page.goto(BASE + "/methodology", { waitUntil: "networkidle0" });
  const t = await text(page);
  const stepOf = (name) => page.$eval(`[data-diagram="${name}"]`, (n) => n.dataset.step);
  ok("stage 1: the gate flow has dotted arrows that move, exactly one in focus, and a caption", await page.evaluate(() => { const d = document.querySelector('[data-diagram="gate"]'); const lines = [...d.querySelectorAll("line.flow-dash")]; return lines.length >= 6 && getComputedStyle(lines[0]).animationName === "flow-dash" && [...d.querySelectorAll("[data-arrow]")].filter((a) => a.dataset.on === "true" && getComputedStyle(a).display !== "none").length === 1 && d.querySelector("[data-caption]").textContent.length > 20; }));
  const g0 = await stepOf("gate"); await wait(3600);
  ok("stage 1: the flow steps through its explanation by itself", (await stepOf("gate")) !== g0);
  ok("stage 2: the diabetes branch is a tree of four codes with the ground truth marked", await page.evaluate(() => { const d = document.querySelector('[data-diagram="codes"]'); return d.querySelectorAll("[data-node]").length === 4 && d.querySelectorAll("path.flow-dash").length === 3 && d.querySelectorAll('[data-node][data-on="true"]').length === 1 && /Type 2 diabetes with neuropathy/.test(d.textContent) && /Type 1 diabetes mellitus/.test(d.textContent); }));
  ok("stage 3: the four comparators are gone and the Metformin example is shown field by field", !/Four comparators/i.test(t) && !/Q1Quantity|Q4Everything/.test(t.replace(/\s+/g, "")) && await page.evaluate(() => { const d = document.querySelector('[data-diagram="fields"]'); return [...d.querySelectorAll("[data-field]")].map((n) => n.dataset.field).join() === "status,intent,doseQuantity,timing" && /500 mg/.test(d.textContent) && /50 mg/.test(d.textContent); }));
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("esm:tour", { detail: { at: 0, name: "fields", value: 4 } }))); await wait(700);
  ok("stage 3: at the end it counts M 2, S 1, D 1 and shows P 2/3 and R 2/4", await page.evaluate(() => { const d = document.querySelector('[data-diagram="fields"]'), x = d.textContent.replace(/\s+/g, " "); return d.dataset.step === "4" && /M = 2/.test(x) && /S = 1/.test(x) && /D = 1/.test(x) && /I = 0/.test(x) && /2 \/ 3/.test(x) && /2 \/ 4/.test(x) && getComputedStyle(d.querySelector("[data-result]")).opacity === "1"; }));
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("esm:tour", { detail: { at: 0, name: "codes", value: 1 } }))); await wait(400);
  ok("stage 2: the tour can point the tree at the pair from the example (parent code, accepted)", await page.evaluate(() => { const d = document.querySelector('[data-diagram="codes"]'); return d.querySelector('[data-node="dm"]').dataset.on === "true" && /MATCH/.test(d.querySelector('[data-node="dm"]').textContent) && !/NO MATCH/.test(d.querySelector('[data-node="dm"]').textContent); }));
  await page.close();
  const still = await newPage(desktop, true);
  await still.goto(BASE + "/methodology", { waitUntil: "networkidle0" });
  ok("reduced motion: the Metformin example shows every outcome and the result at once", await still.evaluate(() => { const d = document.querySelector('[data-diagram="fields"]'), x = d.textContent.replace(/\s+/g, " "); return /M = 2/.test(x) && /D = 1/.test(x) && getComputedStyle(d.querySelector("[data-result]")).opacity === "1"; }));
  await still.close();
}

// --- narrated methodology tour ---------------------------------------------------------------
{
  const page = await newPage(desktop);
  await page.goto(BASE + "/methodology", { waitUntil: "networkidle0" });
  const clips = await page.evaluate(async () => (await Promise.all(["intro", "levels", "gate", "matching", "fields", "aggregation", "tree", "limits"].map((id) => fetch(`/audio/methodology/${id}.m4a`, { method: "HEAD" })))).every((r) => r.ok && /audio/.test(r.headers.get("content-type") ?? "")));
  ok("tour: a recorded clip exists for each of the eight parts", clips);
  await page.click("[data-tour-start]"); await wait(900);
  const label = () => page.$eval("[data-tour-label]", (n) => n.textContent.replace(/\s+/g, " ").trim());
  const first = await label();
  ok("tour: starts at part 1 with play, mute, auto-scroll and close controls", first.startsWith("1 / 8") && (await page.$$("[data-tour-play], [data-tour-mute], [data-tour-follow], [data-tour-close]")).length === 4 && (await page.$eval("[data-tour-follow]", (b) => b.getAttribute("aria-pressed"))) === "true", first);
  await page.click('[aria-label="Next part"]'); await wait(1500);
  const y2 = await page.evaluate(() => Math.round(document.querySelector("#levels").getBoundingClientRect().top));
  ok("tour: the next part scrolls the page to its section", (await label()).startsWith("2 / 8") && y2 >= 0 && y2 < 320, `top=${y2}`);
  await page.click("[data-tour-mute]"); await wait(200);
  ok("tour: muting shows the words as a caption instead", (await page.$eval("[data-tour-mute]", (b) => b.getAttribute("aria-pressed"))) === "true" && (await page.$eval("[data-tour-caption]", (n) => n.textContent)).includes("boxes inside boxes"));
  await page.mouse.move(700, 400); await page.mouse.wheel({ deltaY: 500 }); await wait(500);
  const before = await page.evaluate(() => window.scrollY);
  await page.click('[aria-label="Next part"]'); await wait(1200);
  const after = await page.evaluate(() => window.scrollY);
  ok("tour: scrolling by hand turns auto-scroll off and the page then stays put", (await page.$eval("[data-tour-follow]", (b) => b.getAttribute("aria-pressed"))) === "false" && Math.abs(after - before) < 5 && (await label()).startsWith("3 / 8"), `${before} → ${after}`);
  await page.click("[data-tour-follow]"); await wait(1200);
  ok("tour: auto-scroll can be switched back on and returns to the current part", await page.evaluate(() => { const t = document.querySelector("#gate").getBoundingClientRect().top; return t >= 0 && t < 320; }));
  for (let i = 0; i < 4; i++) { await page.click('[aria-label="Next part"]'); await wait(350); }
  await wait(1500);
  ok("tour: the tree part moves the aggregation tree to its first level", (await label()).startsWith("7 / 8") && (await page.$eval('#aggregation [aria-current="step"]', (n) => n.textContent)).includes("Fields"), await label());
  await page.click("[data-tour-close]"); await wait(300);
  ok("tour: closing it returns to the Listen button", (await page.$("[data-tour-start]")) !== null && (await page.$("[data-tour-label]")) === null);
  await page.close();
}

// --- opening animation and theme ---------------------------------------------------------
{
  const page = await browser.newPage();                    // an ordinary visitor: the animation is not turned off
  await page.evaluateOnNewDocument(() => { try { localStorage.removeItem("esm-intro"); } catch {} });
  await page.setViewport(desktop);
  page.on("pageerror", (e) => errors.push(`${page.url()} :: pageerror ${e.message}`));
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await wait(1500);
  const shown = await page.evaluate(() => { const el = document.querySelector("[data-intro-screen]"); return document.documentElement.dataset.intro === "play" && getComputedStyle(el).display === "flex" && el.querySelector("img") === null && el.querySelectorAll("svg[data-esm-mark] .intro-final path").length === 3 && el.textContent.includes("EMR Similarity Metric"); });
  await page.screenshot({ path: "shots/intro.png" });
  await page.mouse.click(700, 450); await wait(700);
  const skipped = await page.evaluate(() => document.documentElement.dataset.intro === undefined && getComputedStyle(document.querySelector("[data-intro-screen]")).display === "none");
  ok("opening animation draws the ESM mark with the site name, and a click skips it", shown && skipped, `shown=${shown} skipped=${skipped}`);
  await page.reload({ waitUntil: "domcontentloaded" }); await wait(400);
  ok("opening animation plays again on every refresh", await page.evaluate(() => document.documentElement.dataset.intro === "play"));
  await page.close();

  const quiet = await newPage(desktop, true);
  await quiet.evaluateOnNewDocument(() => { try { localStorage.removeItem("esm-intro"); } catch {} });
  await quiet.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  ok("opening animation is skipped under reduced motion", await quiet.evaluate(() => document.documentElement.dataset.intro === undefined));
  await quiet.close();

  const themed = await newPage(desktop);
  await themed.goto(BASE + "/", { waitUntil: "networkidle0" });
  await themed.evaluate(() => localStorage.removeItem("esm-theme"));       // start from the default, whatever an earlier run left
  await themed.reload({ waitUntil: "networkidle0" });
  const bg = () => themed.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector("#about") ?? document.body).backgroundColor].join("|"));
  const light = await bg();
  await themed.click("[data-theme-toggle]"); await wait(400);
  const dark = await bg();
  await themed.screenshot({ path: "shots/dark_home.png" });
  await themed.goto(BASE + "/methodology", { waitUntil: "networkidle0" });
  const kept = await bg();
  ok("theme switch turns the site dark and the choice is remembered", light.startsWith("light|rgb(246, 242, 233)|rgb(253, 251, 245)") && dark.startsWith("dark|rgb(11, 17, 23)|rgb(20, 28, 36)") && kept.startsWith("dark|"), `${light} → ${dark} → ${kept}`);
  ok("dark theme has no horizontal overflow", (await overflow(themed)) <= 1);
  await themed.evaluate(() => localStorage.removeItem("esm-theme"));
  await themed.close();
}

// --- open review ----------------------------------------------------------------------
{
  const page = await newPage(desktop);
  await page.goto(BASE + "/review", { waitUntil: "networkidle0" });
  const t = await text(page);
  ok("open review is a short summary with no on-site form", (await page.$("form")) === null && (await page.$$("[data-topics] li")).length === 5 && (await page.$$("input, textarea, select")).length === 0 && t.includes("ESM is a proposal, not a standard") && t.includes("do not include real patient information"));
  ok("open review points to the external form", await page.$eval("[data-review-form]", (el) => el.tagName === "A" && el.target === "_blank" && el.href.startsWith("https://docs.google.com/forms/")));
  await page.screenshot({ path: "shots/review.png", fullPage: true });
  await page.close();
}

// --- reduced motion -----------------------------------------------------------------------
{
  const page = await newPage(desktop, true);
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  const hidden = await page.evaluate(() => [...document.querySelectorAll("main *")].filter((el) => el.children.length === 0 && el.textContent.trim() && getComputedStyle(el).opacity === "0").length);
  ok("reduced motion: no content left at opacity 0", hidden === 0, `hidden=${hidden}`);
  await page.goto(BASE + "/lab?case=ESM-RUN-001&variant=worked-example", { waitUntil: "networkidle0" });
  await page.waitForSelector("[data-scores]", { timeout: 60000 });
  ok("reduced motion: scores shown immediately", ((await text(page)).match(/0\.458/g) || []).length >= 3);
  await page.close();
}

// --- keyboard: skip link + focus visibility ---------------------------------------------------
{
  const page = await newPage(desktop);
  await page.goto(BASE + "/", { waitUntil: "networkidle0" });
  await page.keyboard.press("Tab");
  ok("first Tab reaches skip link", await page.evaluate(() => document.activeElement.textContent === "Skip to content"));
  const seen = [];
  for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); seen.push(await page.evaluate(() => (document.activeElement.textContent || "").trim().slice(0, 30))); }
  ok("Tab order walks nav then hero CTAs", seen.includes("Methodology") && seen.some((s) => s.startsWith("Try a Synthetic Case")) && seen.some((s) => s.startsWith("Explore the Methodology")), seen.join(" | "));
  await page.close();
}

await browser.close();
for (const r of results) console.log(r.join("  "));
console.log(`\n${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
console.log("console errors:", errors.length); errors.slice(0, 12).forEach((e) => console.log("  ", e));
process.exitCode = results.some((r) => r[0] === "FAIL") || errors.length ? 1 : 0;
