// web/receive/crypto.js — browser receive (docs/AIRBOARD_WEB_RECEIVE_DESIGN.md).
//
// The page speaks the app's relay protocol (lib/services/remote_relay_crypto.dart):
// Ed25519 to show the relay who it is, X25519 + HKDF-SHA256 for the pair's
// secret, ChaCha20-Poly1305 (RFC 8439) for every box and file chunk. WebCrypto
// has all of these but ChaCha20-Poly1305, which is written out here so the page
// loads nothing from another site.

const te = new TextEncoder();

// ---- bytes ------------------------------------------------------------------

export function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function unb64(text) {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function b64url(bytes) {
  return b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function unb64url(text) {
  const t = text.replace(/-/g, "+").replace(/_/g, "/");
  return unb64(t + "===".slice((t.length + 3) % 4));
}

export function hex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// ---- ChaCha20 (RFC 8439 2.3) -----------------------------------------------

function rotl(v, n) {
  return (v << n) | (v >>> (32 - n));
}

function quarter(x, a, b, c, d) {
  x[a] = (x[a] + x[b]) | 0; x[d] = rotl(x[d] ^ x[a], 16);
  x[c] = (x[c] + x[d]) | 0; x[b] = rotl(x[b] ^ x[c], 12);
  x[a] = (x[a] + x[b]) | 0; x[d] = rotl(x[d] ^ x[a], 8);
  x[c] = (x[c] + x[d]) | 0; x[b] = rotl(x[b] ^ x[c], 7);
}

function words(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Uint32Array(bytes.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = v.getUint32(i * 4, true);
  return out;
}

function chachaBlock(keyWords, counter, nonceWords, out) {
  const s = new Uint32Array(16);
  s[0] = 0x61707865; s[1] = 0x3320646e; s[2] = 0x79622d32; s[3] = 0x6b206574;
  s.set(keyWords, 4);
  s[12] = counter;
  s.set(nonceWords, 13);
  const x = Int32Array.from(s);
  for (let i = 0; i < 10; i++) {
    quarter(x, 0, 4, 8, 12); quarter(x, 1, 5, 9, 13); quarter(x, 2, 6, 10, 14); quarter(x, 3, 7, 11, 15);
    quarter(x, 0, 5, 10, 15); quarter(x, 1, 6, 11, 12); quarter(x, 2, 7, 8, 13); quarter(x, 3, 4, 9, 14);
  }
  const v = new DataView(out.buffer, out.byteOffset, 64);
  for (let i = 0; i < 16; i++) v.setUint32(i * 4, (x[i] + s[i]) >>> 0, true);
}

/** ChaCha20 of [data] from block [counter] (RFC 8439 2.4). */
export function chacha20(key, nonce, counter, data) {
  const k = words(key);
  const n = words(nonce);
  const out = new Uint8Array(data.length);
  const block = new Uint8Array(64);
  for (let at = 0, c = counter; at < data.length; at += 64, c++) {
    chachaBlock(k, c >>> 0, n, block);
    const end = Math.min(64, data.length - at);
    for (let i = 0; i < end; i++) out[at + i] = data[at + i] ^ block[i];
  }
  return out;
}

// ---- Poly1305 (RFC 8439 2.5) -----------------------------------------------

const P = (1n << 130n) - 5n;
const M130 = (1n << 130n) - 1n;

function leBig(bytes) {
  let n = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(bytes[i]);
  return n;
}

/** The 16-byte tag of [msg] under the one-time [key] (32 bytes). */
export function poly1305(key, msg) {
  const r = leBig(key.subarray(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn;
  const s = leBig(key.subarray(16, 32));
  let h = 0n;
  for (let at = 0; at < msg.length; at += 16) {
    const chunk = msg.subarray(at, Math.min(at + 16, msg.length));
    h += leBig(chunk) | (1n << BigInt(chunk.length * 8));
    h *= r;
    h = (h & M130) + (h >> 130n) * 5n;
    h = (h & M130) + (h >> 130n) * 5n;
  }
  if (h >= P) h -= P;
  h = (h + s) & ((1n << 128n) - 1n);
  const tag = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    tag[i] = Number(h & 0xffn);
    h >>= 8n;
  }
  return tag;
}

function pad16(n) {
  return new Uint8Array((16 - (n % 16)) % 16);
}

function le64(n) {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setUint32(0, n >>> 0, true);
  new DataView(out.buffer).setUint32(4, Math.floor(n / 2 ** 32), true);
  return out;
}

function macData(aad, ct) {
  return concat(aad, pad16(aad.length), ct, pad16(ct.length), le64(aad.length), le64(ct.length));
}

/** ChaCha20-Poly1305 (RFC 8439 2.8): ciphertext followed by the 16-byte tag. */
export function aeadSeal(key, nonce, plain, aad) {
  const otk = chacha20(key, nonce, 0, new Uint8Array(32));
  const ct = chacha20(key, nonce, 1, plain);
  return concat(ct, poly1305(otk, macData(aad, ct)));
}

/** The plain text, or null when the tag does not match. */
export function aeadOpen(key, nonce, sealed, aad) {
  if (sealed.length < 16) return null;
  const ct = sealed.subarray(0, sealed.length - 16);
  const tag = sealed.subarray(sealed.length - 16);
  const otk = chacha20(key, nonce, 0, new Uint8Array(32));
  const want = poly1305(otk, macData(aad, ct));
  let diff = 0;
  for (let i = 0; i < 16; i++) diff |= want[i] ^ tag[i];
  return diff === 0 ? chacha20(key, nonce, 1, ct) : null;
}

// ---- keys -------------------------------------------------------------------

/** This browser's keys: Ed25519 (the relay) and X25519 (the pair's secret). */
export async function newIdentity() {
  const signing = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const agreement = await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]);
  return identityOf(signing, agreement);
}

async function identityOf(signing, agreement) {
  const signPub = new Uint8Array(await crypto.subtle.exportKey("raw", signing.publicKey));
  const agreePub = new Uint8Array(await crypto.subtle.exportKey("raw", agreement.publicKey));
  return { signing, agreement, signPub, agreePub };
}

/** For keeping in this browser ("この PC を覚える"). */
export async function exportIdentity(id) {
  return {
    v: 1,
    sign: b64(new Uint8Array(await crypto.subtle.exportKey("pkcs8", id.signing.privateKey))),
    signPub: b64(id.signPub),
    agree: b64(new Uint8Array(await crypto.subtle.exportKey("pkcs8", id.agreement.privateKey))),
    agreePub: b64(id.agreePub),
  };
}

export async function importIdentity(saved) {
  const signPriv = await crypto.subtle.importKey("pkcs8", unb64(saved.sign), { name: "Ed25519" }, true, ["sign"]);
  const signPub = await crypto.subtle.importKey("raw", unb64(saved.signPub), { name: "Ed25519" }, true, ["verify"]);
  const agreePriv = await crypto.subtle.importKey("pkcs8", unb64(saved.agree), { name: "X25519" }, true, ["deriveBits"]);
  const agreePub = await crypto.subtle.importKey("raw", unb64(saved.agreePub), { name: "X25519" }, true, []);
  return identityOf({ privateKey: signPriv, publicKey: signPub }, { privateKey: agreePriv, publicKey: agreePub });
}

export async function sign(id, message) {
  return new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, id.signing.privateKey, message));
}

