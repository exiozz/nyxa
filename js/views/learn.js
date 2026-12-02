// Apprendre : guides OPSEC / OSINT + checklists + score
import * as db from '../store.js';
import { layout, go } from '../shell.js';
import { html, render, $, $$, raw } from '../ui.js';

export const GUIDES = [
  { id: 'base', i: '🧭', t: 'Les bases de l\'OPSEC', p: [
    'L\'OPSEC, c\'est empêcher quelqu\'un de relier des petites infos anodines pour remonter jusqu\'à toi. Une photo, un horaire, une faute d\'orthographe récurrente, un pseudo réutilisé : seuls, ils ne disent rien ; ensemble, ils trahissent.',
    'Commence par ton **modèle de menace** : qui pourrait s\'intéresser à toi (un harceleur, un hacker opportuniste, une ex-team, une entreprise) ? Qu\'est-ce que tu veux protéger (ton nom, ton adresse, tes comptes, ton argent) ? Tu ne te protèges pas pareil contre un script kiddie et contre un enquêteur motivé.',
    'Le principe clé est le **compartimentage** : chaque identité (perso, dev, OSINT) a ses propres emails, pseudos, mots de passe, navigateur et horaires. Elles ne se croisent jamais.'],
    c: ['J\'ai écrit qui pourrait me cibler et ce que je protège', 'J\'ai séparé au moins mon identité perso et mon identité en ligne', 'Je ne publie jamais ma ville, mon école ou mon lieu de travail', 'Je sais qu\'une info supprimée peut avoir été archivée'] },
  { id: 'comptes', i: '🔐', t: 'Comptes et 2FA', p: [
    'Un mot de passe réutilisé, c\'est un compte piraté le jour où n\'importe quel site fuite. Utilise un **gestionnaire de mots de passe** (Bitwarden, KeePassXC) et un mot de passe unique par site.',
    'Active la **double authentification** partout, avec une appli (Aegis, 2FAS, Ente Auth) ou une clé physique (YubiKey). Le SMS est le moins sûr : on peut te voler ton numéro (SIM swap).',
    'Ton **email principal** est la clé de tout : s\'il tombe, tout tombe. Protège-le en priorité, et utilise des alias (SimpleLogin, addy.io) pour t\'inscrire ailleurs.'],
    c: ['J\'utilise un gestionnaire de mots de passe', 'Mon email principal a une 2FA par appli ou clé', 'Discord, Roblox et GitHub ont la 2FA activée', 'J\'ai vérifié mon email sur Have I Been Pwned', 'J\'ai sauvegardé mes codes de récupération hors ligne', 'J\'utilise des alias email pour les inscriptions'] },
  { id: 'pseudos', i: '🎭', t: 'Pseudos et identités', p: [
    'Le même pseudo sur 10 sites permet de te suivre partout en 30 secondes avec WhatsMyName ou Sherlock. Chaque identité doit avoir des pseudos **différents et sans ressemblance** (pas juste un chiffre en plus).',
    'Évite dans un pseudo : ton prénom, ton année ou ton âge, ton département, le nom de ton animal. Ce sont les premières choses qu\'on teste.',
    'Ton **style d\'écriture** et tes **horaires** te trahissent aussi : expressions favorites, fautes récurrentes, emojis, fuseau horaire. Garde-les cohérents avec l\'identité, pas avec toi.'],
    c: ['Mes identités n\'utilisent pas le même pseudo', 'Aucun pseudo ne contient mon prénom, âge ou année', 'Je n\'utilise pas la même photo de profil sur deux identités', 'J\'ai rempli « Mes vraies identités » dans l\'outil Pseudos'], tool: 'pseudo' },
  { id: 'photos', i: '📸', t: 'Photos et métadonnées', p: [
    'Une photo prise au téléphone peut contenir les **coordonnées GPS** exactes, le modèle de l\'appareil et l\'heure. Beaucoup de réseaux sociaux les suppriment, mais pas les envois de fichiers bruts (Discord en fichier, mail, Drive…).',
    'Même sans métadonnées, l\'image parle : vue par la fenêtre, reflets, prises électriques (pays), panneaux, météo, ombres (heure). Les géolocalisateurs OSINT retrouvent un lieu avec très peu.',
    'Sur une **capture d\'écran**, regarde la barre des tâches, les onglets, les notifications, l\'heure, ton pseudo, la batterie et l\'opérateur.'],
    c: ['J\'ai désactivé la localisation dans l\'appareil photo', 'Je nettoie les métadonnées avant d\'envoyer un fichier', 'Je vérifie l\'arrière-plan avant de poster une photo', 'Je recadre mes captures pour ne garder que l\'utile'], tool: 'meta' },
  { id: 'discord', i: '💬', t: 'Discord et Roblox', p: [
    '**Discord** : désactive les MP des membres des gros serveurs, n\'affiche pas ton activité (jeux, Spotify), et ne connecte pas tes autres comptes (Steam, Xbox, Twitch) au profil d\'une identité anonyme.',
    'Méfie-toi des **liens** : IP loggers (grabify et ses clones), faux « Nitro gratuit », faux sites de connexion. Un lien ne peut pas te pirater tout seul, mais il peut récupérer ton IP ou te voler tes identifiants.',
    '**Roblox** : le cookie `.ROBLOSECURITY` donne un accès total à ton compte. Ne colle **jamais** de code dans la console du navigateur, et n\'installe pas de plugins ou de « free models » sans les vérifier : les backdoors (require d\'un ID, getfenv, loadstring) sont fréquentes.'],
    c: ['Mon activité de jeu n\'est pas visible sur mes identités anonymes', 'Aucun compte lié (Steam, Xbox, Spotify) sur mes profils anonymes', 'J\'ai désactivé les MP des membres de serveurs que je ne connais pas', 'Je ne colle jamais de code dans la console du navigateur', 'Je vérifie les liens avec l\'outil « Lien suspect »'], tool: 'link' },
  { id: 'reseau', i: '🛰️', t: 'Réseau : VPN, Tor, WebRTC', p: [
    'Ton **adresse IP** donne ta ville approximative et ton fournisseur d\'accès. Un VPN la cache aux sites, mais le fournisseur du VPN la voit : choisis-en un sérieux, sans logs et audité (Mullvad, Proton, IVPN).',
    'Le **WebRTC** (visio, P2P, y compris la communauté de Nyxa) peut révéler ton IP aux pairs. Utilise un VPN, ou configure un serveur TURN en mode relais dans les réglages.',
    '**Tor Browser** offre l\'anonymat le plus fort pour la navigation, mais il est lent. Ne t\'y connecte jamais à tes comptes perso, et ne change pas la taille de sa fenêtre.'],
    c: ['J\'ai un VPN de confiance et je sais quand l\'utiliser', 'J\'ai testé les fuites WebRTC et DNS de mon navigateur', 'J\'utilise un profil de navigateur séparé par identité', 'Je sais utiliser Tor Browser'] },
  { id: 'phone', i: '📱', t: 'Téléphone', p: [
    'Ton numéro de téléphone est un **identifiant ultra-fort** : il relie tes comptes, apparaît dans les fuites, et permet le SIM swap. Ne le donne qu\'aux services qui en ont vraiment besoin.',
    'Fais le tri dans les **permissions** des applis (localisation, contacts, micro). Un verrouillage par code de 6 chiffres ou plus vaut mieux qu\'un schéma.',
    'Active le **chiffrement** et la localisation de l\'appareil en cas de vol, et désactive les aperçus de notifications sur l\'écran verrouillé.'],
    c: ['Mon numéro n\'est pas public sur mes réseaux', 'J\'ai vérifié les permissions de localisation des applis', 'Les aperçus de notifications sont masqués sur l\'écran verrouillé', 'J\'ai un code PIN sur ma carte SIM'] },
  { id: 'osint', i: '🔎', t: 'Méthodologie OSINT', p: [
    'L\'OSINT, c\'est le renseignement à partir de **sources ouvertes**. On part d\'un point (un pseudo, un domaine, une image), on **pivote** vers d\'autres infos, et on vérifie chaque lien.',
    'Les règles : **noter la source et la date** de chaque info, **archiver** les pages (elles disparaissent), distinguer le **confirmé** du **probable**, et chercher activement ce qui contredit ton hypothèse.',
    'Enquête avec un **profil de couverture**, jamais avec ton vrai compte : beaucoup de plateformes montrent qui a visité un profil. Et reste dans le légal : pas de fuites de données, pas d\'intrusion, pas de harcèlement.'],
    c: ['Je note toujours la source et la date', 'J\'archive les pages importantes', 'J\'enquête avec un profil séparé', 'Je différencie confirmé, probable et non vérifié', 'Je connais les limites légales (RGPD, accès frauduleux)'], tool: 'cases' },
  { id: 'dox', i: '🚨', t: 'Doxxing : prévenir et réagir', p: [
    '**Prévenir** : cherche-toi toi-même (nom + ville, pseudos, photos via recherche inversée), supprime les vieux comptes, et demande le déréférencement à Google (« Résultats vous concernant »).',
    '**Si ça arrive** : ne réponds pas à la personne. Fais des captures avec la date et l\'URL. Signale à la plateforme. Change tes mots de passe et vérifie tes sessions actives. Préviens tes proches si ton adresse a fuité.',
    'En France, le doxxing est un délit (article 223-1-1 du Code pénal). Tu peux porter plainte, et le **3018** (gratuit, anonyme) aide les jeunes victimes de cyberharcèlement.'],
    c: ['Je me suis cherché moi-même sur Google', 'J\'ai supprimé mes vieux comptes inutiles', 'Je connais le 3018 et la procédure de signalement'] },
  { id: 'ctf', i: '🏴', t: 'Débuter en CTF OSINT', p: [
    'Les CTF OSINT sont le meilleur moyen de progresser légalement : géolocaliser une photo, retrouver un compte fictif, suivre une piste dans des données publiques.',
    'Pour commencer : les challenges OSINT de **Root-Me**, **TryHackMe** (salles OSINT), **Sourcing Games**, **GeoGuessr**, et les événements **Trace Labs** (recherche de personnes disparues, très encadrée).',
    'Rédige un **writeup** à chaque challenge : ça t\'oblige à structurer ta méthode, et tu peux le partager dans #ctf.'],
    c: ['J\'ai fait mon premier challenge OSINT', 'J\'ai écrit un writeup', 'J\'ai rejoint ou créé une team dans Nyxa'] },
];
export function progress() {
  const p = db.get('learn', 'progress')?.checked || {};
  const total = GUIDES.reduce((n, g) => n + g.c.length, 0);
  const done = GUIDES.reduce((n, g) => n + g.c.filter((_, i) => p[g.id + i]).length, 0);
  return { p, total, done, pct: Math.round(done / total * 100) };
}
export const level = pct => pct >= 90 ? ['Fantôme', '👻'] : pct >= 70 ? ['Opérateur', '🛡️'] : pct >= 45 ? ['Initié', '🔎'] : pct >= 20 ? ['Apprenti', '🧠'] : ['Exposé', '🌑'];
const mdl = t => t.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code class="kbd">$1</code>');

