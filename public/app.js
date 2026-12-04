// Atelier front end: a two-view SPA (home, workspace) with no build step.

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

import { AGENTS, mascot } from './mascots.js';
import { mountHome } from './home.js';
import { startMotion } from './motion.js';

// Quick prompts: brand sites, because they are cheap for the model to get
// right in one pass and look like real products when they land.
const EXAMPLES = [
  ['🍣 日料餐厅', '「鮨 · 白」高端 omakase 日料餐厅官网：主厨故事、季节套餐介绍，可选择日期、时段和人数在线订位'],
  ['🚲 电动单车', '「Orbit」城市电动自行车品牌官网：车型配色切换（主图跟着变）、参数对比表、预约试骑表单'],
  ['🏝 海岛民宿', '「潮汐 Tide」海岛精品民宿官网：房型展示、入住日期与人数选择、价格实时计算并提交预订'],
  ['🎨 插画作品集', '插画师「阿北」的个人作品集：按主题筛选的作品墙、点击放大的灯箱、约稿需求表单'],
];

// ---------- identity & api ----------

const owner = (() => {
  let o = localStorage.getItem('atelier.owner');
  if (!o) { o = crypto.randomUUID().replace(/-/g, ''); localStorage.setItem('atelier.owner', o); }
  return o;
})();

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'x-owner': owner, ...(opts.body ? { 'content-type': 'application/json' } : {}), ...opts.headers },
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).error; } catch {}
    const err = new Error(msg); err.status = res.status; throw err;
  }
  return res.headers.get('content-type')?.includes('json') ? res.json() : res.text();
}

// ---------- utilities ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function md(text) {
  const lines = esc(text).split('\n');
  let html = '', list = false, shots = [];
  const flushShots = () => { if (shots.length) { html += `<div class="shots">${shots.join('')}</div>`; shots = []; } };
  for (const raw of lines) {
    const img = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(raw.trim());
    if (img) { shots.push(`<img src="${img[2]}" alt="${img[1]}" loading="lazy">`); continue; }
    flushShots();
    const line = raw.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    const li = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (li) { if (!list) { html += '<ul>'; list = true; } html += `<li>${li[1]}</li>`; continue; }
    if (list) { html += '</ul>'; list = false; }
    if (line.trim()) html += `<p>${line}</p>`;
  }
  flushShots();
  return html + (list ? '</ul>' : '');
}

const ago = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return '刚刚';
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  return new Date(t).toLocaleDateString('zh-CN');
};

let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

function autosize(ta) {
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, 220) + 'px';
}

// ---------- routing ----------

function navigate(path, replace = false) {
  history[replace ? 'replaceState' : 'pushState']({}, '', path);
  render();
}
addEventListener('popstate', render);
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); navigate(a.getAttribute('href')); }
});

function render() {
  const m = location.pathname.match(/^\/project\/([\w-]+)/);
  $('#home').hidden = !!m;
  $('#workspace').hidden = !m;
  document.body.classList.toggle('in-workspace', !!m);
  if (m) openProject(m[1]); else showHome();
}

// ---------- home ----------

async function showHome() {
  S.projectId = null;
  $('#crumb').textContent = '';
  document.title = 'Atelier · 你的 AI 工作室';
  loadShowcase();
  const grid = $('#projectGrid');
  grid.innerHTML = '<div class="muted">加载中…</div>';
  let list = [];
  try { list = await api('/api/projects'); } catch { grid.innerHTML = '<div class="muted">加载失败</div>'; return; }
  $('#projCount').textContent = list.length ? `${list.length} 个` : '';
  if (!list.length) { grid.innerHTML = '<div class="empty-grid">还没有应用。从上面的输入框开始，或点一个示例。</div>'; return; }
  grid.innerHTML = list.map((p) => `
    <a class="card" href="/project/${p.id}" data-link>
      <div class="thumb">${p.latest ? `<iframe src="/raw/${p.id}" loading="lazy" tabindex="-1" sandbox="allow-scripts" title=""></iframe>` : '<div class="thumb-empty">尚未生成</div>'}</div>
      <div class="card-body"><b>${esc(p.title)}</b><span class="muted">v${p.latest} · ${ago(p.updated_at)}</span>
      <button class="icon-btn" data-del="${p.id}" title="删除">✕</button></div>
    </a>`).join('');
}

