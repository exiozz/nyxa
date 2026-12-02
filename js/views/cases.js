// Dossiers OSINT : base locale chiffrée (entités, relations, preuves, timeline, graphe, rapport)
import * as db from '../store.js';
import { layout, go } from '../shell.js';
import { html, render, $, $$, toast, modal, confirmBox, promptBox, download, fmtDate, raw, imageToDataUrl, copy } from '../ui.js';
import { sha256, hex } from '../crypto.js';

export const TYPES = {
  person: ['👤', 'Personne / alias'], account: ['🪪', 'Compte en ligne'], username: ['🏷️', 'Pseudo'], email: ['✉️', 'Email'],
  domain: ['🌐', 'Domaine / site'], ip: ['📡', 'IP / infra'], org: ['🏢', 'Organisation / groupe'], place: ['📍', 'Lieu'],
  discord: ['💬', 'Serveur Discord'], roblox: ['🎮', 'Jeu / groupe Roblox'], wallet: ['🪙', 'Wallet crypto'], file: ['📄', 'Fichier / image'], other: ['🔹', 'Autre'],
};
const CONF = { 1: ['Non vérifié', 'bad'], 2: ['Probable', 'warn'], 3: ['Confirmé', 'ok'] };
const STATUS = { open: '🟢 En cours', paused: '⏸️ En pause', closed: '✅ Clos' };
const ents = cid => db.all('ents').filter(e => e.caseId === cid);
const rels = cid => db.all('rels').filter(r => r.caseId === cid);
const evid = cid => db.all('evid').filter(e => e.caseId === cid).sort((a, b) => b.createdAt - a.createdAt);
const events = cid => db.all('events').filter(e => e.caseId === cid).sort((a, b) => (a.when || '').localeCompare(b.when || ''));

export function caseContext(cid) {
  const c = db.get('cases', cid); if (!c) return '';
  const E = ents(cid);
  return `Dossier « ${c.title} » (${STATUS[c.status] || ''})\nObjectif : ${c.goal || '-'}\n\nEntités :\n` + E.map(e => `- [${TYPES[e.type]?.[1]}] ${e.label} (${CONF[e.conf || 1][0]})${(e.fields || []).map(f => `\n    ${f.k}: ${f.v}${f.src ? ' (source: ' + f.src + ')' : ''}`).join('')}${e.notes ? '\n    notes: ' + e.notes : ''}`).join('\n') +
    `\n\nRelations :\n` + rels(cid).map(r => `- ${db.get('ents', r.a)?.label} —${r.label}→ ${db.get('ents', r.b)?.label}`).join('\n') +
    `\n\nTimeline :\n` + events(cid).map(e => `- ${e.when} : ${e.what}`).join('\n');
}

