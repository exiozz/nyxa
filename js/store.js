// Nyxa — base locale chiffrée (IndexedDB). Tout est chiffré avec la clé maître.
import { deriveKey, seal, open, rand, b64, unb64, uid, KDF_ITER } from './crypto.js';

const DB_NAME = 'nyxa';
let idb = null;
let master = null;
const cache = new Map(); // col -> Map(id -> obj)
const listeners = new Set();

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function openDb() {
  if (idb) return idb;
  const r = indexedDB.open(DB_NAME, 1);
  r.onupgradeneeded = () => {
    const db = r.result;
    db.createObjectStore('meta');
    db.createObjectStore('rec', { keyPath: 'k' });
  };
  idb = await req(r);
  return idb;
}
const tx = (store, mode = 'readonly') => idb.transaction(store, mode).objectStore(store);

export async function getMeta() { await openDb(); return req(tx('meta').get('vault')); }
export const isUnlocked = () => !!master;

export async function createVault(password) {
  await openDb();
  const salt = rand(16);
  master = await deriveKey(password, salt);
  const check = await seal(master, { ok: 'nyxa' }, 'check');
  await req(tx('meta', 'readwrite').put({ salt: b64(salt), iter: KDF_ITER, check, created: Date.now() }, 'vault'));
  cache.clear();
}
export async function unlock(password) {
  const meta = await getMeta();
  const key = await deriveKey(password, unb64(meta.salt), meta.iter);
  try { await open(key, meta.check, 'check'); } catch { throw new Error('Mot de passe incorrect'); }
  master = key;
  await loadAll();
}
export function lock() { master = null; cache.clear(); }

// Mode sans mot de passe : clé AES générée sur l'appareil, non exportable, gardée dans IndexedDB.
export async function createDeviceVault() {
  await openDb();
  master = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const check = await seal(master, { ok: 'nyxa' }, 'check');
  await req(tx('meta', 'readwrite').put({ mode: 'device', key: master, check, created: Date.now() }, 'vault'));
  cache.clear();
}
export async function unlockDevice() {
  const meta = await getMeta();
  if (meta?.mode !== 'device') throw new Error('Ce coffre est protégé par un mot de passe');
  await open(meta.key, meta.check, 'check');
  master = meta.key;
  await loadAll();
}
export async function hasPassword() { return (await getMeta())?.mode !== 'device'; }
// Retire le mot de passe : tout est re-chiffré avec une nouvelle clé d'appareil
export async function removePassword() {
  const all = [];
  for (const [c, m] of cache) for (const o of m.values()) all.push([c, o]);
  await createDeviceVault();
  for (const [c, o] of all) await write(c, o, false);
  await loadAll();
}

export async function changePassword(newPass) {
  const all = [];
  for (const [col, m] of cache) for (const o of m.values()) all.push([col, o]);
  await createVault(newPass);
  for (const [col, o] of all) await write(col, o, false);
  await loadAll();
}

async function loadAll() {
  cache.clear();
  const rows = await req(tx('rec').getAll());
  for (const r of rows) {
    try {
      const o = await open(master, r.box, r.k);
      col(r.col).set(o.id, o);
    } catch { /* enregistrement corrompu ou d'un autre coffre : ignoré */ }
  }
}
function col(name) { if (!cache.has(name)) cache.set(name, new Map()); return cache.get(name); }

async function write(c, o, notify = true) {
  const k = c + ':' + o.id;
  const box = await seal(master, o, k);
  await req(tx('rec', 'readwrite').put({ k, col: c, box }));
  col(c).set(o.id, o);
  if (notify) for (const f of listeners) f(c, o);
}

// ---- API publique ----
export function all(c, includeDeleted = false) {
  return [...col(c).values()].filter(o => includeDeleted || !o.deleted);
}
export const get = (c, id) => { const o = col(c).get(id); return o && !o.deleted ? o : null; };
export async function put(c, o) {
  if (!o.id) o.id = uid();
  if (!o.createdAt) o.createdAt = Date.now();
  o.updatedAt = Date.now();
  await write(c, o);
  return o;
}
export async function del(c, id) {
  const o = col(c).get(id);
  if (!o) return;
  // pierre tombale pour que la suppression se synchronise
  await write(c, { id, deleted: true, updatedAt: Date.now() });
}
export const onChange = f => { listeners.add(f); return () => listeners.delete(f); };

// Collections locales qui ne se synchronisent jamais
export const LOCAL_ONLY = new Set(['device']);

export function snapshot(since = 0) {
  const out = {};
  for (const [c, m] of cache) {
    if (LOCAL_ONLY.has(c)) continue;
    const rows = [...m.values()].filter(o => (o.updatedAt || 0) > since);
    if (rows.length) out[c] = rows;
  }
  return out;
}
// Fusion : le plus récent gagne, enregistrement par enregistrement
export async function merge(snap, force = false) {
  let n = 0;
  for (const c of Object.keys(snap || {})) {
    if (LOCAL_ONLY.has(c) || !/^[a-z]{2,20}$/.test(c)) continue;
    for (const o of snap[c]) {
      if (!o || typeof o.id !== 'string') continue;
      const cur = col(c).get(o.id);
      if (!cur || (force && c === 'me') || (o.updatedAt || 0) > (cur.updatedAt || 0)) { await write(c, o, false); n++; }
    }
  }
  if (n) for (const f of listeners) f('*', null);
  return n;
}

export async function wipe() {
  lock();
  if (idb) idb.close();
  idb = null;
  await req(indexedDB.deleteDatabase(DB_NAME));
  try { localStorage.clear(); sessionStorage.clear(); } catch {}
  if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
}

// Sauvegarde chiffrée exportable (fichier .nyxa)
export async function exportBackup(password) {
  const salt = rand(16);
  const { deriveKey: dk } = await import('./crypto.js');
  const key = await dk(password, salt);
  const box = await seal(key, snapshot(0), 'backup');
  return JSON.stringify({ nyxa: 1, salt: b64(salt), iter: KDF_ITER, box });
}
export async function importBackup(text, password) {
  const j = JSON.parse(text);
  const key = await deriveKey(password, unb64(j.salt), j.iter);
  const snap = await open(key, j.box, 'backup');
  return merge(snap);
}
