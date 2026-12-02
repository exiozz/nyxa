// Nyxa — service communauté : espaces chiffrés P2P, messages signés, MP (ECDH)
import * as db from './store.js';
import { room } from './net.js';
import { rand, b64url, unb64url, uid, sign, verify, fingerprint, dmSecret, sha256 } from './crypto.js';
import { publicProfile, sanitizeProfile } from './views/profile.js';

export const HUB_SECRET = 'bnl4YS1wdWJsaWMtaHViLXYxLXRvdXQtbGUtbW9uZGUtcGV1dC1saXJl'; // public, connu de tous
export const DEFAULT_CHANNELS = [
  { id: 'fil', name: 'fil', kind: 'feed', topic: 'Posts, trouvailles, writeups' },
  { id: 'general', name: 'général', kind: 'chat', topic: 'Discussion libre' },
  { id: 'opsec', name: 'opsec', kind: 'chat', topic: 'Protéger son identité' },
  { id: 'osint', name: 'osint', kind: 'chat', topic: 'Méthodes et outils de recherche' },
  { id: 'ctf', name: 'ctf', kind: 'chat', topic: 'Challenges, writeups, équipes' },
  { id: 'apprendre', name: 'apprendre', kind: 'chat', topic: 'Questions de débutants bienvenues' },
  { id: 'dev', name: 'dev', kind: 'chat', topic: 'Code, outils, projets' },
];
const MAX_BODY = 4000, MAX_IMG = 350000, HIST = 300;

const live = new Map();   // spaceId|dm:fp -> { r, peers: Map(peerId -> fp) }
const subs = new Set();
const emit = (type, data) => subs.forEach(f => f(type, data));
export const on = f => { subs.add(f); return () => subs.delete(f); };
const rate = new Map();
let started = false;

const myId = () => db.get('me', 'identity');
export const myFp = () => myId()?.fp;
export const spaces = () => db.all('spaces').sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
export const peer = fp => db.get('peers', fp);
export const blocked = fp => !!db.get('blocks', fp);
export function online(spaceKey) {
  const l = live.get(spaceKey); if (!l) return [];
  return [...new Set(l.peers.values())].filter(Boolean);
}
export const isLive = key => live.has(key);

// Identifiant de conversation identique des deux côtés d'un MP
export const conv = key => key.startsWith('dm:') ? 'dm:' + [myFp(), key.slice(3)].sort().join('.') : key;
export function messages(spaceKey, ch) {
  const cv = conv(spaceKey);
  return db.all('msgs').filter(m => m.space === cv && (ch == null || m.ch === ch) && !blocked(m.fp)).sort((a, b) => a.ts - b.ts);
}
export function unread(spaceKey, ch) {
  const seen = db.get('seen', spaceKey + '|' + (ch ?? ''))?.ts || 0;
  return messages(spaceKey, ch).filter(m => m.ts > seen && m.fp !== myFp()).length;
}
export async function markSeen(spaceKey, ch) {
  const id = spaceKey + '|' + (ch ?? '');
  const last = messages(spaceKey, ch).at(-1)?.ts || 0;
  if ((db.get('seen', id)?.ts || 0) < last) await db.put('seen', { id, ts: last });
}

// ---------- Espaces ----------
export async function ensureHub() {
  if (!db.get('spaces', 'hub')) await db.put('spaces', { id: 'hub', name: 'Nyxa Hub', icon: '🌑', secret: HUB_SECRET, channels: DEFAULT_CHANNELS, public: true, order: 0 });
}
export async function createSpace(name, icon) {
  const s = await db.put('spaces', { id: uid(), name, icon: icon || '🛰️', secret: b64url(rand(32)), channels: DEFAULT_CHANNELS.filter(c => ['fil', 'general'].includes(c.id)), owner: myFp() });
  await joinLive(s);
  return s;
}
export function inviteCode(s) {
  return 'nyxa:' + b64url(new TextEncoder().encode(JSON.stringify({ n: s.name, i: s.icon, s: s.secret, c: s.channels.map(c => [c.id, c.name, c.kind]) })));
}
export async function joinInvite(code) {
  const m = code.trim().match(/nyxa:([\w-]+)/);
  if (!m) throw new Error('Invitation invalide');
  const j = JSON.parse(new TextDecoder().decode(unb64url(m[1])));
  if (!j.s || unb64url(j.s).length < 16) throw new Error('Invitation invalide');
  const exists = spaces().find(s => s.secret === j.s);
  if (exists) return exists;
  const s = await db.put('spaces', { id: uid(), name: String(j.n || 'Espace').slice(0, 40), icon: String(j.i || '🛰️').slice(0, 4), secret: j.s,
    channels: (j.c || []).slice(0, 30).map(([id, name, kind]) => ({ id: String(id).slice(0, 24), name: String(name).slice(0, 24), kind: kind === 'feed' ? 'feed' : 'chat' })) });
  await joinLive(s);
  return s;
}
export async function leaveSpace(id) {
  const l = live.get(id); if (l) { l.r.leave(); live.delete(id); }
  for (const m of db.all('msgs').filter(m => m.space === id)) await db.del('msgs', m.id);
  await db.del('spaces', id);
}
export async function addChannel(spaceId, name, kind = 'chat') {
  const s = db.get('spaces', spaceId);
  const id = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9-]/g, '-').slice(0, 24) || uid();
  if (s.channels.some(c => c.id === id)) return;
  s.channels.push({ id, name: name.slice(0, 24), kind });
  await db.put('spaces', s);
  broadcast(spaceId, { t: 'chan', c: s.channels });
}