$('#projectGrid').addEventListener('click', async (e) => {
  const id = e.target.closest('[data-del]')?.dataset.del;
  if (!id) return;
  e.preventDefault(); e.stopPropagation();
  const btn = e.target.closest('[data-del]');
  if (btn.dataset.armed !== '1') { btn.dataset.armed = '1'; btn.textContent = '确认删除'; btn.classList.add('armed'); setTimeout(() => { btn.dataset.armed = ''; btn.textContent = '✕'; btn.classList.remove('armed'); }, 2500); return; }
  await api(`/api/projects/${id}`, { method: 'DELETE' });
  toast('已删除'); showHome();
});

// ---------- static home sections ----------

const ORDER = ['planner', 'artist', 'engineer', 'qa'];
$('#heroTeam').innerHTML = ORDER.map((a) => mascot(a, 64)).join('');
$('#orbit').innerHTML = ORDER.map((a) => mascot(a, 46).replace('class="mascot"', `class="mascot" data-agent="${a}"`)).join('');
$('#teamCards').innerHTML = ORDER.map((a) => {
  const x = AGENTS[a];
  return `<div class="agent-card"><div class="art" style="background:${x.card}">${mascot(a, 132)}</div>
    <h3>${x.name}</h3><div class="role" style="color:${x.card}">${x.role}</div><p>${x.blurb}</p></div>`;
}).join('');

let showcaseLoaded = false;
const SHOWCASE = {}; // slug -> project id

async function remix(id, el) {
  el?.classList.add('busy');
  try {
    const res = await api(`/api/projects/${id}/remix`, { method: 'POST' });
    navigate(`/project/${res.id}`);
  } catch (err) { toast(`打开失败：${err.message}`); } finally { el?.classList.remove('busy'); }
}

function focusStart() {
  scrollTo({ top: 0, behavior: 'smooth' });
  setTimeout(() => $('#startInput').focus({ preventScroll: true }), 400);
}

mountHome({
  onRemix: async (slug, el) => {
    if (!SHOWCASE[slug]) await loadShowcase();
    if (SHOWCASE[slug]) remix(SHOWCASE[slug], el);
  },
  onStart: (plan) => {
    if (plan !== 'free') toast('Demo 期间全部功能免费，直接开始就好');
    focusStart();
  },
});
$('#ctaStart').addEventListener('click', focusStart);
async function loadShowcase() {
  if (showcaseLoaded) return;
  const box = $('#showcase');
  let list = [];
  try { list = await api('/api/showcase'); } catch {}
  if (!list.length) { box.innerHTML = '<div class="show-empty">作品集准备中</div>'; return; }
  showcaseLoaded = true;
  list.forEach((x) => { SHOWCASE[x.slug] = x.id; });
  box.innerHTML = list.map((x) => `
    <button class="show" data-remix="${x.id}">
      <div class="show-frame"><img src="/showcase/${x.slug}.jpg" alt="${esc(x.title)}" loading="lazy"></div>
      <h3>${esc(x.title)}</h3><p>${esc(x.blurb)}</p>
    </button>`).join('');
}

$('#showcase').addEventListener('click', async (e) => {
  const card = e.target.closest('[data-remix]');
  if (!card || card.classList.contains('busy')) return;
  remix(card.dataset.remix, card);
});

document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-scroll]');
  if (!a) return;
  e.preventDefault();
  if (location.pathname !== '/') navigate('/');
  setTimeout(() => document.getElementById(a.dataset.scroll)?.scrollIntoView({ behavior: 'smooth' }), 50);
});
$('#myApps').addEventListener('click', () => setTimeout(() => $('#mine').scrollIntoView({ behavior: 'smooth' }), 80));

