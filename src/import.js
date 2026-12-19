// Klassenfahrten – Schülerdaten aus CSV/Excel-Zeilen (Array von Arrays) übernehmen.
(function (root) {
  // CSV-Text → Zeilen. Trennzeichen ; , oder Tab wird erkannt, Anführungszeichen werden beachtet.
  function parseCsv(text) {
    text = String(text || '').replace(/^﻿/, '');
    const erste = text.split(/\r?\n/).find((z) => z.trim()) || '';
    const zaehle = (c) => erste.split(c).length - 1;
    const trenner = ['\t', ';', ','].sort((a, b) => zaehle(b) - zaehle(a))[0];
    const zeilen = []; let zeile = [], feld = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { feld += '"'; i++; } else inQ = false; }
        else feld += c;
      } else if (c === '"' && !feld) inQ = true;
      else if (c === trenner) { zeile.push(feld); feld = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        zeile.push(feld); zeilen.push(zeile); zeile = []; feld = '';
      } else feld += c;
    }
    if (feld || zeile.length) { zeile.push(feld); zeilen.push(zeile); }
    return zeilen.filter((z) => z.some((f) => String(f).trim()));
  }

  // Bytes → Text: UTF-8, sonst Windows-1252 (Excel-CSV unter Windows).
  function dekodiere(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
  }

  const norm = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');

  // Feld → erkannte Spaltenüberschriften (normalisiert)
  const FELDER = {
    name: { label: 'Name (Nachname, Vorname)', alias: ['name', 'schueler', 'schuelerin', 'schuelername', 'vollername'] },
    nachname: { label: 'Nachname', alias: ['nachname', 'familienname', 'zuname', 'lastname', 'surname'] },
    vorname: { label: 'Vorname', alias: ['vorname', 'rufname', 'firstname', 'givenname'] },
    klasse: { label: 'Klasse', alias: ['klasse', 'klassen', 'lerngruppe', 'kurs', 'class'] },
    geburtsdatum: { label: 'Geburtsdatum', alias: ['geburtsdatum', 'geburtstag', 'gebdatum', 'geboren', 'gebam', 'birthdate', 'dateofbirth'] },
    geschlecht: { label: 'Geschlecht', alias: ['geschlecht', 'gender', 'mw', 'mwd', 'mwdo', 'mwdx', 'sex'] },
    sportart: { label: 'Ski/Snowboard', alias: ['sportart', 'skisnowboard', 'ski', 'snowboard', 'skioderboard', 'geraet'] },
    koennen: { label: 'Fahrkönnen', alias: ['koennen', 'fahrkoennen', 'koennensstufe', 'niveau', 'level', 'erfahrung', 'skikoennen'] },
    groesse: { label: 'Körpergröße (cm)', alias: ['groesse', 'koerpergroesse', 'groessecm', 'koerpergroessecm', 'height'] },
    gewicht: { label: 'Gewicht (kg)', alias: ['gewicht', 'gewichtkg', 'koerpergewicht', 'weight'] },
    schuhgroesse: { label: 'Schuhgröße', alias: ['schuhgroesse', 'schuh', 'schuhe', 'schuhgroesseeu', 'shoesize'] },
    elternEmail: { label: 'E-Mail Eltern', alias: ['elternemail', 'emaileltern', 'kontaktemail', 'emailerziehungsberechtigte', 'email', 'mail', 'elternmail'] },
    elternTelefon: { label: 'Telefon Eltern', alias: ['telefoneltern', 'elterntelefon', 'telefon', 'telefonnummer', 'handy', 'mobil', 'notfallnummer', 'telefonerziehungsberechtigte'] },
    iban: { label: 'IBAN', alias: ['iban', 'ibanrueckzahlung', 'bankverbindung'] },
    kontoinhaber: { label: 'Kontoinhaber/in', alias: ['kontoinhaber', 'kontoinhaberin', 'inhaber'] },
    kopfumfang: { label: 'Kopfumfang (cm)', alias: ['kopfumfang', 'kopfumfangcm', 'helmgroesse', 'helm'] }
  };

  function erkenneSpalten(kopf) {
    const map = {};
    kopf.forEach((h, i) => {
      const n = norm(h);
      for (const [feld, def] of Object.entries(FELDER)) {
        if (map[feld] === undefined && def.alias.includes(n)) { map[feld] = i; return; }
      }
    });
    // Umfrage-Exporte: Fragetext enthält das Stichwort (z. B. „Q2: Wie gut ist dein Können …“)
    kopf.forEach((h, i) => {
      const n = norm(h);
      if (Object.values(map).includes(i)) return;
      if (map.koennen === undefined && n.includes('koennen')) map.koennen = i;
      else if (map.schuhgroesse === undefined && n.includes('schuh')) map.schuhgroesse = i;
      else if (map.gewicht === undefined && n.includes('gewicht')) map.gewicht = i;
      else if (map.groesse === undefined && (n.includes('koerpergroess') || n.includes('wiegross') || n.includes('groesse'))) map.groesse = i;
      else if (map.kopfumfang === undefined && n.includes('kopfumfang')) map.kopfumfang = i;
      else if (map.iban === undefined && n.includes('iban')) map.iban = i;
      else if (map.elternEmail === undefined && (n.includes('email') || n.includes('mail'))) map.elternEmail = i;
      else if (map.elternTelefon === undefined && (n.includes('telefon') || n.includes('handy') || n.includes('mobil'))) map.elternTelefon = i;
      else if (map.sportart === undefined && (n.includes('sportart') || n.includes('skioder') || n.includes('snowboard'))) map.sportart = i;
    });
    // „Name“ nicht nutzen, wenn es getrennte Spalten gibt
    if (map.nachname !== undefined && map.vorname !== undefined) delete map.name;
    return map;
  }

  // Kopfzeile = erste Zeile, in der Namen erkannt werden (Schulportal-Exporte haben oft Titelzeilen)
  function findeKopf(zeilen) {
    for (let i = 0; i < Math.min(zeilen.length, 15); i++) {
      const m = erkenneSpalten(zeilen[i]);
      if (m.name !== undefined || (m.nachname !== undefined && m.vorname !== undefined)) return i;
    }
    return -1;
  }

  // Datum → ISO (JJJJ-MM-TT). Akzeptiert TT.MM.JJJJ, TT.MM.JJ, JJJJ-MM-TT, M/D/YY (Excel-Text) und Excel-Seriennummern.
  function datumIso(v) {
    const s = String(v ?? '').trim();
    if (!s) return '';
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if ((m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/))) {
      let y = Number(m[3]); if (y < 100) y += y > 30 ? 1900 : 2000;
      return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) {
      let y = Number(m[3]); if (y < 100) y += y > 30 ? 1900 : 2000;
      return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    }
    if (/^\d{4,5}$/.test(s)) { // Excel-Seriennummer
      const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000);
      return d.toISOString().slice(0, 10);
    }
    return '';
  }

  // Erste Zahl im Text („65kg“, „75 Kg“, „1,96cm“ → 1.96)
  const zahl = (v) => { const m = String(v ?? '').replace(',', '.').match(/\d+(?:\.\d+)?/); return m ? String(Number(m[0])) : ''; };
  // Körpergröße in cm; Angaben in Metern („1.62m“, „1,96cm“) werden umgerechnet
  const groesseCm = (v) => { const z = zahl(v); if (!z) return ''; const n = Number(z); return String(n > 0 && n < 3 ? Math.round(n * 100) : n); };
  // Schuhgröße: Zahl oder Spanne („38/39“, „44,5-45“), Zusätze wie „(habe eigene)“ fallen weg
  const schuh = (v) => { const m = String(v ?? '').match(/\d{1,2}(?:[.,]5)?(?:\s*[-/]\s*\d{1,2}(?:[.,]5)?)?/); return m ? m[0].replace(/\s+/g, '').replace('.', ',') : ''; };
  function geschlecht(v) {
    const n = norm(v);
    if (/^(m|maennlich|male|junge|j)$/.test(n)) return 'm';
    if (/^(w|weiblich|female|f|maedchen)$/.test(n)) return 'w';
    if (/^(d|divers|x)$/.test(n)) return 'd';
    if (/^(o|ohne|ohneangabe|keineangabe)$/.test(n)) return 'o';
    return '';
  }
  function sportart(v) {
    const n = norm(v);
    if (n.includes('snow') || n === 'board') return 'Snowboard';
    if (n.includes('ski')) return 'Ski';
    return '';
  }

  // Können vereinheitlichen (Auswahl im Programm: Anfänger, Fortgeschritten, Könner)
  function koennen(v) {
    const n = norm(v);
    if (!n) return '';
    if (n.includes('anfaeng') || n.includes('beginn') || n.includes('nie')) return 'Anfänger';
    if (n.includes('fortgeschritt') || n.includes('mittel')) return 'Fortgeschritten';
    if (n.includes('koenn') || n.includes('experte') || n.includes('profi') || n.includes('sehrgut')) return 'Könner';
    return String(v).trim();
  }

  // Zeilen → Schülerobjekte (ohne id). Gibt { schueler, fehler, spalten } zurück.
  function zeilenZuSchuelern(zeilen) {
    const k = findeKopf(zeilen);
    if (k < 0) return { schueler: [], fehler: 'Keine Spalte „Name“ bzw. „Nachname“ und „Vorname“ gefunden.', spalten: {} };
    const sp = erkenneSpalten(zeilen[k]);
    const g = (z, f) => (sp[f] === undefined ? '' : String(z[sp[f]] ?? '').trim());
    const schueler = [];
    for (const z of zeilen.slice(k + 1)) {
      let nachname = g(z, 'nachname'), vorname = g(z, 'vorname');
      if (sp.name !== undefined) {
        const voll = g(z, 'name');
        const ruf = (voll.match(/\(([^)]*)\)$/) || [])[1];
        const ohneRuf = voll.replace(/\s*\([^)]*\)$/, '');
        if (ohneRuf.includes(',')) { [nachname, vorname] = ohneRuf.split(',').map((t) => t.trim()); }
        else { const t = ohneRuf.split(/\s+/); vorname = t.slice(0, -1).join(' '); nachname = t.slice(-1)[0] || ''; }
        if (ruf) vorname = ruf;
      }
      if (!nachname && !vorname) continue;
      schueler.push({
        nachname, vorname,
        klasse: g(z, 'klasse'),
        geburtsdatum: datumIso(g(z, 'geburtsdatum')),
        geschlecht: geschlecht(g(z, 'geschlecht')),
        sportart: sportart(g(z, 'sportart')),
        koennen: koennen(g(z, 'koennen')),
        groesse: groesseCm(g(z, 'groesse')),
        gewicht: zahl(g(z, 'gewicht')),
        schuhgroesse: schuh(g(z, 'schuhgroesse')),
        kopfumfang: zahl(g(z, 'kopfumfang')),
        elternEmail: g(z, 'elternEmail'),
        elternTelefon: g(z, 'elternTelefon'),
        iban: g(z, 'iban').replace(/\s+/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 '),
        kontoinhaber: g(z, 'kontoinhaber')
      });
    }
    const spalten = Object.fromEntries(Object.entries(sp).map(([f, i]) => [f, zeilen[k][i]]));
    return { schueler, fehler: schueler.length ? '' : 'Keine Schülerzeilen gefunden.', spalten };
  }

  const schluessel = (s) => `${norm(s.nachname)}|${norm(s.vorname)}|${s.geburtsdatum || ''}`;

  const api = { parseCsv, dekodiere, erkenneSpalten, findeKopf, zeilenZuSchuelern, datumIso, schluessel, FELDER, norm, zahl, groesseCm, schuh };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KfImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
