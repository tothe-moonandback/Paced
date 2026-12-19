// Small Markdown renderer for chat answers. Escapes everything first, so model
// output can never inject HTML.
import { esc } from './util.js';

function inline(s) {
  return s
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<i>$2</i>');
}

export function md(src) {
  const out = [];
  const parts = String(src).split(/```/);
  parts.forEach((part, i) => {
    if (i % 2) { out.push(`<pre><code>${esc(part.replace(/^[\w+-]*\n/, ''))}</code></pre>`); return; }
    let list = null;
    const flush = () => { if (list) { out.push(`<${list.tag}>${list.items.map((x) => `<li>${x}</li>`).join('')}</${list.tag}>`); list = null; } };
    let para = [];
    const endPara = () => { if (para.length) { out.push(`<p>${para.join('<br>')}</p>`); para = []; } };
    for (const raw of part.split('\n')) {
      const line = esc(raw);
      let m;
      if (!raw.trim()) { endPara(); flush(); continue; }
      if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) { endPara(); flush(); out.push(`<h4>${inline(m[2])}</h4>`); continue; }
      if ((m = /^\s*[-*\u2022]\s+(.*)$/.exec(line)) || (m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
        endPara();
        const tag = /^\s*\d/.test(raw) ? 'ol' : 'ul';
        if (list && list.tag !== tag) flush();
        (list ||= { tag, items: [] }).items.push(inline(m[1]));
        continue;
      }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(raw)) { endPara(); flush(); out.push('<hr>'); continue; }
      flush();
      para.push(inline(line));
    }
    endPara(); flush();
  });
  return out.join('');
}
