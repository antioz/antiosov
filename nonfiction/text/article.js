// Рендерер статей «нехудожественных текстов», созданных в админке (общий для страницы текста и предпросмотра).
// Правила простого текста: абзацы разделяются пустой строкой; «## » — раздел (h2), «### » — подраздел (h3),
// «> » — отступление сбоку (aside), «- » — пункт списка, «![подпись](ссылка)» — иллюстрация, *звёздочки* — курсив.
window.renderArticle = function (text) {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inline = s => esc(s).replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  const blocks = String(text || '').replace(/\r\n/g, '\n').split(/\n{2,}/);
  let html = '', list = [];
  const flushList = () => { if (list.length) { html += '<ul>' + list.map(li => `<li>${inline(li)}</li>`).join('') + '</ul>'; list = []; } };
  for (const raw of blocks) {
    const b = raw.trim(); if (!b) continue;
    const lines = b.split('\n');
    let m;
    if (lines.length === 1 && (m = /^!\[([^\]]*)\]\((https?:\/\/\S+)\)$/.exec(lines[0]))) {
      flushList();
      html += `<figure><img src="${esc(m[2])}" alt="${esc(m[1])}" loading="lazy">${m[1] ? `<figcaption>${inline(m[1])}</figcaption>` : ''}</figure>`;
      continue;
    }
    if (!b.includes('\n') && /^###\s/.test(b)) { flushList(); html += `<h3>${inline(b.slice(4))}</h3>`; continue; }
    if (!b.includes('\n') && /^##\s/.test(b)) { flushList(); html += `<h2>${inline(b.slice(3))}</h2>`; continue; }
    if (lines.every(l => /^>\s?/.test(l))) { flushList(); html += `<aside>${lines.map(l => inline(l.replace(/^>\s?/, ''))).join('<br>')}</aside>`; continue; }
    if (lines.every(l => /^-\s+/.test(l))) { lines.forEach(l => list.push(l.replace(/^-\s+/, ''))); continue; }
    flushList();
    html += `<p>${lines.map(inline).join('<br>')}</p>`;
  }
  flushList();
  return html;
};