$('#chips').innerHTML = EXAMPLES.map(([label, prompt], i) => `<button type="button" class="chip" data-i="${i}">${label}</button>`).join('');
$('#chips').addEventListener('click', (e) => {
  const i = e.target.closest('.chip')?.dataset.i;
  if (i == null) return;
  $('#startInput').value = EXAMPLES[i][1]; autosize($('#startInput')); $('#startInput').focus();
});

$('#startForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('#startInput').value.trim();
  if (!text) return;
  const btn = e.submitter ?? $('#startForm button');
  btn.disabled = true;
  try {
    const { id } = await api('/api/projects', { method: 'POST' });
    S.pendingPrompt = text;
    $('#startInput').value = '';
    navigate(`/project/${id}`);
  } catch (err) { toast(`创建失败：${err.message}`); } finally { btn.disabled = false; }
});

// ---------- workspace state ----------

const S = {
  projectId: null, project: null, versions: [], shown: 0,
  running: false, pendingPrompt: null,
  code: '', codeVersion: 0, fixBudget: 1, qa: null,
};

async function openProject(id) {
  if (S.projectId === id && S.project) return;
  S.projectId = id; S.project = null; S.versions = []; S.shown = 0; S.code = ''; S.codeVersion = 0;
  $('#messages').innerHTML = '';
  $('#qaBar').hidden = true;
  setTab('preview');
  let data;
  try { data = await api(`/api/projects/${id}`); } catch (err) {
    $('#messages').innerHTML = err.status === 403
      ? `<div class="notice">这是别人的应用。<a href="/p/${id}">打开它</a>，可以在里面一键 Remix 到你的工作台。</div>`
      : `<div class="notice">找不到这个应用。<a href="/" data-link>回到首页</a></div>`;
    return;
  }
  if (S.projectId !== id) return;
  S.project = data.project; S.versions = data.versions;
  setTitle(data.project.title);
  for (const m of data.messages) addMessage(m);
  renderVersions();
  showVersion(data.project.latest);
  if (S.pendingPrompt) { const p = S.pendingPrompt; S.pendingPrompt = null; send(p); }
  else if (!data.messages.length) $('#chatInput').focus();
}

function setTitle(title) {
  $('#crumb').innerHTML = `<span class="sep">/</span>${esc(title)}`;
  document.title = `${title} · Atelier`;
}

// ---------- chat ----------

function msgEl({ role, agent, content, version }) {
  const el = document.createElement('div');
  if (role === 'user') {
    el.className = 'msg user';
    el.innerHTML = `<div class="bubble">${md(content)}</div>`;
    return el;
  }
  const key = AGENTS[agent] ? agent : 'planner';
  const a = AGENTS[key];
  el.className = `msg agent ${key}`;
  el.innerHTML = `<div class="avatar" style="background:${a.card}">${mascot(key, 40)}</div>
    <div class="body"><div class="who"><b>${a.name}</b><span style="color:${a.card}">${a.role}</span></div>
    <div class="bubble">${md(content)}</div>
    ${version ? `<button class="version-pill" data-show="${version}">查看 v${version}</button>` : ''}</div>`;
  return el;
}

function addMessage(m) {
  const el = msgEl(m);
  $('#messages').append(el);
  scrollChat();
  return el;
}

function scrollChat() {
  const box = $('#messages');
  box.scrollTop = box.scrollHeight;
}

$('#messages').addEventListener('click', (e) => {
  const v = e.target.closest('[data-show]')?.dataset.show;
  if (v) { showVersion(+v); setTab('preview'); }
});

