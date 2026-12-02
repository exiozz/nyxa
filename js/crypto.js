// Nyxa — primitives crypto (WebCrypto uniquement, rien ne sort du navigateur)
const te = new TextEncoder();
const td = new TextDecoder();
const subtle = crypto.subtle;

export const enc = s => te.encode(s);
export const dec = b => td.decode(b);

export function b64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const b64url = buf => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = s => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

export const rand = n => crypto.getRandomValues(new Uint8Array(n));
export function randInt(max) {
  // entier uniforme dans [0, max) sans biais de modulo
  if (max <= 0) return 0;
  const lim = Math.floor(0x100000000 / max) * max;
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % max;
}
export const pick = arr => arr[randInt(arr.length)];
export const uid = () => b64url(rand(12));

export async function sha256(data) {
  return new Uint8Array(await subtle.digest('SHA-256', typeof data === 'string' ? enc(data) : data));
}
export async function sha1Hex(data) {
  const h = new Uint8Array(await subtle.digest('SHA-1', typeof data === 'string' ? enc(data) : data));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}
export const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');

// ---- Clé maître dérivée du mot de passe ----
export const KDF_ITER = 600000;
export async function deriveKey(password, salt, iter = KDF_ITER) {
  const base = await subtle.importKey('raw', enc(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// Clé AES depuis un secret brut (invitation, appairage) via HKDF
export async function hkdfKey(secretBytes, info) {
  const base = await subtle.importKey('raw', secretBytes, 'HKDF', false, ['deriveKey', 'deriveBits']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc('nyxa/v1'), info: enc(info) }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function hkdfBits(secretBytes, info, bytes = 16) {
  const base = await subtle.importKey('raw', secretBytes, 'HKDF', false, ['deriveBits']);
  const bits = await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: enc('nyxa/v1'), info: enc(info) }, base, bytes * 8);
  return new Uint8Array(bits);
}

export async function seal(key, obj, aad = '') {
  const iv = rand(12);
  const data = obj instanceof Uint8Array ? obj : enc(JSON.stringify(obj));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc(aad) }, key, data);
  return { iv: b64(iv), ct: b64(ct) };
}
export async function open(key, box, aad = '', raw = false) {
  const pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc(aad) }, key, unb64(box.ct));
  return raw ? new Uint8Array(pt) : JSON.parse(dec(pt));
}

// ---- Identité : signature (ECDSA P-256) + échange de clés (ECDH P-256) ----
export async function newIdentity() {
  const sig = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const dh = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return {
    sigPriv: await subtle.exportKey('jwk', sig.privateKey),
    sigPub: b64url(await subtle.exportKey('raw', sig.publicKey)),
    dhPriv: await subtle.exportKey('jwk', dh.privateKey),
    dhPub: b64url(await subtle.exportKey('raw', dh.publicKey)),
  };
}
const keyCache = new Map();
async function cached(k, f) { if (!keyCache.has(k)) keyCache.set(k, await f()); return keyCache.get(k); }

export async function fingerprint(sigPub) {
  const h = await sha256(unb64url(sigPub));
  return b64url(h).replace(/[-_]/g, '').slice(0, 16).toLowerCase();
}
export async function sign(identity, obj) {
  const k = await cached('sp:' + identity.sigPub, () => subtle.importKey('jwk', identity.sigPriv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']));
  return b64url(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc(canon(obj))));
}
export async function verify(sigPub, obj, signature) {
  try {
    const k = await cached('vp:' + sigPub, () => subtle.importKey('raw', unb64url(sigPub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']));
    return await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64url(signature), enc(canon(obj)));
  } catch { return false; }
}
// Secret partagé pour les MP (ECDH) → clé AES
export async function dmKey(identity, theirDhPub) {
  return cached('dm:' + identity.dhPub + theirDhPub, async () => {
    const priv = await subtle.importKey('jwk', identity.dhPriv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const pub = await subtle.importKey('raw', unb64url(theirDhPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const bits = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
    return hkdfKey(bits, 'dm');
  });
}

// Secret brut partagé (pour dériver le salon P2P des MP)
export async function dmSecret(identity, theirDhPub) {
  const priv = await subtle.importKey('jwk', identity.dhPriv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const pub = await subtle.importKey('raw', unb64url(theirDhPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
}

// Sérialisation canonique (clés triées) pour signer
export function canon(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}
