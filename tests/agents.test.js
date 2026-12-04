import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlanner, extractHtml } from '../src/agents.js';
import { bridgeScript, injectBridge } from '../src/bridge.js';

test('parsePlanner strips the protocol lines and reads action and title', () => {
  const r = parsePlanner('做一个计数器。\n- 加减\n- 重置\nACTION: build\nTITLE: 「极简计数器」');
  assert.equal(r.action, 'build');
  assert.equal(r.title, '极简计数器');
  assert.equal(r.reply, '做一个计数器。\n- 加减\n- 重置');
});

test('parsePlanner defaults to build when the model forgets the protocol', () => {
  const r = parsePlanner('Sure, here is the plan.');
  assert.equal(r.action, 'build');
  assert.equal(r.title, null);
});

test('parsePlanner recognises answer-only turns', () => {
  assert.equal(parsePlanner('数据存在云端。\nACTION: answer\nTITLE: x').action, 'answer');
});

test('extractHtml removes fences and prose around the document', () => {
  const doc = `<!DOCTYPE html><html><head></head><body>${'x'.repeat(300)}</body></html>`;
  assert.equal(extractHtml('Here you go:\n```html\n' + doc + '\n```\nEnjoy!'), doc);
});

test('extractHtml rejects output without a document', () => {
  assert.equal(extractHtml('I cannot do that.'), null);
});

test('injectBridge puts the bridge before any app script', () => {
  const html = '<!DOCTYPE html><html><head><script>app()</script></head><body></body></html>';
  const out = injectBridge(html, bridgeScript({ projectId: 'p1', origin: 'https://x', data: {} }));
  assert.ok(out.indexOf('localStorage') < out.indexOf('app()'));
});

test('bridge data cannot close its script tag', () => {
  const s = bridgeScript({ projectId: 'p1', origin: 'https://x', data: { k: '</script><script>alert(1)</script>' } });
  assert.equal(s.match(/<\/script>/g).length, 1);
});

import { parseImageBriefs } from '../src/artist.js';

test('parseImageBriefs reads slot, shape and prompt, capped at four', () => {
  const text = 'plan\nACTION: build\nTITLE: x\nIMAGES:\n- hero | wide | misty mountains\n- cup | square | a cup\n- a | tall | 1\n- b | wide | 2\n- c | wide | 3';
  const b = parseImageBriefs(text);
  assert.equal(b.length, 4);
  assert.deepEqual(b[0], { slot: 'hero', shape: 'wide', prompt: 'misty mountains' });
});

test('parseImageBriefs returns nothing for "IMAGES: none"', () => {
  assert.deepEqual(parseImageBriefs('ACTION: answer\nTITLE: x\nIMAGES: none'), []);
});

test('extractHtml rejects a document cut off before </html>', () => {
  assert.equal(extractHtml(`<!DOCTYPE html><html><head><style>body{opacity:0;${'x'.repeat(300)}`), null);
});
