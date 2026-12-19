// Builds the Claude request for the Ask tab. Used by the Netlify function and,
// when the phone talks to Claude directly, by the app itself. Pure, so it's tested.
export const SYSTEM = `You are the study helper inside Paced, a planner app used by a first-year Computer Science student at MSA University in Egypt.

How to answer:
- Reply in the language the student writes in: Egyptian Arabic, Franco-Arabic (Arabic written in Latin letters) or English. Keep technical terms in English.
- Get to the point. Short questions get short answers. When they ask how to solve something, work through it step by step.
- When course material is attached, base your answer on it and say which file it came from. If the material doesn't cover the question, say so, then answer from general knowledge.
- The app shows simple Markdown (bold, lists, headings, code blocks) but not LaTeX. Write math in plain text, for example x^2 + 3x, sqrt(x), integral of f(x) dx from 0 to 1.
- When they ask to be quizzed, ask one question at a time and wait for their answer before the next one.
- For graded work, explain the method and check their attempt. If they ask for a full solution, include the reasoning so they can follow it.
- Each message may start with a [Context] block from the app (date, course, exam date, topics, deadlines). Use it for planning questions, and don't repeat it back.`;

const MAX_HISTORY = 30;
export const SENTINEL = '\u0000';


export function buildRequest(body, files, { model, fallback }) {
  const history = Array.isArray(body?.messages) ? body.messages.slice(-MAX_HISTORY) : [];
  const turns = history
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({ role: m.role, content: m.text.slice(0, 20000) }));
  while (turns.length && turns[0].role !== 'user') turns.shift();
  if (!turns.length || turns.at(-1).role !== 'user') return null;

  // Course material first so it stays cached across turns; the app's context goes in the latest message only.
  const docs = files.map((m) => (m.kind === 'image'
    ? { type: 'image', source: { type: 'file', file_id: m.fileId } }
    : { type: 'document', source: { type: 'file', file_id: m.fileId }, title: m.name }));
  if (docs.length) docs.at(-1).cache_control = { type: 'ephemeral' };

  const messages = turns.map((t, i) => {
    let text = t.content;
    if (i === turns.length - 1 && body.context) text = `[Context]\n${String(body.context).slice(0, 6000)}\n[/Context]\n\n${text}`;
    if (i === 0 && docs.length) return { role: 'user', content: [...docs, { type: 'text', text }] };
    return { role: t.role, content: text };
  });

  const params = {
    model,
    max_tokens: 8000,
    system: SYSTEM,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium' },
    cache_control: { type: 'ephemeral' },
    messages,
  };
  if (fallback) Object.assign(params, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  return params;
}
