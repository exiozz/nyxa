// Communauté : espaces, salons, fil, MP — tout en P2P chiffré
import * as db from '../store.js';
import * as C from '../comm.js';
import { layout, go, me } from '../shell.js';
import { html, render, $, $$, toast, modal, avatar, fmtTime, icon, copy, promptBox, confirmBox, imageToDataUrl, raw, esc } from '../ui.js';
import { showProfile } from './profile.js';

const EMOJIS = ['👍', '🔥', '👀', '🧠', '😂', '🛡️', '💀', '✅'];

export async function mount(main, arg) {
  await C.start();
  let [spaceId, ch] = (arg || '').split(':');
  if (arg?.startsWith('dm:')) { spaceId = arg; ch = 'dm'; }
  const sp = () => db.get('spaces', spaceId);
  if (!spaceId.startsWith('dm:') && !sp()) { spaceId = 'hub'; ch = null; }
  if (!spaceId.startsWith('dm:') && !ch) ch = sp().channels[0].id;
  const isDm = spaceId.startsWith('dm:');
  const dmFp = isDm ? spaceId.slice(3) : null;
  const chan = () => isDm ? { id: 'dm', name: C.peer(dmFp)?.name || 'MP', kind: 'chat' } : sp().channels.find(c => c.id === ch) || sp().channels[0];

  const nameOf = fp => fp === C.myFp() ? me().name : (C.peer(fp)?.name || fp.slice(0, 6));
  const profOf = fp => fp === C.myFp() ? me() : (C.peer(fp) || { name: fp.slice(0, 6), fp });

  const sideHtml = () => html`
    <div class="grp">Espaces</div>
    ${C.spaces().map(s => html`<button class="chan ${s.id === spaceId ? 'on' : ''}" data-sp="${s.id}"><span>${s.icon}</span> ${s.name}${s.public ? html` <span class="pill" style="margin-left:auto">public</span>` : ''}</button>`)}
    <div class="row" style="padding:4px 8px"><button class="btn sm ghost" id="newSp">${icon('plus')} Créer</button><button class="btn sm ghost" id="joinSp">Rejoindre</button></div>
    ${!isDm ? html`<div class="grp" style="display:flex;justify-content:space-between">Salons de ${sp().name} <button class="ibtn" id="addCh" style="padding:0" aria-label="Ajouter un salon">${icon('plus')}</button></div>
    ${sp().channels.map(c => { const u = C.unread(spaceId, c.id); return html`<button class="chan ${c.id === ch ? 'on' : ''}" data-ch="${c.id}"><span class="h">${c.kind === 'feed' ? '📰' : '#'}</span> ${c.name}${u ? html`<span class="badge">${u}</span>` : ''}</button>`; })}` : ''}
    <div class="grp">Messages privés</div>
    ${C.contacts().length ? C.contacts().map(p => { const u = C.unread(C.dmKey(p.fp)); return html`<button class="chan ${spaceId === C.dmKey(p.fp) ? 'on' : ''}" data-dm="${p.fp}">${avatar(p, 24)} ${p.name}${u ? html`<span class="badge">${u}</span>` : ''}</button>`; }) : html`<p class="small dim" style="padding:0 10px">Clique sur un membre pour lui écrire.</p>`}`;

  const membersHtml = () => {
    const on = C.online(spaceId).map(profOf);
    return html`<div class="grp" style="font-size:.72rem;text-transform:uppercase;color:var(--dim);font-weight:700;padding:0 8px 6px">En ligne — ${on.length + 1}</div>
      <div class="member" data-pf="${C.myFp()}">${avatar(me(), 32, me().status || 'online')}<div><div style="font-weight:600">${me().name}</div><div class="small dim">toi</div></div></div>
      ${on.map(p => html`<div class="member" data-pf="${p.fp}">${avatar(p, 32, p.status || 'online')}<div style="min-width:0"><div style="font-weight:600">${p.name}</div>${p.customStatus ? html`<div class="small dim" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.customStatus}</div>` : ''}</div></div>`)}
      ${!on.length ? html`<p class="small dim" style="padding:8px">Personne d'autre en ligne. En P2P, les messages passent quand les membres sont connectés en même temps.</p>` : ''}`;
  };

  const c = chan();
  const sub = isDm ? '🔒 chiffré de bout en bout (ECDH)' : (c.topic || '') + (sp().public ? ' · espace public' : ' · 🔒 privé');
  const { side, content, top } = layout(main, {
    sideTitle: html`<span>${isDm ? 'Messages privés' : sp().icon + ' ' + sp().name}</span>${!isDm ? html`<button class="ibtn" id="spMenu" aria-label="Options de l'espace">${icon('gear')}</button>` : ''}`,
    side: sideHtml(),
    title: isDm ? html`@ ${c.name}` : html`${c.kind === 'feed' ? '📰' : '#'} ${c.name}`,
    sub,
    actions: html`<span class="pill" id="live">…</span>`,
    members: membersHtml(),
    body: html`<div class="chat"><div class="msgs" id="msgs"></div>
      <div class="composer"><div id="att"></div><form id="cf">
        <label class="ibtn" style="margin:0" title="Image (métadonnées supprimées)">${icon('img')}<input type="file" id="img" accept="image/*" hidden></label>
        <textarea id="tx" rows="1" placeholder="${isDm ? 'Message privé' : c.kind === 'feed' ? 'Partager quelque chose sur le fil…' : 'Écrire dans #' + c.name}" maxlength="4000"></textarea>
        <button class="btn pri" aria-label="Envoyer">${icon('send')}</button></form>
        <div class="small dim" style="margin-top:4px">Entrée pour envoyer · Maj+Entrée pour une ligne · <span class="kbd">**gras**</span> <span class="kbd">\`code\`</span></div>
      </div></div>`,
  });

  const msgsEl = $('#msgs', content);
  const ta = $('#tx', content);
  let img = null;

  const fmt = t => esc(t).replace(/```([\s\S]+?)```/g, '<pre class="out small">$1</pre>').replace(/`([^`\n]+)`/g, '<code class="kbd">$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\|\|([^|\n]+)\|\|/g, '<span class="spoil" tabindex="0">$1</span>');

  const drawMsgs = () => {
    const list = C.messages(spaceId, isDm ? undefined : ch);
    const atBottom = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 80;
    if (!list.length) { render(msgsEl, html`<div class="empty">${isDm ? '🔒 Début de ta conversation privée. Elle n\'existe que sur vos deux appareils.' : html`Aucun message dans <b>#${c.name}</b>. Lance la discussion !`}</div>`); return; }
    const feed = c.kind === 'feed';
    let prev = null;
    render(msgsEl, html`${list.map(m => {
      const p = profOf(m.fp);
      const cont = !feed && prev && prev.fp === m.fp && m.ts - prev.ts < 300000;
      prev = m;
      const reacts = html`<div class="reacts">${Object.entries(m.reacts || {}).map(([e, fps]) => html`<button class="react ${fps.includes(C.myFp()) ? 'mine' : ''}" data-r="${m.id}" data-e="${e}">${e} ${fps.length}</button>`)}<button class="react" data-pick="${m.id}" title="Réagir">＋</button>${m.fp === C.myFp() ? html`<button class="react" data-del="${m.id}" title="Supprimer">🗑</button>` : ''}</div>`;
      if (feed) return html`<div class="post"><div class="row">${avatar(p, 40)}<div><span class="who" data-pf="${m.fp}">${p.name}</span><span class="when">${fmtTime(m.ts)}</span><div class="small dim mono">${p.handle || ''}</div></div></div>
        <div class="txt" style="margin-top:10px">${raw(fmt(m.body))}${m.img ? html`<img src="${m.img}" alt="">` : ''}</div>${reacts}</div>`;
      return html`<div class="msg ${cont ? 'cont' : ''}">${avatar(p, 40)}<div style="min-width:0;flex:1">
        ${cont ? '' : html`<div><span class="who" data-pf="${m.fp}" style="color:${p.color || 'inherit'}">${p.name}</span><span class="when">${fmtTime(m.ts)}</span></div>`}
        <div class="txt">${raw(fmt(m.body))}${m.img ? html`<img src="${m.img}" alt="">` : ''}</div>
        ${Object.keys(m.reacts || {}).length ? reacts : html`<div class="reacts hov" style="display:none">${reacts}</div>`}</div></div>`;
    })}`);
    if (atBottom || !drawMsgs.done) msgsEl.scrollTop = msgsEl.scrollHeight;
    drawMsgs.done = true;
    C.markSeen(spaceId, isDm ? undefined : ch);
  };
  msgsEl.onmouseover = e => { const m = e.target.closest('.msg'); $$('.hov', msgsEl).forEach(h => h.style.display = 'none'); if (m) { const h = $('.hov', m); if (h) h.style.display = 'flex'; } };
  msgsEl.onclick = async e => {
    const t = e.target.closest('[data-r],[data-pick],[data-del],[data-pf]'); if (!t) return;
    if (t.dataset.r) C.react(spaceId, t.dataset.r, t.dataset.e);
    else if (t.dataset.pick) modal(html`<h2>Réagir</h2><div class="row">${EMOJIS.map(e => html`<button class="btn" data-e="${e}" style="font-size:1.4rem">${e}</button>`)}</div>`, (d, close) => $$('[data-e]', d).forEach(b => b.onclick = () => { close(); C.react(spaceId, t.dataset.pick, b.dataset.e); }));
    else if (t.dataset.del) { if (await confirmBox('Supprimer ce message chez tout le monde ?', 'Supprimer', true)) C.deleteMsg(t.dataset.del); }
    else if (t.dataset.pf) openProfile(t.dataset.pf);
  };

  function openProfile(fp) {
    const p = profOf(fp);
    const mine = fp === C.myFp();
    showProfile(p, mine ? html`<div class="row" style="margin-top:10px"><button class="btn sm" data-go="profile">Modifier mon profil</button></div>` :
      html`<div class="row" style="margin-top:10px"><button class="btn sm pri" id="dmBtn">💬 Message privé</button><button class="btn sm ghost" id="blkBtn">${C.blocked(fp) ? 'Débloquer' : 'Bloquer'}</button></div>
      <p class="small dim" style="margin-top:6px">Vérifie l'empreinte en direct avec la personne pour être sûr que c'est bien elle.</p>`);
    $('#dmBtn')?.addEventListener('click', async () => { try { const k = await C.openDm(fp); $('#modal').hidden = true; go('community', k); } catch (err) { toast(err.message, 'err'); } });
    $('#blkBtn')?.addEventListener('click', async () => { await C.block(fp, !C.blocked(fp)); $('#modal').hidden = true; toast('OK', 'ok'); });
    $$('#modal [data-go]').forEach(b => b.onclick = () => { $('#modal').hidden = true; go('profile'); });
  }

  const redrawSide = () => { render(side, sideHtml()); bindSide(); };
  const redrawMembers = () => { const m = main.querySelector('.members'); if (m) { render(m, membersHtml()); $$('[data-pf]', m).forEach(x => x.onclick = () => openProfile(x.dataset.pf)); } };
  const liveEl = $('#live', top);
  const drawLive = () => { const n = C.online(spaceId).length; liveEl.className = 'pill ' + (n ? 'ok' : ''); liveEl.textContent = n ? `🟢 ${n} pair(s) connecté(s)` : '⚪ seul pour l\'instant'; };

  function bindSide() {
    $$('[data-sp]', side).forEach(b => b.onclick = () => go('community', b.dataset.sp));
    $$('[data-ch]', side).forEach(b => b.onclick = () => go('community', spaceId + ':' + b.dataset.ch));
    $$('[data-dm]', side).forEach(b => b.onclick = () => go('community', C.dmKey(b.dataset.dm)));
    $('#newSp', side).onclick = async () => {
      const n = await promptBox('Nouvel espace privé', { label: 'Nom', placeholder: 'Team CTF' }); if (!n) return;
      const s = await C.createSpace(n.slice(0, 40), '🛰️'); toast('Espace créé. Partage l\'invitation pour inviter du monde.', 'ok'); go('community', s.id);
    };
    $('#joinSp', side).onclick = async () => {
      const code = await promptBox('Rejoindre un espace', { label: 'Code d\'invitation', placeholder: 'nyxa:…' }); if (!code) return;
      try { const s = await C.joinInvite(code); go('community', s.id); } catch (e) { toast(e.message, 'err'); }
    };
    $('#addCh', side)?.addEventListener('click', async () => {
      const n = await promptBox('Nouveau salon', { label: 'Nom', placeholder: 'writeups' }); if (!n) return;
      await C.addChannel(spaceId, n); redrawSide();
    });
  }
  bindSide();

  $('#spMenu', main)?.addEventListener('click', () => {
    const s = sp(); const code = C.inviteCode(s);
    modal(html`<h2>${s.icon} ${s.name}</h2>
      ${s.public ? html`<p class="small warn">Espace public : tout utilisateur de Nyxa peut lire et écrire ici. Ne partage rien de sensible, et utilise un espace privé pour ta team.</p>` :
      html`<p class="small muted">Toute personne qui a ce code peut lire et écrire dans l'espace. Ne l'envoie qu'aux bonnes personnes.</p>`}
      <label>Code d'invitation</label><div class="out small">${code}</div>
      <div class="row" style="margin-top:12px"><button class="btn pri sm" id="cpInv">Copier</button>${!s.public ? html`<button class="btn danger sm" id="leaveSp">Quitter l'espace</button>` : ''}<button class="btn ghost sm" data-close>Fermer</button></div>`,
      (d, close) => {
        $('#cpInv', d).onclick = () => copy(code, 'Invitation copiée');
        $('#leaveSp', d)?.addEventListener('click', async () => { if (await confirmBox('Quitter et effacer les messages locaux ?', 'Quitter', true)) { close(); await C.leaveSpace(s.id); go('community', 'hub'); } });
      });
  });

  $('#img', content).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    img = await imageToDataUrl(f, 900, .75);
    if (img.length > 340000) img = await imageToDataUrl(f, 600, .6);
    render($('#att', content), html`<div class="row small" style="margin-bottom:6px"><img src="${img}" style="height:48px;border-radius:6px"> image prête (métadonnées supprimées) <button class="btn sm ghost" id="rmImg">Retirer</button></div>`);
    $('#rmImg', content).onclick = () => { img = null; $('#att', content).innerHTML = ''; };
    e.target.value = '';
  };
  const submit = async () => {
    const t = ta.value.trim(); if (!t && !img) return;
    if (/\b(\d{1,3}\.){3}\d{1,3}\b|[\w.+-]+@[\w-]+\.[\w.]+|\b0[67](\s?\d{2}){4}\b/.test(t) && !await confirmBox('Ton message semble contenir une IP, un email ou un numéro de téléphone. L\'envoyer quand même ?', 'Envoyer')) return;
    ta.value = ''; ta.style.height = '';
    await C.send(spaceId, isDm ? 'dm' : ch, t, img);
    img = null; $('#att', content).innerHTML = '';
  };
  $('#cf', content).onsubmit = e => { e.preventDefault(); submit(); };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } };
  ta.oninput = () => { ta.style.height = ''; ta.style.height = Math.min(200, ta.scrollHeight) + 'px'; };

  drawMsgs(); drawLive(); redrawMembers();
  const off = C.on((type, data) => {
    if (type === 'msg' || type === 'react') { drawMsgs(); redrawSide(); }
    if (type === 'presence') { drawLive(); redrawMembers(); }
    if (type === 'space' || type === 'contacts') redrawSide();
  });
  const t = setInterval(drawLive, 4000);
  return () => { off(); clearInterval(t); };
}