function setSteps(active) {
  const steps = $('#steps');
  steps.hidden = !active;
  const who = { plan: 'planner', paint: 'artist', build: 'engineer', check: 'qa' }[active];
  $$('#orbit .mascot').forEach((m) => m.classList.toggle('active', m.dataset.agent === who));
  $('#emptyText').textContent = active ? { plan: 'Nova 正在规划…', paint: 'Mila 正在拍图…', build: 'Rex 正在写代码…', check: 'Quinn 正在检查…' }[active] : '作品会出现在这里';
  const order = ['plan', 'paint', 'build', 'check'];
  const idx = order.indexOf(active);
  $$('[data-step]', steps).forEach((s, i) => {
    s.className = i < idx ? 'done' : i === idx ? 'now' : '';
  });
}

function setRunning(on) {
  S.running = on;
  $('#sendBtn').disabled = on;
  $('#sendBtn').textContent = on ? '构建中…' : '发送';
  $('#chatInput').placeholder = on ? '团队正在工作…' : '描述要修改的地方，或问个问题…';
}

$('#chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#chatInput').value.trim();
  if (!text || S.running) return;
  $('#chatInput').value = ''; autosize($('#chatInput'));
  send(text);
});

for (const id of ['#chatInput', '#startInput']) {
  const ta = $(id);
  ta.addEventListener('input', () => autosize(ta));
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ta.form.requestSubmit(); }
  });
}

function send(text) {
  S.fixBudget = 1;
  addMessage({ role: 'user', content: text });
  return runTurn({ message: text });
}

function runFix(errors, count) {
  return runTurn({ kind: 'fix', errors, count });
}

// Streams one turn from /chat and renders each SSE event as it arrives.
async function runTurn(body) {
  const pid = S.projectId;
  setRunning(true);
  $('#qaBar').hidden = true;
  setSteps(body.kind === 'fix' ? 'build' : 'plan');
  let live = null, liveText = '', liveAgent = null, codeMsg = null, artMsg = null, lastVersion = null, failed = false;

  const startLive = (agent) => {
    liveAgent = agent; liveText = '';
    live = addMessage({ role: 'agent', agent, content: '' });
    $('.bubble', live).innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
  };

  try {
    const res = await fetch(`/api/projects/${pid}/chat`, {
      method: 'POST', headers: { 'x-owner': owner, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? res.status);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        if (!chunk.startsWith('data:')) continue;
        const ev = JSON.parse(chunk.slice(5));
        if (S.projectId !== pid) continue; // user navigated away; the server still finishes
        switch (ev.type) {
          case 'agent':
            if (ev.agent === 'artist') {
              setSteps('paint');
              artMsg = addMessage({ role: 'agent', agent: 'artist', content: '' });
              $('.bubble', artMsg).innerHTML = '<p>正在为这个作品拍图…</p><div class="shots"></div>';
            } else if (ev.agent === 'engineer') {
              setSteps('build');
              S.code = ''; S.codeVersion = 0;
              codeMsg = addMessage({ role: 'agent', agent: 'engineer', content: '' });
              $('.bubble', codeMsg).innerHTML = '<span class="writing">正在编写 <code>index.html</code> … <b>0</b> 行</span>';
              setTab('code');
            } else startLive(ev.agent);
            break;
          case 'briefs':
            if (artMsg) $('.shots', artMsg).innerHTML = ev.briefs.map((b) => `<div class="slot" data-slot="${esc(b.slot)}">${esc(b.slot)}</div>`).join('');
            scrollChat();
            break;
          case 'image': {
            const slot = artMsg && $(`.slot[data-slot="${CSS.escape(ev.image.slot)}"]`, artMsg);
            if (slot) slot.outerHTML = `<img src="${ev.image.url}" alt="${esc(ev.image.slot)}">`;
            break;
          }
          case 'text':
            liveText += ev.text;
            $('.bubble', live).innerHTML = md(liveText.replace(/\n?\s*ACTION:[\s\S]*$/i, '').replace(/\n?\s*ACTI?O?N?$/i, '')) || '<span class="typing"><i></i><i></i><i></i></span>';
            scrollChat();
            break;
          case 'restart':
            S.code = '';
            scheduleCode();
            toast(ev.reason);
            break;
          case 'code':
            S.code += ev.text;
            scheduleCode();
            if (codeMsg) $('.writing b', codeMsg).textContent = S.code.split('\n').length;
            break;
          case 'message':
            if (ev.agent === 'engineer' && codeMsg) { codeMsg.replaceWith(msgEl(ev)); codeMsg = null; }
            else if (ev.agent === 'artist' && artMsg) { artMsg.replaceWith(msgEl(ev)); artMsg = null; }
            else if (live && ev.agent === liveAgent) { live.replaceWith(msgEl(ev)); live = null; }
            scrollChat();
            break;
          case 'title':
            S.project.title = ev.title; setTitle(ev.title);
            break;
          case 'version':
            lastVersion = ev.n;
            break;
          case 'error':
            failed = true;
            live?.remove(); codeMsg?.remove(); artMsg?.remove();
            $('#messages').insertAdjacentHTML('beforeend', `<div class="notice error">${esc(ev.message)}</div>`);
            scrollChat();
            break;
        }
      }
    }
  } catch (err) {
    failed = true;
    $('#messages').insertAdjacentHTML('beforeend', `<div class="notice error">连接中断：${esc(err.message)}。已完成的版本不会丢失，刷新页面即可看到。</div>`);
  } finally {
    if (S.projectId === pid) {
      if (lastVersion) {
        await refreshVersions();
        setTab('preview');
        setSteps('check');
        showVersion(lastVersion, { check: true });
      } else setSteps(null);
      if (failed && !lastVersion) setSteps(null);
    }
    setRunning(false);
  }
}

