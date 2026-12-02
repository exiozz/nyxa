// Profil façon Discord : avatar, bannière, statut, bio, badges, liens
import * as db from '../store.js';
import { layout, page, me, drawShell } from '../shell.js';
import { html, render, $, $$, toast, avatar, imageToDataUrl, modal, raw, fmtDate } from '../ui.js';

const STATUSES = { online: 'En ligne', idle: 'Absent', dnd: 'Ne pas déranger', invisible: 'Invisible' };
export const BADGES = [
  ['🌑', 'Membre'], ['🛡️', 'OPSEC'], ['🔎', 'OSINT'], ['💻', 'Dev'], ['🏴', 'CTF'], ['🧠', 'Apprenti'],
  ['🎮', 'Roblox'], ['🐧', 'Linux'], ['🔐', 'Crypto'], ['🕵️', 'Enquêteur'], ['⚡', 'Rapide'], ['👁️', 'Veilleur'],
];

// Ce qui est partagé avec les autres (jamais les clés privées)
export function publicProfile(p = me()) {
  const { name, handle, fp, sigPub, dhPub, status, customStatus, bio, color, banner, avatar: av, badges, pronouns, links, joined, accent } = p;
  return { name, handle, fp, sigPub, dhPub, status: status === 'invisible' ? 'offline' : status, customStatus, bio, color, banner, avatar: av, badges, pronouns, links, joined, accent };
}

