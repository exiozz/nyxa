// Nyxa — petits utilitaires d'interface
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Gabarit sûr : les valeurs interpolées sont échappées sauf si raw()
const RAW = Symbol('raw');
export const raw = s => ({ [RAW]: String(s) });
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) {
      const v = vals[i];
      if (v == null || v === false) return;
      if (Array.isArray(v)) out += v.map(x => (x && x[RAW] !== undefined ? x[RAW] : esc(x))).join('');
      else out += v[RAW] !== undefined ? v[RAW] : esc(v);
    }
  });
  return raw(out);
}
export const str = h => (h && h[RAW] !== undefined ? h[RAW] : esc(h));
export function render(el, h) { el.innerHTML = str(h); return el; }

export function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), kind === 'err' ? 6000 : 3500);
}

export function modal(content, onMount) {
  const m = $('#modal');
  render(m, html`<div class="dlg" role="dialog" aria-modal="true">${content}</div>`);
  m.hidden = false;
  const close = () => { m.hidden = true; m.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  m.onclick = e => { if (e.target === m) close(); };
  $$('[data-close]', m).forEach(b => b.onclick = close);
  onMount?.(m.firstElementChild, close);
  return close;
}
export function confirmBox(text, okLabel = 'Confirmer', danger = false) {
  return new Promise(res => {
    modal(html`<h2>Confirmation</h2><p>${text}</p><div class="row" style="justify-content:flex-end"><button class="btn ghost" data-close>Annuler</button><button class="btn ${danger ? 'danger' : 'pri'}" id="cOk">${okLabel}</button></div>`,
      (d, close) => { $('#cOk', d).onclick = () => { close(); res(true); }; $$('[data-close]', d).forEach(b => b.addEventListener('click', () => res(false))); });
  });
}
export function promptBox(title, { label = '', value = '', type = 'text', placeholder = '' } = {}) {
  return new Promise(res => {
    modal(html`<h2>${title}</h2><form id="pf"><label>${label}</label><input type="${type}" id="pv" value="${value}" placeholder="${placeholder}" autocomplete="off"><div class="row" style="justify-content:flex-end;margin-top:14px"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn pri">OK</button></div></form>`,
      (d, close) => {
        const i = $('#pv', d); i.focus(); i.select();
        $('#pf', d).onsubmit = e => { e.preventDefault(); close(); res(i.value); };
        $$('[data-close]', d).forEach(b => b.addEventListener('click', () => res(null)));
      });
  });
}

export async function copy(text, label = 'Copié') {
  try { await navigator.clipboard.writeText(text); toast(label + ' ✓', 'ok'); }
  catch { toast('Copie impossible', 'err'); }
}
export function download(name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export const fmtDate = t => new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
export const fmtTime = t => {
  const d = new Date(t), now = new Date();
  return d.toDateString() === now.toDateString() ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : fmtDate(t);
};
export const fmtSize = n => n < 1024 ? n + ' o' : n < 1048576 ? (n / 1024).toFixed(1) + ' Ko' : (n / 1048576).toFixed(1) + ' Mo';

// Couleur stable depuis une chaîne
export function hue(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; }

export function avatar(p, size = 40, status) {
  const name = p?.name || '?';
  const bg = p?.color || `hsl(${hue(p?.fp || name)} 60% 50%)`;
  const inner = p?.avatar ? html`<img src="${p.avatar}" alt="">` : html`${name.trim().slice(0, 1).toUpperCase()}`;
  return html`<span class="avatar" style="width:${size}px;height:${size}px;background:${bg};font-size:${Math.round(size * .42)}px">${inner}${status ? html`<i class="status-dot st-${status}"></i>` : ''}</span>`;
}

// Redimensionne une image en dataURL (avatar, bannière, pièce jointe) — supprime aussi les métadonnées
export function imageToDataUrl(file, max = 256, quality = .85) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL('image/webp', quality));
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

const P = {
  home: '<path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  chat: '<path d="M4 4h16v12H8l-4 4z"/>',
  folder: '<path d="M3 6a1 1 0 0 1 1-1h6l2 2h8a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  tool: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  ai: '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 7V3M8 13h.01M16 13h.01M9 17h6"/>',
  book: '<path d="M4 4h7a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-5a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h5z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-5-6.7"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
  img: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  brain: '<path d="M9.5 3a3 3 0 0 0-3 3 3 3 0 0 0-2.5 4.5A3.5 3.5 0 0 0 5 17a3 3 0 0 0 4.5 3.5V3zM14.5 3a3 3 0 0 1 3 3 3 3 0 0 1 2.5 4.5A3.5 3.5 0 0 1 19 17a3 3 0 0 1-4.5 3.5V3z"/><path d="M9.5 8H8M14.5 8H16M9.5 13H7.5M14.5 13h2"/>',
  graph: '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7 6h10M6 8l5 8M18 8l-5 8"/>',
};
export const icon = n => raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`);
