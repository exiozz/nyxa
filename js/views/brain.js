// Le Cerveau : graphe global de tous les dossiers, corrélations, enrichisseurs, extraction de texte
import * as db from '../store.js';
import { layout, go } from '../shell.js';
import { html, render, $, $$, toast, modal, raw, confirmBox } from '../ui.js';
import { createGraph } from '../graph.js';
import { TYPES, editEnt } from './cases.js';
import { enrichersFor, extract } from '../enrich.js';

const CONF_COL = { 1: '#ff5f7e', 2: '#ffbd59', 3: '#3ee0a1' };
const norm = (type, label) => type + ':' + String(label).trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const caseColor = (i) => `hsl(${(i * 67 + 260) % 360} 75% 65%)`;

export async function mount(main, arg) {
  const st = JSON.parse(sessionStorage.getItem('nyxa.brain') || '{}');
  st.hidden ||= []; st.types ||= []; st.hubs ??= true; st.q ||= '';
  const save = () => { try { sessionStorage.setItem('nyxa.brain', JSON.stringify(st)); } catch {} };
  const cases = () => db.all('cases').sort((a, b) => a.createdAt - b.createdAt);
  const colorOf = cid => caseColor(cases().findIndex(c => c.id === cid));

  const { content, side } = layout(main, {
    sideTitle: html`<span>🧠 Cerveau</span>`, side: html`<div id="sideBody"></div>`,
    title: '🧠 Cerveau', sub: 'toutes tes enquêtes, reliées',
    actions: html`<button class="btn sm pri" id="extractBtn">📥 Extraire d'un texte</button>`,
  });
  render(content, html`<div style="display:flex;flex:1;min-width:0;min-height:0">
    <div style="flex:1;min-width:0;padding:14px;display:flex;flex-direction:column;gap:10px">
      <div id="g" style="flex:1;min-height:420px"></div>
      <div class="small dim">Clique un nœud pour l'inspecter · double-clic pour ouvrir la fiche · molette ou pincement pour zoomer · les nœuds lumineux apparaissent dans plusieurs dossiers</div>
    </div>
    <aside id="insp" class="members" style="width:330px;padding:16px;display:block"></aside></div>`);
  const gEl = $('#g', content);
  gEl.style.height = '100%';
  const graph = createGraph(gEl, { height: Math.max(420, innerHeight - 140), onSelect: n => inspect(n), onOpen: n => { if (n?.kind === 'hub') go('cases', n.data.id); else if (n) { const e = n.data.ents[0]; editEnt(db.get('cases', e.caseId), e, refresh); } } });
  let model = null, selectedId = null;

  function buildModel() {
    const vis = new Set(cases().filter(c => !st.hidden.includes(c.id)).map(c => c.id));
    const ents = db.all('ents').filter(e => vis.has(e.caseId) && (!st.types.length || st.types.includes(e.type)));
    const nodes = new Map(), links = [];
    for (const e of ents) {
      const k = norm(e.type, e.label);
      if (!nodes.has(k)) nodes.set(k, { id: k, kind: 'ent', label: e.label, icon: TYPES[e.type]?.[0], data: { type: e.type, ents: [] } });
      nodes.get(k).data.ents.push(e);
    }
    const q = st.q.toLowerCase();
    for (const n of nodes.values()) {
      const cs = new Set(n.data.ents.map(e => e.caseId));
      n.multi = cs.size > 1;
      n.data.cases = [...cs];
      const conf = Math.max(...n.data.ents.map(e => e.conf || 1));
      n.ring = CONF_COL[conf]; n.color = n.multi ? '#2ee6d6' : colorOf(n.data.cases[0]);
      n.match = !q || JSON.stringify(n.data.ents).toLowerCase().includes(q);
    }
    const keyOf = id => { const e = db.get('ents', id); return e ? norm(e.type, e.label) : null; };
    for (const r of db.all('rels')) { if (!vis.has(r.caseId)) continue; const a = keyOf(r.a), b = keyOf(r.b); if (nodes.has(a) && nodes.has(b)) links.push({ source: a, target: b, label: r.label, arrow: true }); }
    // attributs dont la valeur est une autre entité → lien implicite
    const byLabel = new Map(); for (const n of nodes.values()) byLabel.set(n.label.trim().toLowerCase(), n.id);
    const shared = new Map();
    for (const n of nodes.values()) for (const e of n.data.ents) for (const f of e.fields || []) {
      const v = String(f.v || '').trim().toLowerCase(); if (v.length < 3) continue;
      const t = byLabel.get(v); if (t && t !== n.id) links.push({ source: n.id, target: t, label: f.k, dashed: true, color: 'rgba(46,230,214,.35)' });
      if (!shared.has(v)) shared.set(v, new Set()); shared.get(v).add(n.id);
    }
    if (st.hubs) for (const c of cases()) if (vis.has(c.id)) {
      nodes.set('case:' + c.id, { id: 'case:' + c.id, kind: 'hub', label: c.title, icon: '📁', color: colorOf(c.id), data: c });
      for (const n of nodes.values()) if (n.kind === 'ent' && n.data.cases.includes(c.id)) links.push({ source: 'case:' + c.id, target: n.id, dashed: true, color: colorOf(c.id).replace('65%)', '65% / .3)') });
    }
    let list = [...nodes.values()];
    if (q) { const keep = new Set(list.filter(n => n.kind === 'ent' && n.match).map(n => n.id)); for (const l of links) { if (keep.has(l.source)) keep.add(l.target); if (keep.has(l.target)) keep.add(l.source); } list = list.filter(n => keep.has(n.id)); }
    const corr = [...nodes.values()].filter(n => n.multi);
    const sharedVals = [...shared.entries()].filter(([, s]) => s.size > 1).map(([v, s]) => ({ v, ids: [...s] }));
    return { nodes: list, links, corr, sharedVals, total: ents.length };
  }

  function drawSide() {
    const m = model;
    render($('#sideBody', side), html`
      <input type="search" id="q" placeholder="Rechercher partout…" value="${st.q}" style="margin:4px 0 8px">
      <div class="row small" style="justify-content:space-between;padding:0 4px"><span class="dim">${m.total} entités · ${cases().length} dossiers</span></div>
      <div class="grp">Dossiers</div>
      ${cases().map(c => html`<label class="chk" style="padding:5px 8px"><input type="checkbox" data-case="${c.id}" ${st.hidden.includes(c.id) ? '' : raw('checked')}><span style="width:10px;height:10px;border-radius:3px;background:${colorOf(c.id)};margin-top:5px;flex:none"></span><span style="flex:1">${c.title}</span></label>`)}
      ${!cases().length ? html`<p class="small dim" style="padding:0 8px">Aucun dossier. <a href="#cases" data-go="cases">Créer un dossier</a>.</p>` : ''}
      <label class="chk" style="padding:5px 8px"><input type="checkbox" id="hubs" ${st.hubs ? raw('checked') : ''}> Afficher les dossiers dans le graphe</label>
      <div class="grp">Types</div>
      <div class="row" style="gap:5px;padding:0 6px">${Object.entries(TYPES).map(([k, [i, n]]) => html`<button class="react ${st.types.includes(k) ? 'mine' : ''}" data-type="${k}" title="${n}">${i}</button>`)}</div>
      <div class="grp">🧩 Corrélations (${m.corr.length + m.sharedVals.length})</div>
      ${m.corr.length ? m.corr.map(n => html`<button class="chan" data-sel="${n.id}">${n.icon} <span style="flex:1;overflow:hidden;text-overflow:ellipsis">${n.label}</span><span class="pill acc">${n.data.cases.length} dossiers</span></button>`) : ''}
      ${m.sharedVals.slice(0, 15).map(s => html`<button class="chan" data-sel="${s.ids[0]}" title="Valeur commune à ${s.ids.length} entités">🔗 <span style="flex:1;overflow:hidden;text-overflow:ellipsis">« ${s.v} »</span><span class="pill">${s.ids.length}</span></button>`)}
      ${!m.corr.length && !m.sharedVals.length ? html`<p class="small dim" style="padding:0 8px">Aucune pour l'instant. Une corrélation apparaît quand une même entité ou une même valeur d'attribut revient dans plusieurs dossiers ou fiches.</p>` : ''}`);
    const q = $('#q', side);
    q.oninput = () => { st.q = q.value; save(); clearTimeout(q._t); q._t = setTimeout(() => { refresh(); const i = $('#q', side); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
    $$('[data-case]', side).forEach(c => c.onchange = () => { st.hidden = c.checked ? st.hidden.filter(x => x !== c.dataset.case) : [...st.hidden, c.dataset.case]; save(); refresh(); });
    $('#hubs', side).onchange = e => { st.hubs = e.target.checked; save(); refresh(); };
    $$('[data-type]', side).forEach(b => b.onclick = () => { const t = b.dataset.type; st.types = st.types.includes(t) ? st.types.filter(x => x !== t) : [...st.types, t]; save(); refresh(); });
    $$('[data-sel]', side).forEach(b => b.onclick = () => { graph.select(b.dataset.sel); inspect(model.nodes.find(n => n.id === b.dataset.sel)); document.body.classList.remove('nav-open'); });
    $$('[data-go]', side).forEach(b => b.onclick = e => { e.preventDefault(); go(b.dataset.go); });
  }

  function inspect(n) {
    selectedId = n?.id || null;
    const box = $('#insp', content);
    if (!n) return render(box, html`<div class="empty small" style="padding:30px 6px"><div style="font-size:2.2rem">🧠</div><p>Sélectionne un nœud pour voir sa fiche, les dossiers où il apparaît et lancer des enrichisseurs.</p></div>`);
    if (n.kind === 'hub') {
      const c = n.data; const cnt = db.all('ents').filter(e => e.caseId === c.id).length;
      render(box, html`<div class="row"><span class="tile ic" style="background:${n.color}22;border-color:${n.color}55">📁</span><div><h3 style="margin:0">${c.title}</h3><div class="small dim">${cnt} entités</div></div></div>${c.goal ? html`<p class="small muted" style="margin-top:10px">${c.goal}</p>` : ''}<button class="btn pri sm" id="openCase" style="margin-top:10px">Ouvrir le dossier →</button>`);
      $('#openCase', box).onclick = () => go('cases', c.id);
      return;
    }
    const { type, ents } = n.data; const e0 = ents[0];
    const fields = []; const seen = new Set();
    for (const e of ents) for (const f of e.fields || []) { const k = f.k + '|' + f.v; if (!seen.has(k)) { seen.add(k); fields.push(f); } }
    const enr = enrichersFor(type);
    render(box, html`
      <div class="row" style="align-items:flex-start"><span class="tile ic">${TYPES[type]?.[0]}</span><div style="min-width:0;flex:1"><b style="word-break:break-all;font-family:var(--disp);font-size:1.05rem">${n.label}</b><div class="small dim">${TYPES[type]?.[1]}</div></div></div>
      ${n.multi ? html`<div class="pill acc" style="margin-top:10px">✨ Corrélation : présent dans ${n.data.cases.length} dossiers</div>` : ''}
      <div class="grp" style="padding:14px 0 6px">Dossiers</div>
      ${n.data.cases.map(cid => html`<button class="chan" data-case-open="${cid}"><span style="width:9px;height:9px;border-radius:3px;background:${colorOf(cid)}"></span> ${db.get('cases', cid)?.title}</button>`)}
      ${fields.length ? html`<div class="grp" style="padding:14px 0 6px">Attributs</div>${fields.slice(0, 30).map(f => html`<div class="small" style="margin-bottom:6px"><span class="dim">${f.k} :</span> <span style="word-break:break-all">${f.v}</span>${f.src ? html`<div class="dim mono" style="font-size:.72rem;word-break:break-all">${f.src}</div>` : html` <span class="warn" title="sans source">⚠</span>`}</div>`)}` : ''}
      ${ents.some(e => e.notes) ? html`<div class="grp" style="padding:14px 0 6px">Notes</div>${ents.filter(e => e.notes).map(e => html`<p class="small muted" style="white-space:pre-wrap">${e.notes}</p>`)}` : ''}
      <div class="grp" style="padding:14px 0 6px">⚡ Enrichir</div>
      ${enr.length ? enr.map(x => html`<button class="btn sm ${x.local ? '' : 'ghost'}" data-enr="${x.id}" style="width:100%;justify-content:flex-start;margin-bottom:6px;text-align:left"><span style="flex:1">${x.label}<div class="dim" style="font-size:.72rem;font-weight:400">${x.local ? 'local, aucune requête' : '→ ' + x.service}</div></span></button>`) : html`<p class="small dim">Pas d'enrichisseur pour ce type. Ajoute des attributs ou des relations à la main.</p>`}
      <div class="row" style="margin-top:12px"><button class="btn sm" id="openEnt">✏️ Ouvrir la fiche</button><button class="btn sm ghost" id="addLinked">＋ Entité liée</button></div>`);
    $$('[data-case-open]', box).forEach(b => b.onclick = () => go('cases', b.dataset.caseOpen));
    $('#openEnt', box).onclick = () => editEnt(db.get('cases', e0.caseId), e0, refresh);
    $('#addLinked', box).onclick = () => addLinked(e0);
    $$('[data-enr]', box).forEach(b => b.onclick = () => runEnricher(enr.find(x => x.id === b.dataset.enr), e0, b));
  }

  async function consent(x) {
    if (x.local || db.get('me', 'settings')?.enrichOk) return true;
    return new Promise(res => modal(html`<h2>⚡ Requête vers un service public</h2>
      <p>Cet enrichisseur interroge <b>${x.service}</b> depuis ton navigateur. Le service voit <b>ton adresse IP</b> et ce que tu recherches.</p>
      <p class="small muted">Pour une enquête sensible, active ton VPN avant. Les résultats sont ajoutés à ton dossier, chiffrés, et ne sont partagés avec personne.</p>
      <label class="chk"><input type="checkbox" id="nomore"> Ne plus me demander</label>
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost" data-close>Annuler</button><button class="btn pri" id="ok">Continuer</button></div>`,
      (d, close) => {
        $$('[data-close]', d).forEach(b => b.addEventListener('click', () => res(false)));
        $('#ok', d).onclick = async () => { if ($('#nomore', d).checked) await db.put('me', { ...(db.get('me', 'settings') || {}), id: 'settings', enrichOk: true }); close(); res(true); };
      }));
  }

  async function upsert(caseId, type, label, extra = {}) {
    const k = norm(type, label);
    let e = db.all('ents').find(x => x.caseId === caseId && norm(x.type, x.label) === k);
    if (!e) e = await db.put('ents', { caseId, type, label: String(label).slice(0, 200), conf: extra.conf || 2, fields: extra.fields || [], notes: '' });
    return e;
  }
  async function runEnricher(x, e, btn) {
    if (!await consent(x)) return;
    const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '⏳ ' + x.label;
    try {
      const r = await x.run(e);
      let added = 0;
      const src = db.get('ents', e.id);
      if (r.fields?.length) { const have = new Set((src.fields || []).map(f => f.k + '|' + f.v)); src.fields = [...(src.fields || []), ...r.fields.filter(f => !have.has(f.k + '|' + f.v))]; await db.put('ents', src); }
      for (const ne of r.ents || []) {
        const t = await upsert(e.caseId, ne.type, ne.label, ne);
        const [a, b] = ne.reverse ? [t.id, e.id] : [e.id, t.id];
        if (!db.all('rels').some(rl => rl.a === a && rl.b === b)) { await db.put('rels', { caseId: e.caseId, a, b, label: ne.rel || 'lié à' }); added++; }
      }
      toast(`${x.label} : ${added} nouvelle(s) entité(s)${r.fields?.length ? ', ' + r.fields.length + ' attribut(s)' : ''}${r.note ? ' · ' + r.note : ''}`, 'ok');
      refresh();
    } catch (err) {
      toast(`Le service n'a pas répondu (${err.message}). Il bloque peut-être les requêtes depuis un navigateur : ouvre-le directement depuis la fiche.`, 'err');
      btn.disabled = false; btn.innerHTML = old;
    }
  }

  function addLinked(e) {
    modal(html`<h2>Entité liée à « ${e.label} »</h2>
      <div class="row"><select id="ty" style="flex:1">${Object.entries(TYPES).map(([k, [i, n]]) => html`<option value="${k}">${i} ${n}</option>`)}</select></div>
      <label>Libellé</label><input type="text" id="lb"><label>Relation</label><input type="text" id="rl" placeholder="utilise, possède, lié à…">
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn ghost" data-close>Annuler</button><button class="btn pri" id="ok">Ajouter</button></div>`,
      (d, close) => { $('#lb', d).focus(); $('#ok', d).onclick = async () => { const lb = $('#lb', d).value.trim(); if (!lb) return; const t = await upsert(e.caseId, $('#ty', d).value, lb); await db.put('rels', { caseId: e.caseId, a: e.id, b: t.id, label: $('#rl', d).value || 'lié à' }); close(); refresh(); }; });
  }

  $('#extractBtn', main).onclick = () => {
    if (!cases().length) return toast('Crée d\'abord un dossier', 'err');
    modal(html`<h2>📥 Extraire des entités d'un texte</h2>
      <p class="small muted">Colle un message, une page, un log ou une conversation. Nyxa repère les emails, domaines, IP, liens, @pseudos, invitations Discord, liens Roblox et wallets crypto, localement.</p>
      <textarea id="tx" style="min-height:140px" placeholder="colle ici…"></textarea>
      <div class="row" style="margin-top:8px"><select id="cs" style="flex:1">${cases().map(c => html`<option value="${c.id}">📁 ${c.title}</option>`)}</select><button class="btn" id="an">Analyser</button></div>
      <div id="res" style="margin-top:12px"></div>`,
      (d, close) => {
        $('#an', d).onclick = () => {
          const found = extract($('#tx', d).value);
          if (!found.length) return render($('#res', d), html`<p class="small dim">Rien trouvé.</p>`);
          render($('#res', d), html`${found.map((f, i) => html`<label class="chk" style="padding:4px 0"><input type="checkbox" data-i="${i}" checked> ${TYPES[f.type][0]} <span class="mono small" style="word-break:break-all">${f.label}</span></label>`)}
            <label>Source</label><input type="text" id="src" placeholder="d'où vient ce texte ? (URL, capture…)">
            <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn pri" id="add">Ajouter ${found.length} entité(s)</button></div>`);
          $('#add', d).onclick = async () => {
            const cid = $('#cs', d).value, src = $('#src', d).value;
            let n = 0; for (const c of $$('[data-i]', d)) if (c.checked) { const f = found[+c.dataset.i]; await upsert(cid, f.type, f.label, { conf: 1, fields: src ? [{ k: 'Trouvé dans', v: 'texte importé', src }] : [] }); n++; }
            close(); toast(n + ' entité(s) ajoutée(s)', 'ok'); refresh();
          };
        };
      });
  };

  function refresh() {
    model = buildModel();
    graph.setData(model.nodes, model.links);
    drawSide();
    inspect(selectedId ? model.nodes.find(n => n.id === selectedId) : null);
  }
  refresh();
  if (arg) setTimeout(() => { graph.select(arg); inspect(model.nodes.find(n => n.id === arg)); }, 300);
  return () => graph.destroy();
}
