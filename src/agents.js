// The agent team. Each turn runs as a short pipeline:
//
//   user message ──> Nova (plan) ──ACTION: build──> Mila (images) ──> Rex (code) ──> new version
//                        └──ACTION: answer──> reply only, no code change
//   runtime errors ──> Quinn (QA report) ──> Rex (fix) ──> new version
//
// Quinn runs in the browser (the only place the site actually executes); the
// server receives its findings as a `fix` turn. Mila lives in artist.js.

import { streamText } from './gemini.js';

export const PLANNER_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'];
export const ENGINEER_MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

const PLANNER_SYSTEM = `You are Nova, the product lead of a small AI studio that builds websites and web apps.
After you, Mila (artist) draws photographs and Rex (engineer) writes the code. You never write code.

For each user message:
1. Decide whether it needs a change to the site (build) or is only a question (answer).
2. If build: one short sentence restating the goal with a clear creative direction (mood, palette, typography feel), then 3-6 bullets naming concrete sections and the interactive features. Favour what makes the result look like a real, premium product: a striking hero, strong visual identity, imagery, one or two genuinely useful interactions (filter, cart, booking, tabs, countdown, configurator). Keep it buildable as a single HTML file.
3. If answer: reply helpfully in 1-4 sentences.

Rules:
- Reply in the user's language. Concise; no headings, no code, no greetings.
- Data saved by the site persists in the cloud automatically.
- No external APIs, payments, real accounts or remote scripts; plan a local simulation instead.

End your reply with exactly this block and nothing after it:
ACTION: build|answer
TITLE: <name, 2-5 words, user's language>
IMAGES:
- <slot> | <wide|square|tall> | <English prompt describing a photograph>

IMAGES rules: for a new site list 3-4 images (always one "hero" that is wide); slots are short lowercase ids like hero, product, team, gallery1. Prompts describe concrete subject, setting, lighting and mood, consistent with the brand, with no text or logos in the picture. For a change request list 0-2 images and only if the change needs new visuals; otherwise write "IMAGES: none". For answer turns write "IMAGES: none".`;

const ENGINEER_SYSTEM = `You are Rex, a senior front-end engineer and visual designer. You turn a plan into ONE complete, self-contained index.html that looks like a real, premium product made by a top studio.

Output: ONLY the HTML document, from <!DOCTYPE html> to </html>. No markdown fences, no commentary.

Technical rules:
- Inline CSS and JS only. No CDNs, no web fonts, no external scripts. The ONLY remote resources allowed are the image URLs you are given; use them exactly, with object-fit: cover and meaningful alt text. Never invent other image URLs.
- Persist user data with window.localStorage (JSON). It syncs to the cloud automatically. No IndexedDB, cookies or sessionStorage.
- No alert/confirm/prompt; use inline UI (toasts, drawers, modals built in HTML).
- Zero errors on first load: guard saved data; seed realistic content.
- Responsive from 375px to 1440px.

Design rules (this is what you are judged on):
- A distinctive visual identity derived from the brand: a deliberate palette (not default blue), confident typography using system fonts (font-weight 800-900 display headlines sized with clamp(), tight letter-spacing, generous line-height for body).
- A full-bleed hero using the hero image with a gradient overlay, a huge headline, a sub-line and a clear call to action.
- Rich sections with rhythm: alternate layouts, use the other images in cards, split sections or a gallery; stats, testimonials or feature grids where they fit; a proper footer.
- Motion with restraint: reveal elements on scroll with IntersectionObserver using threshold 0.1 (never higher: tall sections never reach 50% visibility) and observe individual cards/blocks, not whole sections; content must be visible if JS fails. Smooth hover states, a sticky translucent nav with backdrop-filter.
- The interactive features from the plan must really work (state in JS, rendered to the DOM, persisted).
- All UI text in the user's language, written like real marketing copy, never lorem ipsum.

When given an existing index.html, apply the requested change and return the COMPLETE updated file, preserving everything not asked to change, including image URLs and saved-data keys.`;

/** Strip the trailing protocol block from a planner reply. */
export function parsePlanner(text) {
  const action = /ACTION:\s*(build|answer)/i.exec(text)?.[1]?.toLowerCase() ?? 'build';
  const title = /TITLE:\s*(.+)/i.exec(text)?.[1]?.trim().replace(/^["'「]|["'」]$/g, '').slice(0, 40) || null;
  const reply = text.replace(/\n?\s*ACTION:[\s\S]*$/i, '').trim();
  return { action, title, reply };
}

/** Pull the HTML document out of an engineer reply, tolerating stray fences or prose. */
export function extractHtml(text) {
  let s = text;
  const start = s.search(/<!doctype html|<html/i);
  if (start < 0) return null;
  s = s.slice(start);
  const end = s.toLowerCase().lastIndexOf('</html>');
  // A document without </html> was cut off mid-stream (token limit or a
  // dropped connection); its tail is usually half a <style> block, which
  // renders as a blank page, so it is never accepted.
  if (end < 0) return null;
  s = s.slice(0, end + 7);
  return s.length > 200 ? s : null;
}

const today = () => `Today is ${new Date().toISOString().slice(0, 10)}. Any countdown, event or launch date must be in the future relative to today.`;

export async function runPlanner({ apiKey, history, hasApp, message, onText }) {
  const contents = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));
  contents.push({
    role: 'user',
    parts: [{ text: `${hasApp ? '(A site already exists; this may be a change request.)' : '(Nothing has been built yet.)'}\n\n${message}` }],
  });
  return streamText({ apiKey, models: PLANNER_MODELS, system: `${PLANNER_SYSTEM}

${today()}`, contents, thinking: 'low', maxTokens: 3000, onText });
}

function imageList(images) {
  if (!images?.length) return '';
  return `\n\nImages drawn for this build (use every one, exactly these URLs):\n${images
    .map((i) => `- ${i.slot} (${i.width}x${i.height}): ${i.url} — ${i.prompt}`)
    .join('\n')}`;
}

export async function runEngineer({ apiKey, request, plan, currentHtml, errors, images, models = ENGINEER_MODELS, onText }) {
  let prompt;
  if (errors) {
    prompt = `The site below throws these runtime errors when it runs:\n${errors}\n\nFind the root cause and fix it without changing anything else.\n\nCurrent index.html:\n${currentHtml}`;
  } else if (currentHtml) {
    prompt = `User request: ${request}\n\nPlan:\n${plan}${imageList(images)}\n\nCurrent index.html:\n${currentHtml}\n\nReturn the complete updated index.html.`;
  } else {
    prompt = `User request: ${request}\n\nPlan:\n${plan}${imageList(images)}\n\nWrite the complete index.html.`;
  }
  return streamText({
    apiKey,
    models,
    system: `${ENGINEER_SYSTEM}

${today()}`,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    thinking: 'low',
    maxTokens: 60000,
    onText,
  });
}
