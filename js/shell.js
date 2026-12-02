// Nyxa — coque de l'application (rail, colonne latérale, contenu)
import { html, render, icon, avatar, $, $$ } from './ui.js';
import * as db from './store.js';

export const VIEWS = [
  { id: 'home', label: 'Accueil', icon: 'home' },
  { id: 'community', label: 'Communauté', icon: 'chat' },
  { id: 'cases', label: 'Dossiers OSINT', icon: 'folder' },
  { id: 'brain', label: 'Cerveau', icon: 'brain' },
  { id: 'tools', label: 'Outils', icon: 'tool' },
  { id: 'ai', label: 'IA locale', icon: 'ai' },
  { id: 'learn', label: 'Apprendre', icon: 'book' },
];

export const me = () => db.get('me', 'profile') || {};
export const identity = () => db.get('me', 'identity');

let current = 'home';
const loaders = {
  home: () => import('./views/home.js'),
  community: () => import('./views/community.js'),
  cases: () => import('./views/cases.js'),
  brain: () => import('./views/brain.js'),
  tools: () => import('./views/tools.js'),
  ai: () => import('./views/ai.js'),
  learn: () => import('./views/learn.js'),
  profile: () => import('./views/profile.js'),
  settings: () => import('./views/settings.js'),
};
let cleanup = null;

export function drawShell() {
  const p = me();
  render(document.getElementById('app'), html`
  <div class="shell">
    <aside class="rail" aria-label="Navigation">
      <div class="eye-logo" id="railEye" title="Nyxa"></div>
      <div class="sep"></div>
      ${VIEWS.map(v => html`<button class="rbtn" data-go="${v.id}" aria-label="${v.label}">${icon(v.icon)}<span class="tip">${v.label}</span></button>`)}
      <div class="spacer"></div>
      <button class="rbtn" data-go="settings" aria-label="Réglages et synchro">${icon('gear')}<span class="tip">Réglages & synchro</span></button>
      <button class="rbtn" id="lockBtn" aria-label="Verrouiller">${icon('lock')}<span class="tip">Verrouiller</span></button>
      <button class="rbtn" data-go="profile" aria-label="Mon profil" style="background:none">${avatar(p, 46, p.status || 'online')}<span class="tip">Mon profil</span></button>
    </aside>
    <div class="main" id="main"></div>
  </div>`);
  import('./eye.js').then(m => m.mountEye($('#railEye'), { size: 40, mini: true }));
  $$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  $('#lockBtn').onclick = () => { db.lock(); location.hash = ''; location.reload(); };
  db.hasPassword().then(h => { const b = $('#lockBtn'); if (b) b.hidden = !h; });
}

export async function go(id, arg) {
  if (!loaders[id]) id = 'home';
  current = id;
  const h = '#' + id + (arg ? '/' + encodeURIComponent(arg) : '');
  if (location.hash !== h) history.replaceState(null, '', h);
  $$('.rbtn[data-go]').forEach(b => b.classList.toggle('on', b.dataset.go === id));
  document.body.classList.remove('nav-open');
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const mod = await loaders[id]();
  const main = $('#main');
  main.innerHTML = '';
  cleanup = await mod.mount(main, arg) || null;
}
export const currentView = () => current;

// Construit side + content ; renvoie les éléments
export function layout(main, { side, sideTitle, title, sub, actions, body, members }) {
  render(main, html`
    <aside class="side ${side ? '' : 'none'}">
      ${side ? html`<header>${sideTitle || ''}</header><nav>${side}</nav>${meBar()}` : html`<header>Nyxa</header><nav>${VIEWS.map(v => html`<button class="chan" data-go2="${v.id}">${icon(v.icon)} ${v.label}</button>`)}</nav>${meBar()}`}
    </aside>
    <section class="content">
      <div class="topbar">
        <button class="ibtn menu-btn" id="menuBtn" aria-label="Menu">${icon('menu')}</button>
        <span class="title">${title || ''}</span><span class="sub">${sub || ''}</span>
        <div class="act">${actions || ''}</div>
      </div>
      <div class="body-slot" style="flex:1;min-height:0;display:flex">${body || ''}</div>
    </section>
    ${members ? html`<aside class="members">${members}</aside>` : ''}`);
  $('#menuBtn', main).onclick = () => document.body.classList.toggle('nav-open');
  $$('[data-go2]', main).forEach(b => b.onclick = () => go(b.dataset.go2));
  $$('[data-go]', main).forEach(b => b.onclick = () => go(b.dataset.go));
  document.body.onclick = e => { if (document.body.classList.contains('nav-open') && !e.target.closest('.rail,.side,#menuBtn')) document.body.classList.remove('nav-open'); };
  return { side: $('.side nav', main), content: $('.body-slot', main), top: $('.topbar', main) };
}
function meBar() {
  const p = me();
  return html`<div class="me-bar">${avatar(p, 34, p.status || 'online')}<div style="min-width:0"><div class="n">${p.name || 'Anonyme'}</div><div class="t">${p.handle || ''}</div></div><button class="ibtn" data-go="settings" style="margin-left:auto" aria-label="Réglages">${icon('gear')}</button></div>`;
}
// Page simple défilante
export function page(inner) { return html`<div class="page"><div class="wrap">${inner}</div></div>`; }
