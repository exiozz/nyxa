// Nyxa — enrichisseurs : à partir d'une entité, trouvent de nouvelles entités liées.
// Les requêtes partent de TON navigateur vers des services publics (indiqués pour chaque action).

const j = async (url, opt) => { const r = await fetch(url, { referrerPolicy: 'no-referrer', ...opt }); if (!r.ok) throw new Error(r.status + ' ' + r.statusText); return r.json(); };
const doh = async (name, type) => {
  try { return (await j(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`)).Answer || []; }
  catch { return (await j(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: 'application/dns-json' } })).Answer || []; }
};
const clean = s => String(s).replace(/\.$/, '').toLowerCase();
const uniq = a => [...new Set(a)];

// Chaque enrichisseur : { id, label, types, service, run(entity) → { ents:[{type,label,fields}], rel, fields? } }
export const ENRICHERS = [
  {
    id: 'dns', label: 'Résolution DNS (A, AAAA, MX, NS, TXT)', types: ['domain'], service: 'dns.google / cloudflare-dns.com',
    async run(e) {
      const d = clean(e.label); const out = [], fields = [];
      for (const t of ['A', 'AAAA']) for (const a of await doh(d, t)) if (a.type === (t === 'A' ? 1 : 28)) out.push({ type: 'ip', label: a.data, rel: 'résout vers' });
      for (const a of await doh(d, 'MX')) if (a.type === 15) out.push({ type: 'domain', label: clean(a.data.split(' ').pop()), rel: 'serveur mail' });
      for (const a of await doh(d, 'NS')) if (a.type === 2) out.push({ type: 'domain', label: clean(a.data), rel: 'serveur DNS' });
      for (const a of await doh(d, 'TXT')) if (a.type === 16) fields.push({ k: 'TXT', v: a.data.replace(/^"|"$/g, '').slice(0, 300), src: 'DNS (dns.google)' });
      return { ents: out, fields };
    },
  },
  {
    id: 'subs', label: 'Sous-domaines (certificats TLS publics)', types: ['domain'], service: 'crt.sh, sinon certspotter.com',
    async run(e) {
      const d = clean(e.label); let names = [];
      try { names = (await j(`https://crt.sh/?q=%25.${encodeURIComponent(d)}&output=json`)).flatMap(c => String(c.name_value).split('\n')); }
      catch { names = (await j(`https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(d)}&include_subdomains=true&expand=dns_names`)).flatMap(c => c.dns_names || []); }
      names = uniq(names.map(clean).filter(n => n.endsWith('.' + d) && !n.startsWith('*'))).slice(0, 60);
      return { ents: names.map(n => ({ type: 'domain', label: n, rel: 'sous-domaine de', reverse: true })), note: names.length + ' sous-domaine(s)' };
    },
  },
  {
    id: 'rdap', label: 'WHOIS / RDAP (registrar, dates)', types: ['domain'], service: 'rdap.org → registre du domaine',
    async run(e) {
      const r = await j(`https://rdap.org/domain/${encodeURIComponent(clean(e.label))}`);
      const ev = Object.fromEntries((r.events || []).map(x => [x.eventAction, x.eventDate?.slice(0, 10)]));
      const fields = [['Créé le', ev.registration], ['Expire le', ev.expiration], ['Modifié le', ev['last changed']], ['Statut', (r.status || []).join(', ')]].filter(x => x[1]).map(([k, v]) => ({ k, v, src: 'RDAP' }));
      const ents = [];
      for (const en of r.entities || []) {
        const name = en.vcardArray?.[1]?.find(v => v[0] === 'fn')?.[3];
        if (name && (en.roles || []).includes('registrar')) ents.push({ type: 'org', label: name, rel: 'registrar' });
        else if (name && !/redacted|privacy|proxy/i.test(name) && (en.roles || []).includes('registrant')) ents.push({ type: 'org', label: name, rel: 'titulaire (public)' });
      }
      for (const ns of r.nameservers || []) if (ns.ldhName) ents.push({ type: 'domain', label: clean(ns.ldhName), rel: 'serveur DNS' });
      return { ents, fields };
    },
  },
  {
    id: 'ptr', label: 'DNS inverse + réseau (RDAP IP)', types: ['ip'], service: 'dns.google, rdap.org',
    async run(e) {
      const ip = e.label.trim(); const ents = [], fields = [];
      if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) for (const a of await doh(ip.split('.').reverse().join('.') + '.in-addr.arpa', 'PTR')) if (a.type === 12) ents.push({ type: 'domain', label: clean(a.data), rel: 'nom inverse (PTR)' });
      try {
        const r = await j(`https://rdap.org/ip/${encodeURIComponent(ip)}`);
        fields.push(...[['Réseau', r.name], ['Plage', r.startAddress && r.startAddress + ' – ' + r.endAddress], ['Pays', r.country]].filter(x => x[1]).map(([k, v]) => ({ k, v, src: 'RDAP' })));
        const org = (r.entities || []).map(en => en.vcardArray?.[1]?.find(v => v[0] === 'fn')?.[3]).find(Boolean);
        if (org) ents.push({ type: 'org', label: org, rel: 'appartient au réseau de' });
      } catch {}
      return { ents, fields };
    },
  },
  {
    id: 'wayback', label: 'Archives web (Wayback Machine)', types: ['domain', 'account', 'other'], service: 'archive.org',
    async run(e) {
      const r = await j(`https://archive.org/wayback/available?url=${encodeURIComponent(e.label)}&timestamp=19900101`);
      const s = r.archived_snapshots?.closest;
      const fields = s ? [{ k: 'Plus ancienne archive', v: s.timestamp.replace(/^(\d{4})(\d{2})(\d{2}).*/, '$3/$2/$1'), src: s.url }] : [{ k: 'Archives', v: 'aucune trouvée', src: 'archive.org' }];
      return { ents: [], fields };
    },
  },
  {
    id: 'email', label: 'Domaine de l\'email + serveurs mail', types: ['email'], service: 'dns.google',
    async run(e) {
      const d = clean(e.label.split('@')[1] || ''); if (!d) return { ents: [] };
      const mx = (await doh(d, 'MX')).filter(a => a.type === 15);
      const free = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail|pm|gmx|laposte|orange|free|sfr|wanadoo|tutanota|yandex|mail)\./.test(d);
      return { ents: [{ type: 'domain', label: d, rel: 'domaine' }], fields: [{ k: 'Type de boîte', v: free ? 'fournisseur grand public' : mx.length ? 'domaine perso / pro (à creuser)' : 'aucun MX : adresse probablement invalide', src: 'DNS' }] };
    },
  },
  {
    id: 'url', label: 'Extraire le domaine', types: ['account', 'other', 'file'], service: 'aucun (local)', local: true,
    async run(e) { try { const u = new URL(/^https?:/.test(e.label) ? e.label : 'https://' + e.label); return { ents: [{ type: 'domain', label: u.hostname.replace(/^www\./, ''), rel: 'hébergé sur' }] }; } catch { return { ents: [] }; } },
  },
  {
    id: 'handles', label: 'Profils possibles sur les plateformes', types: ['username'], service: 'aucun (génère des pistes à vérifier)', local: true,
    async run(e) {
      const u = encodeURIComponent(e.label.replace(/^@/, ''));
      const P = [['GitHub', `https://github.com/${u}`], ['Reddit', `https://www.reddit.com/user/${u}`], ['X', `https://x.com/${u}`], ['TikTok', `https://www.tiktok.com/@${u}`], ['Instagram', `https://www.instagram.com/${u}`], ['Twitch', `https://www.twitch.tv/${u}`], ['YouTube', `https://www.youtube.com/@${u}`], ['Roblox', `https://www.roblox.com/search/users?keyword=${u}`], ['Steam', `https://steamcommunity.com/id/${u}`], ['Keybase', `https://keybase.io/${u}`]];
      return { ents: P.map(([n, url]) => ({ type: 'account', label: url, rel: 'compte possible (' + n + ')', fields: [{ k: 'Plateforme', v: n, src: '' }], conf: 1 })), note: 'Pistes non vérifiées : ouvre-les avec ton profil de couverture.' };
    },
  },
];
export const enrichersFor = type => ENRICHERS.filter(x => x.types.includes(type));

