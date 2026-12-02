// Outils OPSEC : mots de passe, phrases de passe, pseudos, profils de couverture, métadonnées, liens suspects
import * as db from '../store.js';
import { layout } from '../shell.js';
import { html, render, $, $$, toast, copy, download, raw, esc, fmtSize, confirmBox, fmtDate } from '../ui.js';
import { randInt, pick, sha1Hex, rand } from '../crypto.js';

const TABS = [
  ['pass', '🔑 Mots de passe'], ['phrase', '📜 Phrases de passe'], ['pseudo', '🎭 Pseudos'],
  ['puppet', '🧬 Générateur de profils'], ['meta', '🧹 Métadonnées'], ['link', '🔗 Lien suspect'],
];

export async function mount(main, arg) {
  let tab = TABS.some(t => t[0] === arg) ? arg : 'pass';
  const { content } = layout(main, {
    sideTitle: 'Outils',
    side: html`${TABS.map(([id, n]) => html`<button class="chan ${id === tab ? 'on' : ''}" data-t="${id}">${n}</button>`)}
      <p class="small dim" style="padding:10px">Tout tourne dans ton navigateur. Rien n'est envoyé, sauf la vérif de fuite (k-anonymity : 5 caractères d'empreinte seulement).</p>`,
    title: TABS.find(t => t[0] === tab)[1],
  });
  $$('[data-t]', main).forEach(b => b.onclick = () => import('../shell.js').then(s => s.go('tools', b.dataset.t)));
  const host = document.createElement('div'); host.className = 'page'; host.innerHTML = '<div class="wrap"></div>';
  content.append(host);
  const el = host.firstChild;
  ({ pass: passTool, phrase: phraseTool, pseudo: pseudoTool, puppet: puppetTool, meta: metaTool, link: linkTool })[tab](el);
}

// ------------------------------------------------------------------ mots de passe
const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.?/~' };
function genPass(len, opts) {
  let pool = '', req = [];
  for (const k of Object.keys(SETS)) if (opts[k]) { let s = SETS[k]; if (opts.noAmb) s = s.replace(/[Il1O0o]/g, ''); pool += s; req.push(s); }
  if (!pool) return '';
  let out;
  do { out = Array.from({ length: len }, () => pool[randInt(pool.length)]).join(''); }
  while (len >= req.length && !req.every(s => [...out].some(c => s.includes(c))));
  return { out, bits: Math.round(len * Math.log2(pool.length)) };
}
const strength = b => b >= 100 ? ['Excellente', 'ok'] : b >= 75 ? ['Forte', 'ok'] : b >= 55 ? ['Moyenne', 'warn'] : ['Faible', 'bad'];

async function pwnedCount(pw) {
  const h = await sha1Hex(pw);
  const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'Add-Padding': 'true' }, referrerPolicy: 'no-referrer' });
  const t = await r.text();
  const line = t.split('\n').find(l => l.startsWith(h.slice(5)));
  return line ? +line.split(':')[1] : 0;
}
function pwnedBox() {
  return html`<div class="card"><h2>🕳️ Ce mot de passe a-t-il fuité ?</h2>
    <p class="small muted">Ton mot de passe ne quitte jamais l'appareil : seuls les 5 premiers caractères de son empreinte SHA-1 sont envoyés à Have I Been Pwned (k-anonymity).</p>
    <form id="pwf" class="row"><input type="password" id="pwi" placeholder="mot de passe à tester" style="flex:1" autocomplete="off"><button class="btn pri">Vérifier</button></form><p id="pwr" style="margin-top:10px"></p></div>`;
}
function bindPwned(el) {
  $('#pwf', el).onsubmit = async e => {
    e.preventDefault(); const r = $('#pwr', el); r.textContent = 'Vérification…';
    try { const n = await pwnedCount($('#pwi', el).value); r.innerHTML = n ? `<b class="bad">⚠️ Trouvé ${n.toLocaleString('fr-FR')} fois dans des fuites.</b> Ne l'utilise plus nulle part.` : '<b class="ok">✓ Absent des fuites connues.</b> Ça ne veut pas dire qu\'il est solide.'; }
    catch { r.textContent = 'Service injoignable.'; }
  };
}

function passTool(el) {
  const o = { len: 20, lower: true, upper: true, digits: true, symbols: true, noAmb: false };
  const draw = () => {
    const { out, bits } = genPass(o.len, o) || {};
    const [lbl, cls] = strength(bits || 0);
    render(el, html`<div class="card">
      <div class="out big-out" id="res">${out || '—'}</div>
      <div class="row" style="margin-top:10px"><span class="pill ${cls}">${lbl} · ${bits} bits</span><span class="spacer" style="flex:1"></span><button class="btn" id="re">↻ Regénérer</button><button class="btn pri" id="cp">Copier</button></div>
      <label>Longueur : ${o.len}</label><input type="range" min="8" max="64" value="${o.len}" id="len">
      <div class="row">${[['lower', 'a-z'], ['upper', 'A-Z'], ['digits', '0-9'], ['symbols', '!@#'], ['noAmb', 'Sans caractères ambigus']].map(([k, n]) => html`<label class="chk"><input type="checkbox" data-k="${k}" ${o[k] ? raw('checked') : ''}> ${n}</label>`)}</div>
    </div>${pwnedBox()}
    <div class="card"><h3>Règles d'or</h3><ul class="small muted"><li>Un mot de passe <b>unique</b> par site, stocké dans un gestionnaire (Bitwarden, KeePassXC).</li><li>Active la 2FA par application ou clé physique, pas par SMS.</li><li>Pour les mots de passe à retenir (coffre, PC) : une phrase de passe de 6 mots ou plus.</li></ul></div>`);
    $('#len', el).oninput = e => { o.len = +e.target.value; draw(); };
    $$('[data-k]', el).forEach(c => c.onchange = () => { o[c.dataset.k] = c.checked; draw(); });
    $('#re', el).onclick = draw; $('#cp', el).onclick = () => copy($('#res', el).textContent);
    bindPwned(el);
  };
  draw();
}

