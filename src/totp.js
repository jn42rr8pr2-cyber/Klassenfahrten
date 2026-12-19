'use strict';
// Zeitbasierte Einmalcodes (TOTP, RFC 6238) für Google Authenticator & Co.: HMAC-SHA1, 30 s, 6 Ziffern.
const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) {
  let bits = 0, wert = 0, out = '';
  for (const b of buf) {
    wert = (wert << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(wert >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(wert << (5 - bits)) & 31];
  return out;
}
function base32Decode(s) {
  const t = String(s).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, wert = 0; const out = [];
  for (const c of t) {
    const i = B32.indexOf(c); if (i < 0) throw new Error('Ungültiger Schlüssel.');
    wert = (wert << 5) | i; bits += 5;
    if (bits >= 8) { out.push((wert >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

const neuesGeheimnis = () => base32(crypto.randomBytes(20));

function code(geheimnis, schritt) {
  const z = Buffer.alloc(8); z.writeBigUInt64BE(BigInt(schritt));
  const h = crypto.createHmac('sha1', base32Decode(geheimnis)).update(z).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
const schrittJetzt = (ms = Date.now()) => Math.floor(ms / 30000);

// Prüft mit ±1 Zeitschritt Toleranz (Uhrabweichung). Gibt den Schritt zurück oder -1.
// zuletzt: zuletzt akzeptierter Schritt – derselbe Code wird nicht zweimal angenommen.
function pruefe(geheimnis, eingabe, zuletzt = -1, ms = Date.now()) {
  const e = String(eingabe || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(e)) return -1;
  const s = schrittJetzt(ms);
  for (const d of [0, -1, 1]) {
    const k = code(geheimnis, s + d);
    if (s + d > zuletzt && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(e))) return s + d;
  }
  return -1;
}

const otpauth = (geheimnis, konto, aussteller = 'Klassenfahrten') =>
  `otpauth://totp/${encodeURIComponent(aussteller)}:${encodeURIComponent(konto)}?secret=${geheimnis}&issuer=${encodeURIComponent(aussteller)}&algorithm=SHA1&digits=6&period=30`;

// Notfallcodes: 10 Stück à 10 Zeichen, gespeichert nur als SHA-256
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function notfallcodes(n = 10) {
  return Array.from({ length: n }, () => {
    const r = crypto.randomBytes(10); let c = '';
    for (const b of r) c += ALPH[b % 32];
    return c.slice(0, 5) + '-' + c.slice(5);
  });
}
const notfallHash = (c) => crypto.createHash('sha256').update(String(c).toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');

module.exports = { base32, base32Decode, neuesGeheimnis, code, pruefe, schrittJetzt, otpauth, notfallcodes, notfallHash };
