// Nyxa — synchro automatique entre tes appareils (PC ↔ téléphone) en pair-à-pair
import * as db from './store.js';
import { room } from './net.js';
import { rand, b64url, unb64url, uid } from './crypto.js';

let r = null, offs = [], timer = null, lastSent = 0;
const status = { on: false, peers: 0, last: 0 };
const subs = new Set();
const emit = () => subs.forEach(f => f({ ...status }));
export const onStatus = f => { subs.add(f); f({ ...status }); return () => subs.delete(f); };

export function syncSecret() { return db.get('me', 'sync')?.secret || null; }
export async function ensureSecret() {
  let s = db.get('me', 'sync');
  if (!s) s = await db.put('me', { id: 'sync', secret: b64url(rand(32)) });
  return s.secret;
}
export function linkUrl(secret) { return location.origin + location.pathname + '#link/' + secret; }
export function deviceId() {
  let d = db.get('device', 'self');
  return d ? d.devId : null;
}

export async function start(secret = syncSecret()) {
  if (!secret) return;
  stop();
  if (!db.get('device', 'self')) await db.put('device', { id: 'self', devId: uid(), name: guessDevice() });
  r = await room(unb64url(secret), 'sync');
  status.on = true; emit();
  offs.push(r.onJoin(async peer => {
    status.peers = r.peers().length; emit();
    await r.send({ t: 'snap', from: deviceId(), data: db.snapshot(0) }, peer);
  }));
  offs.push(r.onLeave(() => { status.peers = r.peers().length; emit(); }));
  offs.push(r.onMessage(async msg => {
    if (msg.t === 'snap' && msg.from !== deviceId()) {
      const n = await db.merge(msg.data);
      status.last = Date.now(); emit();
      if (n) document.dispatchEvent(new CustomEvent('nyxa:synced', { detail: n }));
    }
  }));
  offs.push(db.onChange((col) => {
    if (db.LOCAL_ONLY.has(col)) return;
    clearTimeout(timer);
    timer = setTimeout(push, 1200);
  }));
}
async function push() {
  if (!r || !r.peers().length) return;
  const since = lastSent; lastSent = Date.now();
  await r.send({ t: 'snap', from: deviceId(), data: db.snapshot(since - 5000) });
  status.last = Date.now(); emit();
}
export async function syncNow() { lastSent = 0; await push(); }
export function stop() { offs.forEach(f => f()); offs = []; if (r) r.leave(); r = null; status.on = false; status.peers = 0; emit(); }

// Nouvel appareil : attend le premier instantané envoyé par un appareil déjà lié
export async function receiveFirst(secret, onProgress) {
  const rr = await room(unb64url(secret), 'sync');
  return new Promise((res, rej) => {
    const to = setTimeout(() => { rr.leave(); rej(new Error('Aucun appareil trouvé. Laisse Nyxa ouvert et déverrouillé sur ton autre appareil.')); }, 90000);
    rr.onJoin(() => onProgress?.('Appareil trouvé, réception…'));
    rr.onMessage(async msg => {
      if (msg.t !== 'snap') return;
      clearTimeout(to);
      const n = await db.merge(msg.data, true);
      rr.leave();
      res(n);
    });
  });
}
export function guessDevice() {
  const ua = navigator.userAgent;
  return /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'PC Windows' : 'Appareil';
}
