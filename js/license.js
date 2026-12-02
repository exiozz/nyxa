// Nyxa — licences signées (ECDSA P-256). Le site ne contient que la clé PUBLIQUE :
// il peut vérifier une clé, jamais en fabriquer. Les clés se créent sur /admin.html avec la clé privée.
import { b64url, unb64url } from './crypto.js';

export const PUBLIC_KEY = 'BL1DYReOZDvMI9BfF_1C3O4DPnUJE8pZWC-WQZBHR5sJFE1DPkbvhXn_ZljfCQaF8gRNv9CMQfPgxB-NCyuQmK0';
export const BUY_URL = 'https://exiozz.github.io/portfolio/shop.html';
export const FREE_URL = 'https://exiozz.github.io/links/';
export const PLANS = { 0: 'Gratuit', 1: 'Pro', 2: 'À vie', 3: 'Bêta' };
const EPOCH = Date.UTC(2026, 0, 1), DAY = 86400000;

// Format : NYXA-<base64url( version | plan | émise (jours) | expire (jours, 0 = jamais) | id 6 octets | signature 64 octets )>
export function encodePayload({ plan = 0, days = 0, id }) {
  const issued = Math.floor((Date.now() - EPOCH) / DAY);
  const p = new Uint8Array(12); const v = new DataView(p.buffer);
  p[0] = 1; p[1] = plan; v.setUint16(2, issued); v.setUint16(4, days ? issued + days : 0); p.set(id || crypto.getRandomValues(new Uint8Array(6)), 6);
  return p;
}
export const formatKey = (payload, sig) => 'NYXA-' + b64url(new Uint8Array([...payload, ...new Uint8Array(sig)]));

export async function verifyKey(str) {
  const m = String(str || '').trim().replace(/\s+/g, '').match(/^NYXA-([A-Za-z0-9_-]{90,})$/i);
  if (!m) throw new Error('Format de clé invalide (elle commence par NYXA-)');
  const bytes = unb64url(m[1]);
  if (bytes.length !== 76 || bytes[0] !== 1) throw new Error('Clé invalide');
  const payload = bytes.slice(0, 12), sig = bytes.slice(12);
  const pub = await crypto.subtle.importKey('raw', unb64url(PUBLIC_KEY), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, sig, payload)) throw new Error('Clé non reconnue : signature invalide');
  const v = new DataView(payload.buffer, payload.byteOffset);
  const issued = EPOCH + v.getUint16(2) * DAY, expDays = v.getUint16(4);
  const exp = expDays ? EPOCH + expDays * DAY : 0;
  if (exp && Date.now() > exp) throw new Error('Clé expirée le ' + new Date(exp).toLocaleDateString('fr-FR'));
  return { plan: payload[1], planName: PLANS[payload[1]] || 'Inconnu', issued, exp, id: b64url(payload.slice(6, 12)) };
}

export function storedKey() { try { return localStorage.getItem('nyxa.lic') || ''; } catch { return ''; } }
export function storeKey(k) { try { localStorage.setItem('nyxa.lic', k.trim()); } catch {} }
export function clearKey() { try { localStorage.removeItem('nyxa.lic'); } catch {} }
export async function current() { const k = storedKey(); if (!k) return null; try { return { key: k, ...(await verifyKey(k)) }; } catch { return null; } }