async function phraseTool(el) {
  const { FR, EN } = await import('../words.js');
  const o = { n: 6, lang: 'fr', sep: '-', cap: true, num: true };
  const draw = () => {
    const list = o.lang === 'fr' ? FR : EN;
    let w = Array.from({ length: o.n }, () => pick(list));
    if (o.cap) w = w.map(x => x[0].toUpperCase() + x.slice(1));
    let bits = o.n * Math.log2(list.length);
    if (o.num) { const i = randInt(w.length); w[i] += randInt(10); bits += Math.log2(10 * o.n); }
    const out = w.join(o.sep);
    const [lbl, cls] = strength(bits);
    render(el, html`<div class="card"><div class="out big-out" id="res">${out}</div>
      <div class="row" style="margin-top:10px"><span class="pill ${cls}">${lbl} · ${Math.round(bits)} bits</span><span style="flex:1"></span><button class="btn" id="re">↻ Regénérer</button><button class="btn pri" id="cp">Copier</button></div>
      <label>Nombre de mots : ${o.n}</label><input type="range" min="4" max="12" value="${o.n}" id="n">
      <div class="row" style="margin-top:8px">
        <select id="lang" style="width:auto"><option value="fr" ${o.lang === 'fr' ? raw('selected') : ''}>Français (4096 mots)</option><option value="en" ${o.lang === 'en' ? raw('selected') : ''}>Anglais EFF (7776 mots)</option></select>
        <select id="sep" style="width:auto">${['-', '.', '_', ' ', ''].map(s => html`<option value="${s}" ${o.sep === s ? raw('selected') : ''}>${s === ' ' ? 'espace' : s || 'aucun'}</option>`)}</select>
        <label class="chk"><input type="checkbox" id="cap" ${o.cap ? raw('checked') : ''}> Majuscules</label>
        <label class="chk"><input type="checkbox" id="num" ${o.num ? raw('checked') : ''}> Un chiffre</label>
      </div>
      <p class="small dim" style="margin-top:8px">Les mots sont tirés avec le générateur cryptographique du navigateur. 6 mots ≈ 72 bits : plusieurs siècles pour un attaquant hors ligne bien équipé.</p></div>${pwnedBox()}`);
    $('#n', el).oninput = e => { o.n = +e.target.value; draw(); };
    $('#lang', el).onchange = e => { o.lang = e.target.value; draw(); };
    $('#sep', el).onchange = e => { o.sep = e.target.value; draw(); };
    $('#cap', el).onchange = e => { o.cap = e.target.checked; draw(); };
    $('#num', el).onchange = e => { o.num = e.target.checked; draw(); };
    $('#re', el).onclick = draw; $('#cp', el).onclick = () => copy($('#res', el).textContent);
    bindPwned(el);
  };
  draw();
}

// ------------------------------------------------------------------ pseudos
const SYL_C = 'b c d f g h j k l m n p r s t v x z br cr dr gr kr pr tr vr sk st zh th'.split(' ');
const SYL_V = 'a e i o u y ae ai ei io ou'.split(' ');
const ADJ = 'silent hollow lunar static frozen velvet crimson pale hidden rusty quiet neon broken cold faded rapid wild gentle obscure distant amber cobalt'.split(' ');
const NOUN = 'fox raven moth pine echo comet harbor willow ember tide quartz lynx orbit cedar nomad glacier meadow falcon prism atlas river cipher'.split(' ');
function syllName(min = 2, max = 3) { let s = ''; const n = min + randInt(max - min + 1); for (let i = 0; i < n; i++) s += pick(SYL_C) + pick(SYL_V); if (randInt(2)) s += pick('n r s x l k'.split(' ')); return s; }
const LEET = { a: '4', e: '3', i: '1', o: '0', s: '5', t: '7' };
function genPseudo(style) {
  switch (style) {
    case 'mots': return pick(ADJ) + (randInt(2) ? '_' : '') + pick(NOUN) + (randInt(3) ? '' : randInt(100));
    case 'syll': return syllName();
    case 'leet': return [...syllName(2, 3)].map(c => LEET[c] && randInt(3) === 0 ? LEET[c] : c).join('');
    case 'court': return syllName(1, 2).slice(0, 6) + randInt(1000);
    default: return [...rand(6)].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
  }
}
// similarité par trigrammes (0..1)
function trigrams(s) { s = '  ' + s.toLowerCase().replace(/[^a-z0-9]/g, '') + ' '; const t = new Set(); for (let i = 0; i < s.length - 2; i++) t.add(s.slice(i, i + 3)); return t; }
export function similarity(a, b) { const A = trigrams(a), B = trigrams(b); let n = 0; for (const x of A) if (B.has(x)) n++; return n / Math.max(1, Math.min(A.size, B.size)); }
function commonSub(a, b) { a = a.toLowerCase(); b = b.toLowerCase(); for (let l = Math.min(a.length, b.length); l >= 4; l--) for (let i = 0; i + l <= a.length; i++) if (b.includes(a.slice(i, i + l))) return a.slice(i, i + l); return ''; }
function realIds() { return db.get('me', 'realids')?.list || []; }
function linkRisk(name, others = realIds()) {
  const hits = [];
  for (const r of others) {
    if (!r) continue;
    const sim = similarity(name, r), sub = commonSub(name, r);
    if (sim > .34 || sub) hits.push({ r, sim, sub });
  }
  return hits;
}

