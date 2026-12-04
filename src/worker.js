import { runPlanner, runEngineer, parsePlanner, extractHtml, ENGINEER_MODELS } from './agents.js';
import { bridgeScript, injectBridge } from './bridge.js';
import { parseImageBriefs, drawImage } from './artist.js';

// Visitors have no accounts (the brief asks for none). Each browser makes a
// random owner id and sends it as X-Owner; it is a capability, not a login.
// Anyone with the id can edit, anyone with a project id can run its app.

const APP_SANDBOX = 'sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads';
const KV_VALUE_LIMIT = 200_000;
const KV_PROJECT_LIMIT = 2_000_000;
const HISTORY_TURNS = 12;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      const res = await route(request, env, ctx, url);
      if (res) return res;
      return env.ASSETS.fetch(request);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'internal error' }, 500);
    }
  },
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

const now = () => Date.now();
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

async function route(request, env, ctx, url) {
  const p = url.pathname;
  const m = request.method;
  let r;

  if ((r = p.match(/^\/img\/([\w]+)(?:\.jpg)?$/)) && m === 'GET') {
    const row = await env.DB.prepare('SELECT data FROM images WHERE id = ?').bind(r[1]).first();
    if (!row) return new Response('Not found', { status: 404 });
    return new Response(new Uint8Array(row.data), {
      headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable', 'access-control-allow-origin': '*' },
    });
  }

  if (p === '/api/showcase' && m === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT s.project_id AS id, s.slug, s.blurb, p.title FROM showcase s JOIN projects p ON p.id = s.project_id ORDER BY s.sort',
    ).all();
    return json(results, 200, { 'cache-control': 'public, max-age=300' });
  }

  // Data API used by generated apps (opaque origin, hence CORS).
  if ((r = p.match(/^\/api\/kv\/([\w-]+)$/))) {
    if (m === 'OPTIONS') return new Response(null, { headers: CORS });
    if (m === 'GET') return json(await loadKv(env, r[1]), 200, CORS);
    if (m === 'POST') return json(await writeKv(env, r[1], await request.json()), 200, CORS);
  }

  if (p === '/api/projects' && m === 'GET') {
    const owner = ownerOf(request);
    const { results } = await env.DB.prepare(
      'SELECT id, title, latest, updated_at FROM projects WHERE owner = ? ORDER BY updated_at DESC LIMIT 60',
    ).bind(owner).all();
    return json(results);
  }

  if (p === '/api/projects' && m === 'POST') {
    const owner = ownerOf(request);
    const id = newId();
    await env.DB.prepare('INSERT INTO projects (id, owner, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .bind(id, owner, now(), now()).run();
    return json({ id });
  }

  if ((r = p.match(/^\/api\/projects\/([\w-]+)$/))) {
    const project = await ownedProject(env, r[1], request);
    if (m === 'GET') {
      const [messages, versions] = await Promise.all([
        env.DB.prepare('SELECT id, role, agent, content, version, created_at FROM messages WHERE project_id = ? ORDER BY id').bind(project.id).all(),
        env.DB.prepare('SELECT n, note, length(html) AS size, created_at FROM versions WHERE project_id = ? ORDER BY n DESC').bind(project.id).all(),
      ]);
      return json({ project, messages: messages.results, versions: versions.results });
    }
    if (m === 'DELETE') {
      await env.DB.batch(['projects', 'messages', 'versions', 'kv', 'images'].map((t) =>
        env.DB.prepare(`DELETE FROM ${t} WHERE ${t === 'projects' ? 'id' : 'project_id'} = ?`).bind(project.id)));
      return json({ ok: true });
    }
  }

  if ((r = p.match(/^\/api\/projects\/([\w-]+)\/versions\/(\d+)$/)) && m === 'GET') {
    const project = await ownedProject(env, r[1], request);
    const row = await env.DB.prepare('SELECT html FROM versions WHERE project_id = ? AND n = ?').bind(project.id, +r[2]).first();
    if (!row) throw new HttpError(404, 'no such version');
    return new Response(row.html, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }

  if ((r = p.match(/^\/api\/projects\/([\w-]+)\/restore$/)) && m === 'POST') {
    const project = await ownedProject(env, r[1], request);
    const { version } = await request.json();
    const row = await env.DB.prepare('SELECT html FROM versions WHERE project_id = ? AND n = ?').bind(project.id, +version).first();
    if (!row) throw new HttpError(404, 'no such version');
    const n = await saveVersion(env, project.id, row.html, `回滚到 v${version}`);
    await addMessage(env, project.id, 'agent', 'engineer', `已回滚：v${n} 是 v${version} 的副本。`, n);
    return json({ version: n });
  }

  if ((r = p.match(/^\/api\/projects\/([\w-]+)\/data$/))) {
    const project = await ownedProject(env, r[1], request);
    if (m === 'GET') return json(await loadKv(env, project.id));
    if (m === 'DELETE') {
      await env.DB.prepare('DELETE FROM kv WHERE project_id = ?').bind(project.id).run();
      return json({ ok: true });
    }
  }

  // Anyone with a share link may copy the app into their own workspace.
  if ((r = p.match(/^\/api\/projects\/([\w-]+)\/remix$/)) && m === 'POST') {
    const owner = ownerOf(request);
    const src = await env.DB.prepare('SELECT id, title, latest FROM projects WHERE id = ?').bind(r[1]).first();
    if (!src || !src.latest) throw new HttpError(404, 'nothing to remix');
    const v = await env.DB.prepare('SELECT html FROM versions WHERE project_id = ? AND n = ?').bind(src.id, src.latest).first();
    const id = newId();
    await env.DB.prepare('INSERT INTO projects (id, owner, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, owner, `${src.title}（Remix）`, now(), now()).run();
    // Copy the conversation so the visitor sees how the team built it.
    await env.DB.prepare(
      'INSERT INTO messages (project_id, role, agent, content, version, created_at) SELECT ?, role, agent, content, NULL, created_at FROM messages WHERE project_id = ? ORDER BY id',
    ).bind(id, src.id).run();
    const n = await saveVersion(env, id, v.html, `Remix 自 ${src.title}`);
    await addMessage(env, id, 'agent', 'planner', `这是「${src.title}」的副本（v${n}），已放进你的工作台，数据从空白开始。想改哪里，直接告诉我。`, n);
    return json({ id });
  }

  if ((r = p.match(/^\/api\/projects\/([\w-]+)\/chat$/)) && m === 'POST') {
    const project = await ownedProject(env, r[1], request);
    const body = await request.json();
    return streamTurn(env, ctx, project, body, url.origin);
  }

  // The generated app itself, sandboxed into an opaque origin.
  if ((r = p.match(/^\/raw\/([\w-]+)(?:\/(\d+))?\/?$/))) {
    const project = await env.DB.prepare('SELECT id, latest FROM projects WHERE id = ?').bind(r[1]).first();
    const n = r[2] ? +r[2] : project?.latest;
    const row = project && n ? await env.DB.prepare('SELECT html FROM versions WHERE project_id = ? AND n = ?').bind(project.id, n).first() : null;
    if (!row) return new Response('Not found', { status: 404 });
    const data = await loadKv(env, project.id);
    const html = injectBridge(row.html, bridgeScript({ projectId: project.id, origin: url.origin, data }));
    return new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': APP_SANDBOX,
        // no-transform keeps Cloudflare from injecting its analytics beacon,
        // which fails CORS from the sandbox and pollutes the app's console.
        'cache-control': 'no-store, no-transform',
      },
    });
  }

  if ((r = p.match(/^\/p\/([\w-]+)\/?$/))) {
    const project = await env.DB.prepare('SELECT id, title, latest FROM projects WHERE id = ?').bind(r[1]).first();
    if (!project?.latest) return new Response('Not found', { status: 404 });
    return new Response(sharePage(project), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }

  return null;
}

