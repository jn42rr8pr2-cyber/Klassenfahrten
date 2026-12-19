'use strict';
// Exporte mit dem eigenen Export-Passwort schützen – ohne zusätzliche Bibliotheken.
//  • PDF:  Standard-Sicherheit AES-256 (PDF 2.0 / ISO 32000-2, V5 R6). Öffnet in Acrobat, Vorschau, Edge, Chrome.
//  • Excel: ECMA-376 „Agile Encryption“ (AES-256, SHA-512, 100 000 Runden) – wie Excel selbst mit
//          „Mit Kennwort verschlüsseln“. Container (CFB) über das ohnehin vorhandene SheetJS.
const crypto = require('crypto');

const sha = (alg, ...teile) => crypto.createHash(alg).update(Buffer.concat(teile.map((t) => Buffer.from(t)))).digest();
function aes(algo, key, iv, daten, padding) {
  const c = crypto.createCipheriv(algo, key, iv);
  c.setAutoPadding(!!padding);
  return Buffer.concat([c.update(daten), c.final()]);
}
const pruefePasswort = (pw) => { if (typeof pw !== 'string' || !pw) throw new Error('Kein Passwort für die Verschlüsselung vorhanden.'); };

// ---------------------------------------------------------------- PDF (AES-256, R6)

// Algorithmus 2.B aus ISO 32000-2
function hashR6(pw, salt, udata) {
  let K = sha('sha256', pw, salt, udata);
  let E = Buffer.alloc(0);
  for (let i = 0; i < 64 || i < E[E.length - 1] + 32; i++) {
    const K1 = Buffer.concat(Array(64).fill(Buffer.concat([pw, K, udata])));
    E = aes('aes-128-cbc', K.subarray(0, 16), K.subarray(16, 32), K1, false);
    let n = 0; for (let j = 0; j < 16; j++) n += E[j];
    K = sha(['sha256', 'sha384', 'sha512'][n % 3], E);
  }
  return K.subarray(0, 32);
}

function pdfSchluessel(passwort) {
  const pw = Buffer.from(String(passwort).normalize('NFKC'), 'utf8').subarray(0, 127);
  const fileKey = crypto.randomBytes(32);
  const leer = Buffer.alloc(0), iv0 = Buffer.alloc(16);
  const [uVal, uKey, oVal, oKey] = [0, 1, 2, 3].map(() => crypto.randomBytes(8));
  const U = Buffer.concat([hashR6(pw, uVal, leer), uVal, uKey]);
  const UE = aes('aes-256-cbc', hashR6(pw, uKey, leer), iv0, fileKey, false);
  const O = Buffer.concat([hashR6(pw, oVal, U), oVal, oKey]);
  const OE = aes('aes-256-cbc', hashR6(pw, oKey, U), iv0, fileKey, false);
  const P = -4; // alle Rechte (Drucken, Kopieren …) – Schutz nur gegen Öffnen ohne Passwort
  const perms = Buffer.alloc(16);
  perms.writeInt32LE(P, 0); perms.writeUInt32LE(0xffffffff, 4); perms.write('Tadb', 8, 'latin1');
  crypto.randomBytes(4).copy(perms, 12);
  const Perms = aes('aes-256-ecb', fileKey, null, perms, false);
  return { fileKey, U, UE, O, OE, Perms, P };
}