// ---------- Messages signés ----------
async function makeMsg(spaceKey, ch, body, img, extra = {}) {
  const id = myId();
  const m = { id: uid(), space: conv(spaceKey), ch, body: body.slice(0, MAX_BODY), img: img || undefined, ts: Date.now(), fp: id.fp, pk: id.sigPub, ...extra };
  m.sig = await sign(id, unsigned(m));
  return m;
}
const unsigned = m => { const { sig, reacts, ok, createdAt, updatedAt, deleted, ...rest } = m; return rest; };
async function checkMsg(m, spaceKey) {
  if (!m || typeof m !== 'object' || typeof m.id !== 'string' || m.space !== conv(spaceKey)) return false;
  if (typeof m.body !== 'string' || m.body.length > MAX_BODY) return false;
  if (m.img && (typeof m.img !== 'string' || m.img.length > MAX_IMG || !/^data:image\/(webp|png|jpeg);base64,/.test(m.img))) return false;
  if (m.ts > Date.now() + 120000) return false;
  if (await fingerprint(m.pk) !== m.fp) return false; // l'empreinte doit venir de la clé
  return verify(m.pk, unsigned(m), m.sig);
}
async function storeMsg(m) {
  if (db.get('msgs', m.id)) return false;
  await db.put('msgs', { ...m, reacts: {} });
  return true;
}

export async function send(spaceKey, ch, body, img) {
  const m = await makeMsg(spaceKey, ch, body, img);
  await storeMsg(m);
  broadcast(spaceKey, { t: 'msg', m });
  emit('msg', m);
  return m;
}
export async function react(spaceKey, msgId, emoji) {
  const id = myId();
  const r = { msgId, emoji: String(emoji).slice(0, 8), fp: id.fp, pk: id.sigPub, ts: Date.now() };
  r.sig = await sign(id, r);
  await applyReact(r);
  broadcast(spaceKey, { t: 'react', r });
}
async function applyReact(r) {
  const m = db.get('msgs', r.msgId); if (!m) return;
  m.reacts ||= {};
  const list = new Set(m.reacts[r.emoji] || []);
  list.has(r.fp) ? list.delete(r.fp) : list.add(r.fp);
  m.reacts[r.emoji] = [...list];
  if (!m.reacts[r.emoji].length) delete m.reacts[r.emoji];
  await db.put('msgs', m);
  emit('react', m);
}
export async function deleteMsg(id) {
  const m = db.get('msgs', id); if (!m) return;
  await db.del('msgs', id);
  if (m.fp === myFp()) {
    const d = { id, fp: m.fp, pk: m.pk, ts: Date.now() };
    d.sig = await sign(myId(), d);
    broadcast(m.space, { t: 'del', d });
  }
  emit('msg', null);
}

function broadcast(key, msg) { live.get(key)?.r.send(msg).catch(() => {}); }

function limited(peerId) {
  const now = Date.now(); const a = (rate.get(peerId) || []).filter(t => now - t < 10000); a.push(now); rate.set(peerId, a);
  return a.length > 25;
}