function ownerOf(request) {
  const owner = request.headers.get('x-owner') ?? '';
  if (!/^[\w-]{16,64}$/.test(owner)) throw new HttpError(401, 'missing owner id');
  return owner;
}

async function ownedProject(env, id, request) {
  const owner = ownerOf(request);
  const project = await env.DB.prepare('SELECT id, owner, title, latest, created_at, updated_at FROM projects WHERE id = ?').bind(id).first();
  if (!project) throw new HttpError(404, 'project not found');
  if (project.owner !== owner) throw new HttpError(403, 'not your project');
  delete project.owner;
  return project;
}

async function addMessage(env, projectId, role, agent, content, version = null) {
  await env.DB.prepare('INSERT INTO messages (project_id, role, agent, content, version, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(projectId, role, agent, content, version, now()).run();
}

async function saveVersion(env, projectId, html, note) {
  // latest+1 computed inside the UPDATE so two racing turns can't reuse a number.
  const row = await env.DB.prepare('UPDATE projects SET latest = latest + 1, updated_at = ? WHERE id = ? RETURNING latest')
    .bind(now(), projectId).first();
  await env.DB.prepare('INSERT INTO versions (project_id, n, html, note, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(projectId, row.latest, html, note, now()).run();
  return row.latest;
}

async function loadKv(env, projectId) {
  const { results } = await env.DB.prepare('SELECT k, v FROM kv WHERE project_id = ?').bind(projectId).all();
  return Object.fromEntries(results.map((x) => [x.k, x.v]));
}

async function writeKv(env, projectId, changes) {
  if (!changes || typeof changes !== 'object') throw new HttpError(400, 'expected an object');
  const exists = await env.DB.prepare('SELECT 1 FROM projects WHERE id = ?').bind(projectId).first();
  if (!exists) throw new HttpError(404, 'project not found');
  const entries = Object.entries(changes).slice(0, 200);
  for (const [k, v] of entries) {
    if (k.length > 200 || (v !== null && (typeof v !== 'string' || v.length > KV_VALUE_LIMIT))) throw new HttpError(413, `value too large: ${k}`);
  }
  const used = await env.DB.prepare('SELECT coalesce(sum(length(v)), 0) AS n FROM kv WHERE project_id = ?').bind(projectId).first();
  const incoming = entries.reduce((s, [, v]) => s + (v?.length ?? 0), 0);
  if (used.n + incoming > KV_PROJECT_LIMIT) throw new HttpError(413, 'project storage full');
  await env.DB.batch(entries.map(([k, v]) => v === null
    ? env.DB.prepare('DELETE FROM kv WHERE project_id = ? AND k = ?').bind(projectId, k)
    : env.DB.prepare('INSERT INTO kv (project_id, k, v, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (project_id, k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at')
      .bind(projectId, k, v, now())));
  return { ok: true, written: entries.length };
}

// One chat turn, streamed to the browser as server-sent events:
//   {type:'agent', agent}  an agent starts speaking
//   {type:'text', text}    planner/QA prose
//   {type:'code', text}    engineer output (raw HTML as it is written)
//   {type:'message', ...}  the agent's final persisted message
//   {type:'version', n}    a new version is saved and can be previewed
//   {type:'title', title}  the project got its name
//   {type:'error', message}
//   {type:'end'}
// The turn runs under waitUntil so a closed tab doesn't lose a finished
// version; writes to a disconnected stream are ignored.
function streamTurn(env, ctx, project, body, origin) {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const enc = new TextEncoder();
  let open = true;
  const send = (event) => {
    if (!open) return;
    writer.write(enc.encode(`data: ${JSON.stringify(event)}\n\n`)).catch(() => { open = false; });
  };
  const ping = setInterval(() => open && writer.write(enc.encode(': ping\n\n')).catch(() => { open = false; }), 10_000);

  const work = (async () => {
    try {
      await runTurn(env, project, body, send, origin);
    } catch (err) {
      console.error(err);
      const msg = err.status === 429 ? 'Gemini 免费额度已达上限，请稍后再试。' : `出错了：${err.message}`;
      send({ type: 'error', message: msg });
    } finally {
      clearInterval(ping);
      send({ type: 'end' });
      if (open) writer.close().catch(() => {});
    }
  })();
  ctx.waitUntil(work);

  return new Response(readable, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' },
  });
}

async function runTurn(env, project, body, send, origin) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured');

  const current = project.latest
    ? (await env.DB.prepare('SELECT html FROM versions WHERE project_id = ? AND n = ?').bind(project.id, project.latest).first())?.html
    : null;

  // QA-triggered repair: skip planning, go straight to the engineer.
  if (body.kind === 'fix') {
    if (!current) throw new HttpError(400, 'nothing to fix');
    const errors = String(body.errors ?? '').slice(0, 4000);
    const report = `运行检查发现 ${String(body.count ?? 1)} 个错误，已交给 Rex 修复：\n${errors}`;
    send({ type: 'agent', agent: 'qa' });
    send({ type: 'text', text: report });
    await addMessage(env, project.id, 'agent', 'qa', report);
    send({ type: 'message', role: 'agent', agent: 'qa', content: report });
    await build(env, project, send, { apiKey, currentHtml: current, errors, note: '自动修复运行错误' });
    return;
  }

  const message = String(body.message ?? '').trim().slice(0, 4000);
  if (!message) throw new HttpError(400, 'empty message');
  const { results: history } = await env.DB.prepare(
    `SELECT role, content FROM (SELECT id, role, content FROM messages WHERE project_id = ? AND (role = 'user' OR agent = 'planner') ORDER BY id DESC LIMIT ${HISTORY_TURNS}) ORDER BY id`,
  ).bind(project.id).all();
  await addMessage(env, project.id, 'user', null, message);

  send({ type: 'agent', agent: 'planner' });
  const planned = await runPlanner({ apiKey, history, hasApp: !!current, message, onText: (text) => send({ type: 'text', text }) });
  const { action, title, reply } = parsePlanner(planned.text);
  await addMessage(env, project.id, 'agent', 'planner', reply);
  send({ type: 'message', role: 'agent', agent: 'planner', content: reply, model: planned.model });

  if (title && (!project.latest || project.title === '未命名应用')) {
    await env.DB.prepare('UPDATE projects SET title = ?, updated_at = ? WHERE id = ?').bind(title, now(), project.id).run();
    send({ type: 'title', title });
  }
  if (action === 'answer' && current) return;

  const briefs = parseImageBriefs(planned.text);
  const images = briefs.length ? await paint(env, project, send, briefs, origin) : [];
  await build(env, project, send, { apiKey, request: message, plan: reply, currentHtml: current, images, note: message.slice(0, 80) });
}

