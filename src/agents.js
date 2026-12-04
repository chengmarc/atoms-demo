// The agent team. Each turn runs as a short pipeline:
//
//   user message ──> Planner ──(ACTION: build)──> Engineer ──> new version
//                        └──(ACTION: answer)──> reply only, no code change
//   runtime errors ──> QA report ──> Engineer (fix) ──> new version
//
// The QA step itself runs in the browser (it is the only place the app
// actually executes); the server receives its findings as a `fix` turn.

import { streamText } from './gemini.js';

export const PLANNER_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'];
export const ENGINEER_MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

const PLANNER_SYSTEM = `You are Nova, the product planner in a small AI team that builds web apps for the user.
Another agent (Rex, the engineer) writes the code after you; you never write code yourself.

For each user message:
1. Decide whether it needs a code change (build) or is only a question/chat about the app (answer).
2. If build: reply with ONE short sentence restating the goal, then a plan of 3-6 bullet points naming concrete features, screens or changes. For a new app, include sensible extras the user would expect (empty states, sample data, search/filter, responsive layout) but keep scope buildable in a single HTML file.
3. If answer: reply helpfully in 1-4 sentences.

Rules:
- Reply in the same language the user writes in.
- Be concise; no headings, no code, no greetings.
- Data the app saves persists in the cloud automatically; you may promise persistence.
- The app cannot call external APIs, load remote scripts, or have real user accounts. If the user asks for those, plan a local simulation and say so in one clause.

End your reply with exactly these two lines and nothing after them:
ACTION: build|answer
TITLE: <app name, 2-5 words, in the user's language>`;

const ENGINEER_SYSTEM = `You are Rex, a senior front-end engineer. You turn a plan into ONE complete, self-contained, production-quality index.html.

Hard requirements:
- Output ONLY the HTML document, starting with <!DOCTYPE html> and ending with </html>. No markdown fences, no commentary.
- Everything inline: CSS in <style>, JS in <script>. NO external resources at all: no CDNs, no web fonts, no remote images, no fetch to other sites (the app runs offline in a sandbox). Use inline SVG or emoji for icons and CSS gradients/shapes for imagery.
- Persist all user data with window.localStorage (JSON.stringify/parse). It is transparently synced to the cloud, so data survives reloads and devices. Never use IndexedDB, cookies or sessionStorage for data.
- Do not use alert/confirm/prompt; build inline UI instead.
- Must work on first load with no errors: guard against missing/corrupt saved data, and seed realistic sample data on first run when the app is empty, so it looks alive.
- Responsive (works at 375px and 1440px wide). Use a coherent modern visual style: a clear type scale, generous spacing, one accent color, subtle borders/shadows, hover and focus states, smooth but short transitions.
- Use the user's language for all UI text.
- Keep code readable: small functions, one render path driven from a single state object.

When given an existing index.html, apply the requested change and return the COMPLETE updated file, preserving everything that was not asked to change, including saved-data keys so the user's existing data still loads.`;

/** Strip the trailing ACTION/TITLE protocol lines from a planner reply. */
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
  s = end >= 0 ? s.slice(0, end + 7) : s; // an unterminated document is still worth showing
  return s.length > 200 ? s : null;
}

export async function runPlanner({ apiKey, history, hasApp, message, onText }) {
  const contents = history.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));
  contents.push({
    role: 'user',
    parts: [{ text: `${hasApp ? '(An app already exists; this may be a change request.)' : '(No app exists yet.)'}\n\n${message}` }],
  });
  return streamText({ apiKey, models: PLANNER_MODELS, system: PLANNER_SYSTEM, contents, thinking: 'low', maxTokens: 2048, onText });
}

export async function runEngineer({ apiKey, request, plan, currentHtml, errors, onText }) {
  let prompt;
  if (errors) {
    prompt = `The app below throws these runtime errors when it runs:\n${errors}\n\nFind the root cause and fix it without changing anything else.\n\nCurrent index.html:\n${currentHtml}`;
  } else if (currentHtml) {
    prompt = `User request: ${request}\n\nPlan:\n${plan}\n\nCurrent index.html:\n${currentHtml}\n\nReturn the complete updated index.html.`;
  } else {
    prompt = `User request: ${request}\n\nPlan:\n${plan}\n\nWrite the complete index.html.`;
  }
  return streamText({
    apiKey,
    models: ENGINEER_MODELS,
    system: ENGINEER_SYSTEM,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    thinking: 'low',
    maxTokens: 60000,
    onText,
  });
}