function compare(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/** SHA-256 of the two public signing keys, the smaller first (as the app and the relay). */
export async function pairIdOf(a, b) {
  const [first, second] = compare(a, b) <= 0 ? [a, b] : [b, a];
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", concat(first, second))));
}

export function relayAuthMessage(pairId, nonce) {
  return te.encode(`airboard-relay-v1|${pairId}|${nonce}`);
}

export function freePassMessage(key, peer, ts) {
  return te.encode(`airboard-free-pass-v1|${key}|${peer}|${ts}`);
}

// ---- the pair's secret --------------------------------------------------------

/** The pair's 32-byte key: X25519, then HKDF-SHA256 (salt "airboard-relay-v1", info the pair id). */
export async function pairSecret(id, peerSignPub, peerAgreePub) {
  const pairId = await pairIdOf(id.signPub, peerSignPub);
  const peerKey = await crypto.subtle.importKey("raw", peerAgreePub, { name: "X25519" }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: "X25519", public: peerKey }, id.agreement.privateKey, 256);
  const hkdfKey = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveBits"]);
  const key = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: te.encode("airboard-relay-v1"), info: te.encode(pairId) }, hkdfKey, 256),
  );
  return { pairId, key };
}

/** A box for the relay: {"v":1,"n":…,"c":…}, the pair id as AAD (as the app). */
export function seal(secret, plain) {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const c = aeadSeal(secret.key, nonce, plain, te.encode(secret.pairId));
  return JSON.stringify({ v: 1, n: b64(nonce), c: b64(c) });
}