async function pdf(bytes, passwort) {
  pruefePasswort(passwort);
  const L = require('pdf-lib');
  const { PDFDocument, PDFName, PDFHexString, PDFString, PDFDict, PDFArray, PDFRawStream, PDFBool, PDFNumber, PDFNull, PDFRef, PDFHeader } = L;
  // neu laden: dann liegen alle Streams fertig kodiert vor (PDFRawStream)
  // throwOnInvalidObject: kaputte Objekte würden sonst roh (unverschlüsselt) übernommen
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
  const ctx = doc.context;
  if (ctx.trailerInfo.Encrypt) throw new Error('PDF ist bereits verschlüsselt.');
  const k = pdfSchluessel(passwort);
  const enc = (b) => { const iv = crypto.randomBytes(16); return Buffer.concat([iv, aes('aes-256-cbc', k.fileKey, iv, Buffer.from(b), true)]); };
  const hex = (b) => PDFHexString.of(Buffer.from(b).toString('hex'));

  const walk = (o) => {
    if (o instanceof PDFString || o instanceof PDFHexString) return hex(enc(o.asBytes()));
    if (o instanceof PDFArray) { for (let i = 0; i < o.size(); i++) o.set(i, walk(o.get(i))); return o; }
    if (o instanceof PDFDict) { for (const [key, v] of o.entries()) o.set(key, walk(v)); return o; }
    if (o instanceof PDFName || o instanceof PDFNumber || o instanceof PDFBool || o === PDFNull || o instanceof PDFRef) return o;
    throw new Error('Das PDF enthält ein Objekt, das nicht verschlüsselt werden kann.');
  };
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (obj instanceof PDFRawStream) {
      walk(obj.dict);
      ctx.assign(ref, PDFRawStream.of(obj.dict, enc(obj.contents)));
    } else ctx.assign(ref, walk(obj));
  }

  const cf = ctx.obj({});
  cf.set(PDFName.of('StdCF'), ctx.obj({ AuthEvent: 'DocOpen', CFM: 'AESV3', Length: 32 }));
  const encDict = ctx.obj({ Filter: 'Standard', V: 5, R: 6, Length: 256, StmF: 'StdCF', StrF: 'StdCF', P: k.P });
  encDict.set(PDFName.of('CF'), cf);
  for (const n of ['O', 'U', 'OE', 'UE', 'Perms']) encDict.set(PDFName.of(n), hex(k[n]));
  encDict.set(PDFName.of('EncryptMetadata'), PDFBool.True);
  ctx.trailerInfo.Encrypt = ctx.register(encDict);
  // AES-256 (R6) gehört zu PDF 1.7 ExtensionLevel 8 bzw. PDF 2.0
  ctx.header = PDFHeader.forVersion(1, 7);
  doc.catalog.set(PDFName.of('Extensions'), ctx.obj({ ADBE: { BaseVersion: PDFName.of('1.7'), ExtensionLevel: 8 } }));
  if (!ctx.trailerInfo.ID) { const id = hex(crypto.randomBytes(16)); ctx.trailerInfo.ID = ctx.obj([id, id]); }
  return Buffer.from(await doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false }));
}

// ---------------------------------------------------------------- Excel (ECMA-376 Agile)

const BK = {
  verifierInput: Buffer.from('fea7d2763b4b9e79', 'hex'),
  verifierHash: Buffer.from('d7aa0f6d3061344e', 'hex'),
  key: Buffer.from('146e0be7abacd0d6', 'hex'),
  hmacKey: Buffer.from('5fb2ad010cb9e1f6', 'hex'),
  hmacValue: Buffer.from('a0677f02b22c8433', 'hex')
};
const SPIN = 100000;
const auf16 = (b) => (b.length % 16 ? Buffer.concat([b, Buffer.alloc(16 - (b.length % 16))]) : b);
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };

function passwortHash(passwort, salt) {
  let h = sha('sha512', salt, Buffer.from(String(passwort), 'utf16le'));
  const it = Buffer.alloc(4);
  for (let i = 0; i < SPIN; i++) { it.writeUInt32LE(i); h = crypto.createHash('sha512').update(it).update(h).digest(); }
  return h;
}
const blockSchluessel = (h, block) => sha('sha512', h, block).subarray(0, 32);
const ivAus = (salt, block) => sha('sha512', salt, block).subarray(0, 16);

