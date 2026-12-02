// Nyxa — couche réseau pair-à-pair (WebRTC via Trystero, signalisation chiffrée par relais Nostr)
// Chaque salon a : un identifiant dérivé du secret, un mot de passe de signalisation dérivé du secret,
// et une clé AES dérivée du secret pour chiffrer chaque message de bout en bout (en plus du DTLS de WebRTC).
import { joinRoom } from '../vendor/trystero.js';
import { hkdfBits, hkdfKey, b64url, seal, open } from './crypto.js';

const APP_ID = 'nyxa.vercel.app/v1';
const rooms = new Map();

export function rtcConfig() {
  // Mode "relais uniquement" : nécessite un serveur TURN perso (réglages). Sinon STUN publics.
  try {
    const t = JSON.parse(localStorage.getItem('nyxa.turn') || 'null');
    if (t && t.urls) return { iceServers: [t], iceTransportPolicy: t.relayOnly ? 'relay' : 'all' };
  } catch {}
  return undefined;
}

export async function room(secretBytes, purpose) {
  const roomId = b64url(await hkdfBits(secretBytes, purpose + ':room', 18));
  if (rooms.has(roomId)) { const r = rooms.get(roomId); r.refs++; return r.api; }
  const password = b64url(await hkdfBits(secretBytes, purpose + ':pw', 24));
  const key = await hkdfKey(secretBytes, purpose + ':msg');
  const cfg = { appId: APP_ID, password, identity: 'none' };
  const rc = rtcConfig();
  if (rc) cfg.rtcConfig = rc;
  const r = joinRoom(cfg, roomId);
  const action = r.makeAction('x');
  const handlers = new Set();
  const joinH = new Set(), leaveH = new Set();
  action.onMessage(async (data, ctx) => {
    let msg;
    try { msg = await open(key, data, roomId); } catch { return; } // pas chiffré avec la bonne clé : ignoré
    for (const h of handlers) h(msg, ctx.peerId);
  });
  r.onPeerJoin(({ peerId }) => joinH.forEach(h => h(peerId)));
  r.onPeerLeave(({ peerId }) => leaveH.forEach(h => h(peerId)));
  r.onError?.(e => console.warn('[nyxa p2p]', e.code, e.message));
  const api = {
    id: roomId,
    send: async (msg, target) => action.send(await seal(key, msg, roomId), target ? { target } : undefined),
    onMessage: h => { handlers.add(h); return () => handlers.delete(h); },
    onJoin: h => { joinH.add(h); return () => joinH.delete(h); },
    onLeave: h => { leaveH.add(h); return () => leaveH.delete(h); },
    peers: () => Object.keys(r.getPeers()),
    leave: () => {
      const e = rooms.get(roomId);
      if (e && --e.refs <= 0) { rooms.delete(roomId); r.leave(); }
    },
  };
  rooms.set(roomId, { api, refs: 1 });
  return api;
}
export function leaveAll() { for (const { api } of rooms.values()) { try { api.leave(); } catch {} } rooms.clear(); }