export async function mount(main, arg) {
  const [cid, tabArg] = (arg || '').split(':');
  const list = db.all('cases').sort((a, b) => b.updatedAt - a.updatedAt);
  const c = cid ? db.get('cases', cid) : null;
  const tab = tabArg || 'ents';
  const { content } = layout(main, {
    sideTitle: html`<span>Dossiers</span><button class="ibtn" id="newCase" aria-label="Nouveau dossier">＋</button>`,
    side: html`${list.map(x => html`<button class="chan ${x.id === cid ? 'on' : ''}" data-c="${x.id}">📁 ${x.title}<span class="small dim" style="margin-left:auto">${ents(x.id).length}</span></button>`)}
      ${!list.length ? html`<p class="small dim" style="padding:10px">Aucun dossier.</p>` : ''}`,
    title: c ? '📁 ' + c.title : 'Dossiers OSINT', sub: c ? STATUS[c.status] : 'base locale chiffrée',
    actions: c ? html`<button class="btn sm" id="toAi">🤖 Analyser avec l'IA</button><button class="btn sm ghost" id="editCase">⚙</button>` : '',
  });
  $$('[data-c]', main).forEach(b => b.onclick = () => go('cases', b.dataset.c));
  $('#newCase', main).onclick = newCase;
  const host = document.createElement('div'); host.className = 'page'; content.append(host);

  if (!c) {
    render(host, html`<div class="wrap">
      <div class="hero"><h1>🗂️ Dossiers d'enquête</h1><p class="muted">Organise tes recherches : entités, liens, preuves sourcées, timeline et graphe. Tout est chiffré sur ton appareil et synchronisé uniquement avec tes appareils liés.</p>
      <button class="btn grd" id="nc2">＋ Nouveau dossier</button></div>
      <div class="card"><h3>⚖️ Cadre</h3><ul class="small muted">
        <li>Enquête sur des <b>sources ouvertes et légales</b> : pas de bases leakées, pas d'intrusion, pas d'ingénierie sociale sur des proches.</li>
        <li>Les données personnelles sont protégées par le RGPD. Garde seulement ce qui sert ton objectif (CTF, Trace Labs, arnaque, sécurité de ta commu…).</li>
        <li>Note toujours la <b>source</b> et la <b>date</b> de chaque info, et son niveau de confiance.</li>
        <li>Ne publie jamais un dossier sur une personne privée : c'est du doxxing, c'est illégal et ça peut détruire des vies.</li></ul></div></div>`);
    $('#nc2', host).onclick = newCase;
    return;
  }

  const TABS = [['ents', '🧩 Entités'], ['graph', '🕸️ Graphe'], ['evid', '📎 Preuves'], ['time', '🕒 Timeline'], ['report', '📝 Rapport']];
  render(host, html`<div class="wrap"><div class="tabs">${TABS.map(([k, n]) => html`<button class="tab ${k === tab ? 'on' : ''}" data-tab="${k}">${n}</button>`)}</div><div id="tb"></div></div>`);
  $$('[data-tab]', host).forEach(b => b.onclick = () => go('cases', cid + ':' + b.dataset.tab));
  $('#toAi', main).onclick = () => go('ai', 'case:' + cid);
  $('#editCase', main).onclick = () => editCase(c);
  const tb = $('#tb', host);
  ({ ents: tabEnts, graph: tabGraph, evid: tabEvid, time: tabTime, report: tabReport })[tab](tb, c);
}

async function newCase() {
  const t = await promptBox('Nouveau dossier', { label: 'Titre', placeholder: 'Arnaque faux trade Roblox' }); if (!t) return;
  const c = await db.put('cases', { title: t.slice(0, 80), status: 'open', goal: '' });
  go('cases', c.id);
}
function editCase(c) {
  modal(html`<h2>Dossier</h2><label>Titre</label><input type="text" id="t" value="${c.title}"><label>Objectif de l'enquête</label><textarea id="g" placeholder="Pourquoi ? Qu'est-ce qu'on cherche à établir ?">${c.goal || ''}</textarea>
    <label>Statut</label><select id="s">${Object.entries(STATUS).map(([k, v]) => html`<option value="${k}" ${c.status === k ? raw('selected') : ''}>${v}</option>`)}</select>
    <div class="row" style="margin-top:14px;justify-content:space-between"><button class="btn danger sm" id="d">Supprimer le dossier</button><div class="row"><button class="btn ghost" data-close>Annuler</button><button class="btn pri" id="ok">Enregistrer</button></div></div>`,
  (d, close) => {
    $('#ok', d).onclick = async () => { Object.assign(c, { title: $('#t', d).value.slice(0, 80), goal: $('#g', d).value, status: $('#s', d).value }); await db.put('cases', c); close(); go('cases', c.id); };
    $('#d', d).onclick = async () => {
      close(); if (!await confirmBox('Supprimer ce dossier et tout son contenu ?', 'Supprimer', true)) return;
      for (const col of ['ents', 'rels', 'evid', 'events']) for (const x of db.all(col).filter(x => x.caseId === c.id)) await db.del(col, x.id);
      await db.del('cases', c.id); go('cases');
    };
  });
}