// Länge-präfixierte UTF-16-Zeichenkette mit 4-Byte-Ausrichtung (MS-OFFCRYPTO 2.1.2)
function uniStr(s) {
  const b = Buffer.from(s, 'utf16le');
  return Buffer.concat([u32(b.length), b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
}
function dataSpaces() {
  const version = Buffer.concat([uniStr('Microsoft.Container.DataSpaces'), u32(1), u32(1), u32(1)]);
  const eintrag = Buffer.concat([u32(1), u32(0), uniStr('EncryptedPackage'), uniStr('StrongEncryptionDataSpace')]);
  const map = Buffer.concat([u32(8), u32(1), u32(eintrag.length + 4), eintrag]);
  const space = Buffer.concat([u32(8), u32(1), uniStr('StrongEncryptionTransform')]);
  const id = uniStr('{FF9A3F03-56EF-4613-BDD5-5A41C1D07246}');
  const primary = Buffer.concat([u32(8 + id.length), u32(1), id, uniStr('Microsoft.Container.EncryptionTransform'),
    u32(1), u32(1), u32(1), u32(0), u32(0), u32(0), u32(4)]);
  return { version, map, space, primary };
}

function excel(xlsx, passwort) {
  pruefePasswort(passwort);
  const daten = Buffer.from(xlsx);
  const secretKey = crypto.randomBytes(32);
  const keySalt = crypto.randomBytes(16);
  const pwSalt = crypto.randomBytes(16);

  // Paket in 4096-Byte-Segmenten verschlüsseln
  const teile = [Buffer.alloc(8)];
  teile[0].writeBigUInt64LE(BigInt(daten.length));
  for (let i = 0, seg = 0; i < daten.length; i += 4096, seg++) {
    teile.push(aes('aes-256-cbc', secretKey, ivAus(keySalt, u32(seg)), auf16(daten.subarray(i, i + 4096)), false));
  }
  const paket = Buffer.concat(teile);

  // Integrität (HMAC über das verschlüsselte Paket)
  const hmacKey = crypto.randomBytes(64);
  const hmacValue = crypto.createHmac('sha512', hmacKey).update(paket).digest();
  const encHmacKey = aes('aes-256-cbc', secretKey, ivAus(keySalt, BK.hmacKey), hmacKey, false);
  const encHmacValue = aes('aes-256-cbc', secretKey, ivAus(keySalt, BK.hmacValue), hmacValue, false);

  // Passwort-Schlüsselbund
  const h = passwortHash(passwort, pwSalt);
  const verifier = crypto.randomBytes(16);
  const encVerInput = aes('aes-256-cbc', blockSchluessel(h, BK.verifierInput), pwSalt, verifier, false);
  const encVerHash = aes('aes-256-cbc', blockSchluessel(h, BK.verifierHash), pwSalt, sha('sha512', verifier), false);
  const encKey = aes('aes-256-cbc', blockSchluessel(h, BK.key), pwSalt, secretKey, false);

  const b64 = (b) => b.toString('base64');
  const algo = 'blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512"';
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n'
    + '<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password" xmlns:c="http://schemas.microsoft.com/office/2006/keyEncryptor/certificate">'
    + `<keyData saltSize="16" ${algo} saltValue="${b64(keySalt)}"/>`
    + `<dataIntegrity encryptedHmacKey="${b64(encHmacKey)}" encryptedHmacValue="${b64(encHmacValue)}"/>`
    + '<keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password">'
    + `<p:encryptedKey spinCount="${SPIN}" saltSize="16" ${algo} saltValue="${b64(pwSalt)}" encryptedVerifierHashInput="${b64(encVerInput)}" encryptedVerifierHashValue="${b64(encVerHash)}" encryptedKeyValue="${b64(encKey)}"/>`
    + '</keyEncryptor></keyEncryptors></encryption>';
  const info = Buffer.concat([Buffer.from([4, 0, 4, 0]), u32(0x40), Buffer.from(xml, 'utf8')]);

  const CFB = require('xlsx').CFB;
  const cfb = CFB.utils.cfb_new();
  const ds = dataSpaces();
  CFB.utils.cfb_add(cfb, '/\u0006DataSpaces/Version', ds.version);
  CFB.utils.cfb_add(cfb, '/\u0006DataSpaces/DataSpaceMap', ds.map);
  CFB.utils.cfb_add(cfb, '/\u0006DataSpaces/DataSpaceInfo/StrongEncryptionDataSpace', ds.space);
  CFB.utils.cfb_add(cfb, '/\u0006DataSpaces/TransformInfo/StrongEncryptionTransform/\u0006Primary', ds.primary);
  CFB.utils.cfb_add(cfb, '/EncryptionInfo', info);
  CFB.utils.cfb_add(cfb, '/EncryptedPackage', paket);
  CFB.utils.cfb_del(cfb, '/\u0001Sh33tJ5');
  return Buffer.from(CFB.write(cfb, { type: 'buffer', fileType: 'cfb' }));
}

module.exports = { pdf, excel, _dataSpaces: dataSpaces };