// Mila draws every brief in parallel. A failed image is dropped rather than
// failing the turn: the engineer can still build a good page with fewer.
async function paint(env, project, send, briefs, origin) {
  send({ type: 'agent', agent: 'artist' });
  send({ type: 'briefs', briefs });
  const started = now();
  const settled = await Promise.allSettled(briefs.map(async (b) => {
    const img = await drawImage(env, project.id, b, origin);
    send({ type: 'image', image: img });
    return img;
  }));
  const images = settled.filter((x) => x.status === 'fulfilled').map((x) => x.value);
  settled.filter((x) => x.status === 'rejected').forEach((x) => console.error('image failed', x.reason));
  const secs = Math.round((now() - started) / 1000);
  const content = images.length
    ? `画好了 ${images.length} 张图（${secs}s，Flux）：\n${images.map((i) => `![${i.slot}](${i.url})`).join('\n')}`
    : '这次没能生成图片，Rex 会先用配色和排版完成页面。';
  await addMessage(env, project.id, 'agent', 'artist', content);
  send({ type: 'message', role: 'agent', agent: 'artist', content });
  return images;
}

async function build(env, project, send, { apiKey, request, plan, currentHtml, errors, images, note }) {
  send({ type: 'agent', agent: 'engineer' });
  const started = now();
  // A cut-off document is retried on the next model in the chain; the
  // browser restarts its code view on 'restart'.
  let out, html = null, models = ENGINEER_MODELS;
  while (!html && models.length) {
    out = await runEngineer({ apiKey, request, plan, currentHtml, errors, images, models, onText: (text) => send({ type: 'code', text }) });
    html = extractHtml(out.text);
    models = models.slice(models.indexOf(out.model) + 1);
    if (!html && models.length) {
      console.error(`incomplete html from ${out.model} (${out.text.length} chars), retrying`);
      send({ type: 'restart', reason: `${out.model} 输出不完整，换 ${models[0]} 重写` });
    }
  }
  if (!html) {
    const content = '这次生成的输出不是完整的 HTML，没有保存新版本。请换个说法再试一次。';
    await addMessage(env, project.id, 'agent', 'engineer', content);
    send({ type: 'message', role: 'agent', agent: 'engineer', content });
    return;
  }
  const n = await saveVersion(env, project.id, html, note);
  const lines = html.split('\n').length;
  const secs = Math.round((now() - started) / 1000);
  const content = `${errors ? '已修复' : currentHtml ? '已更新' : '已完成'} index.html → v${n}（${lines} 行，${(html.length / 1024).toFixed(1)} KB，用时 ${secs}s，${out.model}）`;
  await addMessage(env, project.id, 'agent', 'engineer', content, n);
  send({ type: 'message', role: 'agent', agent: 'engineer', content, version: n });
  send({ type: 'version', n });
}

