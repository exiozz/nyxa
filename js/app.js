// Nyxa — démarrage : création du coffre, déverrouillage, liaison d'un appareil
import * as db from './store.js';
import { html, render, $, toast } from './ui.js';
import { newIdentity, fingerprint, randInt } from './crypto.js';
import { drawShell, go } from './shell.js';
import * as sync from './sync.js';
import * as license from './license.js';
const { BUY_URL, FREE_URL } = license;

const app = document.getElementById('app');

function scorePass(p) {
  let s = 0;
  if (p.length >= 10) s++; if (p.length >= 14) s++; if (p.length >= 20) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^\w]/.test(p) || /\s/.test(p)) s++;
  return Math.min(5, s);
}

const ADJ = ['silent', 'hollow', 'lunar', 'static', 'velvet', 'crimson', 'hidden', 'quiet', 'neon', 'cold', 'faded', 'obscure', 'amber', 'cobalt', 'pale', 'rusty'];
const NOUN = ['fox', 'raven', 'moth', 'echo', 'comet', 'lynx', 'orbit', 'cipher', 'nomad', 'falcon', 'prism', 'atlas', 'wraith', 'signal', 'ember', 'vector'];
async function autoProfile() {
  const id = await newIdentity();
  const fp = await fingerprint(id.sigPub);
  await db.put('me', { id: 'identity', ...id, fp });
  const name = ADJ[randInt(ADJ.length)] + '_' + NOUN[randInt(NOUN.length)];
  await db.put('me', { id: 'profile', name, handle: name + '#' + fp.slice(0, 4), fp, sigPub: id.sigPub, dhPub: id.dhPub, status: 'online', bio: '', color: `hsl(${randInt(360)} 65% 55%)`, banner: '', badges: ['🌑'], joined: Date.now() });
  await sync.ensureSecret();
}
// Entrée directe : coffre à clé d'appareil créé ou ouvert sans rien demander
async function enter(meta, linkSecret) {
  if (!meta) {
    await db.createDeviceVault();
    if (linkSecret) return linking(linkSecret);
    await autoProfile();
  } else {
    await db.unlockDevice();
    if (!db.get('me', 'identity')) await autoProfile();
  }
  boot();
}
function linking(secret) {
  render(app, html`<div class="lock land"><main class="land-in" style="grid-template-columns:1fr;max-width:520px">
    <div class="eye-big" id="eye"></div>
    <div class="panel"><div class="panel-h"><span>LIAISON</span><span class="dim">P2P CHIFFRÉ</span></div>
      <p id="st" class="muted">Recherche de ton autre appareil… Laisse Nyxa ouvert dessus.</p>
      <button class="linkish" id="skip">Annuler et commencer avec un nouveau profil</button></div></main></div>`);
  import('./eye.js').then(m => m.mountEye($('#eye'), { size: 220 }));
  $('#skip').onclick = async () => { await autoProfile(); history.replaceState(null, '', '#home'); boot(); };
  sync.receiveFirst(secret, t => { $('#st').textContent = t; })
    .then(n => { toast(n + ' éléments reçus', 'ok'); history.replaceState(null, '', '#home'); boot(); })
    .catch(async err => { $('#st').textContent = err.message; });
}

