// Nyxa — admin des clés d'accès. La clé privée reste en mémoire dans cet onglet, jamais enregistrée ni envoyée.
import { html, render, $, toast, copy, download } from './ui.js';
import { b64url } from './crypto.js';
import { PUBLIC_KEY, PLANS, encodePayload, formatKey, verifyKey } from './license.js';

const root = $('#root');
let priv = null, privPub = '';

function draw(keys = []) {
  render(root, html`
    <h1 style="margin-top:10px">Clés d'accès</h1>
    <p class="muted">Chaque clé est signée avec ta clé privée. Le site ne connaît que la clé publique : il peut vérifier une clé, jamais en créer. Personne ne peut donc fabriquer de fausses clés sans ta clé privée.</p>

    <div class="card"><h2>1. Charger ta clé privée</h2>
      ${priv ? html`<p class="${privPub === PUBLIC_KEY ? 'ok' : 'bad'}">${privPub === PUBLIC_KEY ? '✓ Clé privée chargée. Elle correspond au site en ligne.' : '⚠ Cette clé privée ne correspond PAS à la clé publique du site : les clés générées seront refusées.'}</p>
        <button class="btn sm ghost" id="unload">Oublier la clé privée</button>` : html`
        <p class="small muted">Ouvre le fichier <span class="kbd">NYXA-CLE-PRIVEE.json</span> ou colle son contenu. Elle reste uniquement en mémoire dans cet onglet.</p>
        <div class="row"><label class="btn" style="margin:0;text-transform:none;letter-spacing:0;font-size:.9rem;color:inherit;font-family:inherit">Choisir le fichier<input type="file" id="pf" accept=".json,application/json" hidden></label></div>
        <label>ou coller le JSON</label><textarea id="pj" class="mono" style="font-size:.78rem" placeholder='{"jwk":{...}}'></textarea>
        <button class="btn pri sm" id="pload" style="margin-top:8px">Charger</button>`}
    </div>

    <div class="card"><h2>2. Générer des clés</h2>
      <div class="row">
        <div style="flex:1;min-width:140px"><label>formule</label><select id="plan">${Object.entries(PLANS).map(([k, n]) => html`<option value="${k}">${n}</option>`)}</select></div>
        <div style="flex:1;min-width:140px"><label>durée (jours, 0 = illimitée)</label><input type="number" id="days" value="0" min="0" max="3650"></div>
        <div style="flex:1;min-width:140px"><label>quantité</label><input type="number" id="count" value="1" min="1" max="500"></div>
      </div>
      <button class="btn pri" id="gen" style="margin-top:14px" ${priv ? '' : 'disabled'}>Générer</button>
      ${keys.length ? html`<div class="row" style="margin-top:14px"><button class="btn sm" id="cpAll">Copier tout</button><button class="btn sm" id="dlTxt">Télécharger .txt</button><button class="btn sm" id="dlCsv">Télécharger .csv</button></div>
        <div class="out small" style="margin-top:10px;max-height:340px;overflow:auto">${keys.map(k => k.key).join('\n')}</div>` : ''}
    </div>

    <div class="card"><h2>Vérifier une clé</h2>
      <form id="vf" class="row"><input type="text" id="vk" placeholder="NYXA-…" class="mono" style="flex:1"><button class="btn">Vérifier</button></form><p id="vr" class="small" style="margin-top:8px"></p></div>

    <div class="card"><h2>Nouvelle paire de clés</h2>
      <p class="small muted">À faire seulement si ta clé privée a fuité. Toutes les anciennes clés d'accès deviendront invalides dès que la nouvelle clé publique sera mise dans <span class="kbd">js/license.js</span>.</p>
      <button class="btn danger sm" id="newPair">Générer une nouvelle paire</button><div id="np" style="margin-top:10px"></div></div>
    <p class="small dim">Limite : une clé vérifiée hors ligne ne peut pas être révoquée à distance, et un site open source peut être modifié par quelqu'un qui l'héberge lui-même. Pour un contrôle total (révocation, une clé par appareil), il faudrait un serveur de validation.</p>`);
  bind(keys);
}

async function loadPriv(text) {
  const j = JSON.parse(text);
  const jwk = j.jwk || j;
  if (jwk.kty !== 'EC' || !jwk.d) throw new Error('Ce n\'est pas une clé privée EC P-256');
  priv = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const raw = new Uint8Array([4, ...fromB64url(jwk.x), ...fromB64url(jwk.y)]);
  privPub = b64url(raw);
}
const fromB64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

function bind(keys) {
  $('#pf')?.addEventListener('change', async e => { try { await loadPriv(await e.target.files[0].text()); toast('Clé privée chargée', 'ok'); draw(); } catch (err) { toast(err.message, 'err'); } });
  $('#pload')?.addEventListener('click', async () => { try { await loadPriv($('#pj').value); toast('Clé privée chargée', 'ok'); draw(); } catch (err) { toast(err.message || 'JSON invalide', 'err'); } });
  $('#unload')?.addEventListener('click', () => { priv = null; privPub = ''; draw(); });
  $('#gen').onclick = async () => {
    const plan = +$('#plan').value, days = Math.max(0, Math.min(3650, +$('#days').value || 0)), n = Math.max(1, Math.min(500, +$('#count').value || 1));
    const out = [];
    for (let i = 0; i < n; i++) {
      const p = encodePayload({ plan, days });
      const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, p);
      out.push({ key: formatKey(p, sig), plan: PLANS[plan], days });
    }
    toast(n + ' clé(s) générée(s)', 'ok'); draw(out);
  };
  $('#cpAll')?.addEventListener('click', () => copy(keys.map(k => k.key).join('\n'), 'Clés copiées'));
  $('#dlTxt')?.addEventListener('click', () => download(`nyxa-cles-${Date.now()}.txt`, keys.map(k => k.key).join('\n') + '\n', 'text/plain'));
  $('#dlCsv')?.addEventListener('click', () => download(`nyxa-cles-${Date.now()}.csv`, 'cle,formule,duree_jours\n' + keys.map(k => `${k.key},${k.plan},${k.days || 'illimitée'}`).join('\n') + '\n', 'text/csv'));
  $('#vf').onsubmit = async e => {
    e.preventDefault(); const r = $('#vr');
    try { const l = await verifyKey($('#vk').value); r.innerHTML = `<span class="ok">✓ Valide · ${l.planName} · émise le ${new Date(l.issued).toLocaleDateString('fr-FR')} · ${l.exp ? 'expire le ' + new Date(l.exp).toLocaleDateString('fr-FR') : 'sans expiration'} · id ${l.id}</span>`; }
    catch (err) { r.innerHTML = `<span class="bad">✗ ${err.message}</span>`; }
  };
  $('#newPair').onclick = async () => {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const pub = b64url(await crypto.subtle.exportKey('raw', kp.publicKey));
    download('NYXA-CLE-PRIVEE-nouvelle.json', JSON.stringify({ avertissement: 'CLE PRIVEE NYXA. Ne la partage jamais.', jwk, publicRaw: pub }, null, 2), 'application/json');
    render($('#np'), html`<p class="small">Clé privée téléchargée. Nouvelle clé publique à mettre dans <span class="kbd">PUBLIC_KEY</span> (js/license.js) :</p><div class="out small">${pub}</div>`);
  };
}
draw();
