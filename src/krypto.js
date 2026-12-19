// Klassenfahrten – Verschlüsselung der Planungsdatei (nur Hauptprozess, Node).
//
// Format: "KFP1" | Salt (16) | IV (12) | Tag (16) | AES-256-GCM(gzip(JSON))
// Schlüssel: scrypt(Passwort, Salt, N=2^17, r=8, p=1). Die Datei ist damit auf jedem Gerät
// (Windows, Mac, iCloud-Ordner) mit dem Passwort lesbar, aber ohne Passwort nicht.
const crypto = require('crypto');
const zlib = require('zlib');

const MAGIC = Buffer.from('KFP1');
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

function schluessel(passwort, salt) {
  return crypto.scryptSync(String(passwort).normalize('NFC'), salt, 32, SCRYPT);
}

// Erzeugt einen Schlüssel mit neuem Salt (einmal pro Passwort/Sitzung, scrypt ist absichtlich langsam).
function neuerSchluessel(passwort) {
  const salt = crypto.randomBytes(16);
  return { salt, key: schluessel(passwort, salt) };
}

function verschluesseln(daten, sk) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', sk.key, iv);
  c.setAAD(MAGIC);
  const enc = Buffer.concat([c.update(zlib.gzipSync(Buffer.from(JSON.stringify(daten), 'utf8'))), c.final()]);
  return Buffer.concat([MAGIC, sk.salt, iv, c.getAuthTag(), enc]);
}

function istVerschluesselt(buf) {
  return Buffer.isBuffer(buf) && buf.length > 48 && buf.subarray(0, 4).equals(MAGIC);
}

// Gibt { daten, sk } zurück; sk kann zum Weiterspeichern verwendet werden.
function entschluesseln(buf, passwort) {
  if (!istVerschluesselt(buf)) throw new Error('Keine Klassenfahrten-Datei.');
  const salt = buf.subarray(4, 20), iv = buf.subarray(20, 32), tag = buf.subarray(32, 48);
  const key = schluessel(passwort, salt);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(MAGIC);
  d.setAuthTag(tag);
  let klar;
  try { klar = Buffer.concat([d.update(buf.subarray(48)), d.final()]); }
  catch (e) { const err = new Error('Falsches Passwort oder beschädigte Datei.'); err.code = 'PASSWORT'; throw err; }
  return { daten: JSON.parse(zlib.gunzipSync(klar, { maxOutputLength: 500e6 }).toString('utf8')), sk: { salt: Buffer.from(salt), key } };
}

// Mit bereits abgeleitetem Schlüssel entschlüsseln (gleiche Datei, anderes Gerät hat gespeichert).
// Gibt null zurück, wenn die Datei inzwischen ein anderes Salt hat (Passwort geändert).
function entschluesselnMitSchluessel(buf, sk) {
  if (!istVerschluesselt(buf) || !buf.subarray(4, 20).equals(sk.salt)) return null;
  const iv = buf.subarray(20, 32), tag = buf.subarray(32, 48);
  const d = crypto.createDecipheriv('aes-256-gcm', sk.key, iv);
  d.setAAD(MAGIC);
  d.setAuthTag(tag);
  let klar;
  try { klar = Buffer.concat([d.update(buf.subarray(48)), d.final()]); } catch (e) { return null; }
  return JSON.parse(zlib.gunzipSync(klar, { maxOutputLength: 500e6 }).toString('utf8'));
}

module.exports = { neuerSchluessel, verschluesseln, entschluesseln, entschluesselnMitSchluessel, istVerschluesselt };