function pseudoTool(el) {
  let style = 'mots';
  const draw = () => {
    const list = Array.from({ length: 12 }, () => genPseudo(style));
    render(el, html`<div class="card">
      <div class="row">${[['mots', 'Adjectif + nom'], ['syll', 'Syllabes'], ['leet', 'Leet'], ['court', 'Court + chiffres'], ['rand', 'Aléatoire']].map(([k, n]) => html`<button class="btn sm ${style === k ? 'pri' : ''}" data-s="${k}">${n}</button>`)}<span style="flex:1"></span><button class="btn sm" id="re">↻</button></div>
      <div class="grid" style="margin-top:14px;grid-template-columns:repeat(auto-fill,minmax(180px,1fr))">${list.map(p => { const r = linkRisk(p); return html`<button class="btn ghost" data-cp="${p}" style="justify-content:space-between"><span class="mono">${p}</span>${r.length ? html`<span class="pill warn" title="Ressemble à ${r[0].r}">⚠</span>` : html`<span class="pill ok">✓</span>`}</button>`; })}</div>
      <p class="small dim" style="margin-top:8px">Clique pour copier. ⚠ = ressemble à une de tes vraies identités.</p></div>
      <div class="card"><h2>🧷 Tes vraies identités</h2>
        <p class="small muted">Liste tes pseudos, prénoms et identifiants réels. Ils restent chiffrés sur ton appareil et servent seulement à t'alerter quand un nouveau pseudo te ressemble trop.</p>
        <textarea id="real" placeholder="un par ligne">${realIds().join('\n')}</textarea><button class="btn sm" id="saveReal" style="margin-top:8px">Enregistrer</button></div>
      <div class="card"><h2>🔬 Tester un pseudo</h2><form id="tf" class="row"><input type="text" id="ti" placeholder="pseudo à tester" style="flex:1"><button class="btn pri">Analyser</button></form><div id="tr" style="margin-top:10px"></div></div>`);
    $$('[data-s]', el).forEach(b => b.onclick = () => { style = b.dataset.s; draw(); });
    $('#re', el).onclick = draw;
    $$('[data-cp]', el).forEach(b => b.onclick = () => copy(b.dataset.cp));
    $('#saveReal', el).onclick = async () => { await db.put('me', { id: 'realids', list: $('#real', el).value.split('\n').map(s => s.trim()).filter(Boolean) }); toast('Enregistré', 'ok'); draw(); };
    $('#tf', el).onsubmit = e => {
      e.preventDefault(); const v = $('#ti', el).value.trim(); if (!v) return;
      const hits = linkRisk(v, [...realIds(), ...db.all('puppets').map(p => p.username)]);
      const tips = [];
      if (/\d{4}/.test(v) && /(19|20)\d{2}/.test(v)) tips.push('Contient une année : souvent ta date de naissance ou l\'année de création, facile à recouper.');
      if (/\d{2}$/.test(v)) tips.push('Finit par 2 chiffres : âge, département ou année ? À éviter si c\'est réel.');
      if (v.length < 5) tips.push('Très court : beaucoup de collisions, mais aussi souvent déjà pris.');
      render($('#tr', el), html`${hits.length ? hits.map(h => html`<p class="warn">⚠ Proche de <b>${h.r}</b> (similarité ${Math.round(h.sim * 100)} %${h.sub ? html`, partage « ${h.sub} »` : ''})</p>`) : html`<p class="ok">✓ Aucun lien évident avec tes identités et profils enregistrés.</p>`}
        ${tips.map(t => html`<p class="small muted">• ${t}</p>`)}
        <p class="small dim">Vérifie aussi s'il est déjà utilisé ailleurs : <a href="https://whatsmyname.app/" target="_blank" rel="noopener noreferrer">WhatsMyName</a>.</p>`);
    };
  };
  draw();
}

