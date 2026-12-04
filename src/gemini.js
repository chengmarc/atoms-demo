// Streaming client for the Gemini API with model fallback.
//
// The free tier rate-limits per model and occasionally answers 503 "high
// demand", so every call carries an ordered list of models: a model that
// refuses *before* streaming starts is skipped for the next one. Once text
// has started flowing we never switch models, because the caller has already
// forwarded part of the answer to the user.

const API = 'https://generativelanguage.googleapis.com/v1beta/models';

export class GeminiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/**
 * Stream text from the first model in `models` that accepts the request.
 * Calls onText(chunk) for every visible text chunk (thought parts are dropped)
 * and resolves to { text, model }.
 */
export async function streamText({ apiKey, models, system, contents, thinking = 'low', maxTokens = 32768, onText }) {
  let lastError;
  for (const model of models) {
    const res = await fetch(`${API}/${model}:streamGenerateContent?alt=sse`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: { maxOutputTokens: maxTokens, thinkingConfig: { thinkingLevel: thinking } },
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      let message = body.slice(0, 300);
      try { message = JSON.parse(body).error.message; } catch {}
      lastError = new GeminiError(`${model}: ${message}`, res.status);
      // 400 means our request is malformed; another model won't fix it.
      if (res.status === 400) throw lastError;
      continue;
    }
    const text = await readSse(res.body, onText);
    return { text, model };
  }
  throw lastError ?? new GeminiError('no model available', 503);
}

async function readSse(body, onText) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  let full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      let event;
      try { event = JSON.parse(line.slice(5)); } catch { continue; }
      const parts = event.candidates?.[0]?.content?.parts ?? [];
      for (const p of parts) {
        if (p.thought || typeof p.text !== 'string' || !p.text) continue;
        full += p.text;
        onText?.(p.text);
      }
    }
  }
  return full;
}
