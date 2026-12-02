// Nyxa — démarrage : création du coffre, déverrouillage, liaison d'un appareil
import * as db from './store.js';
import { html, render, $, toast } from './ui.js';
import { newIdentity, fingerprint, randInt } from './crypto.js';
import { drawShell, go } from './shell.js';
import * as sync from './sync.js';

const app = document.getElementById('app');

function scorePass(p) {
  let s = 0;
  if (p.length >= 10) s++; if (p.length >= 14) s++; if (p.length >= 20) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^\w]/.test(p) || /\s/.test(p)) s++;
  return Math.min(5, s);
}

function lockScreen(meta, linkSecret) {
  const fresh = !meta;
  const TICK = ['0 serveur de données', 'coffre chiffré AES-256-GCM', 'messages signés ECDSA', 'P2P chiffré de bout en bout', 'IA 100 % locale', 'aucun traceur', 'synchro QR entre tes appareils', 'graphe OSINT et corrélations', 'mode panique'];
  render(app, html`
  <div class="lock land">
    <div class="ticker"><div>${[...TICK, ...TICK].map(t => html`<b>●</b> ${t} &nbsp;&nbsp; `)}</div></div>
    <div class="land-in">
      <div>
        <div class="brand"><img src="assets/logo.svg" alt=""><b>Nyxa</b></div>
        <h1 class="headline">Ton QG <span class="acc">OSINT</span>,<br>chiffré et<br>invisible.</h1>
        <p class="lede">Réseau social pair-à-pair pour l'OPSEC, l'OSINT et le hacking éthique. Dossiers d'enquête, graphe, outils et IA locale : tout reste sur ton appareil.</p>
        <div class="tags"><span class="mtag">0 serveur</span><span class="mtag">AES-256 local</span><span class="mtag">P2P signé</span></div>
      </div>
      <div class="box">
        <div class="eye-big" id="eye"></div>
    <div class="card">
    ${fresh ? html`
      ${linkSecret ? html`<p class="pill acc">📱 Liaison avec un autre appareil</p><p class="small muted">Choisis un mot de passe pour cet appareil. Ton profil, tes dossiers et tes messages vont arriver depuis ton autre appareil.</p>` : html`<h2>Créer ton coffre</h2><p class="small muted">Ce mot de passe chiffre tout sur cet appareil. <b>Il n'existe aucune récupération</b> : si tu l'oublies, tout est perdu.</p>`}
      <form id="f">
        ${linkSecret ? '' : html`<label>Pseudo</label><input type="text" id="name" maxlength="32" required autocomplete="off" placeholder="ghost">`}
        <label>Mot de passe du coffre</label><input type="password" id="p1" required minlength="8" autocomplete="new-password">
        <div class="meter" style="margin-top:6px"><i id="pm" style="width:0"></i></div>
        <label>Confirmer</label><input type="password" id="p2" required autocomplete="new-password">
        <button class="btn grd" style="width:100%;margin-top:16px;justify-content:center" id="go">${linkSecret ? 'Lier cet appareil' : 'Créer mon coffre'}</button>
        <p id="st" class="small muted" style="margin-top:10px"></p>
      </form>
      ${linkSecret ? '' : html`<hr><button class="btn ghost" id="linkBtn" style="width:100%;justify-content:center">📱 J'ai déjà Nyxa sur un autre appareil</button>`}
    ` : html`
      <h2>Déverrouiller</h2>
      <form id="f">
        <label>Mot de passe</label><input type="password" id="p1" required autocomplete="current-password">
        <button class="btn grd" style="width:100%;margin-top:16px;justify-content:center" id="go">Déverrouiller</button>
        <p id="st" class="small muted" style="margin-top:10px"></p>
      </form>
      <hr><button class="btn danger sm" id="wipe">Effacer toutes les données de cet appareil</button>
    `}
    </div>
        <p class="small dim" style="text-align:center;margin-top:12px">Aucun compte, aucun serveur, aucun traceur.</p>
      </div>
    </div>
  </div>`);
  import('./eye.js').then(m => { m.mountEye($('#eye'), { size: innerWidth < 860 ? 150 : 210 }); });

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
  if (mins > 0) {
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
  if (m && !meta) return lockScreen(null, m[1]);
  if (m && meta) { toast('Cet appareil a déjà un coffre : déverrouille-le. Pour le relier, efface-le d\'abord.'); history.replaceState(null, '', '#'); }
  lockScreen(meta);
})();