// ---------- preview & QA ----------

const frame = $('#frame');
let checkState = null; // { version, errors[], warnings[], timer }

function showVersion(n, { check = false } = {}) {
  S.shown = n || 0;
  $('#emptyStage').hidden = !!n;
  frame.hidden = !n;
  $('#versionSelect').value = n || '';
  $('#qaBar').hidden = true;
  if (!n) { frame.removeAttribute('src'); $('#code').innerHTML = '<span class="muted">还没有代码</span>'; return; }
  clearTimeout(checkState?.timer);
  // The load event normally starts the check; the fallback covers a frame
  // whose load event never reaches us (seen in testing on a second turn).
  checkState = check ? { version: n, errors: [], warnings: [], timer: setTimeout(finishCheck, 9000) } : null;
  frame.src = `/raw/${S.projectId}/${n}?t=${Date.now()}`;
  if ($('[data-tab="code"]').classList.contains('on')) loadCode(n);
  if ($('[data-tab="data"]').classList.contains('on')) loadData();
}

frame.addEventListener('load', () => armCheck());
function armCheck() {
  if (!checkState) return;
  // Give the app a moment after load for timers and first interactions to throw.
  clearTimeout(checkState.timer);
  checkState.timer = setTimeout(finishCheck, 2200);
}

addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || e.data?.source !== 'atelier-app') return;
  const d = e.data;
  if (d.type === 'loaded') armCheck();
  if (d.type === 'error' && checkState) checkState.errors.push(d.message + (d.line ? ` (line ${d.line})` : ''));
  if (d.type === 'console-error' && checkState) checkState.warnings.push(d.message);
  if (d.type === 'synced') { flashSync(); if ($('[data-tab="data"]').classList.contains('on')) loadData(); }
  if (d.type === 'error' && !checkState) showQa('bad', `运行出错：${d.message}`, true);
});