// ------------------------------------------------------------------ générateur de profils (sock puppets)
const PLATFORMS = {
  discord: { n: 'Discord', min: 2, max: 32, re: /^[a-z0-9_.]+$/, lower: true, fix: s => s.toLowerCase().replace(/[^a-z0-9_.]/g, '').replace(/\.{2,}/g, '.'), bio: 190 },
  roblox: { n: 'Roblox', min: 3, max: 20, re: /^[A-Za-z0-9]+_?[A-Za-z0-9]+$/, fix: s => s.replace(/[^A-Za-z0-9_]/g, '').replace(/_+/g, '_').replace(/^_|_$/g, '').replace(/(_.*)_/g, '$1'), bio: 1000 },
  tiktok: { n: 'TikTok', min: 2, max: 24, re: /^[a-z0-9_.]+$/, fix: s => s.toLowerCase().replace(/[^a-z0-9_.]/g, '').replace(/\.$/, ''), bio: 80 },
  instagram: { n: 'Instagram', min: 1, max: 30, re: /^[a-z0-9_.]+$/, fix: s => s.toLowerCase().replace(/[^a-z0-9_.]/g, '').replace(/\.$/, ''), bio: 150 },
  x: { n: 'X (Twitter)', min: 4, max: 15, re: /^[A-Za-z0-9_]+$/, fix: s => s.replace(/[^A-Za-z0-9_]/g, ''), bio: 160 },
  reddit: { n: 'Reddit', min: 3, max: 20, re: /^[A-Za-z0-9_-]+$/, fix: s => s.replace(/[^A-Za-z0-9_-]/g, ''), bio: 200 },
  github: { n: 'GitHub', min: 1, max: 39, re: /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/, fix: s => s.replace(/[^A-Za-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, ''), bio: 160 },
  twitch: { n: 'Twitch', min: 4, max: 25, re: /^[A-Za-z0-9_]+$/, fix: s => s.replace(/[^A-Za-z0-9_]/g, ''), bio: 300 },
  snapchat: { n: 'Snapchat', min: 3, max: 15, re: /^[a-z][a-z0-9._-]+$/, fix: s => s.toLowerCase().replace(/[^a-z0-9._-]/g, '').replace(/^[^a-z]+/, ''), bio: 150 },
};
const FIRST = 'Alex Sam Charlie Noa Robin Camille Eden Lou Sasha Jules Maé Andrea Kim Morgan Ari Nils Elio Lina Théo Inès Yanis Mila Léon Jade Rayan Zoé Nael Romy Ilan Elsa Kenzo Lana'.split(' ');
const INTERESTS = {
  gaming: ['jeux indé', 'speedrun', 'jeux rétro', 'FPS compétitif', 'jeux de survie', 'MMO', 'jeux de rythme', 'simulateurs', 'jeux de stratégie'],
  tech: ['Linux', 'claviers mécaniques', 'self-hosting', 'Raspberry Pi', 'retro computing', 'impression 3D', 'domotique'],
  art: ['pixel art', 'photo argentique', 'synthwave', 'lo-fi', 'aquarelle', 'modélisation 3D', 'BD franco-belge', 'animation'],
  life: ['randonnée', 'café de spécialité', 'cuisine asiatique', 'escalade', 'vélo', 'jardinage', 'astronomie', 'skate', 'running'],
  culture: ['films de SF', 'animes des années 90', 'polars', 'podcasts histoire', 'documentaires nature', 'jazz', 'métal', 'rap FR'],
};
const STYLE = [
  { n: 'tout en minuscules, peu de ponctuation', emo: 'rares' }, { n: 'phrases complètes, ponctuation soignée', emo: 'aucun' },
  { n: 'abréviations (mdr, jsp, tkt), phrases courtes', emo: 'fréquents' }, { n: 'anglais mélangé au français', emo: 'occasionnels' },
  { n: 'sobre et factuel', emo: 'aucun' }, { n: 'enthousiaste, beaucoup de points d\'exclamation', emo: 'fréquents' },
];
const BIO_T = [
  i => `${i[0]} · ${i[1]} · ${i[2]}`, i => `fan de ${i[0]} et de ${i[1]}`, i => `${i[0]} le jour, ${i[1]} la nuit`,
  i => `ici pour ${i[0]}. parfois ${i[1]}.`, i => `${i[0]} / ${i[1]}\n(pas de MP pro)`, i => `je poste surtout du ${i[0]}`,
];
function makeUsername(base, plat) {
  const P = PLATFORMS[plat];
  let u = P.fix(base);
  if (u.length > P.max) u = u.slice(0, P.max);
  while (u.length < P.min) u += randInt(10);
  if (P.re && !P.re.test(u)) u = P.fix(syllName() + randInt(100)).slice(0, P.max);
  return u;
}
function genPuppet(plat, theme) {
  const themes = theme === 'mix' ? Object.keys(INTERESTS) : [theme];
  const ints = []; while (ints.length < 4) { const x = pick(INTERESTS[pick(themes)]); if (!ints.includes(x)) ints.push(x); }
  const first = pick(FIRST);
  const base = pick([() => pick(ADJ) + pick(NOUN), () => syllName(), () => first.normalize('NFD').replace(/[̀-ͯ]/g, '') + pick(NOUN), () => pick(NOUN) + (randInt(900) + 100)])();
  const style = pick(STYLE);
  const wake = 7 + randInt(4), sleep = 22 + randInt(3);
  const hue1 = randInt(360), hue2 = (hue1 + 60 + randInt(120)) % 360;
  let bio = pick(BIO_T)(ints);
  if (style.n.startsWith('tout en minuscules')) bio = bio.toLowerCase();
  return {
    platform: plat, displayName: randInt(2) ? first : base.replace(/\d+$/, ''), username: makeUsername(base, plat),
    bio: bio.slice(0, PLATFORMS[plat].bio), interests: ints, style: style.n, emojis: style.emo,
    hours: `actif ~${wake}h–${String(sleep % 24).padStart(2, '0')}h, plutôt le soir`, age: 19 + randInt(12),
    seed: [...rand(8)].join('.'), hue1, hue2, warm: 'Laisse le compte vieillir 2 à 4 semaines avec une activité banale avant de t\'en servir.',
  };
}
function avatarSvg(p) {
  const r = (i => () => { i = (i * 9301 + 49297) % 233280; return i / 233280; })(p.seed.split('.').reduce((a, b) => a * 31 + +b, 7) % 233280);
  let shapes = '';
  for (let i = 0; i < 6; i++) {
    const x = r() * 256, y = r() * 256, s = 40 + r() * 120, h = r() < .5 ? p.hue1 : p.hue2;
    shapes += r() < .5 ? `<circle cx="${x}" cy="${y}" r="${s / 2}" fill="hsl(${h} 70% ${40 + r() * 30}%)" opacity=".85"/>` : `<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="${s / 5}" transform="rotate(${r() * 90} ${x} ${y})" fill="hsl(${h} 65% ${35 + r() * 30}%)" opacity=".8"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><rect width="256" height="256" fill="hsl(${p.hue1} 40% 14%)"/>${shapes}</svg>`;
}
function svgToPng(svg, name) {
  const img = new Image();
  img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 512; c.getContext('2d').drawImage(img, 0, 0, 512, 512); c.toBlob(b => download(name, b), 'image/png'); };
  img.src = 'data:image/svg+xml;base64,' + btoa(svg);
}

function puppetTool(el) {
  let plat = 'discord', theme = 'mix', cur = genPuppet(plat, theme);
  const draw = () => {
    const hits = linkRisk(cur.username, [...realIds(), ...db.all('puppets').map(p => p.username)]);
    const saved = db.all('puppets').sort((a, b) => b.createdAt - a.createdAt);
    render(el, html`
      <div class="card">
        <p class="small muted">Crée une identité de couverture fictive pour enquêter sans exposer ton vrai compte. Les personnages générés sont adultes et inventés : n'imite jamais une vraie personne.</p>
        <div class="row"><select id="plat" style="width:auto">${Object.entries(PLATFORMS).map(([k, v]) => html`<option value="${k}" ${k === plat ? raw('selected') : ''}>${v.n}</option>`)}</select>
        <select id="theme" style="width:auto">${[['mix', 'Centres d\'intérêt variés'], ['gaming', 'Gaming'], ['tech', 'Tech'], ['art', 'Art'], ['life', 'Lifestyle'], ['culture', 'Culture']].map(([k, n]) => html`<option value="${k}" ${k === theme ? raw('selected') : ''}>${n}</option>`)}</select>
        <button class="btn grd" id="gen">🎲 Générer</button></div>
      </div>
      <div class="card"><div class="row" style="align-items:flex-start;gap:18px">
        <div style="text-align:center">${raw(avatarSvg(cur).replace('<svg ', '<svg style="width:128px;height:128px;border-radius:50%" '))}<br><button class="btn sm" id="dlAv" style="margin-top:6px">Télécharger l'avatar</button></div>
        <div style="flex:1;min-width:240px">
          <table class="small"><tbody>
            <tr><th>Plateforme</th><td>${PLATFORMS[cur.platform].n}</td></tr>
            <tr><th>Nom affiché</th><td><input type="text" id="dn" value="${cur.displayName}"></td></tr>
            <tr><th>Identifiant</th><td><input type="text" id="un" value="${cur.username}" class="mono"><div class="small ${PLATFORMS[cur.platform].re.test(cur.username) ? 'ok' : 'bad'}">${PLATFORMS[cur.platform].min}–${PLATFORMS[cur.platform].max} caractères, règles ${PLATFORMS[cur.platform].n} ${PLATFORMS[cur.platform].re.test(cur.username) ? '✓' : '✗'}</div>${hits.length ? html`<div class="small warn">⚠ ressemble à ${hits[0].r}</div>` : ''}</td></tr>
            <tr><th>Bio</th><td><textarea id="bio" style="min-height:60px">${cur.bio}</textarea></td></tr>
            <tr><th>Âge du personnage</th><td>${cur.age} ans</td></tr>
            <tr><th>Centres d'intérêt</th><td>${cur.interests.join(', ')}</td></tr>
            <tr><th>Style d'écriture</th><td>${cur.style} · emojis ${cur.emojis}</td></tr>
            <tr><th>Rythme</th><td>${cur.hours}</td></tr>
          </tbody></table>
          <div class="row" style="margin-top:10px"><button class="btn pri" id="save">💾 Enregistrer dans mes profils</button><button class="btn" id="cpAll">Copier la fiche</button></div>
        </div></div></div>
      <div class="card"><h3>Checklist avant de créer le compte</h3>
        ${['Email dédié (alias SimpleLogin / addy.io ou boîte séparée), jamais ton vrai email', 'Navigateur ou profil séparé (conteneur Firefox, profil Chrome dédié)', 'VPN activé, et jamais de connexion depuis ton IP perso', 'Pas de numéro de téléphone perso : si un numéro est exigé, change de plateforme ou utilise une ligne dédiée', 'Ne suis jamais tes vrais comptes et n\'interagis pas avec tes proches', 'Fais vieillir le compte 2 à 4 semaines avec une activité banale avant de t\'en servir', 'Respecte le style d\'écriture et les horaires du personnage, pas les tiens', 'Respecte les conditions de la plateforme : certaines interdisent les comptes secondaires'].map(t => html`<label class="chk"><input type="checkbox"> ${t}</label>`)}</div>
      <div class="card"><h2>🗂️ Mes profils de couverture (${saved.length})</h2>
        ${saved.length ? html`<table class="small"><thead><tr><th>Plateforme</th><th>Identifiant</th><th>Email / alias</th><th>Créé</th><th></th></tr></thead><tbody>${saved.map(p => html`<tr><td>${PLATFORMS[p.platform]?.n || p.platform}</td><td class="mono">${p.username}</td><td><input type="text" data-em="${p.id}" value="${p.email || ''}" placeholder="alias utilisé"></td><td>${fmtDate(p.createdAt).split(' ')[0]}</td><td><button class="ibtn" data-del="${p.id}" aria-label="Supprimer">✕</button></td></tr>`)}</tbody></table>` : html`<p class="empty small">Aucun profil enregistré.</p>`}</div>`);
    $('#plat', el).onchange = e => { plat = e.target.value; cur = genPuppet(plat, theme); draw(); };
    $('#theme', el).onchange = e => { theme = e.target.value; cur = genPuppet(plat, theme); draw(); };
    $('#gen', el).onclick = () => { cur = genPuppet(plat, theme); draw(); };
    $('#dn', el).oninput = e => cur.displayName = e.target.value;
    $('#un', el).onchange = e => { cur.username = e.target.value; draw(); };
    $('#bio', el).oninput = e => cur.bio = e.target.value;
    $('#dlAv', el).onclick = () => svgToPng(avatarSvg(cur), cur.username + '.png');
    $('#save', el).onclick = async () => { await db.put('puppets', { ...cur }); toast('Profil enregistré (chiffré)', 'ok'); cur = genPuppet(plat, theme); draw(); };
    $('#cpAll', el).onclick = () => copy(`${PLATFORMS[cur.platform].n}\nNom : ${cur.displayName}\nIdentifiant : ${cur.username}\nBio : ${cur.bio}\nÂge : ${cur.age}\nIntérêts : ${cur.interests.join(', ')}\nStyle : ${cur.style}, emojis ${cur.emojis}\nRythme : ${cur.hours}`);
    $$('[data-em]', el).forEach(i => i.onchange = async () => { const p = db.get('puppets', i.dataset.em); p.email = i.value; await db.put('puppets', p); toast('Enregistré', 'ok'); });
    $$('[data-del]', el).forEach(b => b.onclick = async () => { if (await confirmBox('Supprimer ce profil ?', 'Supprimer', true)) { await db.del('puppets', b.dataset.del); draw(); } });
  };
  draw();
}

// ------------------------------------------------------------------ métadonnées
const TAGS = { 0x010F: 'Fabricant', 0x0110: 'Modèle', 0x0131: 'Logiciel', 0x0132: 'Date de modification', 0x013B: 'Auteur', 0x8298: 'Copyright', 0x9003: 'Date de prise de vue', 0x9004: 'Date de numérisation', 0xA430: 'Propriétaire de l\'appareil', 0xA431: 'Numéro de série du boîtier', 0xA433: 'Marque d\'objectif', 0xA434: 'Modèle d\'objectif', 0xA435: 'Numéro de série de l\'objectif', 0x9010: 'Fuseau horaire', 0x9011: 'Fuseau (prise de vue)', 0x010E: 'Description', 0x9286: 'Commentaire', 0xA420: 'ID unique de l\'image' };
function parseExif(buf) {
  const v = new DataView(buf); const out = {};
  if (v.getUint16(0) !== 0xFFD8) return out;
  let o = 2;
  while (o < v.byteLength - 4) {
    const mk = v.getUint16(o), len = v.getUint16(o + 2);
    if (mk === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) { readTiff(v, o + 10, out); break; }
    if ((mk & 0xFF00) !== 0xFF00) break;
    o += 2 + len;
  }
  return out;
}
function readTiff(v, t, out) {
  const le = v.getUint16(t) === 0x4949;
  const u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
  const val = (e) => {
    const type = u16(e + 2), cnt = u32(e + 4), sz = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8][type] || 1;
    const p = cnt * sz > 4 ? t + u32(e + 8) : e + 8;
    if (type === 2) { let s = ''; for (let i = 0; i < cnt - 1 && p + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(p + i)); return s.trim(); }
    if (type === 3) return u16(p);
    if (type === 4) return u32(p);
    if (type === 5 || type === 10) { const a = []; for (let i = 0; i < cnt; i++) a.push(u32(p + i * 8) / (u32(p + i * 8 + 4) || 1)); return cnt === 1 ? a[0] : a; }
    if (type === 7) { let s = ''; for (let i = 0; i < Math.min(cnt, 200); i++) { const c = v.getUint8(p + i); if (c >= 32 && c < 127) s += String.fromCharCode(c); } return s.trim(); }
    return null;
  };
  const ifd = (off, gps) => {
    const p = t + off; if (p + 2 > v.byteLength) return;
    const n = u16(p);
    for (let i = 0; i < n; i++) {
      const e = p + 2 + i * 12; if (e + 12 > v.byteLength) break;
      const tag = u16(e);
      try {
        if (!gps && tag === 0x8769) ifd(u32(e + 8));
        else if (!gps && tag === 0x8825) { out._gps = {}; ifd(u32(e + 8), true); }
        else if (gps) out._gps[tag] = val(e);
        else if (TAGS[tag]) { const x = val(e); if (x !== null && x !== '') out[TAGS[tag]] = x; }
      } catch {}
    }
  };
  ifd(u32(t + 4));
  const g = out._gps; delete out._gps;
  if (g && Array.isArray(g[2]) && Array.isArray(g[4])) {
    const dms = a => a[0] + a[1] / 60 + a[2] / 3600;
    let lat = dms(g[2]), lon = dms(g[4]);
    if (g[1] === 'S') lat = -lat; if (g[3] === 'W') lon = -lon;
    if (isFinite(lat) && isFinite(lon) && (lat || lon)) out.GPS = { lat: +lat.toFixed(6), lon: +lon.toFixed(6), alt: g[6] };
  }
}
function parsePng(buf) {
  const v = new DataView(buf), out = {}; let o = 8;
  while (o < v.byteLength - 12) {
    const len = v.getUint32(o), type = String.fromCharCode(...new Uint8Array(buf, o + 4, 4));
    if (type === 'tEXt' || type === 'iTXt') { const s = new TextDecoder().decode(new Uint8Array(buf, o + 8, Math.min(len, 2000))).replace(/\0+/g, ' : '); out['Texte PNG ' + (Object.keys(out).length + 1)] = s.slice(0, 300); }
    if (type === 'eXIf') out['Bloc EXIF'] = len + ' octets (présent)';
    if (type === 'tIME') out['Date interne'] = 'présente';
    if (type === 'IEND') break;
    o += 12 + len;
  }
  return out;
}
function parsePdf(buf) {
  const s = new TextDecoder('latin1').decode(new Uint8Array(buf).slice(0, 3000000)), out = {};
  for (const k of ['Author', 'Creator', 'Producer', 'Title', 'Subject', 'Keywords', 'CreationDate', 'ModDate']) { const m = s.match(new RegExp('/' + k + '\\s*\\(([^)]{0,200})\\)')); if (m) out[k] = m[1]; }
  for (const k of ['dc:creator', 'xmp:CreatorTool', 'pdf:Producer', 'xmpMM:DocumentID']) { const m = s.match(new RegExp('<' + k + '>([\\s\\S]{0,300}?)</' + k + '>')); if (m) out[k] = m[1].replace(/<[^>]+>/g, ' ').trim(); }
  const paths = s.match(/[A-Z]:\\\\?(Users|Documents and Settings)\\\\?[^\\()<>\s]{1,40}/g); if (paths) out['Chemin local'] = [...new Set(paths)].slice(0, 3).join(' | ');
  return out;
}