function lockScreen(meta, linkSecret, needKey = false) {
  const fresh = !meta;
  render(app, html`
  <div class="lock land">
    <header class="l-top">
      <span class="l-mark"><span id="eyeMini" class="l-eye"></span>NYXA</span>
      <span class="l-meta">v1 · build local · <span id="clk">--:--:--</span> UTC</span>
      <span class="l-meta right"><i class="dot"></i>nœud prêt</span>
    </header>
    <main class="land-in">
      <section class="l-left">
        <div class="l-idx">[01] réseau chiffré pair-à-pair</div>
        <h1 class="headline">Personne<br>ne regarde.<br><span class="acc">Sauf toi.</span></h1>
        <p class="lede">Dossiers d'enquête, graphe de liens, outils OPSEC, messagerie P2P et IA locale. Le tout tourne dans ton navigateur, sans compte ni serveur de données.</p>
        <pre class="term" id="term" aria-label="Vérification de ton navigateur"></pre>
      </section>
      <section class="l-right">
        <div class="eye-big" id="eye"></div>
        <div class="panel">
          <div class="panel-h"><span>${needKey ? 'ACTIVATION' : fresh ? (linkSecret ? 'LIAISON' : 'NOUVEAU COFFRE') : 'COFFRE VERROUILLÉ'}</span><span class="dim">${needKey ? 'CLÉ SIGNÉE' : 'AES-256-GCM'}</span></div>
          ${needKey ? html`
            <p class="small muted">Nyxa s'utilise avec une clé d'accès. Elle est vérifiée sur ton appareil (signature cryptographique), sans compte et sans serveur.</p>
            <form id="kf">
              <label for="key">clé d'accès</label>
              <textarea id="key" rows="3" class="mono" style="min-height:0;font-size:.8rem;word-break:break-all" placeholder="NYXA-…" autocomplete="off" spellcheck="false" required></textarea>
              <button class="btn pri wide" id="kgo">Activer <span class="kbd-in">↵</span></button>
              <p id="kst" class="small muted" style="margin-top:10px"></p>
            </form>
            <div class="key-ways">
              <a class="btn" href="${BUY_URL}" target="_blank" rel="noopener noreferrer">Acheter une clé</a>
              <a class="btn ghost" href="${FREE_URL}" target="_blank" rel="noopener noreferrer">Obtenir une clé gratuite</a>
            </div>
          ` : fresh ? html`
            <p class="small muted">${linkSecret ? 'Choisis un mot de passe pour cet appareil. Ton profil, tes dossiers et tes messages vont arriver depuis ton autre appareil.' : html`Ce mot de passe chiffre tout sur cet appareil. <b>Aucune récupération possible</b> : si tu l'oublies, tout est perdu.`}</p>
            <form id="f">
              ${linkSecret ? '' : html`<label for="name">pseudo</label><input type="text" id="name" maxlength="32" required autocomplete="off" placeholder="ghost">`}
              <label for="p1">mot de passe</label><input type="password" id="p1" required minlength="8" autocomplete="new-password">
              <div class="meter thin"><i id="pm" style="width:0"></i></div>
              <label for="p2">confirmer</label><input type="password" id="p2" required autocomplete="new-password">
              <button class="btn pri wide" id="go">${linkSecret ? 'Lier cet appareil' : 'Créer le coffre'} <span class="kbd-in">↵</span></button>
              <p id="st" class="small muted" style="margin-top:10px"></p>
            </form>
            ${linkSecret ? '' : html`<button class="linkish" id="linkBtn">J'ai déjà Nyxa sur un autre appareil →</button>`}
          ` : html`
            <form id="f">
              <label for="p1">mot de passe</label><input type="password" id="p1" required autocomplete="current-password">
              <button class="btn pri wide" id="go">Déverrouiller <span class="kbd-in">↵</span></button>
              <p id="st" class="small muted" style="margin-top:10px"></p>
            </form>
            <button class="linkish danger" id="wipe">Effacer toutes les données de cet appareil</button>
          `}
        </div>
      </section>
    </main>
    <footer class="l-foot">
      <div><b>01 · Coffre</b><span>Tout est chiffré sur ton appareil avec ta clé. Aucune copie ailleurs.</span></div>
      <div><b>02 · Réseau</b><span>Messages signés et chiffrés de bout en bout, transmis de pair à pair.</span></div>
      <div><b>03 · Cerveau</b><span>Graphe de tous tes dossiers, corrélations et enrichisseurs.</span></div>
      <div class="l-src">0 cookie · 0 traceur · <a href="https://github.com/exiozz/nyxa" target="_blank" rel="noopener noreferrer">code source</a></div>
    </footer>
  </div>`);
  import('./eye.js').then(m => { m.mountEye($('#eye'), { size: innerWidth < 860 ? 200 : 280 }); m.mountEye($("#eyeMini"), { size: 24, mini: true }); });
  const clk = () => { const e = $('#clk'); if (!e) return clearInterval(ci); e.textContent = new Date().toISOString().slice(11, 19); };
  const ci = setInterval(clk, 1000); clk();
  bootLog($('#term'));

  if (needKey) {
    const ta = $('#key'), kst = $('#kst');
    ta.focus();
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#kf').requestSubmit(); } };
    $('#kf').onsubmit = async e => {
      e.preventDefault();
      try {
        const lic = await license.verifyKey(ta.value);
        license.storeKey(ta.value.replace(/\s+/g, ''));
        kst.innerHTML = `<span class="ok">Clé ${lic.planName} activée${lic.exp ? ' jusqu\'au ' + new Date(lic.exp).toLocaleDateString('fr-FR') : ''}.</span>`;
        setTimeout(() => (!meta || meta.mode === 'device') ? enter(meta, linkSecret) : lockScreen(meta, linkSecret), 500);
      } catch (err) { kst.innerHTML = `<span class="bad">${err.message}</span>`; }
    };
    return;
  }
  const st = $('#st');
  const p1 = $('#p1');
  if (fresh) p1.oninput = () => { const s = scorePass(p1.value); $('#pm').style.width = s * 20 + '%'; };
  $('#wipe')?.addEventListener('click', async () => {
    if (prompt('Tape EFFACER pour tout supprimer définitivement de cet appareil') === 'EFFACER') { await db.wipe(); location.reload(); }
  });
  $('#linkBtn')?.addEventListener('click', () => linkFlow());

  $('#f').onsubmit = async e => {
    e.preventDefault();
    const btn = $('#go'); btn.disabled = true;
    try {
      if (fresh) {
        if (p1.value !== $('#p2').value) throw new Error('Les mots de passe ne correspondent pas');
        if (scorePass(p1.value) < 3) throw new Error('Mot de passe trop faible : vise 14+ caractères ou une phrase de passe');
        st.textContent = 'Chiffrement du coffre…';
        await db.createVault(p1.value);
        if (linkSecret) {
          st.textContent = 'Recherche de ton autre appareil… (laisse Nyxa ouvert dessus)';
          const n = await sync.receiveFirst(linkSecret, m => st.textContent = m);
          toast(n + ' éléments synchronisés', 'ok');
          history.replaceState(null, '', '#home');
        } else {
          const id = await newIdentity();
          const fp = await fingerprint(id.sigPub);
          await db.put('me', { id: 'identity', ...id, fp });
          const name = $('#name').value.trim();
          await db.put('me', { id: 'profile', name, handle: name.toLowerCase().replace(/[^a-z0-9_.]/g, '') + '#' + fp.slice(0, 4), fp, sigPub: id.sigPub, dhPub: id.dhPub, status: 'online', bio: '', color: `hsl(${randInt(360)} 65% 55%)`, banner: '', badges: ['🌑'], joined: Date.now() });
          await sync.ensureSecret();
        }
      } else {
        st.textContent = 'Déchiffrement…';
        await db.unlock(p1.value);
      }
      boot();
    } catch (err) {
      st.textContent = ''; btn.disabled = false;
      toast(err.message || String(err), 'err');
      if (fresh && linkSecret) { await db.wipe(); }
    }
  };
}

