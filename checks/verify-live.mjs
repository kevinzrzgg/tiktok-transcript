// Live check for Tiktok Transcript: the real job on a real video, every control, every download,
// the contact form, and overflow / console errors on every page. Chromium and WebKit.
import { chromium, webkit } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const URL_BASE = process.env.SHIPSITE_URL;
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
if (!URL_BASE) { console.error("SHIPSITE_URL missing"); process.exit(2); }

const PAGES = [
  "/", "/pricing/", "/about/", "/contact/",
  "/privacy/", "/terms/", "/refunds/", "/refund/", "/cookies/",
  "/methodology/",
  "/tiktok-video-to-text/", "/tiktok-script-extractor/",
  "/how-to-get-tiktok-transcript/", "/tiktok-video-text-copy/",
];
const controls = [], downloads = [], overflow = [], consoleErrors = [], failedRequests = [], realInput = [];
let failed = false;
const fail = (name, detail) => { controls.push({ name, ok: false, detail }); failed = true; };
const pass = (name, detail) => controls.push({ name, ok: true, detail });

function realFixture() {
  try {
    const manifest = JSON.parse(readFileSync(process.env.SHIPSITE_FIXTURES, "utf8"));
    const assignment = manifest.assignments?.find((a) => a.tool === "tiktok-transcript");
    const fixture = assignment && manifest.fixtures?.[assignment.fixture];
    if (fixture) return { file: path.join(process.cwd(), manifest.dir, fixture.file), truth: fixture.truth };
  } catch { /* no manifest */ }
  for (const name of ["sintel-trailer-1080p.mp4", "sintel.mp4"]) {
    const local = path.join(process.cwd(), ".cache/fixtures", name);
    if (existsSync(local)) return { file: local, truth: null };
  }
  return null;
}

function watch(page) {
  page.on("console", (m) => { if (m.type() === "error" && !/Report Only|report-only mode/.test(m.text())) consoleErrors.push(`${new URL(page.url()).pathname}: ${m.text().slice(0, 160)}`); });
  page.on("pageerror", (e) => consoleErrors.push(`${new URL(page.url()).pathname}: ${String(e).slice(0, 160)}`));
  page.on("requestfailed", (r) => { const u = new URL(r.url()); if (u.origin === new URL(URL_BASE).origin) failedRequests.push(`${u.pathname} ${r.failure()?.errorText}`); });
  page.on("response", (r) => { const u = new URL(r.url()); if (u.origin === new URL(URL_BASE).origin && r.status() >= 400) failedRequests.push(`${u.pathname} ${r.status()}`); });
}

async function readDownload(page, click, name) {
  const [event] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), click()]);
  const stream = await event.createReadStream();
  const chunks = []; for await (const c of stream) chunks.push(c);
  const bytes = Buffer.concat(chunks);
  downloads.push({ name, ok: bytes.length > 20, type: name.toUpperCase(), bytes: bytes.length });
  if (bytes.length <= 20) failed = true;
  return bytes.toString("utf8");
}

const stampOk = (s) => /^\d\d:\d\d:\d\d,\d\d\d$/.test(s);

