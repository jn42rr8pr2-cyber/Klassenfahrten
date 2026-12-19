// Füllt eine Excel-Vorlage (.xlsx) direkt im XML, damit Formatierung, Logo und Druckeinstellungen erhalten bleiben.
// Nur für den Hauptprozess (Node). Kein Netz, keine Makros: .xlsm wird abgelehnt.
'use strict';
const zlib = require('zlib');

// ---------- ZIP lesen/schreiben (nur Stored/Deflate, wie von Excel erzeugt) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function leseZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Die Vorlage ist keine gültige Excel-Datei (.xlsx).');
  const anzahl = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const eintraege = [];
  for (let i = 0; i < anzahl; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Excel-Datei beschädigt.');
    const methode = buf.readUInt16LE(p + 10), groesse = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), kl = buf.readUInt16LE(p + 32);
    const lokal = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8');
    const start = lokal + 30 + buf.readUInt16LE(lokal + 26) + buf.readUInt16LE(lokal + 28);
    const roh = buf.slice(start, start + buf.readUInt32LE(p + 20));
    if (methode !== 0 && methode !== 8) throw new Error('Nicht unterstützte Komprimierung in der Excel-Datei.');
    if (groesse > 50e6) throw new Error('Excel-Datei zu groß.');
    const daten = methode === 8 ? zlib.inflateRawSync(roh) : Buffer.from(roh);
    eintraege.push({ name, daten });
    p += 46 + nl + el + kl;
  }
  return eintraege;
}

function schreibeZip(eintraege) {
  const teile = [], zentral = [];
  let off = 0;
  for (const e of eintraege) {
    const name = Buffer.from(e.name, 'utf8');
    const comp = zlib.deflateRawSync(e.daten);
    const crc = crc32(e.daten);
    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0); kopf.writeUInt16LE(20, 4); kopf.writeUInt16LE(0x0800, 6); kopf.writeUInt16LE(8, 8);
    kopf.writeUInt16LE(0, 10); kopf.writeUInt16LE(0x21, 12); kopf.writeUInt32LE(crc, 14);
    kopf.writeUInt32LE(comp.length, 18); kopf.writeUInt32LE(e.daten.length, 22); kopf.writeUInt16LE(name.length, 26); kopf.writeUInt16LE(0, 28);
    const z = Buffer.alloc(46);
    z.writeUInt32LE(0x02014b50, 0); z.writeUInt16LE(20, 4); z.writeUInt16LE(20, 6); z.writeUInt16LE(0x0800, 8); z.writeUInt16LE(8, 10);
    z.writeUInt16LE(0, 12); z.writeUInt16LE(0x21, 14); z.writeUInt32LE(crc, 16); z.writeUInt32LE(comp.length, 20); z.writeUInt32LE(e.daten.length, 24);
    z.writeUInt16LE(name.length, 28); z.writeUInt32LE(off, 42);
    teile.push(kopf, name, comp); zentral.push(z, name);
    off += 30 + name.length + comp.length;
  }
  const zl = zentral.reduce((a, b) => a + b.length, 0);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0); ende.writeUInt16LE(eintraege.length, 8); ende.writeUInt16LE(eintraege.length, 10);
  ende.writeUInt32LE(zl, 12); ende.writeUInt32LE(off, 16);
  return Buffer.concat([...teile, ...zentral, ende]);
}

// ---------- Zellen ----------
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const xmlUnesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const spalteNr = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
const norm = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');

