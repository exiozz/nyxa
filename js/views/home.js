// Accueil : tableau de bord
import * as db from '../store.js';
import { layout, go, me } from '../shell.js';
import { html, render, $, $$, avatar, fmtTime, icon } from '../ui.js';
import { progress, level } from './learn.js';
import * as sync from '../sync.js';
import * as C from '../comm.js';

export async function mount(main) {
  const { content } = layout(main, { title: 'Accueil' });
  C.start().catch(() => {});
  const p = me(), pr = progress(), [lv, ic] = level(pr.pct);
  const cases = db.all('cases').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  const recent = db.all('msgs').filter(m => m.fp !== p.fp && !C.blocked(m.fp)).sort((a, b) => b.ts - a.ts).slice(0, 5);
  const host = document.createElement('div'); host.className = 'page'; content.append(host);
  render(host, html`<div class="wrap">
    <div class="hero"><div class="row">${avatar(p, 64, p.status || 'online')}<div><div class="muted small">Bon retour,</div><h1 style="margin:0">${p.name}</h1><div class="mono small dim">${p.handle}</div></div>
      <div style="margin-left:auto;text-align:right"><div class="small muted">Score OPSEC</div><div style="font-size:1.8rem;font-weight:800;font-family:var(--mono)" class="grad">${pr.pct}%</div><div class="small dim">${lv}</div></div></div></div>
    <div class="grid">
      ${[['community', 'chat', 'Communauté', 'Espaces chiffrés en P2P, fil, MP'], ['cases', 'folder', 'Dossiers OSINT', db.all('cases').length + ' dossier(s)'], ['brain', 'brain', 'Cerveau', 'Graphe global, corrélations, enrichisseurs'], ['tools', 'tool', 'Outils', 'Mots de passe, pseudos, profils, métadonnées, liens'], ['ai', 'ai', 'IA locale', db.get('me', 'ai')?.model || 'à configurer'], ['learn', 'book', 'Apprendre', pr.done + '/' + pr.total + ' bonnes pratiques'], ['settings', 'phone', 'Synchro téléphone', 'Lier un appareil par QR code']]
        .map(([id, i, t, s]) => html`<div class="card tile" data-go="${id}"><div class="ic">${icon(i)}</div><h3 style="margin:6px 0 2px">${t}</h3><div class="small muted">${s}</div></div>`)}
    </div>
    <div class="row" style="align-items:stretch;margin-top:14px;gap:14px">
      <div class="card" style="flex:1;min-width:260px;margin:0"><h2>Dernière activité</h2>${recent.length ? recent.map(m => { const a = C.peer(m.fp) || { name: '?' }; return html`<div class="row" style="margin-bottom:8px">${avatar(a, 28)}<div style="min-width:0;flex:1"><b>${a.name}</b> <span class="small dim">${fmtTime(m.ts)}</span><div class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${m.body}</div></div></div>`; }) : html`<p class="small dim">Rien pour l'instant. Passe dire bonjour dans le Hub !</p>`}</div>
      <div class="card" style="flex:1;min-width:260px;margin:0"><h2>Dossiers récents</h2>${cases.length ? cases.map(c => html`<button class="chan" data-case="${c.id}">📁 ${c.title}</button>`) : html`<p class="small dim">Aucun dossier.</p>`}</div>
    </div>
    <div class="card" style="margin-top:14px"><div class="row"><b>Synchro</b><span id="ss" class="pill">…</span><span style="flex:1"></span><span class="small dim">🔒 Coffre chiffré AES-256 · clés générées sur cet appareil</span></div></div>
  </div>`);
  $$('[data-go]', host).forEach(t => t.onclick = () => go(t.dataset.go));
  $$('[data-case]', host).forEach(t => t.onclick = () => go('cases', t.dataset.case));
  const off = sync.onStatus(s => { const e = $('#ss', host); if (e) { e.className = 'pill ' + (s.peers ? 'ok' : ''); e.textContent = s.peers ? `🟢 ${s.peers} appareil(s) connecté(s)` : s.on ? 'Aucun autre appareil en ligne' : 'désactivée'; } });
  return off;
}
