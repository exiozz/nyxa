// IA locale : se connecte à Ollama ou LM Studio sur TON ordinateur. Aucune donnée ne part sur Internet.
import * as db from '../store.js';
import { layout, go } from '../shell.js';
import { html, render, $, $$, toast, raw, esc, confirmBox, copy } from '../ui.js';
import { caseContext } from './cases.js';

const SYSTEM = `Tu es l'assistant intégré à Nyxa, une app d'OPSEC, d'OSINT et de hacking éthique. Tu tournes en local sur la machine de l'utilisateur.
Réponds en français, de façon directe, concrète et structurée. Aide à : protéger son identité et ses comptes, méthodologie OSINT sur sources ouvertes, analyse de dossiers d'enquête (pistes, recoupements, niveau de confiance, sources manquantes), CTF, sécurité défensive, code.
Quand tu analyses un dossier : distingue faits sourcés et hypothèses, signale les biais de confirmation et propose les prochaines vérifications.`;
const cfg = () => db.get('me', 'ai') || { id: 'ai', kind: 'ollama', url: 'http://localhost:11434', model: '' };
const isCloud = m => /(:|-)cloud\b/i.test(m || '');

async function listModels(c) {
  if (c.kind === 'ollama') { const r = await fetch(c.url + '/api/tags'); const j = await r.json(); return (j.models || []).map(m => ({ name: m.name, size: m.size })); }
  const r = await fetch(c.url + '/v1/models'); const j = await r.json(); return (j.data || []).map(m => ({ name: m.id }));
}
async function* stream(c, messages, signal) {
  if (c.kind === 'ollama') {
    const r = await fetch(c.url + '/api/chat', { method: 'POST', signal, body: JSON.stringify({ model: c.model, messages, stream: true }) });
    if (!r.ok) throw new Error('Ollama : ' + r.status + ' ' + await r.text());
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) { const j = JSON.parse(line); if (j.message?.content) yield j.message.content; } } }
  } else {
    const r = await fetch(c.url + '/v1/chat/completions', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: c.model, messages, stream: true }) });
    if (!r.ok) throw new Error('Serveur : ' + r.status);
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line.startsWith('data:') && !line.includes('[DONE]')) { const d = JSON.parse(line.slice(5)).choices?.[0]?.delta?.content; if (d) yield d; } } }
  }
}
// rendu Markdown minimal et sûr
function md(t) {
  let s = esc(t);
  s = s.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, l, c) => `<pre class="out small">${c}</pre>`);
  s = s.replace(/`([^`\n]+)`/g, '<code class="kbd">$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/^### (.*)$/gm, '<h3>$1</h3>').replace(/^## (.*)$/gm, '<h2>$1</h2>').replace(/^# (.*)$/gm, '<h2>$1</h2>').replace(/^[-*] (.*)$/gm, '• $1');
  return s;
}

export async function mount(main, arg) {
  let c = cfg();
  const chats = () => db.all('aichats').sort((a, b) => b.updatedAt - a.updatedAt);
  let chat = null;
  if (arg?.startsWith('case:')) {
    const cid = arg.slice(5), cs = db.get('cases', cid);
    if (cs) chat = await db.put('aichats', { title: '📁 ' + cs.title, caseId: cid, msgs: [] });
  } else if (arg) chat = db.get('aichats', arg);
  chat ||= chats()[0] || null;

  const { content } = layout(main, {
    sideTitle: html`<span>IA locale</span><button class="ibtn" id="nc" aria-label="Nouvelle conversation">＋</button>`,
    side: html`${chats().map(x => html`<button class="chan ${x.id === chat?.id ? 'on' : ''}" data-x="${x.id}">${x.title || 'Conversation'}</button>`)}
      <div class="grp">Réglages</div><button class="chan" id="setup">⚙️ Connexion & modèles</button>`,
    title: chat ? chat.title : 'IA locale', sub: c.model ? '🖥️ ' + c.model + ' · 100 % local' : 'non configurée',
    actions: chat ? html`<button class="btn sm ghost" id="delc">🗑</button>` : '',
  });
  $$('[data-x]', main).forEach(b => b.onclick = () => go('ai', b.dataset.x));
  $('#nc', main).onclick = async () => { const n = await db.put('aichats', { title: 'Nouvelle conversation', msgs: [] }); go('ai', n.id); };
  $('#setup', main).onclick = () => setup(content);
  $('#delc', main)?.addEventListener('click', async () => { if (await confirmBox('Supprimer cette conversation ?', 'Supprimer', true)) { await db.del('aichats', chat.id); go('ai'); } });

  if (!c.model) return setup(content);
  if (!chat) { chat = await db.put('aichats', { title: 'Nouvelle conversation', msgs: [] }); }

  render(content, html`<div class="chat"><div class="msgs" id="ms"></div>
    <div class="composer">${chat.caseId ? html`<div class="pill acc" style="margin-bottom:6px">📁 Le dossier est envoyé au modèle local comme contexte</div>` : ''}
    <form id="f"><textarea id="t" rows="1" placeholder="Demande quelque chose… (ex : quelles pistes vérifier ensuite ?)"></textarea><button class="btn pri" id="sb">Envoyer</button></form>
    <div class="small dim" style="margin-top:4px">Les conversations sont chiffrées dans ton coffre. Le modèle tourne sur ta machine via ${c.kind === 'ollama' ? 'Ollama' : 'LM Studio / serveur compatible OpenAI'}.</div></div></div>`);
  const ms = $('#ms', content), ta = $('#t', content);
  const drawMs = (live) => {
    const all = [...chat.msgs, ...(live ? [live] : [])];
    render(ms, all.length ? html`${all.map(m => html`<div class="msg"><span class="avatar" style="width:36px;height:36px;background:${m.role === 'user' ? 'var(--acc)' : '#1f8a7a'}">${m.role === 'user' ? '🙂' : '🤖'}</span><div style="flex:1;min-width:0"><div class="who">${m.role === 'user' ? 'Toi' : c.model}</div><div class="txt">${raw(md(m.content))}</div>${m.role === 'assistant' ? html`<button class="btn sm ghost" data-cp="${m.content}" style="margin-top:4px">Copier</button>` : ''}</div></div>`)}` :
      html`<div class="empty"><h2>🤖 Assistant local</h2><p>Exemples :</p><div class="row" style="justify-content:center">${['Fais-moi un audit OPSEC de mes habitudes sur Discord', 'Explique-moi comment pivoter depuis un nom de domaine', 'Comment savoir si un compte Roblox est un alt ?', chat.caseId ? 'Analyse ce dossier : quels recoupements et quelles pistes ?' : 'Aide-moi à préparer un CTF OSINT'].map(x => html`<button class="btn sm ghost" data-ex="${x}">${x}</button>`)}</div></div>`);
    ms.scrollTop = ms.scrollHeight;
    $$('[data-ex]', ms).forEach(b => b.onclick = () => { ta.value = b.dataset.ex; send(); });
    $$('[data-cp]', ms).forEach(b => b.onclick = () => copy(b.dataset.cp));
  };
  drawMs();
  let ctrl = null;
  async function send() {
    const q = ta.value.trim(); if (!q || ctrl) return;
    if (isCloud(c.model)) return toast('Ce modèle est un modèle « cloud » : tes données quitteraient ta machine. Choisis un modèle local.', 'err');
    ta.value = '';
    chat.msgs.push({ role: 'user', content: q });
    if (chat.title === 'Nouvelle conversation') chat.title = q.slice(0, 40);
    const sys = SYSTEM + (chat.caseId ? '\n\nCONTEXTE DU DOSSIER :\n' + caseContext(chat.caseId) : '');
    const live = { role: 'assistant', content: '' };
    ctrl = new AbortController(); $('#sb', content).textContent = 'Stop';
    try {
      for await (const tok of stream(c, [{ role: 'system', content: sys }, ...chat.msgs.slice(-20)], ctrl.signal)) { live.content += tok; drawMs(live); }
    } catch (e) { if (e.name !== 'AbortError') live.content += `\n\n⚠️ ${e.message}. Vérifie que ${c.kind === 'ollama' ? 'Ollama' : 'le serveur'} tourne et autorise ce site (Réglages IA).`; }
    chat.msgs.push(live); await db.put('aichats', chat); drawMs();
    ctrl = null; $('#sb', content).textContent = 'Envoyer';
  }
  $('#f', content).onsubmit = e => { e.preventDefault(); if (ctrl) ctrl.abort(); else send(); };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
  return () => ctrl?.abort();
}

function setup(content) {
  let c = cfg();
  const origin = location.origin;
  render(content, html`<div class="page"><div class="wrap">
    <div class="hero"><h1>🤖 IA 100 % locale</h1><p class="muted">Nyxa se connecte à un modèle qui tourne <b>sur ton ordinateur</b> avec Ollama ou LM Studio. Tes dossiers et tes questions ne quittent jamais ta machine : aucune API, aucun cloud, aucun log chez un tiers.</p></div>
    <div class="card"><h2>1. Installer Ollama</h2><p>Télécharge-le sur <a href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">ollama.com/download</a> (Windows, Mac, Linux).</p>
      <h2 style="margin-top:16px">2. Autoriser Nyxa à lui parler</h2>
      <p class="small muted">Par défaut, Ollama refuse les requêtes des sites web. Autorise uniquement Nyxa :</p>
      <p class="small"><b>Windows (PowerShell)</b>, puis redémarre Ollama :</p><div class="out small">setx OLLAMA_ORIGINS "${origin}"</div>
      <p class="small" style="margin-top:8px"><b>Mac</b> :</p><div class="out small">launchctl setenv OLLAMA_ORIGINS "${origin}"</div>
      <p class="small" style="margin-top:8px"><b>Linux</b> :</p><div class="out small">sudo systemctl edit ollama   # ajoute : Environment="OLLAMA_ORIGINS=${origin}"</div>
      <p class="small dim" style="margin-top:8px">Si ton navigateur te demande d'autoriser l'accès au réseau local, accepte-le pour Nyxa.</p>
      <h2 style="margin-top:16px">3. Télécharger un modèle</h2>
      <table class="small"><thead><tr><th>Ta machine</th><th>Modèle conseillé</th><th>Commande</th></tr></thead><tbody>
        <tr><td>8 Go de RAM, sans GPU</td><td>Qwen3 4B / Llama 3.2 3B</td><td class="mono">ollama pull qwen3:4b</td></tr>
        <tr><td>16 Go RAM ou GPU 8 Go</td><td>Qwen3 8B / Gemma 3 12B</td><td class="mono">ollama pull qwen3:8b</td></tr>
        <tr><td>GPU 16–24 Go</td><td>Qwen3 30B (MoE) / Mistral Small</td><td class="mono">ollama pull qwen3:30b</td></tr>
        <tr><td>Station de travail 256 Go+</td><td>Kimi K2 (1000 milliards de paramètres)</td><td class="mono">voir Hugging Face (versions quantifiées)</td></tr>
      </tbody></table>
      <p class="small warn" style="margin-top:8px">⚠ Kimi K2 en local demande des centaines de Go de mémoire : ce n'est pas réaliste sur un PC normal. Évite aussi les modèles marqués <span class="kbd">cloud</span> dans Ollama (ex : <span class="kbd">kimi-k2:1t-cloud</span>) : ils tournent sur des serveurs distants, donc tes données partiraient. Nyxa les bloque.</p>
    </div>
    <div class="card"><h2>4. Connecter</h2>
      <div class="row"><select id="k" style="width:auto"><option value="ollama" ${c.kind === 'ollama' ? raw('selected') : ''}>Ollama</option><option value="openai" ${c.kind === 'openai' ? raw('selected') : ''}>LM Studio / compatible OpenAI</option></select>
      <input type="url" id="u" value="${c.url}" style="flex:1"><button class="btn pri" id="test">Tester</button></div>
      <div id="mres" style="margin-top:12px"></div></div>
    <div class="card small muted"><b>Sur téléphone :</b> l'IA locale tourne sur ton PC. Ton téléphone ne peut pas joindre « localhost » de ton PC depuis un site HTTPS. Utilise l'IA depuis ton ordinateur : les conversations se synchronisent quand même sur ton téléphone.</div>
  </div></div>`);
  $('#k', content).onchange = e => { $('#u', content).value = e.target.value === 'ollama' ? 'http://localhost:11434' : 'http://localhost:1234'; };
  $('#test', content).onclick = async () => {
    const t = { ...c, kind: $('#k', content).value, url: $('#u', content).value.replace(/\/$/, '') };
    if (!/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(t.url)) return toast('Pour rester 100 % local, seule une adresse localhost est acceptée.', 'err');
    const box = $('#mres', content); box.textContent = 'Connexion…';
    try {
      const models = await listModels(t);
      if (!models.length) return render(box, html`<p class="warn">Connecté, mais aucun modèle installé. Lance <span class="kbd">ollama pull qwen3:8b</span>.</p>`);
      render(box, html`<p class="ok">✓ Connecté. Choisis un modèle :</p>${models.map(m => html`<button class="btn ${isCloud(m.name) ? 'danger' : 'ghost'}" data-m="${m.name}" style="margin:4px">${m.name}${m.size ? ' · ' + (m.size / 1e9).toFixed(1) + ' Go' : ''}${isCloud(m.name) ? ' (cloud ✗)' : ''}</button>`)}`);
      $$('[data-m]', box).forEach(b => b.onclick = async () => {
        if (isCloud(b.dataset.m)) return toast('Modèle cloud refusé : il enverrait tes données en ligne.', 'err');
        await db.put('me', { ...t, id: 'ai', model: b.dataset.m }); toast('Modèle sélectionné : ' + b.dataset.m, 'ok'); go('ai');
      });
    } catch { render(box, html`<p class="bad">Impossible de joindre ${t.url}.</p><p class="small muted">Vérifie qu'Ollama tourne et que <span class="kbd">OLLAMA_ORIGINS</span> contient <span class="kbd">${origin}</span> (étape 2), puis redémarre Ollama.</p>`); }
  };
}
