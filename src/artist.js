// Mila, the artist: turns the planner's image briefs into real photographs
// with Workers AI, so generated sites carry imagery instead of flat gradients.
// Gemini's image models have no free-tier quota; Workers AI has a daily free
// allocation on the Cloudflare account, which is why images come from here.

const PRIMARY = '@cf/black-forest-labs/flux-2-klein-4b';
const FALLBACK = '@cf/black-forest-labs/flux-1-schnell'; // square only, but rarely busy

// Both sides must be multiples of 16 for Flux 2.
export const SHAPES = {
  wide: [1024, 576],
  square: [768, 768],
  tall: [640, 832],
};

export const MAX_IMAGES = 4;

/** Parse "- slot | wide | prompt" lines from the planner's IMAGES block. */
export function parseImageBriefs(text) {
  const block = /IMAGES:\s*([\s\S]*)$/i.exec(text)?.[1] ?? '';
  const briefs = [];
  for (const line of block.split('\n')) {
    const m = /^\s*[-*]\s*([\w-]+)\s*\|\s*(wide|square|tall)\s*\|\s*(.+)$/i.exec(line);
    if (m) briefs.push({ slot: m[1].toLowerCase(), shape: m[2].toLowerCase(), prompt: m[3].trim() });
  }
  return briefs.slice(0, MAX_IMAGES);
}

async function runFlux(ai, prompt, [width, height]) {
  try {
    const form = new FormData();
    form.append('prompt', prompt);
    form.append('width', String(width));
    form.append('height', String(height));
    const req = new Response(form);
    const out = await ai.run(PRIMARY, { multipart: { body: req.body, contentType: req.headers.get('content-type') } });
    return { b64: out.image, width, height };
  } catch (err) {
    console.error('flux-2 failed, falling back', err);
    const out = await ai.run(FALLBACK, { prompt, steps: 6 });
    return { b64: out.image, width: 1024, height: 1024 };
  }
}

const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Draw one brief and store it; resolves to { slot, shape, prompt, url, width, height }. */
export async function drawImage(env, projectId, brief, origin) {
  const styled = `${brief.prompt}. Professional photography, high detail, natural light, no text, no watermark.`;
  const { b64, width, height } = await runFlux(env.AI, styled, SHAPES[brief.shape] ?? SHAPES.wide);
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  await env.DB.prepare('INSERT INTO images (id, project_id, prompt, width, height, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, projectId, brief.prompt, width, height, b64ToBytes(b64), Date.now()).run();
  return { ...brief, url: `${origin}/img/${id}.jpg`, width, height };
}