// ---------------- Entités
function tabEnts(el, c) {
  const E = ents(c.id), q = el.dataset.q || '';
  const shown = E.filter(e => !q || JSON.stringify(e).toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.type.localeCompare(b.type));
  render(el, html`${c.goal ? html`<div class="card small"><b>Objectif :</b> ${c.goal}</div>` : ''}
    <div class="row" style="margin:14px 0"><button class="btn pri" id="addE">＋ Entité</button><button class="btn" id="addR">🔗 Relation</button><input type="search" id="q" placeholder="Rechercher…" value="${q}" style="flex:1;min-width:160px"></div>
    ${shown.length ? html`<div class="grid">${shown.map(e => { const conf = CONF[e.conf || 1]; const R = rels(c.id).filter(r => r.a === e.id || r.b === e.id);
      return html`<div class="card tile" data-e="${e.id}"><div class="row"><span style="font-size:1.4rem">${TYPES[e.type]?.[0]}</span><div style="min-width:0;flex:1"><b style="word-break:break-all">${e.label}</b><div class="small dim">${TYPES[e.type]?.[1]}</div></div><span class="pill ${conf[1]}">${conf[0]}</span></div>
        ${(e.fields || []).slice(0, 4).map(f => html`<div class="small" style="margin-top:4px"><span class="dim">${f.k} :</span> ${f.v}${!f.src ? html` <span class="warn" title="Sans source">⚠</span>` : ''}</div>`)}
        ${R.length ? html`<div class="small muted" style="margin-top:6px">🔗 ${R.length} relation(s)</div>` : ''}</div>`; })}</div>` : html`<div class="empty">Aucune entité. Ajoute le point de départ de ton enquête (un pseudo, un domaine, un compte…).</div>`}`);
  $('#q', el).oninput = e => { el.dataset.q = e.target.value; tabEnts(el, c); const i = $('#q', el); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
  $('#addE', el).onclick = () => editEnt(c, null, () => tabEnts(el, c));
  $('#addR', el).onclick = () => addRel(c, null, () => tabEnts(el, c));
  $$('[data-e]', el).forEach(t => t.onclick = () => editEnt(c, db.get('ents', t.dataset.e), () => tabEnts(el, c)));
}
function editEnt(c, e, done) {
  e = e ? structuredClone(e) : { caseId: c.id, type: 'username', label: '', fields: [], conf: 1, notes: '' };
  const R = e.id ? rels(c.id).filter(r => r.a === e.id || r.b === e.id) : [];
  const fieldsHtml = () => html`${e.fields.map((f, i) => html`<div class="row" style="margin-bottom:6px"><input type="text" data-fk="${i}" value="${f.k}" placeholder="champ" style="flex:1"><input type="text" data-fv="${i}" value="${f.v}" placeholder="valeur" style="flex:2"><input type="text" data-fs="${i}" value="${f.src || ''}" placeholder="source (URL…)" style="flex:2"><button class="ibtn" data-fx="${i}">✕</button></div>`)}`;
  modal(html`<h2>${e.id ? 'Entité' : 'Nouvelle entité'}</h2>
    <div class="row"><select id="ty" style="flex:1">${Object.entries(TYPES).map(([k, [i, n]]) => html`<option value="${k}" ${e.type === k ? raw('selected') : ''}>${i} ${n}</option>`)}</select>
    <select id="cf" style="flex:1">${Object.entries(CONF).map(([k, [n]]) => html`<option value="${k}" ${+e.conf === +k ? raw('selected') : ''}>${n}</option>`)}</select></div>
    <label>Libellé</label><input type="text" id="lb" value="${e.label}" placeholder="ex : xX_trader_Xx, exemple.com, 203.0.113.7">
    <label>Attributs (avec source)</label><div id="fl">${fieldsHtml()}</div><button class="btn sm" id="af">＋ attribut</button>
    <label>Notes</label><textarea id="nt">${e.notes || ''}</textarea>
    ${R.length ? html`<label>Relations</label>${R.map(r => html`<div class="small row"><span>${db.get('ents', r.a)?.label} —<b>${r.label}</b>→ ${db.get('ents', r.b)?.label}</span><button class="ibtn" data-rx="${r.id}">✕</button></div>`)}` : ''}
    ${e.id ? html`<div class="row" style="margin-top:8px"><button class="btn sm" id="rel">🔗 Lier à…</button>${pivots(e)}</div>` : ''}
    <div class="row" style="margin-top:16px;justify-content:space-between">${e.id ? html`<button class="btn danger sm" id="dl">Supprimer</button>` : html`<span></span>`}<div class="row"><button class="btn ghost" data-close>Annuler</button><button class="btn pri" id="ok">Enregistrer</button></div></div>`,
  (d, close) => {
    const sync = () => { $$('[data-fk]', d).forEach(i => e.fields[i.dataset.fk].k = i.value); $$('[data-fv]', d).forEach(i => e.fields[i.dataset.fv].v = i.value); $$('[data-fs]', d).forEach(i => e.fields[i.dataset.fs].src = i.value); };
    const redraw = () => { render($('#fl', d), fieldsHtml()); $$('[data-fx]', d).forEach(b => b.onclick = () => { sync(); e.fields.splice(+b.dataset.fx, 1); redraw(); }); };
    redraw();
    $('#af', d).onclick = () => { sync(); e.fields.push({ k: '', v: '', src: '' }); redraw(); };
    $$('[data-rx]', d).forEach(b => b.onclick = async () => { await db.del('rels', b.dataset.rx); b.parentElement.remove(); });
    $('#rel', d)?.addEventListener('click', () => { close(); addRel(c, e.id, done); });
    $('#dl', d)?.addEventListener('click', async () => { for (const r of R) await db.del('rels', r.id); await db.del('ents', e.id); close(); done(); });
    $('#ok', d).onclick = async () => {
      sync();
      e.type = $('#ty', d).value; e.conf = +$('#cf', d).value; e.label = $('#lb', d).value.trim().slice(0, 200); e.notes = $('#nt', d).value;
      e.fields = e.fields.filter(f => f.k || f.v);
      if (!e.label) return toast('Libellé requis', 'err');
      if (e.fields.some(f => f.v && !f.src)) toast('Astuce : ajoute une source à chaque attribut', '');
      await db.put('ents', e); await db.put('cases', c); close(); done();
    };
  });
}
// Liens de pivot vers des outils publics (ouverts dans un nouvel onglet, à toi de juger)
function pivots(e) {
  const v = encodeURIComponent(e.label);
  const P = {
    username: [['WhatsMyName', `https://whatsmyname.app/?q=${v}`], ['Google', `https://www.google.com/search?q=%22${v}%22`]],
    domain: [['crt.sh', `https://crt.sh/?q=${v}`], ['Wayback', `https://web.archive.org/web/*/${v}`], ['RDAP', `https://rdap.org/domain/${v}`], ['urlscan', `https://urlscan.io/search/#${v}`]],
    ip: [['RDAP', `https://rdap.org/ip/${v}`], ['Shodan', `https://www.shodan.io/host/${v}`]],
    email: [['HIBP', `https://haveibeenpwned.com/account/${v}`]],
    roblox: [['Roblox', `https://www.roblox.com/search/users?keyword=${v}`]],
    wallet: [['Blockchair', `https://blockchair.com/search?q=${v}`]],
    account: [['Wayback', `https://web.archive.org/web/*/${v}`]],
  }[e.type] || [];
  return P.map(([n, u]) => raw(`<a class="btn sm ghost" href="${u}" target="_blank" rel="noopener noreferrer">↗ ${n}</a>`));
}
function addRel(c, from, done) {
  const E = ents(c.id);
  if (E.length < 2) return toast('Il faut au moins 2 entités', 'err');
  const opts = sel => E.map(e => html`<option value="${e.id}" ${e.id === sel ? raw('selected') : ''}>${TYPES[e.type][0]} ${e.label}</option>`);
  modal(html`<h2>Nouvelle relation</h2><label>De</label><select id="a">${opts(from)}</select><label>Relation</label><input type="text" id="l" list="rl" placeholder="utilise, possède, a posté, lié à…"><datalist id="rl">${['utilise', 'possède', 'membre de', 'a posté', 'héberge', 'résout vers', 'même personne que ?', 'a payé', 'lié à'].map(x => html`<option value="${x}">`)}</datalist><label>Vers</label><select id="b">${opts(E.find(e => e.id !== from)?.id)}</select>
    <div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn ghost" data-close>Annuler</button><button class="btn pri" id="ok">Lier</button></div>`,
  (d, close) => $('#ok', d).onclick = async () => {
    const a = $('#a', d).value, b = $('#b', d).value; if (a === b) return toast('Choisis deux entités différentes', 'err');
    await db.put('rels', { caseId: c.id, a, b, label: $('#l', d).value.slice(0, 40) || 'lié à' }); close(); done();
  });
}

// ---------------- Graphe (simulation de forces simple, nœuds déplaçables)
function tabGraph(el, c) {
  const E = ents(c.id), R = rels(c.id);
  if (!E.length) return render(el, html`<div class="empty">Ajoute des entités et des relations pour voir le graphe.</div>`);
  render(el, html`<svg class="graph" id="g" viewBox="0 0 900 460"></svg><p class="small dim">Glisse les nœuds · clic pour ouvrir · couleur = niveau de confiance</p>`);
  const svg = $('#g', el), W = 900, H = 460;
  const N = E.map((e, i) => ({ e, x: W / 2 + Math.cos(i * 2.4) * 160, y: H / 2 + Math.sin(i * 2.4) * 140, vx: 0, vy: 0 }));
  const byId = Object.fromEntries(N.map(n => [n.e.id, n]));
  const L = R.map(r => ({ r, a: byId[r.a], b: byId[r.b] })).filter(l => l.a && l.b);
  const col = { 1: '#ff5c7a', 2: '#ffb547', 3: '#3ddc97' };
  let drag = null, ticks = 0;
  const draw = () => {
    svg.innerHTML = L.map(l => `<line x1="${l.a.x}" y1="${l.a.y}" x2="${l.b.x}" y2="${l.b.y}" stroke="#3a3a55" stroke-width="1.5"/><text x="${(l.a.x + l.b.x) / 2}" y="${(l.a.y + l.b.y) / 2 - 4}" text-anchor="middle" style="fill:#9a9ab3;font-size:10px">${esc2(l.r.label)}</text>`).join('') +
      N.map((n, i) => `<g data-i="${i}" style="cursor:grab"><circle cx="${n.x}" cy="${n.y}" r="18" fill="#181826" stroke="${col[n.e.conf || 1]}" stroke-width="2.5"/><text x="${n.x}" y="${n.y + 5}" text-anchor="middle" style="font-size:15px">${TYPES[n.e.type]?.[0]}</text><text x="${n.x}" y="${n.y + 34}" text-anchor="middle">${esc2(n.e.label.slice(0, 26))}</text></g>`).join('');
  };
  const step = () => {
    for (const a of N) for (const b of N) if (a !== b) { const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + .01, f = 2200 / d2; a.vx += dx * f / Math.sqrt(d2); a.vy += dy * f / Math.sqrt(d2); }
    for (const l of L) { const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, d = Math.hypot(dx, dy) || 1, f = (d - 130) * .02; l.a.vx += dx / d * f; l.a.vy += dy / d * f; l.b.vx -= dx / d * f; l.b.vy -= dy / d * f; }
    for (const n of N) { if (n === drag) continue; n.vx += (W / 2 - n.x) * .004; n.vy += (H / 2 - n.y) * .004; n.vx *= .82; n.vy *= .82; n.x = Math.max(24, Math.min(W - 24, n.x + n.vx)); n.y = Math.max(24, Math.min(H - 40, n.y + n.vy)); }
    draw();
    if (++ticks < 300 && document.body.contains(svg)) requestAnimationFrame(step);
  };
  step();
  const pt = ev => { const r = svg.getBoundingClientRect(); return [(ev.clientX - r.left) * W / r.width, (ev.clientY - r.top) * H / r.height]; };
  let moved = false;
  svg.onpointerdown = ev => { const g = ev.target.closest('[data-i]'); if (!g) return; drag = N[+g.dataset.i]; moved = false; svg.setPointerCapture(ev.pointerId); };
  svg.onpointermove = ev => { if (!drag) return; moved = true; [drag.x, drag.y] = pt(ev); draw(); };
  svg.onpointerup = () => { if (drag && !moved) editEnt(c, drag.e, () => tabGraph(el, c)); drag = null; if (ticks >= 300) { ticks = 250; step(); } };
}
const esc2 = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

// ---------------- Preuves
function tabEvid(el, c) {
  const V = evid(c.id);
  render(el, html`<div class="card"><h3>Ajouter une preuve</h3>
    <form id="ef"><div class="row"><input type="text" id="et" placeholder="Titre" style="flex:1" required><input type="url" id="eu" placeholder="URL source" style="flex:2"></div>
    <textarea id="ec" placeholder="Contenu copié, observation, citation exacte…" style="margin-top:8px"></textarea>
    <div class="row" style="margin-top:8px"><label class="btn sm" style="margin:0;text-transform:none;letter-spacing:0;font-size:.85rem;color:inherit">📷 Capture<input type="file" id="ei" accept="image/*" hidden></label><span id="en" class="small dim"></span><span style="flex:1"></span>
    <button class="btn pri">Ajouter</button></div></form>
    <p class="small dim">Chaque preuve est horodatée et reçoit une empreinte SHA-256 pour prouver qu'elle n'a pas été modifiée. Pense aussi à archiver la page sur <a href="https://web.archive.org/save" target="_blank" rel="noopener noreferrer">la Wayback Machine</a>.</p></div>
    ${V.map(v => html`<div class="card"><div class="row"><b>${v.title}</b><span class="pill">${fmtDate(v.createdAt)}</span><span style="flex:1"></span><button class="ibtn" data-dv="${v.id}">✕</button></div>
      ${v.url ? html`<div class="small mono" style="word-break:break-all">${v.url}</div>` : ''}${v.content ? html`<div class="out small" style="margin-top:8px">${v.content}</div>` : ''}${v.img ? html`<img src="${v.img}" style="max-width:100%;border-radius:8px;margin-top:8px" alt="">` : ''}
      <div class="small dim mono" style="margin-top:6px">sha256 ${v.hash}</div></div>`)}`);
  let img = null;
  $('#ei', el).onchange = async e => { if (e.target.files[0]) { img = await imageToDataUrl(e.target.files[0], 1600, .85); $('#en', el).textContent = 'capture prête'; } };
  $('#ef', el).onsubmit = async e => {
    e.preventDefault();
    const v = { caseId: c.id, title: $('#et', el).value, url: $('#eu', el).value, content: $('#ec', el).value, img };
    v.hash = hex(await sha256(JSON.stringify([v.title, v.url, v.content, v.img || '', Date.now()])));
    await db.put('evid', v); toast('Preuve ajoutée', 'ok'); tabEvid(el, c);
  };
  $$('[data-dv]', el).forEach(b => b.onclick = async () => { if (await confirmBox('Supprimer cette preuve ?', 'Supprimer', true)) { await db.del('evid', b.dataset.dv); tabEvid(el, c); } });
}

// ---------------- Timeline
function tabTime(el, c) {
  const T = events(c.id);
  render(el, html`<div class="card"><form id="tf" class="row"><input type="datetime-local" id="tw" style="width:auto" required><input type="text" id="tx" placeholder="Ce qui s'est passé" style="flex:1" required><input type="text" id="ts" placeholder="source" style="flex:1"><button class="btn pri">＋</button></form></div>
    ${T.length ? html`<div class="card"><div style="border-left:2px solid var(--line);margin-left:8px;padding-left:18px">${T.map(t => html`<div style="position:relative;margin-bottom:16px"><span style="position:absolute;left:-25px;top:4px;width:12px;height:12px;border-radius:50%;background:var(--acc)"></span><div class="small mono dim">${t.when.replace('T', ' ')}</div><div>${t.what}</div>${t.src ? html`<div class="small muted">source : ${t.src}</div>` : ''}<button class="btn sm ghost" data-dt="${t.id}" style="margin-top:4px">Supprimer</button></div>`)}</div></div>` : html`<div class="empty">Aucun événement.</div>`}`);
  $('#tf', el).onsubmit = async e => { e.preventDefault(); await db.put('events', { caseId: c.id, when: $('#tw', el).value, what: $('#tx', el).value, src: $('#ts', el).value }); tabTime(el, c); };
  $$('[data-dt]', el).forEach(b => b.onclick = async () => { await db.del('events', b.dataset.dt); tabTime(el, c); });
}

// ---------------- Rapport
function tabReport(el, c) {
  const E = ents(c.id), R = rels(c.id), V = evid(c.id), T = events(c.id);
  const md = `# ${c.title}\n\n_Généré le ${fmtDate(Date.now())} avec Nyxa._\n\n**Statut :** ${STATUS[c.status]}\n\n## Objectif\n\n${c.goal || '-'}\n\n## Entités (${E.length})\n\n` +
    E.map(e => `### ${TYPES[e.type][0]} ${e.label}\n\n- Type : ${TYPES[e.type][1]}\n- Confiance : ${CONF[e.conf || 1][0]}\n${(e.fields || []).map(f => `- ${f.k} : ${f.v}${f.src ? ` ([source](${f.src}))` : ' _(sans source)_'}`).join('\n')}${e.notes ? `\n\n${e.notes}` : ''}`).join('\n\n') +
    `\n\n## Relations\n\n${R.map(r => `- ${db.get('ents', r.a)?.label} → **${r.label}** → ${db.get('ents', r.b)?.label}`).join('\n') || '-'}\n\n## Timeline\n\n${T.map(t => `- \`${t.when.replace('T', ' ')}\` ${t.what}${t.src ? ` (${t.src})` : ''}`).join('\n') || '-'}\n\n## Preuves (${V.length})\n\n${V.map(v => `- **${v.title}** — ${fmtDate(v.createdAt)}${v.url ? ` — ${v.url}` : ''}\n  - sha256 \`${v.hash}\`${v.content ? `\n  - « ${v.content.slice(0, 300).replace(/\n/g, ' ')} »` : ''}`).join('\n') || '-'}\n`;
  render(el, html`<div class="row" style="margin-bottom:12px"><button class="btn pri" id="dm">⬇ Markdown</button><button class="btn" id="dj">⬇ JSON</button><button class="btn" id="cp">Copier</button></div>
    <div class="card small" style="background:#fff8e1;color:#5a4300;border-color:#e6c96b">⚠ Un rapport peut contenir des données personnelles. Partage-le seulement avec qui en a besoin (plateforme, modération, organisateurs du CTF, police), jamais publiquement.</div>
    <div class="out small" style="margin-top:12px;max-height:60vh;overflow:auto">${md}</div>`);
  $('#dm', el).onclick = () => download(c.title.replace(/[^\w-]+/g, '_') + '.md', md, 'text/markdown');
  $('#dj', el).onclick = () => download(c.title.replace(/[^\w-]+/g, '_') + '.json', JSON.stringify({ case: c, ents: E, rels: R, events: T, evidence: V }, null, 2), 'application/json');
  $('#cp', el).onclick = () => copy(md);
}