// Profil reçu d'un pair : on ne garde que des valeurs sûres (pas d'URL externe = pas de fuite d'IP)
const IMG_RE = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const COLOR_RE = /^(#[0-9a-fA-F]{6}|hsl\(\d{1,3} \d{1,3}% \d{1,3}%\))$/;
const s = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
export function sanitizeProfile(p) {
  if (!p || typeof p !== 'object') return null;
  return {
    name: s(p.name, 32) || 'Anonyme', handle: s(p.handle, 48), fp: s(p.fp, 32).replace(/[^a-z0-9]/g, ''),
    sigPub: s(p.sigPub, 200), dhPub: s(p.dhPub, 200),
    status: ['online', 'idle', 'dnd', 'offline'].includes(p.status) ? p.status : 'online',
    customStatus: s(p.customStatus, 60), bio: s(p.bio, 400), pronouns: s(p.pronouns, 20),
    color: COLOR_RE.test(p.color || '') ? p.color : '', accent: COLOR_RE.test(p.accent || '') ? p.accent : '',
    avatar: typeof p.avatar === 'string' && p.avatar.length < 200000 && IMG_RE.test(p.avatar) ? p.avatar : '',
    banner: typeof p.banner === 'string' && p.banner.length < 400000 && IMG_RE.test(p.banner) ? p.banner : '',
    badges: Array.isArray(p.badges) ? p.badges.filter(b => BADGES.some(x => x[0] === b)).slice(0, 8) : [],
    links: Array.isArray(p.links) ? p.links.map(l => s(l, 100)).slice(0, 5) : [],
    joined: +p.joined || 0,
  };
}

export function profileCard(p, extra = '') {
  const bannerStyle = p.banner ? `background-image:url(${JSON.stringify(p.banner).slice(1, -1)})` : `background:${p.accent || p.color || '#5a3fd0'}`;
  return html`<div class="pcard">
    <div class="banner" style="${bannerStyle}"></div>
    <div class="body">
      <span class="av">${avatar(p, 88, p.status && p.status !== 'offline' ? p.status : null)}</span>
      <div class="name">${p.name || 'Anonyme'}</div>
      <div class="tag">${p.handle || ''}${p.pronouns ? ' · ' + p.pronouns : ''}</div>
      ${p.customStatus ? html`<div class="small" style="margin-top:6px">💬 ${p.customStatus}</div>` : ''}
      ${p.badges?.length ? html`<div class="badges">${p.badges.map(b => html`<span title="${(BADGES.find(x => x[0] === b) || [, ''])[1]}">${b}</span>`)}</div>` : ''}
      <div class="box">
        ${p.bio ? html`<div class="small" style="font-weight:700;text-transform:uppercase;color:var(--muted)">À propos</div><p style="white-space:pre-wrap;margin:4px 0 10px">${p.bio}</p>` : ''}
        ${p.links?.length ? html`<div class="small" style="font-weight:700;text-transform:uppercase;color:var(--muted)">Liens</div>${p.links.map(l => html`<div class="small mono">${l}</div>`)}<div style="height:8px"></div>` : ''}
        <div class="small" style="font-weight:700;text-transform:uppercase;color:var(--muted)">Empreinte de clé</div>
        <div class="mono small" style="word-break:break-all">${(p.fp || '').match(/.{1,4}/g)?.join(' ')}</div>
        ${p.joined ? html`<div class="small dim" style="margin-top:6px">Sur Nyxa depuis le ${fmtDate(p.joined).split(' ')[0]}</div>` : ''}
        ${extra}
      </div>
    </div></div>`;
}
export function showProfile(p, extra) { modal(html`${profileCard(p, extra)}<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost" data-close>Fermer</button></div>`); }

export async function mount(main) {
  const { content } = layout(main, { title: 'Mon profil', sub: 'visible par les membres de tes espaces' });
  const p = structuredClone(me());
  p.badges ||= []; p.links ||= [];
  const draw = () => {
    render(content, page(html`<div class="row" style="align-items:flex-start;gap:20px">
      <div style="flex:1;min-width:280px" class="card">
        <h2>Modifier</h2>
        <label>Nom affiché</label><input type="text" id="name" value="${p.name}" maxlength="32">
        <label>Identifiant</label><div class="out small">${p.handle}</div>
        <div class="row" style="margin-top:4px"><span class="small dim">Le #xxxx vient de ta clé : impossible à usurper.</span></div>
        <label>Pronoms</label><input type="text" id="pronouns" value="${p.pronouns || ''}" maxlength="20">
        <label>Statut</label><select id="status">${Object.entries(STATUSES).map(([k, v]) => html`<option value="${k}" ${p.status === k ? raw('selected') : ''}>${v}</option>`)}</select>
        <label>Statut personnalisé</label><input type="text" id="customStatus" value="${p.customStatus || ''}" maxlength="60" placeholder="en train de pivoter sur un domaine…">
        <label>À propos</label><textarea id="bio" maxlength="400">${p.bio || ''}</textarea>
        <label>Liens (un par ligne)</label><textarea id="links" maxlength="400" style="min-height:60px">${p.links.join('\n')}</textarea>
        <label>Avatar</label>
        <div class="row"><label class="btn sm" style="margin:0;text-transform:none;letter-spacing:0;font-size:.85rem;color:inherit">Choisir une image<input type="file" id="av" accept="image/*" hidden></label>${p.avatar ? html`<button class="btn ghost sm" id="avDel">Retirer</button>` : ''}<input type="color" id="color" value="${toHex(p.color)}" title="Couleur de l'avatar"></div>
        <label>Bannière</label>
        <div class="row"><label class="btn sm" style="margin:0;text-transform:none;letter-spacing:0;font-size:.85rem;color:inherit">Choisir une image<input type="file" id="bn" accept="image/*" hidden></label>${p.banner ? html`<button class="btn ghost sm" id="bnDel">Retirer</button>` : ''}<input type="color" id="accent" value="${toHex(p.accent || '#5a3fd0')}" title="Couleur de bannière"></div>
        <p class="small dim">Les métadonnées (EXIF, GPS) des images sont supprimées automatiquement.</p>
        <label>Badges</label>
        <div class="row">${BADGES.map(([e, n]) => html`<button class="react ${p.badges.includes(e) ? 'mine' : ''}" data-b="${e}" title="${n}">${e} ${n}</button>`)}</div>
        <div class="row" style="margin-top:16px"><button class="btn grd" id="save">Enregistrer</button></div>
      </div>
      <div style="flex:0 1 360px;position:sticky;top:0">${profileCard(p)}</div>
    </div>`));
    const bind = (id, key = id) => { const e = $('#' + id); e.oninput = () => { p[key] = e.value; refresh(); }; };
    ['name', 'pronouns', 'customStatus', 'bio'].forEach(k => bind(k));
    $('#status').onchange = e => { p.status = e.target.value; refresh(); };
    $('#links').oninput = e => { p.links = e.target.value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 5); refresh(); };
    $('#color').oninput = e => { p.color = e.target.value; refresh(); };
    $('#accent').oninput = e => { p.accent = e.target.value; refresh(); };
    $('#av').onchange = async e => { if (e.target.files[0]) { p.avatar = await imageToDataUrl(e.target.files[0], 192); draw(); } };
    $('#bn').onchange = async e => { if (e.target.files[0]) { p.banner = await imageToDataUrl(e.target.files[0], 720, .8); draw(); } };
    $('#avDel')?.addEventListener('click', () => { p.avatar = ''; draw(); });
    $('#bnDel')?.addEventListener('click', () => { p.banner = ''; draw(); });
    $$('[data-b]').forEach(b => b.onclick = () => { const e = b.dataset.b; p.badges = p.badges.includes(e) ? p.badges.filter(x => x !== e) : [...p.badges, e].slice(0, 8); draw(); });
    $('#save').onclick = async () => {
      if (!p.name.trim()) return toast('Nom requis', 'err');
      p.name = p.name.trim();
      p.handle = p.name.toLowerCase().replace(/[^a-z0-9_.]/g, '') + '#' + p.fp.slice(0, 4);
      await db.put('me', p); toast('Profil enregistré', 'ok');
      document.dispatchEvent(new CustomEvent('nyxa:profile'));
      drawShell(); (await import('../shell.js')).go('profile');
    };
  };
  const refresh = () => { const col = content.querySelector('.wrap > .row > div:last-child'); if (col) render(col, profileCard(p)); };
  draw();
}
function toHex(c) {
  if (!c) return '#7c5cff';
  if (c.startsWith('#')) return c;
  const m = c.match(/hsl\((\d+)\s+(\d+)%\s+(\d+)%\)/);
  if (!m) return '#7c5cff';
  const [h, s, l] = [m[1] / 360, m[2] / 100, m[3] / 100];
  const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return '#' + f(0) + f(8) + f(4);
}