function metaTool(el) {
  render(el, html`<div class="card" id="drop" style="border-style:dashed;text-align:center;padding:36px">
      <h2>Dépose une image ou un PDF</h2><p class="muted small">JPEG, PNG, WebP, HEIC (lecture seule), PDF. Analyse 100 % locale.</p>
      <label class="btn pri" style="margin:0 auto;display:inline-flex;text-transform:none;letter-spacing:0;font-size:inherit;color:#fff">Choisir un fichier<input type="file" id="f" hidden></label></div><div id="res"></div>`);
  const drop = $('#drop', el);
  drop.ondragover = e => { e.preventDefault(); drop.style.borderColor = 'var(--acc)'; };
  drop.ondragleave = () => drop.style.borderColor = '';
  drop.ondrop = e => { e.preventDefault(); drop.style.borderColor = ''; if (e.dataTransfer.files[0]) analyze(e.dataTransfer.files[0]); };
  $('#f', el).onchange = e => e.target.files[0] && analyze(e.target.files[0]);

  async function analyze(f) {
    const buf = await f.arrayBuffer();
    const isImg = f.type.startsWith('image/');
    let meta = {};
    if (/jpe?g/.test(f.type)) meta = parseExif(buf); else if (f.type === 'image/png') meta = parsePng(buf); else if (f.type === 'application/pdf') meta = parsePdf(buf);
    const risky = ['GPS', 'Numéro de série du boîtier', 'Propriétaire de l\'appareil', 'Auteur', 'Author', 'dc:creator', 'Chemin local', 'Numéro de série de l\'objectif'];
    const keys = Object.keys(meta);
    const score = keys.filter(k => risky.includes(k)).length;
    render($('#res', el), html`<div class="card">
      <div class="row"><h2 style="margin:0">${f.name}</h2><span class="pill">${f.type || '?'} · ${fmtSize(f.size)}</span>
      <span class="pill ${score ? 'bad' : keys.length ? 'warn' : 'ok'}">${score ? `⚠ ${score} info(s) sensible(s)` : keys.length ? 'Métadonnées présentes' : '✓ Aucune métadonnée trouvée'}</span></div>
      ${f.name.match(/IMG_\d{8}|\d{8}_\d{6}|Screenshot_\d|Capture d.écran \d{4}/) ? html`<p class="small warn" style="margin-top:8px">⚠ Le nom du fichier contient une date ou un format d'appareil. Renomme-le avant de le partager.</p>` : ''}
      ${keys.length ? html`<table style="margin-top:10px"><tbody>${keys.map(k => html`<tr><th style="width:40%">${risky.includes(k) ? '⚠ ' : ''}${k}</th><td class="mono small">${k === 'GPS' ? html`${meta.GPS.lat}, ${meta.GPS.lon}${meta.GPS.alt ? ` (alt. ${Math.round(meta.GPS.alt)} m)` : ''} — <a href="https://www.openstreetmap.org/?mlat=${meta.GPS.lat}&mlon=${meta.GPS.lon}#map=17/${meta.GPS.lat}/${meta.GPS.lon}" target="_blank" rel="noopener noreferrer">voir sur la carte</a>` : String(meta[k])}</td></tr>`)}</tbody></table>` : ''}
      ${isImg ? html`<div class="row" style="margin-top:14px"><button class="btn grd" id="clean">🧹 Télécharger une version propre</button><span class="small dim">Ré-encodée : EXIF, GPS, profils et commentaires supprimés.</span></div><canvas id="cv" hidden></canvas>` : ''}
      ${f.type === 'application/pdf' ? html`<p class="small muted" style="margin-top:12px">Pour nettoyer un PDF : imprime-le en PDF (« Microsoft Print to PDF » / « Enregistrer en PDF »), ou utilise <span class="kbd">exiftool -all= fichier.pdf</span> puis <span class="kbd">qpdf --linearize</span>.</p>` : ''}
      ${!isImg && f.type !== 'application/pdf' ? html`<p class="small muted">Format non analysé en détail. Pour tout type de fichier : <span class="kbd">exiftool -a -G1 fichier</span>.</p>` : ''}
    </div>`);
    $('#clean', el)?.addEventListener('click', async () => {
      const img = new Image(); img.src = URL.createObjectURL(f); await img.decode();
      const c = $('#cv', el); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
      const type = f.type === 'image/png' ? 'image/png' : f.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
      c.toBlob(b => { download('clean_' + randInt(1e6) + '.' + type.split('/')[1].replace('jpeg', 'jpg'), b); toast('Image nettoyée ✓', 'ok'); }, type, .92);
    });
  }
}

// ------------------------------------------------------------------ lien suspect
const LOGGERS = 'grabify.link grabify.org grabify.icu iplogger.org iplogger.com iplogger.ru iplogger.co iplogger.info 2no.co yip.su blasze.com ps3cfw.com bmwforum.co leancoding.co quickmessage.us spottyfly.com stopify.co yourmy.monster freegiftcards.co joinmy.site curiouscat.club catsnthings.fun catsnthing.com gyazos.com wow-ss.com ipgrabber.ru ipgraber.ru lovebird.guru trulove.guru dateing.club otherhalf.life shrekis.life datasig.io datauth.io headshot.monster gaming-at-my.best progaming.monster screenshare.host myprivate.pics noodshare.pics minecraftskins.net iplis.ru 02ip.ru ezstat.ru canarytokens.com'.split(' ');
const SHORT = 'bit.ly tinyurl.com t.co goo.gl is.gd cutt.ly rb.gy shorturl.at ow.ly buff.ly rebrand.ly s.id t.ly v.gd tiny.cc bl.ink short.io lnkd.in shorte.st adf.ly linktr.ee'.split(' ');
// Marques souvent imitées → tous leurs domaines officiels
const BRANDS = {
  roblox: ['roblox.com', 'rbxcdn.com', 'rbx.com', 'robloxlabs.com', 'roblox.qq.com'],
  discord: ['discord.com', 'discord.gg', 'discordapp.com', 'discordapp.net', 'discord.media', 'discord.gift', 'discord.new', 'discordstatus.com', 'dis.gd'],
  steam: ['steamcommunity.com', 'steampowered.com', 'steamstatic.com', 's.team', 'steamdeck.com'],
  google: ['google.com', 'google.fr', 'googleusercontent.com', 'gstatic.com', 'goo.gl', 'g.co', 'youtube.com', 'youtu.be'],
  youtube: ['youtube.com', 'youtu.be', 'ytimg.com'],
  paypal: ['paypal.com', 'paypal.me', 'paypalobjects.com'],
  instagram: ['instagram.com', 'cdninstagram.com', 'instagr.am'],
  tiktok: ['tiktok.com', 'tiktokcdn.com', 'tiktokv.com'],
  github: ['github.com', 'githubusercontent.com', 'githubassets.com', 'github.dev', 'github.blog', 'githubstatus.com'],
  microsoft: ['microsoft.com', 'live.com', 'outlook.com', 'office.com', 'microsoftonline.com', 'xbox.com', 'aka.ms'],
  apple: ['apple.com', 'icloud.com', 'apple.co'],
  epicgames: ['epicgames.com', 'fortnite.com', 'unrealengine.com'],
  twitch: ['twitch.tv', 'twitchcdn.net', 'ttvnw.net'],
  twitter: ['twitter.com', 'x.com', 't.co', 'twimg.com'],
  facebook: ['facebook.com', 'fb.com', 'fbcdn.net', 'messenger.com', 'meta.com'],
  netflix: ['netflix.com', 'nflxext.com'], amazon: ['amazon.com', 'amazon.fr', 'amzn.to', 'amazonaws.com'],
  binance: ['binance.com'], coinbase: ['coinbase.com'], snapchat: ['snapchat.com', 'snap.com'],
};
// Hébergeurs où chaque utilisateur a son propre sous-domaine (le « vrai » site est le sous-domaine)
const HOSTING = { 'github.io': 'GitHub Pages', 'gitlab.io': 'GitLab Pages', 'vercel.app': 'Vercel', 'netlify.app': 'Netlify', 'pages.dev': 'Cloudflare Pages', 'workers.dev': 'Cloudflare Workers', 'web.app': 'Firebase', 'firebaseapp.com': 'Firebase', 'herokuapp.com': 'Heroku', 'onrender.com': 'Render', 'glitch.me': 'Glitch', 'replit.app': 'Replit', 'repl.co': 'Replit', 'surge.sh': 'Surge', 'blogspot.com': 'Blogger', 'wixsite.com': 'Wix', 'weebly.com': 'Weebly', '000webhostapp.com': '000webhost', 'neocities.org': 'Neocities' };
const TUNNELS = ['ngrok.io', 'ngrok-free.app', 'ngrok.app', 'trycloudflare.com', 'loca.lt', 'serveo.net', 'localhost.run'];
const BAD_TLD = 'xyz top gq tk ml cf ga click gift monster fun site online live icu buzz rest cam sbs cfd lol quest zip mov'.split(' ');
const BAIT = /(free|gratuit|nitro|robux|gift|giveaway|cadeau|verify|verif|login|signin|account|secure|claim|reward|airdrop|wallet|steam-?trade|hack|generator|password)/i;
function lev(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
const regDomain = h => { const p = h.split('.'); return p.length > 2 && /^(co|com|org|net|gov|ac)$/.test(p.at(-2)) && p.at(-1).length === 2 ? p.slice(-3).join('.') : p.slice(-2).join('.'); };
const skel = s => s.replace(/0/g, 'o').replace(/[1l|]/g, 'i').replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/5/g, 's').replace(/3/g, 'e').replace(/4/g, 'a');

function analyzeUrl(input) {
  const f = []; let u;
  let s = input.trim();
  if (!/^[a-z][\w+.-]*:/i.test(s)) s = 'http://' + s;
  try { u = new URL(s); } catch { return { err: 'URL invalide' }; }
  const host = u.hostname.toLowerCase();
  const add = (lvl, t) => f.push([lvl, t]);
  const hostSuffix = Object.keys(HOSTING).find(d => host.endsWith('.' + d));
  let reg = regDomain(host), core = host;
  if (hostSuffix) {
    const sub = host.slice(0, -hostSuffix.length - 1).split('.').at(-1);
    reg = sub + '.' + hostSuffix; core = host.slice(0, -hostSuffix.length - 1);
    add(0, `Site personnel hébergé sur ${HOSTING[hostSuffix]} (compte « ${sub} »). Normal pour un projet perso, mais n'importe qui peut en créer un : ce n'est pas un site officiel de ${HOSTING[hostSuffix]}.`);
  }
  const official = Object.entries(BRANDS).find(([, ds]) => ds.some(d => host === d || host.endsWith('.' + d)) || (ds[0].startsWith('google.') && /^google\.[a-z.]{2,6}$/.test(reg)));
  if (official) add(0, `Domaine officiel ${official[0][0].toUpperCase() + official[0].slice(1)} : ${reg}`);
  const tunnel = TUNNELS.find(d => host === d || host.endsWith('.' + d));
  if (tunnel) core = host.slice(0, -tunnel.length - 1);
  if (tunnel) add(2, 'Tunnel temporaire (ngrok, Cloudflare Tunnel…) : souvent utilisé pour du phishing ou des IP loggers faits maison.');
  if (LOGGERS.some(d => host === d || host.endsWith('.' + d))) add(3, 'Domaine connu d\'IP logger : ouvrir le lien donne ton adresse IP, ton navigateur et ta position approximative à la personne qui l\'a créé.');
  if (SHORT.some(d => host === d || host.endsWith('.' + d))) add(2, 'Raccourcisseur de lien : la vraie destination est cachée. Déplie-le avant de l\'ouvrir (en ajoutant « + » à la fin pour bit.ly, ou via un service de dépliage).');
  if (host.includes('xn--')) add(3, 'Nom de domaine en punycode (IDN) : peut imiter un vrai site avec des lettres d\'un autre alphabet.');
  if (/[^\x00-\x7F]/.test(input)) add(2, 'Caractères non-ASCII dans le lien (homoglyphes possibles).');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[')) add(2, 'Le lien pointe vers une adresse IP brute, pas un nom de domaine.');
  if (u.username || u.password || /@/.test(input.split('?')[0].replace(/^[a-z]+:\/\//i, '').split('/')[0])) add(3, 'Le lien contient un « @ » avant le domaine : tout ce qui précède est ignoré, le vrai site est après.');
  if (u.protocol === 'http:' && /^https?:/i.test(input.trim())) add(1, 'Pas de HTTPS : la connexion n\'est pas chiffrée.');
  if (!['http:', 'https:'].includes(u.protocol)) add(3, 'Protocole inhabituel : ' + u.protocol);
  const tld = host.split('.').at(-1);
  if (BAD_TLD.includes(tld) && !official) add(1, `Extension .${tld} très utilisée pour l'arnaque (pas forcément malveillante).`);
  if (host.split('.').length > 4) add(1, 'Beaucoup de sous-domaines : technique courante pour cacher le vrai domaine.');
  if (!official) {
    const regName = reg.split('.')[0];
    const tokens = [...new Set([...core.split(/[.-]/), regName.replace(/-/g, '')])].filter(t => t.length >= 4);
    let typo = false;
    for (const [bn, ds] of Object.entries(BRANDS)) {
      const names = [...new Set([bn, ...ds.map(d => d.split('.')[0])])].filter(n => n.length >= 4);
      for (const t of tokens) for (const n of names) {
        if (typo || t === n) continue;
        const near = skel(t) === skel(n) || (t[0] === n[0] && lev(t, n) <= (n.length > 7 ? 2 : 1));
        if (near) { add(3, `Typosquatting : « ${t} » imite ${n} (${ds[0]}).`); typo = true; }
      }
      if (!typo && core.includes(bn)) add(core.split(/[.-]/).includes(bn) || regName === bn ? 2 : 1, `Contient « ${bn} » mais le vrai domaine est ${reg}, pas ${ds[0]}.`);
    }
  }
  if (!official && BAIT.test(u.pathname + u.search + core)) {
    add(1, 'Mots-appâts (free, nitro, robux, verify, login…) typiques du phishing.');
    if (BAD_TLD.includes(tld) || /(robux|nitro|steam|gift)/i.test(core)) add(2, 'Appât + domaine non officiel : schéma classique de faux site « cadeau gratuit ».');
  }
  if (/\.(exe|scr|bat|cmd|msi|apk|jar|lnk|ps1|vbs|js|hta|iso|rar|zip|7z)(\?|$)/i.test(u.pathname)) add(2, 'Téléchargement direct d\'un fichier exécutable ou d\'une archive.');
  if (/(token|session|cookie|roblosecurity)/i.test(u.search)) add(2, 'Paramètres qui parlent de token ou de session : méfiance.');
  if ((u.search + u.hash).length > 200) add(1, 'Paramètres très longs : souvent du pistage ou de l\'encodage.');
  const trackers = [...u.searchParams.keys()].filter(k => /^(utm_|fbclid|gclid|igshid|si$|ref|mc_|_hs|yclid)/i.test(k));
  const clean = new URL(u); trackers.forEach(k => clean.searchParams.delete(k));
  const max = Math.max(0, ...f.map(x => x[0]));
  return { u, host, reg, f, max, trackers, clean: clean.toString() };
}

function linkTool(el) {
  render(el, html`<div class="card"><form id="lf" class="row"><input type="text" id="li" placeholder="colle le lien suspect ici (il ne sera pas ouvert)" style="flex:1" autocomplete="off"><button class="btn pri">Analyser</button></form>
    <p class="small dim" style="margin-top:8px">L'analyse est faite localement, sans visiter le lien. Détecte les IP loggers, le typosquatting, les homoglyphes, les raccourcisseurs et les traceurs.</p></div><div id="lr"></div>`);
  $('#lf', el).onsubmit = e => {
    e.preventDefault();
    const r = analyzeUrl($('#li', el).value);
    if (r.err) return render($('#lr', el), html`<div class="card bad">${r.err}</div>`);
    const verdict = [['✅ Rien de suspect détecté', 'ok'], ['🟡 Prudence', 'warn'], ['🟠 Suspect', 'warn'], ['🔴 Dangereux : ne clique pas', 'bad']][r.max];
    render($('#lr', el), html`<div class="card">
      <div class="row"><h2 style="margin:0" class="${verdict[1]}">${verdict[0]}</h2></div>
      <table style="margin-top:10px" class="small"><tbody>
        <tr><th>Domaine réel</th><td class="mono"><b>${r.reg}</b></td></tr><tr><th>Hôte complet</th><td class="mono">${r.host}</td></tr>
        <tr><th>Chemin</th><td class="mono">${decodeURIComponent(r.u.pathname).slice(0, 200)}</td></tr></tbody></table>
      <div style="margin-top:12px">${r.f.length ? r.f.sort((a, b) => b[0] - a[0]).map(([l, t]) => html`<p class="${['ok', 'muted', 'warn', 'bad'][l]}">${['✓', '•', '⚠', '⛔'][l]} ${t}</p>`) : html`<p class="muted">Aucun signal. Ça ne garantit pas que le site est sûr.</p>`}</div>
      ${r.trackers.length ? html`<p class="small">Traceurs retirés (${r.trackers.join(', ')}) :</p><div class="out small">${r.clean}</div><button class="btn sm" id="cpc" style="margin-top:6px">Copier le lien nettoyé</button>` : ''}
      <hr><p class="small muted">Pour aller plus loin sans t'exposer : <a href="https://urlscan.io/" target="_blank" rel="noopener noreferrer">urlscan.io</a> · <a href="https://www.virustotal.com/gui/home/url" target="_blank" rel="noopener noreferrer">VirusTotal</a>. Ces services voient le lien que tu leur donnes.</p></div>`);
    $('#cpc', el)?.addEventListener('click', () => copy(r.clean));
  };
}
export { analyzeUrl, linkRisk };
