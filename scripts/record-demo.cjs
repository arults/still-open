const { chromium } = require("/home/box/.npm/_npx/e41f203b7505f1fb/node_modules/playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.STILL_OPEN_URL || "http://127.0.0.1:8788";
const outDir = path.resolve(__dirname, "../tmp-record");
const shotDir =
  process.env.SHOT_DIR ||
  path.resolve(
    __dirname,
    "../../logs/contest-packs-2026-11-29-night/codegeist/screenshots"
  );
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(shotDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHero(page, predicate, timeout = 25000) {
  await page.waitForFunction(predicate, null, { timeout });
}

async function main() {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const desktop = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
    recordVideo: { dir: outDir, size: { width: 1280, height: 900 } },
  });
  const page = await desktop.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });
  await sleep(1800);
  await page.screenshot({
    path: path.join(shotDir, "visual-demo-stillopen-desktop-before.png"),
  });

  await page.click('button[data-fixture="open-work.txt"]');
  await waitForHero(page, () => document.getElementById("hero")?.textContent?.trim() === "6");
  await sleep(2800);
  await page.screenshot({
    path: path.join(shotDir, "visual-demo-stillopen-desktop-open.png"),
  });

  await page.click('button[data-fixture="done-too-soon.txt"]');
  await waitForHero(page, () => document.getElementById("hero")?.textContent?.trim() === "3");
  await sleep(2800);
  await page.screenshot({
    path: path.join(shotDir, "visual-demo-stillopen-desktop-done.png"),
  });

  await page.click('button[data-fixture="clear.txt"]');
  await waitForHero(page, () => document.getElementById("hero")?.textContent?.trim() === "Clear");
  await sleep(3500);
  await page.screenshot({
    path: path.join(shotDir, "visual-demo-stillopen-desktop-clear.png"),
  });

  const video = page.video();
  await page.close();
  const videoPath = await video.path();
  await desktop.close();

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const mpage = await mobile.newPage();
  await mpage.goto(BASE, { waitUntil: "networkidle" });
  await sleep(600);
  await mpage.screenshot({
    path: path.join(shotDir, "visual-demo-stillopen-mobile-before.png"),
  });
  await mpage.click('button[data-fixture="open-work.txt"]');
  await waitForHero(mpage, () => document.getElementById("hero")?.textContent?.trim() === "6");
  await sleep(800);
  await mpage.screenshot({
    path: path.join(shotDir, "visual-demo-stillopen-mobile-open.png"),
  });
  await mpage.click('button[data-fixture="clear.txt"]');
  await waitForHero(mpage, () => document.getElementById("hero")?.textContent?.trim() === "Clear");
  await sleep(800);
  await mpage.screenshot({
    path: path.join(shotDir, "visual-demo-stillopen-mobile-clear.png"),
  });
  await mpage.close();
  await mobile.close();
  await browser.close();
  console.log("VIDEO", videoPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