function sharePage(project) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const id = esc(project.id);
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(project.title)} · Atelier</title><link rel="icon" href="/favicon.svg">
<style>html,body{margin:0;height:100%;background:#fff}iframe{border:0;width:100%;height:100%;display:block}
.badge{position:fixed;right:14px;bottom:14px;display:flex;gap:6px;align-items:center;font:500 12px/1 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:rgba(17,17,20,.86);color:#fff;border-radius:999px;padding:6px 6px 6px 12px;box-shadow:0 6px 20px rgba(0,0,0,.18);backdrop-filter:blur(8px)}
.badge a,.badge button{color:#fff;text-decoration:none;font:inherit}.badge button{background:#6d5efc;border:0;border-radius:999px;padding:6px 10px;cursor:pointer}</style></head>
<body><iframe src="/raw/${id}" sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads" title="${esc(project.title)}"></iframe>
<div class="badge"><a href="/" target="_blank">用 Atelier 制作</a><button id="remix">Remix</button></div>
<script>
document.getElementById('remix').onclick=async function(){
  var o=localStorage.getItem('atelier.owner');if(!o){o=crypto.randomUUID().replace(/-/g,'');localStorage.setItem('atelier.owner',o)}
  this.textContent='复制中…';
  var r=await fetch('/api/projects/${id}/remix',{method:'POST',headers:{'x-owner':o}});
  if(r.ok){location.href='/project/'+(await r.json()).id}else{this.textContent='失败'}
};
</script></body></html>`;
}