export function open(secret, sealed) {
  try {
    const box = JSON.parse(sealed);
    if (box.v !== 1) return null;
    return aeadOpen(secret.key, unb64(box.n), unb64(box.c), te.encode(secret.pairId));
  } catch {
    return null;
  }
}

export const FILE_MAGIC = "ABF1";
export const FILE_CHUNK = 1024 * 1024;

/** A file as the app seals it: "ABF1", then [4-byte length][12-byte nonce][ciphertext + tag] per 1 MB. */
export function sealFile(secret, plain) {
  const parts = [te.encode(FILE_MAGIC)];
  for (let at = 0, index = 0; at < plain.length; at += FILE_CHUNK, index++) {
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const body = aeadSeal(secret.key, nonce, plain.subarray(at, at + FILE_CHUNK), te.encode(`${secret.pairId}|file|${index}`));
    const head = new Uint8Array(4);
    new DataView(head.buffer).setUint32(0, body.length + 12);
    parts.push(head, nonce, body);
  }
  return concat(...parts);
}

/** The plain file, or null when it is not this pair's or was changed on the way. */
export function openFile(secret, sealed) {
  if (new TextDecoder().decode(sealed.subarray(0, 4)) !== FILE_MAGIC) return null;
  const parts = [];
  let at = 4;
  for (let index = 0; at < sealed.length; index++) {
    if (at + 4 > sealed.length) return null;
    const length = new DataView(sealed.buffer, sealed.byteOffset + at, 4).getUint32(0);
    if (length < 28 || length > FILE_CHUNK + 28 || at + 4 + length > sealed.length) return null;
    const nonce = sealed.subarray(at + 4, at + 16);
    const body = sealed.subarray(at + 16, at + 4 + length);
    const chunk = aeadOpen(secret.key, nonce, body, te.encode(`${secret.pairId}|file|${index}`));
    if (!chunk) return null;
    parts.push(chunk);
    at += 4 + length;
  }
  return concat(...parts);
}

export async function sha256Hex(bytes) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}

// ---- the QR code hand-over ----------------------------------------------------

/** The hand-over room for a QR secret: what the page and the phone both connect to. */
export async function handoverRoom(secret) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", concat(te.encode("airboard-web-room-v1|"), secret)))).slice(0, 32);
}

/** HMAC-SHA256 with the QR secret over [text] (base64). */
export async function handoverMac(secret, text) {
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(text))));
}

/** What the phone MACs: its keys and name, so the relay cannot swap them. */
export function phoneHandoverText(sign, agree, name, deviceId) {
  return `airboard-web-v1|phone|${sign}|${agree}|${name}|${deviceId}`;
}

export function pageHandoverText(sign, name) {
  return `airboard-web-v1|page|${sign}|${name}`;
}

/** The QR code's link: the site's page with everything after "#" (never sent to a server). */
export function qrLink(base, secret, id) {
  return `${base}#1.${b64url(secret)}.${b64url(id.signPub)}.${b64url(id.agreePub)}`;
}

export function parseQrLink(link) {
  const at = link.indexOf("#");
  if (at < 0) return null;
  const [v, s, sp, ap] = link.slice(at + 1).split(".");
  if (v !== "1" || !s || !sp || !ap) return null;
  try {
    const secret = unb64url(s);
    const signPub = unb64url(sp);
    const agreePub = unb64url(ap);
    if (secret.length !== 16 || signPub.length !== 32 || agreePub.length !== 32) return null;
    return { secret, signPub, agreePub };
  } catch {
    return null;
  }
}