async function joinLive(s, key = s.id, purpose = 'space') {
  if (live.has(key)) return;
  const secret = typeof s.secret === 'string' ? unb64url(s.secret) : s.secret;
  const r = await room(secret, purpose);
  const st = { r, peers: new Map() };
  live.set(key, st);
  r.onJoin(async peerId => {
    st.peers.set(peerId, null);
    await r.send({ t: 'hello', p: publicProfile() }, peerId);
    const hist = messages(key).slice(-HIST);
    if (hist.length) await r.send({ t: 'hist', ms: hist.map(m => ({ ...unsigned(m), sig: m.sig })) }, peerId);
    emit('presence', key);
  });
  r.onLeave(peerId => { st.peers.delete(peerId); emit('presence', key); });
  r.onMessage(async (msg, peerId) => {
    if (!msg || limited(peerId)) return;
    if (msg.t === 'hello') {
      const p = sanitizeProfile(msg.p);
      if (!p || !p.sigPub || await fingerprint(p.sigPub) !== p.fp || p.fp === myFp()) return;
      st.peers.set(peerId, p.fp);
      const old = db.get('peers', p.fp);
      await db.put('peers', { ...(old || {}), ...p, id: p.fp, seen: Date.now() });
      emit('presence', key);
    } else if (msg.t === 'msg') {
      if (await checkMsg(msg.m, key) && await storeMsg(msg.m)) emit('msg', msg.m);
    } else if (msg.t === 'hist' && Array.isArray(msg.ms)) {
      let n = 0;
      for (const m of msg.ms.slice(-HIST)) if (await checkMsg(m, key) && await storeMsg(m)) n++;
      if (n) emit('msg', null);
    } else if (msg.t === 'react' && msg.r) {
      const r = msg.r;
      if (await fingerprint(r.pk) === r.fp && await verify(r.pk, { msgId: r.msgId, emoji: r.emoji, fp: r.fp, pk: r.pk, ts: r.ts }, r.sig)) await applyReact(r);
    } else if (msg.t === 'del' && msg.d) {
      const d = msg.d, m = db.get('msgs', d.id);
      if (m && m.fp === d.fp && await verify(d.pk, { id: d.id, fp: d.fp, pk: d.pk, ts: d.ts }, d.sig)) { await db.del('msgs', d.id); emit('msg', null); }
    } else if (msg.t === 'knock' && msg.to === myFp() && typeof msg.from === 'string' && peer(msg.from) && !blocked(msg.from)) {
      if (!db.get('contacts', msg.from)) await db.put('contacts', { id: msg.from, added: Date.now(), incoming: true });
      await joinDm(msg.from); emit('contacts', msg.from);
    } else if (msg.t === 'chan' && Array.isArray(msg.c) && purpose === 'space') {
      const sp = db.get('spaces', key); if (!sp) return;
      let changed = false;
      for (const c of msg.c.slice(0, 30)) {
        if (c && typeof c.id === 'string' && !sp.channels.some(x => x.id === c.id)) { sp.channels.push({ id: c.id.slice(0, 24), name: String(c.name).slice(0, 24), kind: c.kind === 'feed' ? 'feed' : 'chat' }); changed = true; }
      }
      if (changed) { await db.put('spaces', sp); emit('space', key); }
    }
  });
}

// ---------- Messages privés ----------
export const dmKey = fp => 'dm:' + fp;
export async function openDm(fp) {
  const p = peer(fp); if (!p?.dhPub) throw new Error('Profil inconnu');
  if (!db.get('contacts', fp)) await db.put('contacts', { id: fp, added: Date.now() });
  await joinDm(fp);
  for (const [k, st] of live) if (!k.startsWith('dm:') && [...st.peers.values()].includes(fp)) broadcast(k, { t: 'knock', to: fp, from: myFp() });
  return dmKey(fp);
}
async function joinDm(fp) {
  const p = peer(fp); if (!p?.dhPub) return;
  const sec = await dmSecret(myId(), p.dhPub);
  const mix = await sha256(new Uint8Array([...sec, ...new TextEncoder().encode([myFp(), fp].sort().join('|'))]));
  await joinLive({ secret: mix }, dmKey(fp), 'dm');
}
export const contacts = () => db.all('contacts').map(c => peer(c.id)).filter(Boolean);

// ---------- Démarrage ----------
export async function start() {
  if (started) return; started = true;
  await ensureHub();
  for (const s of spaces()) joinLive(s).catch(e => console.warn(e));
  for (const c of db.all('contacts')) joinDm(c.id).catch(() => {});
  document.addEventListener('nyxa:profile', () => { for (const k of live.keys()) broadcast(k, { t: 'hello', p: publicProfile() }); });
  document.addEventListener('nyxa:synced', () => { for (const s of spaces()) joinLive(s).catch(() => {}); });
}
export async function block(fp, on = true) { on ? await db.put('blocks', { id: fp }) : await db.del('blocks', fp); emit('msg', null); }