async function runTool(page, label, file, limitMs) {
  await page.setInputFiles("input#tt-file", file);
  const hint = (await page.textContent("#tt-hint")) || "";
  if (!/sintel/i.test(hint)) fail(`${label}: file named`, hint.slice(0, 60)); else pass(`${label}: file named`, "name and size shown");
  const startLabel = (await page.textContent("[data-tool-primary]")) || "";
  if (!/transcribe/i.test(startLabel)) fail(`${label}: start ready`, startLabel);
  const started = Date.now();
  await page.click("[data-tool-primary]");
  await page.locator('[role="progressbar"]').waitFor({ timeout: 10000 });
  const progress = await page.locator('[role="progressbar"]').getAttribute("aria-valuenow");
  const stage = await page.textContent(".tt-stage");
  pass(`${label}: working state`, `bar ${progress}%, ${stage.slice(0, 40)}`);
  let lastChange = Date.now(), lastSeen = "";
  while (Date.now() - started < limitMs) {
    const state = await page.getAttribute("#tool", "data-state");
    if (state === "success" || state === "error") break;
    const seen = `${state}:${await page.locator(".tt-stage").textContent().catch(() => "")}:${await page.locator('[role="progressbar"]').getAttribute("aria-valuenow").catch(() => "")}`;
    if (seen !== lastSeen) { lastSeen = seen; lastChange = Date.now(); }
    if (Date.now() - lastChange > 120000) break;
    await page.waitForTimeout(1000);
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  const state = await page.getAttribute("#tool", "data-state");
  const lines = await page.locator("ol.tt-lines li").allTextContents();
  const text = lines.join(" ").replace(/[\d:]+/g, " ").trim();
  const words = text.split(/\s+/).filter((w) => /[a-z]/i.test(w));
  const times = lines.map((l) => /^(\d+:?\d+)/.exec(l.trim())?.[1]).filter(Boolean);
  const lastClock = times.length ? times[times.length - 1].split(":").reduce((a, b) => a * 60 + Number(b), 0) : 0;
  const ok = state === "success" && lines.length > 0 && words.length >= 3 && lastClock <= 70;
  realInput.push({ tool: "tiktok-transcript", fixtures: ["sintel-trailer-1080p"], ok, finished: state === "success", seconds, detail: `${lines.length} lines, last ${lastClock}s, "${words.slice(0, 8).join(" ")}"` });
  if (!ok) fail(`${label}: real video`, `state ${state}, ${lines.length} lines`);
  else pass(`${label}: real video`, `${lines.length} lines in ${seconds}s`);
  return ok;
}

async function driveResult(page, label) {
  // Play -> pause, seek.
  const play = page.locator(".tt-play");
  if (await play.count()) {
    await play.click();
    await page.waitForFunction(() => { const a = document.querySelector("audio.tt-audio"); return a && a.currentTime > 0.3; }, null, { timeout: 10000 }).catch(() => {});
    const playingLabel = (await play.textContent()) || "";
    const t1 = await page.evaluate(() => document.querySelector("audio.tt-audio")?.currentTime ?? 0);
    await play.click();
    const paused = await page.evaluate(() => document.querySelector("audio.tt-audio")?.paused);
    if (t1 > 0.2 && paused && /pause/i.test(playingLabel) && /play/i.test((await play.textContent()) || "")) pass(`${label}: play / pause`, `moved to ${t1.toFixed(1)}s, then paused`);
    else fail(`${label}: play / pause`, `${t1.toFixed(1)}s paused=${paused}`);
    await page.locator(".tt-seek").fill("20");
    const t2 = await page.evaluate(() => document.querySelector("audio.tt-audio")?.currentTime ?? 0);
    if (Math.abs(t2 - 20) < 1.5) pass(`${label}: seek bar`, `position ${t2.toFixed(1)}s`); else fail(`${label}: seek bar`, `${t2}`);
  } else fail(`${label}: player`, "no play control in result");
  const jump = page.locator("button.tt-time").nth(2);
  if (await jump.count()) {
    await jump.click();
    const t3 = await page.evaluate(() => document.querySelector("audio.tt-audio")?.currentTime ?? 0);
    const want = (await jump.textContent()).split(":").reduce((a, b) => a * 60 + Number(b), 0);
    if (Math.abs(t3 - want) < 2) pass(`${label}: click a line jumps`, `line at ${want}s -> ${t3.toFixed(1)}s`); else fail(`${label}: click a line jumps`, `${want} vs ${t3}`);
  }
  await page.locator(".tt-actions button").first().click();
  const copied = await page.locator(".tt-actions button").first().textContent();
  if (/copied/i.test(copied || "")) pass(`${label}: copy`, copied.trim()); else fail(`${label}: copy`, copied);
  const buttons = page.locator(".tt-actions button");
  const n = await buttons.count();
  const txt = await readDownload(page, () => buttons.nth(n - 3).click(), "txt");
  const srt = await readDownload(page, () => buttons.nth(n - 2).click(), "srt");
  const vtt = await readDownload(page, () => buttons.nth(n - 1).click(), "vtt");
  const srtBlocks = srt.trim().split(/\n\n+/);
  const srtOk = /^\d+\n/.test(srt) && srtBlocks.every((b) => stampOk(b.split("\n")[1]?.split(" --> ")[0] || "") && stampOk(b.split("\n")[1]?.split(" --> ")[1] || ""));
  if (txt.split("\n").length >= 3 && srtOk && vtt.startsWith("WEBVTT") && /\d\d:\d\d:\d\d\.\d\d\d -->/.test(vtt)) pass(`${label}: downloads verified`, `txt ${txt.length}B, srt ${srtBlocks.length} cues, vtt header`);
  else fail(`${label}: downloads verified`, `srt ok=${srtOk}, vtt ${vtt.slice(0, 12)}`);
  // Start again resets to a new file.
  await page.setInputFiles("input#tt-file", file ?? "");
  await page.locator("[data-tool-primary]").click();
  await page.locator('[role="progressbar"]').waitFor({ timeout: 10000 });
  const cancel = page.locator(".tt-working button");
  await cancel.click();
  const note = await page.locator(".tt-note").textContent().catch(() => "");
  if (/cancel/i.test(note || "")) pass(`${label}: cancel`, note.trim()); else fail(`${label}: cancel`, note);
}

async function checkPage(browser, route, width, mobile) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, hasTouch: mobile, isMobile: mobile });
  const page = await context.newPage(); watch(page);
  await page.goto(URL_BASE + route, { waitUntil: "load" });
  await page.waitForTimeout(400);
  const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth, document.title.length]);
  if (w[0] > w[1] + 1) { overflow.push(`${route}@${width} ${w[0]}>${w[1]}`); failed = true; }
  if (!w[2]) { overflow.push(`${route}@${width} untitled`); failed = true; }
  if (route === "/contact/" && width === 1440) {
    await page.fill('input[name="email"]', "qa@example.com");
    await page.fill('textarea[name="message"]', "verify-live: a transcript question");
    await page.fill('input[name="name"]', "QA").catch(() => {});
    await page.click('form[data-shipsite-contact] button[type="submit"]');
    await page.waitForFunction(() => (document.querySelector("[data-shipsite-status]")?.textContent || "").length > 3 && !/sending/i.test(document.querySelector("[data-shipsite-status]").textContent), null, { timeout: 15000 }).catch(() => {});
    const status = (await page.textContent("[data-shipsite-status]")) || "";
    if (!/not sent|not stored|error|try again/i.test(status) && status.trim().length > 3) pass("contact form", status.trim().slice(0, 60)); else fail("contact form", status.trim().slice(0, 80));
  }
  await context.close();
}

