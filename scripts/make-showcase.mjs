// Generates the home-page example sites through the real pipeline, once.
//
//   SHOWCASE_OWNER=<16+ chars> node scripts/make-showcase.mjs [slug ...]
//
// For each example: create a project, run one chat turn, load the result in
// headless Chrome to catch runtime errors (and ask for one fix turn if any),
// capture public/showcase/<slug>.jpg, and print the SQL that registers it.
// Needs Chrome and network access to the deployed site; set PROXY if Chrome
// must go through one.
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const BASE = process.env.BASE ?? 'https://atelier.chengmarc.com';
const OWNER = process.env.SHOWCASE_OWNER;
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
if (!OWNER) throw new Error('set SHOWCASE_OWNER');

export const EXAMPLES = [
  { slug: 'coffee', blurb: '精品咖啡品牌官网 · 分类菜单与购物袋', prompt: '「山野咖啡」独立精品咖啡品牌官网：云南高山产地故事、可按类别筛选的菜单并加入购物袋（数量与总价）、三家门店的地址与营业时间' },
  { slug: 'festival', blurb: '音乐节官网 · 倒计时、阵容表与购票', prompt: '「回声 ECHO 2027」城市户外音乐节官网（2027 年 5 月开幕）：开幕倒计时、按日期切换的阵容表、三档票种选择（数量与总价）、场地与交通信息' },
  { slug: 'sneaker', blurb: '限量跑鞋发售页 · 配色切换与抽签', prompt: '「VOLT 01」限量跑鞋发售页：发售倒计时、三种配色切换（主图跟着变）、尺码选择、登记抽签表单，风格大胆有冲击力' },
  { slug: 'film', blurb: '影像工作室官网 · 作品画廊与咨询', prompt: '「LUMA 影像」电影与广告制作工作室官网：电影感的大字号开场、作品剧照画廊与点击放大、服务项目、项目咨询表单，暗色高级感' },
  { slug: 'interior', blurb: '室内设计作品集 · 风格筛选与预约', prompt: '「栖 · 室内设计」工作室作品集：按风格筛选的项目墙、点击查看大图、四步设计流程、预约上门量房表单，温暖的原木与米白色调' },
  { slug: 'travel', blurb: '旅行品牌落地页 · 路线与定制行程', prompt: '「极北 NORTH」冰岛深度旅行品牌落地页：极光与冰川主视觉、三条精选路线卡片（天数/价格/亮点）、可勾选目的地并估算价格的行程定制器、出发日期咨询表单' },
];

const api = async (path, opts = {}) => {
  const res = await fetch(BASE + path, { ...opts, headers: { 'x-owner': OWNER, 'content-type': 'application/json', ...opts.headers } });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res;
};

async function turn(id, body) {
  const res = await api(`/api/projects/${id}/chat`, { method: 'POST', body: JSON.stringify(body) });
  const text = await res.text();
  const events = text.split('\n\n').filter((c) => c.startsWith('data:')).map((c) => JSON.parse(c.slice(5)));
  const err = events.find((e) => e.type === 'error');
  if (err) throw new Error(err.message);
  return events.findLast((e) => e.type === 'version')?.n;
}

async function check(browser, id) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/raw/${id}`, { waitUntil: 'networkidle0', timeout: 120000 });
  // Scroll through once so scroll-reveal content and lazy images settle.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); }
    scrollTo(0, 0);
  });
  await new Promise((r) => setTimeout(r, 2500));
  const text = await page.evaluate(() => document.body?.innerText.trim().length ?? 0);
  if (text < 20) errors.push('Page renders blank: no visible text after load');
  return { page, errors };
}

const only = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: process.env.PROXY ? [`--proxy-server=${process.env.PROXY}`] : [] });
for (const [i, ex] of EXAMPLES.entries()) {
  if (only.length && !only.includes(ex.slug)) continue;
  const t0 = Date.now();
  const { id } = await (await api('/api/projects', { method: 'POST' })).json();
  let v = await turn(id, { message: ex.prompt });
  let { page, errors } = await check(browser, id);
  if (errors.length) {
    console.log(`  ${ex.slug}: ${errors.length} runtime error(s), asking for a fix`);
    await page.close();
    v = await turn(id, { kind: 'fix', count: errors.length, errors: errors.map((e) => `- ${e}`).join('\n') });
    ({ page, errors } = await check(browser, id));
  }
  await page.screenshot({ path: `public/showcase/${ex.slug}.jpg`, type: 'jpeg', quality: 80 });
  await page.close();
  const sql = `INSERT OR REPLACE INTO showcase (project_id, slug, sort, blurb) VALUES ('${id}', '${ex.slug}', ${i}, '${ex.blurb}');`;
  writeFileSync('build/showcase.sql', sql + '\n', { flag: 'a' });
  console.log(`${ex.slug}: project ${id} v${v}, ${errors.length} errors left, ${Math.round((Date.now() - t0) / 1000)}s`);
}
await browser.close();
