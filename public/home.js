// Home-page marketing sections: stories on a globe, reviews, pricing, FAQ.
//
// The stories and reviews are SAMPLE content for this demo, and the page says
// so next to each section. Each story is tied to one of the real showcase
// sites the pipeline generated, so the screenshot in the card is genuine.
import { createGlobe } from './globe.js';

const STORIES = [
  { slug: 'coffee', city: '云南 · 普洱', lon: 100.97, lat: 22.79, color: '#ff8a3d', name: '李岚', role: '咖啡庄园主理人', quote: '以前想做官网要找外包、等一个月。现在一句话描述庄园和豆子，半天就把带菜单和购物袋的网站发给了老客户。' },
  { slug: 'festival', city: 'Berlin · 德国', lon: 13.4, lat: 52.52, color: '#3ddc97', name: 'Jonas W.', role: '音乐节策划', quote: '阵容每天都在变。我直接在对话里说"把第二天的 headliner 换掉"，几十秒就有新版本，旧版本随时能回滚。' },
  { slug: 'sneaker', city: '東京 · 日本', lon: 139.69, lat: 35.69, color: '#d4ff3a', name: '佐藤 健', role: '球鞋品牌主理人', quote: '发售页需要倒计时、配色切换和抽签登记，以前得找三个人。这次我自己改了五轮，每一轮都能马上看到效果。' },
  { slug: 'film', city: 'Los Angeles · 美国', lon: -118.24, lat: 34.05, color: '#ffd84d', name: 'Maya R.', role: '独立制片人', quote: 'Mila 画的剧照风格比我想象的还统一。我把链接直接发给了客户，他们以为是请设计公司做的。' },
  { slug: 'interior', city: '杭州 · 中国', lon: 120.15, lat: 30.27, color: '#c8a27a', name: '周屿', role: '室内设计师', quote: '作品集按风格筛选、预约量房表单都能直接用，客户提交的预约就存在数据页里，我每天早上看一眼。' },
  { slug: 'travel', city: 'Reykjavík · 冰岛', lon: -21.94, lat: 64.15, color: '#5ad1ff', name: 'Sigrún H.', role: '旅行顾问', quote: '行程定制器会按勾选的目的地实时算价格。客人自己玩一遍，再来找我的时候已经心里有数了。' },
];

const REVIEWS = [
  { src: 'chat', title: '比外包快一个数量级', body: '给小店做活动页，以前报价五千、排期两周。这次喝杯咖啡的时间就有了能直接发出去的版本。', name: '陈默', role: '烘焙店店主', color: '#ff4f9a' },
  { src: 'star', title: '能看到团队在干活', body: '最喜欢看 Rex 一行行写代码，Mila 的图一张张冒出来。不是黑盒，改起来心里有底。', name: 'Lena K.', role: '产品经理', color: '#7c5cff' },
  { src: 'heart', title: '自动修复真的有用', body: '有一版加载就报错，还没来得及看，Quinn 已经把报错交给 Rex 修好了。', name: '王一舟', role: '前端工程师', color: '#19c37d' },
  { src: 'chat', title: '分享链接太省事', body: '做完直接发链接给合伙人，对方不用注册就能用，还能一键 Remix 自己改。', name: 'Arjun P.', role: '创业者', color: '#2f7bff' },
  { src: 'star', title: '图片质量出乎意料', body: '原以为 AI 配图会很假，结果主视觉和产品图风格一致，放在官网上毫无违和感。', name: '林夏', role: '品牌设计师', color: '#ffd84d' },
  { src: 'heart', title: '数据真的存下来了', body: '预约表单提交的数据刷新后还在，换台电脑打开也在。对小生意来说这就够用了。', name: 'Tom B.', role: '民宿老板', color: '#ff8a3d' },
  { src: 'chat', title: '版本回滚救了我', body: '改着改着把首页改坏了，点一下回到 v3，一切照旧。', name: '赵可', role: '独立开发者', color: '#5ad1ff' },
  { src: 'star', title: '适合做提案原型', body: '给客户提案前先做一个能点的网站，比 PPT 有说服力太多了。', name: 'Mei S.', role: '广告策划', color: '#c8a27a' },
];

const PLANS = [
  { id: 'free', name: '免费', desc: '体验 AI 团队，找到灵感', price: [0, 0], cta: '现在开始', credits: '每天 5 次生成', features: ['全部四位智能体', 'AI 配图（每次 3–4 张）', '云端数据保存', '分享链接与 Remix'] },
  { id: 'pro', name: 'Pro', desc: '个人创作者与小团队', price: [99, 69], cta: '升级 Pro', credits: '每月 300 次生成', features: ['免费版全部功能', '优先使用旗舰模型', '自定义域名', '导出源代码'], style: 'pro' },
  { id: 'max', name: 'Max', desc: '更多产出，更强协作', price: [399, 279], cta: '升级 Max', credits: '每月 1500 次生成', features: ['Pro 全部功能', '多页面与后端数据接口', '团队协作与评论', '专属支持'], style: 'max', badge: '推荐' },
  { id: 'ent', name: '企业', desc: '定制规模、安全与集中管理', price: null, cta: '联系我们', credits: '按需定制', features: ['私有化部署', 'SSO 与权限管理', '审计日志', '专属客户成功经理'] },
];