export async function mount(main, arg) {
  const g = GUIDES.find(x => x.id === arg);
  const pr = progress();
  const { content } = layout(main, {
    sideTitle: 'Apprendre',
    side: html`<button class="chan ${!g ? 'on' : ''}" data-g="">📊 Mon score OPSEC</button>${GUIDES.map(x => { const d = x.c.filter((_, i) => pr.p[x.id + i]).length; return html`<button class="chan ${x.id === arg ? 'on' : ''}" data-g="${x.id}">${x.i} ${x.t}<span class="small ${d === x.c.length ? 'ok' : 'dim'}" style="margin-left:auto">${d}/${x.c.length}</span></button>`; })}`,
    title: g ? g.i + ' ' + g.t : 'Apprendre', sub: g ? '' : 'guides, checklists et score',
  });
  $$('[data-g]', main).forEach(b => b.onclick = () => go('learn', b.dataset.g));
  const host = document.createElement('div'); host.className = 'page'; content.append(host);
  if (!g) {
    const [lv, ic] = level(pr.pct);
    render(host, html`<div class="wrap">
      <div class="hero"><div class="row"><span style="font-size:3rem">${ic}</span><div><div class="muted small">Niveau</div><h1 style="margin:0">${lv}</h1></div><div style="flex:1;min-width:200px;margin-left:20px"><div class="row" style="justify-content:space-between"><b>Score OPSEC</b><b class="grad">${pr.pct} %</b></div><div class="meter" style="height:12px;margin-top:6px"><i style="width:${pr.pct}%"></i></div><div class="small dim" style="margin-top:4px">${pr.done} / ${pr.total} bonnes pratiques en place</div></div></div></div>
      <div class="grid">${GUIDES.map(x => { const d = x.c.filter((_, i) => pr.p[x.id + i]).length; return html`<div class="card tile" data-g2="${x.id}"><div class="ic">${x.i}</div><h3 style="margin-top:6px">${x.t}</h3><div class="meter"><i style="width:${d / x.c.length * 100}%"></i></div><div class="small dim" style="margin-top:4px">${d}/${x.c.length}</div></div>`; })}</div></div>`);
    $$('[data-g2]', host).forEach(t => t.onclick = () => go('learn', t.dataset.g2));
    return;
  }
  const draw = () => {
    const p = progress().p;
    render(host, html`<div class="wrap">
      <div class="card">${g.p.map(t => html`<p>${raw(mdl(escHtml(t)))}</p>`)}</div>
      <div class="card"><h2>✅ Checklist</h2>${g.c.map((t, i) => html`<label class="chk"><input type="checkbox" data-i="${i}" ${p[g.id + i] ? raw('checked') : ''}> ${t}</label>`)}</div>
      ${g.tool ? html`<button class="btn grd" id="tool">${g.tool === 'cases' ? 'Ouvrir les dossiers OSINT' : 'Ouvrir l\'outil lié'} →</button>` : ''}
      <div class="row" style="margin-top:16px;justify-content:space-between">${(() => { const i = GUIDES.indexOf(g); return html`${i > 0 ? html`<button class="btn ghost" data-g="${GUIDES[i - 1].id}">← ${GUIDES[i - 1].t}</button>` : html`<span></span>`}${i < GUIDES.length - 1 ? html`<button class="btn ghost" data-g="${GUIDES[i + 1].id}">${GUIDES[i + 1].t} →</button>` : ''}`; })()}</div></div>`);
    $$('[data-i]', host).forEach(c => c.onchange = async () => {
      const cur = db.get('learn', 'progress') || { id: 'progress', checked: {} };
      cur.checked[g.id + c.dataset.i] = c.checked; await db.put('learn', cur);
    });
    $('#tool', host)?.addEventListener('click', () => g.tool === 'cases' ? go('cases') : go('tools', g.tool));
    $$('[data-g]', host).forEach(b => b.onclick = () => go('learn', b.dataset.g));
  };
  draw();
}
function escHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
