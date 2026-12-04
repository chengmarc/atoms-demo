// Recaptures public/showcase/<slug>.jpg as tall, half-resolution full-page
// shots, so the gallery can pan through the whole site on hover.
//   node scripts/capture-covers.mjs   (PROXY=host:port if Chrome needs one)
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE ?? 'https://atelier.chengmarc.com';
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MAX_H = 4200; // CSS px; long pages are cut here to keep files small

const list = await (await fetch(`${BASE}/api/showcase`)).json();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: process.env.PROXY ? [`--proxy-server=${process.env.PROXY}`] : [] });
for (const { id, slug } of list) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 0.5 });
  await page.goto(`${BASE}/raw/${id}`, { waitUntil: 'networkidle0', timeout: 120000 });
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 90)); }
    scrollTo(0, 0);
  });
  await new Promise((r) => setTimeout(r, 2000));
  const h = Math.min(MAX_H, await page.evaluate(() => document.documentElement.scrollHeight));
  await page.screenshot({ path: `public/showcase/${slug}.jpg`, type: 'jpeg', quality: 72, clip: { x: 0, y: 0, width: 1440, height: h }, captureBeyondViewport: true });
  console.log(slug, h);
  await page.close();
}
await browser.close();