// Vrais tests du navigateur, affichés comme un journal de démarrage
async function bootLog(el) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const yes = v => v ? 'ok' : 'absent';
  let persisted = false; try { persisted = await navigator.storage?.persisted?.(); } catch {}
  let quota = ''; try { const e = await navigator.storage?.estimate?.(); if (e?.quota) quota = Math.round(e.quota / 1e9) + ' Go dispo'; } catch {}
  const lines = [
    ['webcrypto (AES-GCM, ECDSA, ECDH)', yes(!!crypto?.subtle)],
    ['indexeddb', yes('indexedDB' in window) + (quota ? ' · ' + quota : '')],
    ['webrtc (pair-à-pair)', yes('RTCPeerConnection' in window)],
    ['stockage persistant', persisted ? 'ok' : 'non demandé'],
    ['contexte sécurisé (https)', yes(isSecureContext)],
    ['cookies tiers / traceurs', 'aucun chargé'],
  ];
  const out = [];
  for (const [k, v] of lines) {
    out.push(`<span class="dim">$</span> ${k.padEnd(34, '.')} <span class="${v.startsWith('ok') || v.startsWith('aucun') ? 'tok' : 'twarn'}">${v}</span>`);
    el.innerHTML = out.join('\n') + (reduce ? '' : '\n<span class="cur">▍</span>');
    if (!reduce) await new Promise(r => setTimeout(r, 170));
  }
  el.innerHTML = out.join('\n') + '\n<span class="dim">$</span> <span class="cur">▍</span>';
}

function linkFlow() {
  import('./views/scan.js').then(m => m.scanModal(text => {
    const s = (text.match(/#link\/([\w-]{20,})/) || [])[1] || (/^[\w-]{40,}$/.test(text.trim()) ? text.trim() : null);
    if (!s) return toast('QR code non reconnu', 'err');
    lockScreen(null, s);
  }));
}

async function boot() {
  drawShell();
  sync.start();
  document.addEventListener('nyxa:synced', () => { if (!document.querySelector('.composer textarea:focus, input:focus, textarea:focus')) { drawShell(); route(); } });
  route();
  // verrouillage automatique
  const mins = +(db.get('me', 'settings')?.autolock ?? 15);
  if (mins > 0 && await db.hasPassword()) {
    let t; const reset = () => { clearTimeout(t); t = setTimeout(() => { db.lock(); location.reload(); }, mins * 60000); };
    ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, reset, { passive: true })); reset();
  }
}
function route() {
  const [v, arg] = location.hash.slice(1).split('/');
  go(v || 'home', arg ? decodeURIComponent(arg) : undefined);
}

(async () => {
  try { const t = localStorage.getItem('nyxa.theme'); if (t) document.documentElement.dataset.theme = t; } catch {}
  import('./eye.js').then(m => m.stars());
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const meta = await db.getMeta();
  const m = location.hash.match(/^#link\/([\w-]{20,})/);
  if (!await license.current()) return lockScreen(meta, m && !meta ? m[1] : undefined, true);
  if (!meta || meta.mode === 'device') {
    if (m && meta) { toast('Cet appareil a déjà un profil. Pour le remplacer, utilise Réglages → Recevoir depuis un autre appareil.'); history.replaceState(null, '', '#'); }
    return enter(meta, m && !meta ? m[1] : undefined);
  }
  if (m && meta) { toast('Cet appareil a déjà un coffre : déverrouille-le. Pour le relier, efface-le d\'abord.'); history.replaceState(null, '', '#'); }
  lockScreen(meta);
})();