function finishCheck() {
  const c = checkState; checkState = null;
  if (!c || c.version !== S.shown) return;
  setSteps(null);
  const errs = [...new Set(c.errors)];
  if (!errs.length) {
    const warn = c.warnings.length ? `（控制台有 ${c.warnings.length} 条 error 日志）` : '';
    showQa('ok', `Quinn：v${c.version} 已加载运行，没有报错${warn}`);
    return;
  }
  const list = errs.slice(0, 5).map((x) => `- ${x}`).join('\n');
  if ($('#autoFix').checked && S.fixBudget > 0) {
    S.fixBudget--;
    showQa('bad', `Quinn：发现 ${errs.length} 个运行错误，自动交给 Rex 修复…`);
    runFix(list, errs.length);
  } else {
    showQa('bad', `Quinn：v${c.version} 有 ${errs.length} 个运行错误：${errs[0]}`, true, list, errs.length);
  }
}

function showQa(kind, text, offerFix = false, list = null, count = 1) {
  const bar = $('#qaBar');
  bar.className = `qa-bar ${kind}`;
  bar.innerHTML = `<span>${kind === 'ok' ? '✓' : '⚠'} ${esc(text)}</span>${offerFix ? '<button class="small primary" id="fixBtn">让 Rex 修复</button>' : ''}`;
  bar.hidden = false;
  if (offerFix) $('#fixBtn').onclick = () => { if (!S.running) { bar.hidden = true; runFix(list ?? `- ${text}`, count); } };
}

let syncTimer;
function flashSync() {
  const b = $('#reloadBtn');
  b.dataset.sync = '1';
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { delete b.dataset.sync; }, 1200);
}

$('#reloadBtn').onclick = () => showVersion(S.shown);

$('#devices').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-w]');
  if (!b) return;
  $$('#devices button').forEach((x) => x.classList.toggle('on', x === b));
  $('#frameWrap').style.setProperty('--w', b.dataset.w);
  $('#frameWrap').classList.toggle('device', b.dataset.w !== '100%');
});

// ---------- tabs: code, data, versions ----------

