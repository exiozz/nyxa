// Réglages : synchro QR, sauvegarde, sécurité, panique
import * as db from '../store.js';
import * as sync from '../sync.js';
import { layout, page, drawShell } from '../shell.js';
import { html, render, $, toast, modal, download, confirmBox, promptBox, raw, fmtTime, copy } from '../ui.js';
import { qrSvg } from './scan.js';
import { rand, b64url } from '../crypto.js';

export async function mount(main) {
  const { content } = layout(main, { title: 'Réglages', sub: 'synchro, sécurité, sauvegarde' });
  let off = null;
  let hasPw = await db.hasPassword();
  const draw = () => {
    const s = db.get('me', 'settings') || {};
    const dev = db.get('device', 'self');
    let turn = {}; try { turn = JSON.parse(localStorage.getItem('nyxa.turn') || '{}') || {}; } catch {}
    render(content, page(html`
      <div class="card">
        <h2>📱 Synchro entre tes appareils</h2>
        <p class="muted small">Scanne le QR code avec ton téléphone : il ouvre Nyxa et se lie à cet appareil. Ensuite, tout se synchronise automatiquement en pair-à-pair, chiffré de bout en bout, dès que les deux appareils sont ouverts en même temps. Aucun serveur ne stocke tes données.</p>
        <div class="row"><span id="sst" class="pill">…</span><span class="small dim">Cet appareil : ${dev?.name || '—'}</span></div>
        <div class="row" style="margin-top:12px">
          <button class="btn grd" id="showQr">Afficher le QR code</button>
          <button class="btn" id="syncNow">Synchroniser maintenant</button>
          <button class="btn" id="recvBtn">Recevoir depuis un autre appareil</button>
          <button class="btn danger sm" id="rotate">Révoquer tous les appareils liés</button>
        </div>
      </div>
      <div class="card" id="licCard"><h2>Clé d'accès</h2><p class="small muted">Vérification…</p></div>
      <div class="card">
        <h2>🎨 Apparence</h2>
        <div class="row">${[['red', '🔴 Rouge (défaut)'], ['violet', '🟣 Violet nuit']].map(([k, n]) => html`<button class="btn ${(document.documentElement.dataset.theme || 'red') === k ? 'pri' : ''}" data-theme-set="${k}">${n}</button>`)}</div>
      </div>
      <div class="card">
        <h2>🔐 Sécurité</h2>
        ${hasPw ? html`
          <p class="small muted">Ton coffre est protégé par un mot de passe : il est demandé à chaque ouverture.</p>
          <label>Verrouillage automatique</label>
          <select id="autolock">${[5, 15, 30, 60, 0].map(m => html`<option value="${m}" ${+(s.autolock ?? 15) === m ? raw('selected') : ''}>${m ? m + ' min d\'inactivité' : 'Jamais'}</option>`)}</select>
          <div class="row" style="margin-top:12px"><button class="btn" id="chpw">Changer le mot de passe</button><button class="btn ghost" id="rmpw">Retirer le mot de passe</button></div>` : html`
          <p class="small muted">Accès direct : tes données sont chiffrées avec une clé propre à cet appareil, sans mot de passe. Toute personne qui utilise ce navigateur peut ouvrir Nyxa.</p>
          <p class="small muted">Si d'autres personnes utilisent cet ordinateur ou ce téléphone, ajoute un mot de passe : il sera demandé à l'ouverture et tu pourras verrouiller.</p>
          <div class="row" style="margin-top:12px"><button class="btn pri" id="chpw">Ajouter un mot de passe (optionnel)</button></div>`}
      </div>
      <div class="card">
        <h2>🛰️ Réseau P2P</h2>
        <p class="small muted">En WebRTC, les pairs connectés voient ton adresse IP. Pour la masquer : utilise un VPN, ou indique ton propre serveur TURN et active « relais uniquement ».</p>
        <label>Serveur TURN (optionnel)</label><input type="text" id="turnUrl" placeholder="turns:turn.exemple.com:5349" value="${turn.urls || ''}">
        <div class="row"><input type="text" id="turnUser" placeholder="utilisateur" value="${turn.username || ''}" style="flex:1"><input type="password" id="turnPass" placeholder="mot de passe" value="${turn.credential || ''}" style="flex:1"></div>
        <label class="chk"><input type="checkbox" id="relayOnly" ${turn.relayOnly ? raw('checked') : ''}> Relais uniquement (aucune connexion directe, IP cachée aux pairs)</label>
        <button class="btn sm" id="saveTurn">Enregistrer</button>
      </div>
      <div class="card">
        <h2>💾 Sauvegarde</h2>
        <p class="small muted">Fichier .nyxa chiffré avec un mot de passe de ton choix.</p>
        <div class="row"><button class="btn" id="exp">Exporter</button><label class="btn" style="margin:0;text-transform:none;letter-spacing:0;font-size:inherit;color:inherit">Importer<input type="file" id="imp" accept=".nyxa,application/json" hidden></label></div>
      </div>
      <div class="card" style="border-color:#5a1a2a">
        <h2>🚨 Mode panique</h2>
        <p class="small muted">Efface immédiatement toutes les données Nyxa de cet appareil (coffre, clés, cache). Tes autres appareils liés ne sont pas touchés.</p>
        <button class="btn danger" id="panic">Tout effacer maintenant</button>
      </div>`));

    off?.(); off = sync.onStatus(st => { const e = $('#sst'); if (e) { e.className = 'pill ' + (st.peers ? 'ok' : st.on ? 'acc' : ''); e.textContent = st.peers ? `🟢 ${st.peers} appareil(s) connecté(s)` + (st.last ? ' · ' + fmtTime(st.last) : '') : st.on ? '⏳ En attente d\'un autre appareil' : 'Désactivée'; } });

    $('#showQr').onclick = async () => {
      const sec = await sync.ensureSecret();
      const url = sync.linkUrl(sec);
      modal(html`<h2>Lier un appareil</h2>
        <p class="small muted">Scanne avec l'appareil photo de ton téléphone. <b class="warn">Ce QR donne accès à toutes tes données : ne le montre à personne.</b></p>
        <div style="text-align:center"><div class="qr">${raw(qrSvg(url))}</div></div>
        <div class="row" style="justify-content:center;margin-top:12px"><button class="btn sm" id="cpl">Copier le lien</button><button class="btn ghost sm" data-close>Fermer</button></div>
        <p class="small dim" style="margin-top:10px">Garde Nyxa ouvert ici pendant la liaison.</p>`,
        d => { $('#cpl', d).onclick = () => copy(url, 'Lien copié'); });
      sync.start(sec);
    };
    document.querySelectorAll('[data-theme-set]').forEach(b => b.onclick = () => { const t = b.dataset.themeSet; document.documentElement.dataset.theme = t; try { localStorage.setItem('nyxa.theme', t); } catch {} draw(); });
    import('../license.js').then(async L => {
      const lic = await L.current(); const el = $('#licCard'); if (!el) return;
      render(el, html`<h2>Clé d'accès</h2>${lic ? html`<div class="row"><span class="pill ok">${lic.planName}</span><span class="small muted">${lic.exp ? 'expire le ' + new Date(lic.exp).toLocaleDateString('fr-FR') : 'sans expiration'}</span><span class="small dim mono">id ${lic.id}</span></div>
        <div class="row" style="margin-top:12px"><button class="btn sm" id="licChange">Changer de clé</button><a class="btn sm ghost" href="${L.BUY_URL}" target="_blank" rel="noopener noreferrer">Passer Pro</a></div>` : html`<p class="bad small">Aucune clé valide.</p>`}`);
      $('#licChange')?.addEventListener('click', async () => {
        const k = await promptBox('Nouvelle clé', { label: 'clé d\'accès', placeholder: 'NYXA-…' }); if (!k) return;
        try { const l = await L.verifyKey(k); L.storeKey(k.replace(/\s+/g, '')); toast('Clé ' + l.planName + ' activée', 'ok'); draw(); } catch (e) { toast(e.message, 'err'); }
      });
    });
    $('#rmpw')?.addEventListener('click', async () => {
      if (!await confirmBox('Retirer le mot de passe ? Nyxa s\'ouvrira directement sur cet appareil, sans rien demander.', 'Retirer')) return;
      await db.removePassword(); hasPw = false; toast('Mot de passe retiré', 'ok'); draw(); drawShell();
    });
    $('#recvBtn').onclick = async () => {
      if (!await confirmBox('Le profil, l\'identité et les données de ton autre appareil vont remplacer le profil actuel de cet appareil. Continuer ?', 'Continuer')) return;
      const { scanModal } = await import('./scan.js');
      scanModal(async text => {
        const sec = (text.match(/#link\/([\w-]{20,})/) || [])[1] || (/^[\w-]{40,}$/.test(text.trim()) ? text.trim() : null);
        if (!sec) return toast('QR code non reconnu', 'err');
        toast('Recherche de ton autre appareil…');
        try { const n = await sync.receiveFirst(sec); sync.start(); toast(n + ' éléments reçus', 'ok'); drawShell(); draw(); }
        catch (e) { toast(e.message, 'err'); }
      });
    };
    $('#syncNow').onclick = () => sync.syncNow().then(() => toast('Synchro envoyée', 'ok'));
    $('#rotate').onclick = async () => {
      if (!await confirmBox('Une nouvelle clé de synchro sera créée. Tes appareils actuels ne recevront plus rien tant que tu ne les relies pas à nouveau.', 'Révoquer', true)) return;
      await db.put('me', { id: 'sync', secret: b64url(rand(32)) });
      sync.start(); toast('Clé de synchro renouvelée', 'ok');
    };
    $('#autolock')?.addEventListener('change', async e => { await db.put('me', { ...(db.get('me', 'settings') || { id: 'settings' }), id: 'settings', autolock: +e.target.value }); toast('Enregistré (effet au prochain déverrouillage)', 'ok'); });
    $('#chpw').onclick = async () => {
      const p = await promptBox('Nouveau mot de passe', { type: 'password', label: '14 caractères minimum conseillés' });
      if (!p) return; if (p.length < 10) return toast('Trop court', 'err');
      const p2 = await promptBox('Confirmer', { type: 'password' }); if (p !== p2) return toast('Différents', 'err');
      toast('Re-chiffrement…'); await db.changePassword(p); hasPw = true; toast('Mot de passe enregistré', 'ok'); draw(); drawShell();
    };
    $('#saveTurn').onclick = () => {
      const urls = $('#turnUrl').value.trim();
      if (!urls) localStorage.removeItem('nyxa.turn');
      else localStorage.setItem('nyxa.turn', JSON.stringify({ urls, username: $('#turnUser').value, credential: $('#turnPass').value, relayOnly: $('#relayOnly').checked }));
      toast('Enregistré. Recharge la page pour l\'appliquer.', 'ok');
    };
    $('#exp').onclick = async () => {
      const p = await promptBox('Mot de passe de la sauvegarde', { type: 'password' }); if (!p) return;
      download(`nyxa-${new Date().toISOString().slice(0, 10)}.nyxa`, await db.exportBackup(p), 'application/json');
    };
    $('#imp').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const p = await promptBox('Mot de passe de la sauvegarde', { type: 'password' }); if (!p) return;
      try { const n = await db.importBackup(await f.text(), p); toast(n + ' éléments importés', 'ok'); } catch { toast('Fichier ou mot de passe invalide', 'err'); }
    };
    $('#panic').onclick = async () => {
      if (!await confirmBox('Tout effacer de cet appareil, sans retour possible ?', 'Effacer', true)) return;
      sync.stop(); await db.wipe(); location.replace(location.pathname);
    };
  };
  draw();
  return () => off?.();
}