const FAQ = [
  ['Atelier 是怎么工作的？', '每次对话是一条小流水线：Nova 判断要不要改、写出计划和图片需求；Mila 用 Cloudflare Workers AI 并行生成图片；Rex 用 Gemini 写出完整的 index.html；Quinn 在你的浏览器里把作品真正跑起来，发现报错就交回 Rex 修复一次。'],
  ['需要注册吗？我的项目存在哪？', '不需要。浏览器会生成一个匿名 ID，你的项目、对话、每个版本和作品写入的数据都存在 Cloudflare D1。换浏览器后项目列表看不到，但作品本身仍可通过分享链接访问。'],
  ['生成的作品能做什么、不能做什么？', '能做单页网站和小应用：多个区块、筛选、购物袋、预约表单、倒计时、数据保存都可以。目前不能调用外部 API、接入真实支付或登录，这些会以本地模拟的方式呈现。'],
  ['为什么有时候会慢一些？', '这个 Demo 使用 Gemini 免费额度。主模型被限流时会先等待重试，仍不可用才换成更轻的模型，所以偶尔会慢，或者质量略有波动。'],
  ['生成的代码归谁？可以导出吗？', '归你。在「代码」页可以看到完整源码，复制即可部署到任何静态托管服务。'],
  ['定价是真的吗？', '不是。这是笔试 Demo，定价只用来展示产品形态，Demo 期间全部免费，也没有接入任何支付。'],
];

const ICONS = {
  chat: '<path d="M4 5h16v10H9l-5 4z"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hl = (s) => esc(s).replace(/Atelier/g, '<span class="hl">Atelier</span>');

export function mountHome({ onRemix, onStart }) {
  // ----- stories + globe -----
  const card = document.getElementById('storyCard');
  let idx = 0;
  const globe = createGlobe(document.getElementById('globe'), { pins: STORIES, onPick: (i) => show(i) });
  function show(i) {
    idx = (i + STORIES.length) % STORIES.length;
    const s = STORIES[idx];
    globe.focus(idx);
    card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
    card.innerHTML = `
      <div class="story-shot"><img src="/showcase/${s.slug}.jpg" alt=""></div>
      <div class="story-who"><i style="background:${s.color}">${esc(s.name[0])}</i><div><b>${esc(s.name)}</b><span>${esc(s.role)} · ${esc(s.city)}</span></div></div>
      <p>“${esc(s.quote)}”</p>
      <button class="go wide" data-story="${s.slug}">打开这个作品 ↗</button>`;
    document.getElementById('storyDots').innerHTML = STORIES.map((x, j) => `<button class="${j === idx ? 'on' : ''}" data-i="${j}" style="--c:${x.color}" aria-label="${esc(x.city)}"></button>`).join('');
  }
  document.getElementById('storyPrev').onclick = () => show(idx - 1);
  document.getElementById('storyNext').onclick = () => show(idx + 1);
  document.getElementById('storyDots').onclick = (e) => { const i = e.target.dataset.i; if (i != null) show(+i); };
  card.onclick = (e) => { const slug = e.target.closest('[data-story]')?.dataset.story; if (slug) onRemix(slug, e.target.closest('button')); };
  show(0);
  let auto = setInterval(() => show(idx + 1), 7000);
  document.getElementById('stories').addEventListener('pointerenter', () => clearInterval(auto));
  document.getElementById('stories').addEventListener('pointerleave', () => { clearInterval(auto); auto = setInterval(() => show(idx + 1), 7000); });

  // ----- reviews: two rows drifting in opposite directions -----
  const reviewCard = (r) => `<article class="review">
    <svg viewBox="0 0 24 24" width="20" height="20" class="src">${ICONS[r.src]}</svg>
    <h3>${hl(r.title)}</h3><p>${esc(r.body)}</p>
    <div class="by"><i style="background:${r.color}">${esc(r.name[0])}</i><b>${esc(r.name)}</b><span>${esc(r.role)}</span></div></article>`;
  const half = Math.ceil(REVIEWS.length / 2);
  [REVIEWS.slice(0, half), REVIEWS.slice(half)].forEach((row, k) => {
    const html = row.map(reviewCard).join('');
    document.getElementById(`reviews${k}`).innerHTML = `<div class="track">${html}${html}</div>`;
  });

  // ----- pricing -----
  let yearly = true;
  const renderPlans = () => {
    document.getElementById('plans').innerHTML = PLANS.map((p) => `
      <div class="plan ${p.style ?? ''}">
        ${p.badge ? `<div class="badge">${p.badge}</div>` : ''}
        <h3>${p.name}</h3><p class="pdesc">${p.desc}</p>
        <div class="price">${p.price ? `${p.price[0] && yearly ? `<s>¥${p.price[0]}</s>` : ''}<b>¥${yearly ? p.price[1] : p.price[0]}</b><span>/ 月${p.price[0] && yearly ? '<br>按年付费' : ''}</span>` : '<b class="custom">定制方案</b>'}</div>
        <button class="plan-cta" data-plan="${p.id}">${p.cta}</button>
        <div class="credits">✦ ${p.credits}</div>
        <ul>${p.features.map((f) => `<li>${f}</li>`).join('')}</ul>
      </div>`).join('');
  };
  renderPlans();
  const sw = document.getElementById('billing');
  sw.onclick = () => { yearly = !yearly; sw.classList.toggle('on', yearly); renderPlans(); };
  document.getElementById('plans').onclick = (e) => {
    const id = e.target.closest('[data-plan]')?.dataset.plan;
    if (id) onStart(id);
  };

  // ----- FAQ -----
  document.getElementById('faqList').innerHTML = FAQ.map(([q, a], i) => `
    <details class="qa"${i === 0 ? ' open' : ''}><summary>${esc(q)}<i></i></summary><p>${esc(a)}</p></details>`).join('');
}