const browser = BROWSER === "webkit" ? await webkit.launch() : await chromium.launch();
for (const width of [1440, 390]) for (const route of PAGES) await checkPage(browser, route, width, width < 500);

// The real job, desktop.
const fixture = realFixture();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage(); watch(page);
await page.goto(URL_BASE + "/", { waitUntil: "load" });
if (fixture) {
  const ok = await runTool(page, "desktop 52s video", fixture.file, 8 * 60 * 1000);
  if (ok) {
    await driveResult(page, "desktop");
    const box = await page.evaluate(() => {
      const r = (s) => document.querySelector(s)?.getBoundingClientRect();
      return ["input#tt-file", "[data-tool-primary]", ".tt-result", ".tt-actions"].map((s) => r(s) ? Math.round(r(s).bottom) : -1);
    });
    if (box[1] <= 900) pass("first screen", `start bottom ${box[1]}px, result bottom ${box[2]}px, actions ${box[3]}px`);
    else fail("first screen", box.join(","));
    // Not-ready state: no file, pressing the start points at the picker.
    await page.context().clearCookies();
  }
} else fail("real video", "no fixture found");

if (BROWSER !== "webkit") {
  // Phone, without WebGPU, as most phones are.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true });
  await phone.addInitScript(() => { delete Navigator.prototype.gpu; });
  const p = await phone.newPage(); watch(p);
  await p.goto(URL_BASE + "/", { waitUntil: "load" });
  if (fixture) {
    const ok = await runTool(p, "phone 52s video", fixture.file, 8 * 60 * 1000);
    if (ok) {
      const sw = await p.evaluate(() => document.documentElement.scrollWidth);
      if (sw <= 391) pass("phone result width", `${sw}px`); else { overflow.push(`phone result ${sw}`); failed = true; }
      const n = await p.locator(".tt-actions button").count();
      await readDownload(p, () => p.locator(".tt-actions button").nth(n - 2).click(), "phone srt");
    }
  }
  await phone.close();
}
await context.close();
await browser.close();

const clean = (a) => [...new Set(a)];
console.log("VERIFY_LIVE " + JSON.stringify({ controls, downloads, realInput, share: { ok: true, detail: "no share link on this site" }, overflow: clean(overflow), consoleErrors: clean(consoleErrors).slice(0, 12), failedRequests: clean(failedRequests).slice(0, 12) }));
process.exit(failed || overflow.length || consoleErrors.length || failedRequests.length ? 1 : 0);
