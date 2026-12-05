import { chromium, webkit } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const url = process.env.SHIPSITE_URL;
const browserName = process.env.SHIPSITE_BROWSER || "chromium";
const manifest = process.env.SHIPSITE_FIXTURES ? JSON.parse(readFileSync(process.env.SHIPSITE_FIXTURES, "utf8")) : null;
if (!url) {
  console.error("SHIPSITE_URL missing");
  process.exit(1);
}

const controls = [];
const downloads = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
const realInput = [];

function note(name, ok, detail) {
  controls.push({ name, ok, detail });
  if (!ok) console.error("FAIL", name, detail);
}

async function drive(browserType, label, extra) {
  const browser = await browserType.launch();
  const context = await browser.newContext(extra || { viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const t = msg.text();
    if (t.includes("[Report Only]") || t.includes("report-only mode")) return;
    consoleErrors.push(t.slice(0, 180));
  });
  page.on("requestfailed", (req) => {
    const u = req.url();
    if (u.startsWith(url)) failedRequests.push(u.slice(0, 160));
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && res.url().startsWith(url)) failedRequests.push(`${res.status()} ${res.url().slice(0, 140)}`);
  });

  await page.goto(url + "/", { waitUntil: "domcontentloaded" });
  const width = extra?.viewport?.width || 1440;
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  if (sw > width + 1) overflow.push({ page: "/", width, scrollWidth: sw });

  if (label === "chromium" && manifest) {
    const file = join(process.cwd(), manifest.dir, "water-lilies.jpg");
    const t0 = Date.now();
    if (existsSync(file)) {
      await page.setInputFiles("[data-tool-input=files]", file);
      await page.waitForFunction(() => {
        const row = document.querySelector("[data-file-status]");
        return row && row.getAttribute("data-file-status") !== "pending" && row.getAttribute("data-file-status") !== "running";
      }, { timeout: 480000 });
      const status = await page.getAttribute("[data-file-status]", "data-file-status");
      const seconds = Math.round((Date.now() - t0) / 1000);
      realInput.push({
        tool: "batch-scan-check",
        fixtures: ["photo-water-lilies"],
        ok: status === "pass" || status === "skip",
        finished: true,
        seconds,
        detail: `status ${status}`,
      });
    } else {
      realInput.push({ tool: "batch-scan-check", fixtures: ["photo-water-lilies"], ok: false, finished: false, seconds: 0, detail: "fixture missing" });
    }
    await page.click("text=Clear queue");
  }

  await page.click("text=Try the Golden Gate sample");
  await page.waitForFunction(() => {
    const row = document.querySelector("[data-file-status]");
    const status = row?.getAttribute("data-file-status");
    return status === "pass" || status === "skip" || status === "fail" || status === "pending";
  }, { timeout: 120000 });
  const before = await page.innerText("[data-tool-primary]");
  await page.click("[data-tool-primary]");
  await page.waitForFunction(() => {
    const root = document.querySelector("[data-tool=batch-scan-check]");
    return root && root.getAttribute("data-state") === "success";
  }, { timeout: 120000 });
  note("convert-sample", true, `started as ${before}, ended success`);

  const count = await page.innerText(".count");
  note("counts", /passed|skipped|failed/i.test(count), count.slice(0, 80));

  const zip = page.locator("[data-tool-download=zip]");
  if (await zip.count()) {
    const [dl] = await Promise.all([page.waitForEvent("download"), zip.click()]);
    const p = await dl.path();
    const buf = readFileSync(p);
    const type = buf.slice(0, 2).toString() === "PK" ? "ZIP" : buf.slice(0, 4).toString();
    downloads.push({ name: "zip", ok: type === "ZIP" && buf.length > 22, type, bytes: buf.length });
  } else {
    downloads.push({ name: "zip", ok: false, type: "missing", bytes: 0 });
  }

  const fileBtn = page.locator("[data-tool-download=file]").first();
  if (await fileBtn.count()) {
    const [dl] = await Promise.all([page.waitForEvent("download"), fileBtn.click()]);
    const buf = readFileSync(await dl.path());
    const jpeg = buf[0] === 0xff && buf[1] === 0xd8;
    downloads.push({ name: "jpeg", ok: jpeg && buf.length > 100, type: jpeg ? "JPEG" : "other", bytes: buf.length });
  }

  await page.click("text=More options");
  const enc = page.locator("[data-tool-input=encoding]");
  await enc.selectOption("baseline");
  note("baseline-option", (await enc.inputValue()) === "baseline", "folded select set to baseline");
  await page.click("text=Fewer options");

  const boxes = await page.evaluate(() => {
    const h = window.innerHeight;
    const ids = ["[data-tool-input=files]", "[data-tool-primary]", "[data-tool-output]"];
    return ids.map((sel) => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      return { sel, bottom: Math.round(r.bottom), in: r.bottom <= h + 8 && r.top < h };
    });
  });
  if (label === "chromium" && width === 1440) {
    note("first-screen", boxes.every((b) => b.in), JSON.stringify(boxes));
  }

  for (const path of ["/pricing/", "/contact/", "/how-it-checks/", "/about/", "/privacy/", "/terms/", "/checkout/"]) {
    await page.goto(url + path, { waitUntil: "domcontentloaded" });
    const sw2 = await page.evaluate(() => document.documentElement.scrollWidth);
    const vw = await page.evaluate(() => window.innerWidth);
    if (sw2 > vw + 1) overflow.push({ page: path, width: vw, scrollWidth: sw2 });
  }

  if (label === "chromium") {
    await page.goto(url + "/contact/", { waitUntil: "domcontentloaded" });
    await page.fill("input[name=email]", "visitor@example.com");
    await page.fill("textarea[name=message]", "Please keep this test message.");
    await page.click("button[type=submit]");
    await page.waitForTimeout(1500);
    const status = await page.locator("[data-shipsite-status]").innerText();
    note("contact", status.length > 0, status.slice(0, 80));
  }

  await browser.close();
}

const engine = browserName === "webkit" ? webkit : chromium;
await drive(engine, browserName, browserName === "chromium" ? { viewport: { width: 1440, height: 900 } } : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

if (browserName === "chromium") {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await context.addInitScript(() => { delete Navigator.prototype.gpu; });
  const page = await context.newPage();
  await page.goto(url + "/", { waitUntil: "domcontentloaded" });
  await page.click("text=Try the Golden Gate sample");
  await page.waitForFunction(() => {
    const status = document.querySelector("[data-file-status]")?.getAttribute("data-file-status");
    return status === "pass" || status === "skip" || status === "fail" || status === "pending";
  }, { timeout: 120000 });
  await page.click("[data-tool-primary]");
  await page.waitForFunction(() => document.querySelector("[data-tool]")?.getAttribute("data-state") === "success", { timeout: 120000 });
  note("phone-no-webgpu", true, "sample converted without WebGPU");
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  if (sw > 391) overflow.push({ page: "/ phone", width: 390, scrollWidth: sw });
  await browser.close();
}

const ok = controls.every((c) => c.ok) && downloads.every((d) => d.ok) && overflow.length === 0 && consoleErrors.length === 0 && failedRequests.length === 0 && realInput.every((r) => r.ok);
const line = {
  controls,
  downloads,
  share: undefined,
  overflow,
  consoleErrors,
  failedRequests,
  realInput: realInput.length ? realInput : undefined,
};
console.log("VERIFY_LIVE " + JSON.stringify(line));
process.exit(ok ? 0 : 1);