// Extraction d'entités depuis un texte libre (100 % local)
export function extract(text) {
  const out = []; const seen = new Set();
  const add = (type, label) => { label = label.trim(); const k = type + ':' + label.toLowerCase(); if (!seen.has(k) && label) { seen.add(k); out.push({ type, label }); } };
  const t = String(text);
  for (const m of t.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) add('email', m[0].toLowerCase());
  for (const m of t.matchAll(/https?:\/\/[^\s<>"')]+/g)) add('account', m[0].replace(/[.,;]+$/, ''));
  for (const m of t.matchAll(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g)) if (m[0].split('.').every(x => +x < 256)) add('ip', m[0]);
  for (const m of t.matchAll(/discord(?:\.gg|(?:app)?\.com\/invite)\/([\w-]+)/gi)) add('discord', 'discord.gg/' + m[1]);
  for (const m of t.matchAll(/roblox\.com\/(?:users|games|groups|communities)\/(\d+)/gi)) add('roblox', m[0]);
  for (const m of t.matchAll(/\b(?:bc1[a-z0-9]{25,60}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|0x[a-fA-F0-9]{40})\b/g)) add('wallet', m[0]);
  const emailsDomains = new Set(out.filter(o => o.type === 'email').map(o => o.label.split('@')[1]));
  for (const m of t.matchAll(/\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|fr|io|gg|xyz|me|co|app|dev|ru|de|uk|info|be|ch|ca|tv|site|online|gift|link|top|cc|to|eu|us|biz|club|pro|store|shop|live)\b/gi)) {
    const d = m[0].toLowerCase(); if (!emailsDomains.has(d) && !out.some(o => o.label.toLowerCase().includes(d))) add('domain', d);
  }
  for (const m of t.matchAll(/(?:^|\s)@([A-Za-z0-9_.]{3,30})\b/g)) add('username', m[1]);
  return out;
}