function setTab(name) {
  $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  $$('.pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === name));
  if (name === 'code' && !S.running) loadCode(S.shown);
  if (name === 'data') loadData();
  if (name === 'versions') renderVersions();
}
$('.tabs').addEventListener('click', (e) => { const t = e.target.closest('[data-tab]')?.dataset.tab; if (t) setTab(t); });

let codeRaf = 0;
function scheduleCode() {
  if (codeRaf) return;
  codeRaf = requestAnimationFrame(() => {
    codeRaf = 0;
    const pre = $('#code');
    const atBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 80;
    pre.innerHTML = highlight(S.code);
    if (atBottom || S.running) pre.scrollTop = pre.scrollHeight;
  });
}

async function loadCode(n) {
  if (!n) return;
  if (S.codeVersion === n && S.code) { $('#code').innerHTML = highlight(S.code); return; }
  try {
    S.code = await api(`/api/projects/${S.projectId}/versions/${n}`);
    S.codeVersion = n;
    $('#code').innerHTML = highlight(S.code);
    $('#code').scrollTop = 0;
  } catch (err) { $('#code').textContent = `加载失败：${err.message}`; }
}

function highlight(src) {
  return src.split('\n').map((line) => {
    const h = esc(line)
      .replace(/(&lt;\/?)([\w-]+)/g, '$1<span class="t">$2</span>')
      .replace(/([\w-]+)=(&quot;.*?&quot;)/g, '<span class="a">$1</span>=<span class="s">$2</span>')
      .replace(/^(\s*)(\/\/.*)$/, '$1<span class="c">$2</span>');
    return `<span class="ln">${h || ' '}</span>`;
  }).join('');
}

async function loadData() {
  const box = $('#dataList');
  if (!S.projectId) return;
  let data;
  try { data = await api(`/api/projects/${S.projectId}/data`); } catch { box.innerHTML = '<div class="muted">加载失败</div>'; return; }
  const keys = Object.keys(data);
  if (!keys.length) { box.innerHTML = '<div class="empty-data">还没有数据。在预览里使用应用，写入的数据会出现在这里。</div>'; return; }
  box.innerHTML = keys.map((k) => {
    let v = data[k], pretty = v, count = '';
    try { const j = JSON.parse(v); pretty = JSON.stringify(j, null, 2); if (Array.isArray(j)) count = `${j.length} 项`; } catch {}
    return `<details class="kv"><summary><code>${esc(k)}</code><span class="muted">${count || `${v.length} 字符`}</span></summary><pre>${esc(pretty.slice(0, 20000))}</pre></details>`;
  }).join('');
}
$('#dataRefresh').onclick = loadData;
$('#copyCode').onclick = async () => {
  try { await navigator.clipboard.writeText(S.code); toast('代码已复制'); } catch { toast('复制失败，请手动选择'); }
};
$('#downloadCode').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([S.code], { type: 'text/html' }));
  a.download = `${(S.project?.title || 'index').replace(/[\/:*?"<>|]/g, '')}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('#dataClear').onclick = async (e) => {
  const b = e.currentTarget;
  if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = '确认清空？'; setTimeout(() => { b.dataset.armed = ''; b.textContent = '清空'; }, 2500); return; }
  await api(`/api/projects/${S.projectId}/data`, { method: 'DELETE' });
  b.dataset.armed = ''; b.textContent = '清空';
  toast('数据已清空'); loadData(); showVersion(S.shown);
};

async function refreshVersions() {
  const data = await api(`/api/projects/${S.projectId}`);
  S.project = data.project; S.versions = data.versions;
  renderVersions();
}

function renderVersions() {
  const sel = $('#versionSelect');
  sel.innerHTML = S.versions.length ? S.versions.map((v) => `<option value="${v.n}">v${v.n}${v.n === S.project?.latest ? '（最新）' : ''}</option>`).join('') : '<option value="">—</option>';
  sel.value = S.shown || '';
  $('#versionList').innerHTML = S.versions.length ? S.versions.map((v) => `
    <div class="version ${v.n === S.shown ? 'current' : ''}">
      <div class="vnum">v${v.n}</div>
      <div class="vbody"><div>${esc(v.note || '—')}</div><div class="muted">${ago(v.created_at)} · ${(v.size / 1024).toFixed(1)} KB${v.n === S.project?.latest ? ' · 最新' : ''}</div></div>
      <div class="vact"><button class="ghost small" data-preview="${v.n}">预览</button>${v.n !== S.project?.latest ? `<button class="ghost small" data-restore="${v.n}">回滚到此</button>` : ''}</div>
    </div>`).join('') : '<div class="empty-data">还没有版本</div>';
}
$('#versionSelect').onchange = (e) => showVersion(+e.target.value);
$('#versionList').addEventListener('click', async (e) => {
  const pv = e.target.closest('[data-preview]')?.dataset.preview;
  if (pv) { showVersion(+pv); setTab('preview'); return; }
  const rv = e.target.closest('[data-restore]')?.dataset.restore;
  if (rv && !S.running) {
    const { version } = await api(`/api/projects/${S.projectId}/restore`, { method: 'POST', body: JSON.stringify({ version: +rv }) });
    addMessage({ role: 'agent', agent: 'engineer', content: `已回滚：v${version} 是 v${rv} 的副本。`, version });
    await refreshVersions();
    showVersion(version); setTab('preview'); toast(`已回滚到 v${rv}`);
  }
});

// ---------- share ----------

$('#shareBtn').onclick = () => {
  if (!S.project?.latest) { toast('先生成一个版本再分享'); return; }
  const url = `${location.origin}/p/${S.projectId}`;
  $('#shareUrl').value = url;
  $('#openShare').href = url;
  $('#shareDialog').showModal();
};
$('#copyShare').onclick = async () => {
  try { await navigator.clipboard.writeText($('#shareUrl').value); toast('链接已复制'); }
  catch { $('#shareUrl').select(); document.execCommand('copy'); toast('链接已复制'); }
};

render();
startMotion();