function geteilteTexte(xml) {
  if (!xml) return [];
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlUnesc([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
}
function zellText(zelle, texte) {
  const t = (zelle.match(/\st="([^"]+)"/) || [])[1];
  const v = (zelle.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
  if (t === 's') return texte[Number(v)] || '';
  if (t === 'inlineStr') return xmlUnesc([...zelle.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''));
  return v ? xmlUnesc(v) : '';
}
const ZELLE = /<c\s+r="([A-Z]+)(\d+)"([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g;

function neueZelle(ref, attrs, wert) {
  const s = (attrs.match(/\ss="\d+"/) || [''])[0];
  if (wert === '' || wert === null || wert === undefined) return `<c r="${ref}"${s}/>`;
  if (typeof wert === 'number' && Number.isFinite(wert)) return `<c r="${ref}"${s}><v>${wert}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(wert)}</t></is></c>`;
}

// Setzt Werte in einer Zeile ({ 'B': 'Muster', 'D': 65 }); fehlende Zellen werden eingefügt.
// stile: { 'B': ' s="19"' } für Zellen, die neu angelegt werden (z. B. zusätzliche Zeilen).
function setzeZeile(xml, zeile, werte, stile = {}, zeilenKopf = '') {
  const re = new RegExp(`<row\\s[^>]*\\br="${zeile}"[^>]*?(\\/>|>([\\s\\S]*?)<\\/row>)`);
  let m = xml.match(re);
  if (!m) {
    // Zeile fehlt: hinter der letzten kleineren Zeile einfügen
    const leer = `${zeilenKopf ? zeilenKopf.replace(/\br="\d+"/, `r="${zeile}"`) : `<row r="${zeile}"`}></row>`;
    const vorher = [...xml.matchAll(/<row\s[^>]*\br="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)].filter((r) => Number(r[1]) < zeile).pop();
    xml = vorher ? xml.replace(vorher[0], () => vorher[0] + leer) : xml.replace(/<sheetData>/, () => '<sheetData>' + leer).replace(/<sheetData\/>/, () => `<sheetData>${leer}</sheetData>`);
    m = xml.match(re);
  }
  const kopf = m[0].match(/^<row[^>]*?(?=\/?>)/)[0];
  const inhalt = m[2] || '';
  const zellen = [...inhalt.matchAll(ZELLE)].map((c) => ({ sp: c[1], attrs: c[3], xml: c[0] }));
  for (const [sp, wert] of Object.entries(werte)) {
    const ref = `${sp}${zeile}`;
    const alt = zellen.find((c) => c.sp === sp);
    if (alt) alt.xml = neueZelle(ref, alt.attrs, wert);
    else zellen.push({ sp, attrs: stile[sp] || '', xml: neueZelle(ref, stile[sp] || '', wert) });
  }
  zellen.sort((a, b) => spalteNr(a.sp) - spalteNr(b.sp));
  const neu = `${kopf.replace(/\sspans="[^"]*"/, '')}>${zellen.map((c) => c.xml).join('')}</row>`;
  return xml.replace(m[0], () => neu);
}

// Spaltenköpfe der Skiverleih-Vorlage → Feld
const KOEPFE = [
  ['nachname', (n) => n === 'name' || n === 'nachname'],
  ['vorname', (n) => n === 'vorname'],
  ['gewicht', (n) => n.includes('gewicht')],
  ['groesse', (n) => n.includes('groesse') && !n.includes('schuh')],
  ['koennen', (n) => n.startsWith('koennen')],
  ['alter', (n) => n === 'alter'],
  ['material', (n) => n.startsWith('skimaterial') || n.startsWith('material')],
  ['schuhgroesse', (n) => n.includes('schuh')],
  ['helm', (n) => n.startsWith('helm')]
];

// Findet Tabellenblatt, Kopfzeile und freie Datenzeilen
function analysiere(eintraege) {
  const get = (n) => (eintraege.find((e) => e.name === n) || {}).daten;
  const texte = geteilteTexte(get('xl/sharedStrings.xml') && get('xl/sharedStrings.xml').toString('utf8'));
  const blaetter = eintraege.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  for (const b of blaetter) {
    const xml = b.daten.toString('utf8');
    for (const row of xml.matchAll(/<row\s[^>]*\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const spalten = {};
      for (const c of (row[2] || '').matchAll(ZELLE)) {
        const n = norm(zellText(c[0], texte));
        if (!n) continue;
        for (const [feld, passt] of KOEPFE) if (!spalten[feld] && passt(n)) { spalten[feld] = c[1]; break; }
      }
      if (spalten.nachname && spalten.vorname && (spalten.schuhgroesse || spalten.gewicht)) {
        const kopfZeile = Number(row[1]);
        // Datenzeilen: alle folgenden Zeilen mit laufender Nummer in Spalte A (sonst die nächsten 100 Zeilen)
        const nummern = [];
        for (const r of xml.matchAll(/<row\s[^>]*\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
          const nr = Number(r[1]);
          if (nr <= kopfZeile) continue;
          const a = [...(r[2] || '').matchAll(ZELLE)].find((c) => c[1] === 'A');
          if (a && /^\d+$/.test(zellText(a[0], texte).trim())) nummern.push(nr);
        }
        const zeilen = nummern.length ? nummern : Array.from({ length: 100 }, (_, i) => kopfZeile + 1 + i);
        return { blatt: b, spalten, zeilen, kopfZeile };
      }
    }
  }
  throw new Error('In der Vorlage wurde keine Kopfzeile mit „Name“, „Vorname“ und „Schuhgröße“ bzw. „Körpergewicht“ gefunden.');
}

// Erwartet Zeilen mit { nachname, vorname, gewicht, groesse, koennen, alter, material, schuhgroesse, helm }
function fuelle(vorlage, personen) {
  const eintraege = leseZip(vorlage);
  if (eintraege.some((e) => /vbaProject\.bin$/i.test(e.name))) throw new Error('Vorlagen mit Makros werden nicht unterstützt.');
  const a = analysiere(eintraege);
  let xml = a.blatt.daten.toString('utf8');
  // Mehr Teilnehmende als vorbereitete Zeilen: weitere Zeilen im Stil der letzten anhängen (mit laufender Nr.)
  const zeilen = [...a.zeilen];
  const extra = [];
  if (personen.length > zeilen.length) {
    const letzte = zeilen[zeilen.length - 1];
    const m = xml.match(new RegExp(`<row\\s[^>]*\\br="${letzte}"[^>]*?(?:\\/>|>([\\s\\S]*?)<\\/row>)`));
    const stile = {};
    for (const c of ((m && m[1]) || '').matchAll(ZELLE)) stile[c[1]] = (c[3].match(/\ss="\d+"/) || [''])[0];
    const kopf = m ? m[0].match(/^<row[^>]*?(?=\/?>)/)[0].replace(/\sspans="[^"]*"/, '') : '';
    for (let nr = a.zeilen.length + 1, z = letzte + 1; nr <= personen.length; nr++, z++) { zeilen.push(z); extra.push({ z, nr, stile, kopf }); }
  }
  for (const e of extra) {
    const werte = { A: e.nr };
    for (const sp of Object.keys(e.stile)) if (!(sp in werte)) werte[sp] = '';
    xml = setzeZeile(xml, e.z, werte, e.stile, e.kopf);
  }
  zeilen.forEach((zeile, i) => {
    const p = personen[i] || {};
    const werte = {};
    for (const [feld, sp] of Object.entries(a.spalten)) {
      let w = p[feld] ?? '';
      if (typeof w === 'string' && /^\d+$/.test(w) && ['gewicht', 'groesse', 'alter'].includes(feld)) w = Number(w);
      werte[sp] = w;
    }
    xml = setzeZeile(xml, zeile, werte, (extra.find((e) => e.z === zeile) || {}).stile);
  });
  a.blatt.daten = Buffer.from(xml, 'utf8');
  // Excel soll beim Öffnen neu berechnen (falls Formeln vorhanden)
  const wb = eintraege.find((e) => e.name === 'xl/workbook.xml');
  if (wb) {
    let w = wb.daten.toString('utf8');
    // Druckbereich bis zur letzten Zeile erweitern
    if (extra.length) {
      const bis = zeilen[zeilen.length - 1];
      w = w.replace(/(<definedName\b[^>]*name="_xlnm\.Print_Area"[^>]*>[^<]*?\$)(\d+)(<\/definedName>)/, (m0, a1, z, e) => (Number(z) < bis ? `${a1}${bis}${e}` : m0));
    }
    w = /<calcPr\b/.test(w) ? w.replace(/<calcPr\b(?![^>]*fullCalcOnLoad)/, '<calcPr fullCalcOnLoad="1"') : w;
    wb.daten = Buffer.from(w, 'utf8');
  }
  return { datei: schreibeZip(eintraege), zeilen: zeilen.length, zusaetzlich: extra.length, spalten: a.spalten };
}

// ---------- Teilnehmerliste des Veranstalters (z. B. Klühspies) ----------
// Kopfangaben: Beschriftung in einer Zelle, Wert in der Zelle rechts daneben.
// Bereiche: Kopfzeile mit „Nachname (…)“, darunter nummerierte Zeilen (Spalte A).
const KOPF_TN = [
  ['schule', (n) => n.startsWith('nameschule') || n.startsWith('schule')],
  ['leitung', (n) => n.startsWith('namegruppenleit') || n.startsWith('gruppenleit')],
  ['telefon', (n) => n.startsWith('telefon') || n.startsWith('handy')],
  ['email', (n) => n.startsWith('email')],
  ['unterkunft', (n) => n.startsWith('nameunterkunft') || n.startsWith('namederunterkunft') || n.startsWith('unterkunft')],
  ['aufenthalt', (n) => n.startsWith('aufenthalt')],
  ['skipassOrt', (n) => n.startsWith('abholort')],
  ['skipassTag', (n) => n.startsWith('abholtag')],
  ['vorgang', (n) => n.startsWith('vorgang') || n.includes('vouchernummer')]
];
const SPALTEN_TN = [
  ['nachname', (n) => n.startsWith('nachname') || n === 'name'],
  ['vorname', (n) => n.startsWith('vorname')],
  ['geschlecht', (n) => n.startsWith('geschlecht')],
  ['geburtsdatum', (n) => n.startsWith('geburtsdatum') || n.startsWith('gebdatum')]
];
const excelDatum = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000) : iso || ''; };

// daten: { kopf: { schule, leitung, … }, begleitung: [personen], schueler: [personen] } – Person: { nachname, vorname, geschlecht, geburtsdatum (ISO) }
function fuelleTeilnehmerliste(vorlage, daten) {
  const eintraege = leseZip(vorlage);
  if (eintraege.some((e) => /vbaProject\.bin$/i.test(e.name))) throw new Error('Vorlagen mit Makros werden nicht unterstützt.');
  const get = (n) => (eintraege.find((e) => e.name === n) || {}).daten;
  const texte = geteilteTexte(get('xl/sharedStrings.xml') && get('xl/sharedStrings.xml').toString('utf8'));
  const blatt = eintraege.filter((e) => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))[0];
  if (!blatt) throw new Error('Die Vorlage enthält kein Tabellenblatt.');
  let xml = blatt.daten.toString('utf8');
  const zeilen = [...xml.matchAll(/<row\s[^>]*\br="(\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map((r) => ({ nr: Number(r[1]), zellen: [...(r[2] || '').matchAll(ZELLE)].map((c) => ({ sp: c[1], text: zellText(c[0], texte) })) }));
  const naechsteSp = (sp) => { let n = spalteNr(sp) + 1, t = ''; while (n > 0) { const r = (n - 1) % 26; t = String.fromCharCode(65 + r) + t; n = Math.floor((n - 1) / 26); } return t; };
  const gefunden = { kopf: [], bereiche: [] };
  const aenderungen = new Map(); // Zeile → { Spalte: Wert }
  const setze = (z, sp, w) => { if (!aenderungen.has(z)) aenderungen.set(z, {}); aenderungen.get(z)[sp] = w; };
  for (const z of zeilen) {
    for (const c of z.zellen) {
      const n = norm(c.text);
      if (!n) continue;
      const k = KOPF_TN.find(([, passt]) => passt(n));
      if (k && daten.kopf && daten.kopf[k[0]] !== undefined && !gefunden.kopf.includes(k[0])) {
        let w = daten.kopf[k[0]];
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(w))) w = String(w).split('-').reverse().join('.'); // Kopfzellen haben kein Datumsformat
        setze(z.nr, naechsteSp(c.sp), w); gefunden.kopf.push(k[0]);
      }
      if (n.startsWith('nachname')) {
        const art = n.includes('begleit') || n.includes('lehrer') || n.includes('betreuer') ? 'begleitung' : 'schueler';
        const spalten = {};
        for (const d of z.zellen) { const m = norm(d.text); const f = SPALTEN_TN.find(([, passt]) => passt(m)); if (f && !spalten[f[0]]) spalten[f[0]] = d.sp; }
        const freie = [];
        for (const w of zeilen.filter((x) => x.nr > z.nr)) {
          const a = w.zellen.find((x) => x.sp === 'A');
          if (!a || !/^\d+$/.test(a.text.trim())) break;
          freie.push(w.nr);
        }
        gefunden.bereiche.push({ art, zeile: z.nr, spalten, freie });
      }
    }
  }
  for (const art of ['begleitung', 'schueler']) {
    const b = gefunden.bereiche.find((x) => x.art === art);
    const personen = daten[art] || [];
    if (!b) { if (personen.length) throw new Error(`In der Vorlage fehlt der Bereich für ${art === 'begleitung' ? 'Begleitpersonen' : 'Schülerinnen und Schüler'}.`); continue; }
    if (personen.length > b.freie.length) throw new Error(`Die Vorlage hat nur ${b.freie.length} Zeilen für ${art === 'begleitung' ? 'Begleitpersonen' : 'Schülerinnen und Schüler'}, es sind aber ${personen.length}. Bitte in der Vorlage Zeilen ergänzen.`);
    b.freie.forEach((z, i) => {
      const p = personen[i] || {};
      for (const [feld, sp] of Object.entries(b.spalten)) setze(z, sp, feld === 'geburtsdatum' ? excelDatum(p[feld]) : (p[feld] ?? ''));
    });
  }
  for (const [z, werte] of aenderungen) xml = setzeZeile(xml, z, werte);
  blatt.daten = Buffer.from(xml, 'utf8');
  return { datei: schreibeZip(eintraege), gefunden };
}

module.exports = { fuelle, analysiere, leseZip, schreibeZip, setzeZeile, fuelleTeilnehmerliste, excelDatum };
