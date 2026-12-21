const test = require('node:test');
const assert = require('node:assert');
const V = require('../src/vorlagen');
const A = require('../src/abrechnung');
const I = require('../src/import');
const K = require('../src/krypto');
const P = require('../src/pdf');

function fahrtMit(n) {
  const f = V.neueFahrt('schnee');
  for (let i = 0; i < n; i++) f.schueler.push({ id: 's' + i, nachname: 'N' + i, vorname: 'V' + i, teilnahme: 'ja', material: {} });
  return f;
}

test('Vorlage Schneefahrt enthält die vorgegebene Checkliste', () => {
  const f = V.neueFahrt('schnee');
  const t = f.checkliste.map((c) => c.text);
  for (const s of ['Abfrage SuS 10. Klasse', 'Voranmeldung Klühspies', 'Infoabend planen', 'Infoabend durchführen', 'Verbindliche Anmeldung an SuS geben',
    'Neuzugänge informieren', 'Verbindliche Anmeldung an Klühspies', 'Datenabfrage SuS für Skimaterial', 'Planung AG-Treffen', 'Dokumente an SuS geben',
    'Packliste', 'Telefonnummern', 'Reiseversicherungsunterlagen', 'Absprache Schulleitung Abfahrtzeitpunkt', 'Listen für Fahrt fertig machen und stempeln lassen',
    'Schlüssel beantragen', 'A1-Bescheinigung', 'Dienstreiseantrag']) assert.ok(t.includes(s), s);
  assert.equal(f.checkliste.filter((c) => c.ebene === 1).length, 6);
});

test('Beträge lesen und formatieren', () => {
  assert.equal(A.zuCent('1.234,56'), 123456);
  assert.equal(A.zuCent('12,5'), 1250);
  assert.equal(A.zuCent('12.50'), 1250);
  assert.equal(A.zuCent('1.000'), 100000);
  assert.equal(A.zuCent('450 €'), 45000);
  assert.equal(A.euro(123456), '1.234,56 €');
  assert.equal(A.euro(-5), '−0,05 €');
});

test('Rückzahlung: Maximalbetrag, höchstens n−1 Cent Rest', () => {
  for (const n of [1, 3, 7, 23, 61]) {
    const f = fahrtMit(n);
    f.schueler.forEach((s) => f.einzahlungen.push({ id: 'e' + s.id, schuelerId: s.id, betragCent: 45000 }));
    f.rechnungen.push({ id: 'r1', titel: 'Bus', betragCent: 1234567, fuer: 'alle' });
    f.rechnungen.push({ id: 'r2', titel: 'Liftpass', betragCent: 10001, fuer: 'einzeln', schuelerIds: ['s0'] });
    if (n > 2) f.rechnungen.push({ id: 'r3', titel: 'Leihski', betragCent: 9999, fuer: 'einzeln', schuelerIds: ['s1', 's2'] });
    f.rechnungen.push({ id: 'r4', titel: 'Zuschuss', betragCent: 3333, fuer: 'alle', gutschrift: true });
    const e = A.berechne(f);
    assert.ok(e.rest >= 0 && e.rest <= n - 1, `n=${n} rest=${e.rest}`);
    assert.equal(e.liste.reduce((a, z) => a + z.rueckzahlungCent, 0) + e.rest, e.kasseErwartet);
    // Kosten = Einzahlung − Rückzahlung
    for (const z of e.liste) assert.equal(z.kostenCent, z.einzahlungCent - z.rueckzahlungCent);
  }
});

test('Rückzahlung: Beispiel 100 € für 3 SuS', () => {
  const f = fahrtMit(3);
  f.schueler.forEach((s) => f.einzahlungen.push({ id: 'e' + s.id, schuelerId: s.id, betragCent: 10000 }));
  f.rechnungen.push({ id: 'r', titel: 'x', betragCent: 20000, fuer: 'alle' });
  const e = A.berechne(f);
  // 300 − 200 = 100 € Überschuss → je 33,33 €, Rest 1 Cent
  assert.deepEqual(e.liste.map((z) => z.rueckzahlungCent), [3333, 3333, 3333]);
  assert.equal(e.rest, 1);
});

test('Nachzahlung und abgemeldete SuS', () => {
  const f = fahrtMit(2);
  f.schueler.push({ id: 'x', nachname: 'Ab', vorname: 'Gemeldet', teilnahme: 'nein' });
  f.einzahlungen.push({ id: 'a', schuelerId: 's0', betragCent: 30000 }, { id: 'b', schuelerId: 's1', betragCent: 10000 }, { id: 'c', schuelerId: 'x', betragCent: 20000 });
  f.rechnungen.push({ id: 'r', titel: 'Fahrt', betragCent: 40000, fuer: 'alle' }, { id: 's', titel: 'Storno', betragCent: 5000, fuer: 'einzeln', schuelerIds: ['x'] });
  const e = A.berechne(f);
  const r = Object.fromEntries(e.liste.map((z) => [z.schueler.id, z.rueckzahlungCent]));
  assert.deepEqual(r, { s0: 10000, s1: -10000, x: 15000 });
  assert.equal(e.summeNachzahlung, 10000);
  assert.equal(e.rest, 0);
});

test('Ganzzahlige Division rundet nach unten', () => {
  assert.equal(A.floorDiv(-7n, 3n), -3n);
  assert.equal(A.floorDiv(7n, 3n), 2n);
});

test('CSV einlesen: Semikolon, Anführungszeichen, Windows-1252', () => {
  const bytes = new Uint8Array([...Buffer.from('Nachname;Vorname;Klasse;Geburtsdatum\r\n"M', 'latin1'), 0xfc, ...Buffer.from('ller";J', 'latin1'), 0xf6, ...Buffer.from('rg;10a;03.04.2010\r\n', 'latin1')]);
  const z = I.parseCsv(I.dekodiere(bytes));
  const r = I.zeilenZuSchuelern(z);
  assert.equal(r.schueler.length, 1);
  assert.equal(r.schueler[0].nachname, 'Müller');
  assert.equal(r.schueler[0].vorname, 'Jörg');
  assert.equal(r.schueler[0].geburtsdatum, '2010-04-03');
});

test('Excel-Zeilen mit Titelzeile und „Nachname, Vorname (Rufname)“', () => {
  const z = [['Klassenliste 10a'], [], ['Name', 'Geschlecht', 'Geb.-Datum', 'Schuhgröße', 'Ski/Snowboard', 'Körpergröße'],
    ['Schmidt, Anna Lena (Lena)', 'weiblich', '2010-01-05', '39,5', 'Snowboard', '168 cm'], ['Ben Meier', 'm', '05.11.09', '', 'Ski', '']];
  const r = I.zeilenZuSchuelern(z);
  assert.equal(r.schueler.length, 2);
  assert.deepEqual([r.schueler[0].nachname, r.schueler[0].vorname, r.schueler[0].geschlecht, r.schueler[0].schuhgroesse, r.schueler[0].sportart, r.schueler[0].groesse],
    ['Schmidt', 'Lena', 'w', '39,5', 'Snowboard', '168']);
  assert.deepEqual([r.schueler[1].nachname, r.schueler[1].vorname, r.schueler[1].geburtsdatum], ['Meier', 'Ben', '2009-11-05']);
});

test('Verschlüsselung: richtig, falsches Passwort, Manipulation', () => {
  const sk = K.neuerSchluessel('geheim123');
  const daten = { a: 'Müller', n: [1, 2, 3] };
  const buf = K.verschluesseln(daten, sk);
  assert.ok(K.istVerschluesselt(buf));
  assert.ok(!buf.toString('latin1').includes('Müller'));
  assert.deepEqual(K.entschluesseln(buf, 'geheim123').daten, daten);
  assert.throws(() => K.entschluesseln(buf, 'falsch'), (e) => e.code === 'PASSWORT');
  const kaputt = Buffer.from(buf); kaputt[kaputt.length - 1] ^= 1;
  assert.throws(() => K.entschluesseln(kaputt, 'geheim123'), (e) => e.code === 'PASSWORT');
});

test('PDF-HTML: nur Teilnehmende, Texte maskiert', () => {
  const plan = V.neuerPlan();
  const f = plan.fahrten[0];
  f.schueler.push({ id: '1', nachname: '<b>X</b>', vorname: 'A', teilnahme: 'ja', geburtsdatum: '2010-01-02', material: { brett: true } },
    { id: '2', nachname: 'Nein', vorname: 'B', teilnahme: 'nein' });
  for (const html of [P.teilnehmerliste(plan, f), P.versicherung(plan, f), P.skimaterial(plan, f), P.abrechnung(plan, f, A.berechne(f), A)]) {
    assert.ok(!html.includes('<b>X</b>'));
    assert.ok(!html.includes('<script'));
  }
  assert.ok(P.teilnehmerliste(plan, f).includes('02.01.2010'));
  assert.ok(!P.teilnehmerliste(plan, f).includes('Nein'));
});

test('Reiter für alle Fahrten, ältere Dateien werden ergänzt', () => {
  const p = V.neuerPlan();
  assert.deepEqual(p.fahrten.map((f) => f.name), ['Schneefahrt', 'Trappenkamp', 'Schwerin', 'Berlin', 'Studienfahrt', 'Trier', 'Frankreich', 'Dänemark', 'Estland']);
  const alt = { fahrten: [V.neueFahrt('schnee')] };
  alt.fahrten[0].ziel = 'X';
  V.ergaenzeFahrten(alt);
  assert.equal(alt.fahrten.length, 9);
  assert.equal(alt.fahrten[0].ziel, 'X');
  assert.ok(p.fahrten.find((f) => f.art === 'estland').checkliste.some((c) => c.text === 'A1-Bescheinigung'));
  assert.ok(!p.fahrten.find((f) => f.art === 'berlin').checkliste.some((c) => c.text === 'A1-Bescheinigung'));
});

test('A1-Formular wird ausgefüllt', async () => {
  const fs = require('fs');
  const { PDFDocument } = require('pdf-lib');
  const A1 = require('../src/a1');
  const buf = await A1.fuelle(fs.readFileSync(require('path').join(__dirname, '..', 'vorlagen', 'A1-EU.pdf')), {
    dst: { bezeichnung: 'Schule', unterzeichner: 'Max Muster' },
    person: { name: 'Muster', vorname: 'Erika', geburtsdatum: '1985-03-02', verhaeltnis: 'beamte', kv: 'gesetzlich', kvName: 'AOK' },
    fahrt: { von: '2027-01-16', bis: '2027-01-23' }, einsatz: { staat: 'Österreich' }, ortDatum: 'Lütjenburg, 17.12.2026'
  });
  const f = (await PDFDocument.load(buf)).getForm();
  assert.equal(f.getTextField(A1.F.p.name).getText(), 'Muster');
  assert.equal(f.getTextField(A1.F.p.geburtsdatum).getText(), '02.03.1985');
  assert.equal(f.getTextField(A1.F.einsatz[0].staat).getText(), 'Österreich');
  assert.equal(f.getTextField(A1.F.p.kvName).getText(), 'AOK');
  assert.ok(f.getCheckBox(A1.F.cb.beamte).isChecked());
  assert.ok(f.getCheckBox(A1.F.cb.andereTaetigkeit + 'nein').isChecked());
  assert.equal(f.getTextField(A1.F.druckname).getText(), 'MAX MUSTER');
});

test('Zimmer- und Sportart-PDF', () => {
  const plan = V.neuerPlan(); const f = plan.fahrten[0];
  f.zimmer = [{ id: 'z1', name: '7', betten: '4', art: 'm' }, { id: 'z2', name: '8', betten: '4', art: 'w' }];
  f.schueler.push({ id: 'a', nachname: 'Ski', vorname: 'A', teilnahme: 'ja', sportart: 'Ski', zimmerId: 'z1' },
    { id: 'b', nachname: 'Board', vorname: 'B', teilnahme: 'ja', sportart: 'Snowboard' },
    { id: 'c', nachname: 'Muster', vorname: 'Lea', teilnahme: 'ja', zimmerId: 'z2' },
    { id: 'd', nachname: 'Probe', vorname: 'Lea', teilnahme: 'ja', zimmerId: 'z2' });
  const z = P.zimmer(plan, f);
  assert.ok(z.includes('Jungenzimmer') && z.includes('Mädchenzimmer'));
  assert.ok(z.includes('Lea M.') && z.includes('Lea P.') && !z.includes('Muster'));
  assert.ok(!z.includes('Weitere Zimmer'));
  const nurBoard = P.sportarten(plan, f, 'Snowboard');
  assert.ok(nurBoard.includes('Board') && !nurBoard.includes('>Ski<'));
  assert.ok(P.sportarten(plan, f, '').includes('page-break-before'));
});

test('Entschlüsseln mit vorhandenem Schlüssel (anderes Gerät hat gespeichert)', () => {
  const sk = K.neuerSchluessel('geheim123');
  const buf = K.verschluesseln({ x: 2 }, sk);
  assert.deepEqual(K.entschluesselnMitSchluessel(buf, sk), { x: 2 });
  const anders = K.verschluesseln({ x: 3 }, K.neuerSchluessel('geheim123'));
  assert.equal(K.entschluesselnMitSchluessel(anders, sk), null);
});

test('Geplante Ausgaben verändern die voraussichtliche Rückzahlung, nicht den Kassenstand', () => {
  const f = fahrtMit(3);
  f.schueler.forEach((s) => f.einzahlungen.push({ id: 'e' + s.id, schuelerId: s.id, betragCent: 10000 }));
  f.rechnungen.push({ id: 'r', titel: 'Bus', betragCent: 15000, fuer: 'alle' });
  f.rechnungen.push({ id: 'p', titel: 'Eintritt', betragCent: 6000, fuer: 'alle', geplant: true });
  const e = A.berechne(f);
  assert.equal(e.kasse, 15000);
  assert.equal(e.summeGeplant, 6000);
  assert.equal(e.kasseErwartet, 9000);
  assert.deepEqual(e.liste.map((z) => z.rueckzahlungCent), [3000, 3000, 3000]);
  const ist = A.berechne(f, { ohneGeplant: true });
  assert.deepEqual(ist.liste.map((z) => z.rueckzahlungCent), [5000, 5000, 5000]);
  assert.equal(ist.summeGeplant, 0);
});

test('Umfrage-Export (Sportart, Können als Fragetext) wird erkannt', () => {
  const z = [['Name', 'Übermittelt', 'Q1: Welche Sportart möchtest du ausüben?', 'Q2: Wie gut ist dein Können in dieser Sportart?'],
    ['Muster, Anna', '11/30/26 8:36', 'Ski', 'Anfänger/in'], ['Ben Probe', '11/30/26 8:37', 'Snowboard', 'Fortgeschrittene/r'], ['', '11/30/26 8:38', 'Ski', 'Anfänger/in']];
  const r = I.zeilenZuSchuelern(z);
  assert.equal(r.schueler.length, 2);
  assert.deepEqual(r.schueler.map((s) => [s.nachname, s.sportart, s.koennen]), [['Muster', 'Ski', 'Anfänger'], ['Probe', 'Snowboard', 'Fortgeschritten']]);
});

test('Ausgaben nach Sportart verteilen', () => {
  const f = fahrtMit(4);
  f.schueler[0].sportart = 'Snowboard'; f.schueler[1].sportart = 'Snowboard'; f.schueler[2].sportart = 'Ski'; f.schueler[3].sportart = 'Ski';
  f.schueler.forEach((s) => f.einzahlungen.push({ id: 'e' + s.id, schuelerId: s.id, betragCent: 10000 }));
  f.rechnungen.push({ id: 'r', titel: 'Snowboardkurs', betragCent: 6000, fuer: 'Snowboard' });
  const e = A.berechne(f);
  assert.deepEqual(e.liste.map((z) => z.rueckzahlungCent), [7000, 7000, 10000, 10000]);
});

test('Umfrage: Größe, Gewicht, Schuhgröße werden robust gelesen', () => {
  const I = require('../src/import');
  const z = [['Name', 'Übermittelt', 'Q1: Wie groß bist du in cm?', 'Q2: Welches Gewicht hast du in kg', 'Q3: Welche EU-Schuhgröße hast du?'],
    ['Muster, Anna', '', '1,96cm', '65kg', '44 (habe bereits Skischuhe)'], ['Ben Beispiel', '', '1.62m', '75 Kg', '44.5-45'], ['Test, Carla', '', '164', '', '38/39']];
  const e = I.zeilenZuSchuelern(z);
  assert.deepEqual(e.schueler.map((s) => [s.groesse, s.gewicht, s.schuhgroesse]), [['196', '65', '44'], ['162', '75', '44,5-45'], ['164', '', '38/39']]);
});

test('Skiverleih-Excel: Vorlage wird ausgefüllt, Formatierung bleibt, Zeilen werden ergänzt', () => {
  const X = require('../src/xlsxvorlage');
  const zelle = (r, s, v) => `<c r="${r}" s="${s}"${v === undefined ? '/>' : ` t="inlineStr"><is><t>${v}</t></is></c>`}`;
  const sheet = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
    + `<row r="5">${['Nr.', 'Name', 'Vorname', 'Körpergewicht', 'Körpergröße in cm', 'Können *', 'Alter', 'Skimaterial**', 'Schuhgröße', 'Helm benötigt: Ja/Nein'].map((t, i) => zelle(String.fromCharCode(65 + i) + 5, 1, t)).join('')}</row>`
    + `<row r="6">${zelle('A6', 2, '1')}${zelle('B6', 3)}</row><row r="7">${zelle('A7', 2, '2')}${zelle('B7', 3)}</row>`
    + '</sheetData></worksheet>';
  const wb = '<workbook><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">Tabelle1!$A$1:$J$7</definedName></definedNames><calcPr calcId="1"/></workbook>';
  const vorlage = X.schreibeZip([{ name: 'xl/workbook.xml', daten: Buffer.from(wb) }, { name: 'xl/worksheets/sheet1.xml', daten: Buffer.from(sheet) }]);
  const p = (n) => ({ nachname: n, vorname: 'V', gewicht: '60', groesse: '170', koennen: 'A', alter: '16', material: 'SB', schuhgroesse: '42,5', helm: 'Ja' });
  const r = X.fuelle(vorlage, [p('A & B'), p('Zwei'), p('Drei')]);
  assert.equal(r.zusaetzlich, 1);
  const e = X.leseZip(r.datei);
  const xml = e.find((x) => x.name === 'xl/worksheets/sheet1.xml').daten.toString();
  assert.match(xml, /<c r="B6" s="3" t="inlineStr"><is><t xml:space="preserve">A &amp; B<\/t><\/is><\/c>/);
  assert.match(xml, /<c r="D6"><v>60<\/v><\/c>/);
  assert.match(xml, /<row r="8"><c r="A8" s="2"><v>3<\/v><\/c><c r="B8" s="3" t="inlineStr"><is><t xml:space="preserve">Drei/);
  const w = e.find((x) => x.name === 'xl/workbook.xml').daten.toString();
  assert.match(w, /\$J\$8</); assert.match(w, /fullCalcOnLoad="1"/);
});

test('IBAN-Prüfung', () => {
  assert.equal(A.ibanOk('DE89 3704 0044 0532 0130 00'), true);
  assert.equal(A.ibanOk('DE89370400440532013001'), false);
  assert.equal(A.ibanOk('DE12 3456'), false);
  assert.equal(A.ibanFormat('de89370400440532013000'), 'DE89 3704 0044 0532 0130 00');
});

test('Teilnehmerliste des Veranstalters: Kopf, Begleitpersonen, SuS', () => {
  const X = require('../src/xlsxvorlage');
  const z = (r, v) => `<c r="${r}" s="1"${v === undefined ? '/>' : ` t="inlineStr"><is><t>${v}</t></is></c>`}`;
  const n = (r, v) => `<c r="${r}" s="2"><v>${v}</v></c>`;
  const sheet = '<worksheet><sheetData>'
    + `<row r="3">${z('B3', 'Name Schule/Gruppe:')}${z('C3')}</row><row r="4">${z('B4', 'Abholtag der Skipässe (Datum):')}${z('C4')}</row>`
    + `<row r="6">${z('B6', 'Nachname (Begleitpersonen)')}${z('C6', 'Vorname')}${z('D6', 'Geschlecht')}${z('E6', 'Geburtsdatum')}</row>`
    + `<row r="7">${n('A7', 1)}</row><row r="8"><c r="A8"/></row>`
    + `<row r="9">${z('B9', 'Nachname (Schülerinnen und Schüler)')}${z('C9', 'Vorname')}${z('D9', 'Geschlecht')}${z('E9', 'Geburtsdatum')}</row>`
    + `<row r="10">${n('A10', 1)}</row><row r="11">${n('A11', 2)}</row></sheetData></worksheet>`;
  const v = X.schreibeZip([{ name: 'xl/worksheets/sheet1.xml', daten: Buffer.from(sheet) }]);
  const r = X.fuelleTeilnehmerliste(v, { kopf: { schule: 'Schule', skipassTag: '2027-01-10' }, begleitung: [{ nachname: 'L', vorname: 'E', geschlecht: 'w', geburtsdatum: '1990-01-01' }], schueler: [{ nachname: 'S', vorname: 'K', geschlecht: 'm', geburtsdatum: '2010-03-01' }] });
  const xml = X.leseZip(r.datei)[0].daten.toString();
  assert.match(xml, /C3"[^>]*><is><t[^>]*>Schule</);
  assert.match(xml, /C4"[^>]*><is><t[^>]*>10\.01\.2027</);
  assert.match(xml, /<c r="B7" t="inlineStr"><is><t xml:space="preserve">L</);
  assert.match(xml, /<c r="E10"><v>40238<\/v>/); // 01.03.2010 als Excel-Datum
  assert.throws(() => X.fuelleTeilnehmerliste(v, { schueler: [{}, {}, {}] }), /nur 2 Zeilen/);
});

test('Schulportal-Export mit Spalte „m/w/d/o“', () => {
  const r = I.zeilenZuSchuelern(I.parseCsv('Nachname;Vorname;Geburtsdatum;m/w/d/o;Klasse\nA;B;01.02.2010;w;10a\nC;D;03.04.2010;m;10b\nE;F;05.06.2010;d;10c\nG;H;07.08.2010;o;10a\n'));
  assert.deepEqual(r.schueler.map((s) => s.geschlecht), ['w', 'm', 'd', 'o']);
  assert.equal(r.spalten.geschlecht, 'm/w/d/o');
});

test('Einzelne SuS: Betrag je SuS und individuelle Beträge mit Rechnungsabgleich', () => {
  const f = V.neueFahrt('schnee');
  const s = ['a', 'b', 'c'].map((id) => ({ id, nachname: id, vorname: '', teilnahme: 'ja' }));
  f.schueler = s;
  f.einzahlungen = s.map((x, i) => ({ id: 'e' + i, schuelerId: x.id, betragCent: 50000 }));
  f.rechnungen = [
    { id: 'r1', titel: 'Helm', betragCent: 1000, fuer: 'einzeln', jeSus: true, schuelerIds: ['a', 'b'] },
    { id: 'r2', titel: 'Skimaterial', betragCent: 0, fuer: 'individuell', geplant: true, betraege: { a: 4500, b: 6000, c: 0 } }
  ];
  let e = A.berechne(f);
  const k = (id) => e.liste.find((z) => z.schueler.id === id);
  assert.equal(k('a').kostenCent, 5500); assert.equal(k('b').kostenCent, 7000); assert.equal(k('c').kostenCent, 0);
  assert.equal(e.summeRechnungen, 2000); assert.equal(e.summeGeplant, 10500);
  assert.equal(k('b').individuellCent.r2, 6000);
  assert.equal(e.hinweise.length, 0);
  // Gesamtrechnung kommt: 10.600 € statt 10.500 € → Hinweis
  Object.assign(f.rechnungen[1], { geplant: false, betragCent: 10600 });
  e = A.berechne(f);
  assert.equal(e.summeRechnungen, 12600);
  assert.match(e.hinweise.join(' '), /Differenz 1,00 €/);
  f.rechnungen[1].betraege.c = 100;
  assert.equal(A.berechne(f).hinweise.length, 0);
});

test('Import: Kontakt der Eltern', () => {
  const r = I.zeilenZuSchuelern(I.parseCsv('Nachname;Vorname;E-Mail Eltern;Telefon der Eltern\nA;B;eltern@example.org;0171 1234567\n'));
  assert.equal(r.schueler[0].elternEmail, 'eltern@example.org');
  assert.equal(r.schueler[0].elternTelefon, '0171 1234567');
});

test('Elternbrief: doppelte Vornamen mit Anfangsbuchstaben des Nachnamens', () => {
  const P = require('../src/pdf');
  const b = (v, n) => ({ schueler: { vorname: v, nachname: n }, posten: [], kostenCent: 0, einzahlungCent: 0, rueckzahlungCent: -100 });
  const h = P.elternbriefe({ dienststelle: {} }, { name: 'Schneefahrt' }, [b('Anna', 'Alpha'), b('Anna', 'Beta'), b('Ben', 'Gamma')], {}, A);
  assert.deepEqual(h.match(/Liebe Eltern von [^<]*/g), ['Liebe Eltern von Anna A.,', 'Liebe Eltern von Anna B.,', 'Liebe Eltern von Ben,']);
  assert.match(h, /Nachzahlung Schneefahrt Anna Alpha/);
});

test('Exporte mit Export-Passwort verschlüsseln', async () => {
  const EK = require('../src/exportkrypto');
  const { PDFDocument } = require('pdf-lib');
  const d = await PDFDocument.create(); d.addPage(); d.setTitle('Test');
  const enc = await EK.pdf(await d.save(), 'export99');
  assert.match(enc.toString('latin1'), /\/Encrypt \d+ 0 R/);
  assert.match(enc.toString('latin1'), /\/R 6/);
  await assert.rejects(PDFDocument.load(enc)); // ohne Passwort nicht lesbar
  const X = require('xlsx');
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Muster', 1]]), 'T');
  const x = EK.excel(X.write(wb, { type: 'buffer', bookType: 'xlsx' }), 'export99');
  const cfb = X.CFB.read(x, { type: 'buffer' });
  assert.ok(X.CFB.find(cfb, 'EncryptionInfo') && X.CFB.find(cfb, 'EncryptedPackage'));
  assert.ok(!x.includes(Buffer.from('Muster')));
  assert.throws(() => EK.excel(Buffer.from('x'), ''));
});

test('Passwortregeln', () => {
  assert.ok(V.passwortFehler('geheim123'));
  assert.ok(V.passwortFehler('Geheim123'));
  assert.ok(V.passwortFehler('Gehe1m!x')); // 8 Zeichen
  assert.equal(V.passwortFehler('Geheim12!'), '');
  assert.equal(V.passwortFehler('Äpfel 9#x'), '');
});

test('Krypto-Review: kaputtes PDF-Objekt wird abgelehnt, Sonderzeichen-Passwort abgelehnt', async () => {
  const EK = require('../src/exportkrypto');
  const { PDFDocument } = require('pdf-lib');
  const d = await PDFDocument.create(); d.addPage();
  let b = Buffer.from(await d.save({ useObjectStreams: false })).toString('latin1');
  b = b.replace(/xref[\s\S]*$/, '') + '99 0 obj\n<< /Foo (SECRETRAW) /Bar [1 2 >>\nendobj\n';
  const ok = await EK.pdf(Buffer.from(b, 'latin1'), 'Export99!').then((x) => !x.includes(Buffer.from('SECRETRAW')), () => true);
  assert.ok(ok);
  assert.ok(V.passwortFehler('Abcdefg²#9'));
});

test('TOTP nach RFC 6238 und Notfallcodes', () => {
  const T = require('../src/totp');
  const g = T.base32(Buffer.from('12345678901234567890'));
  assert.equal(g, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(T.code(g, Math.floor(59 / 30)), '287082');
  assert.equal(T.code(g, Math.floor(1111111109 / 30)), '081804');
  const ms = 1111111109000;
  assert.ok(T.pruefe(g, '081804', -1, ms) >= 0);
  assert.equal(T.pruefe(g, '081804', T.schrittJetzt(ms), ms), -1); // nicht zweimal
  assert.equal(T.pruefe(g, '000000', -1, ms), -1);
  const c = T.notfallcodes(); assert.equal(c.length, 10); assert.match(c[0], /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  assert.equal(T.notfallHash(c[0].toLowerCase().replace('-', ' ')), T.notfallHash(c[0]));
});

test('Leere Zimmerliste zum Eintragen', () => {
  const plan = V.neuerPlan(); const f = plan.fahrten[0];
  f.zimmer = [{ id: 'z1', name: '7', betten: '3', art: 'm' }, { id: 'z2', name: '8', betten: '4', art: 'w' }];
  f.schueler.push({ id: 'a', nachname: 'Geheim', vorname: 'Tom', teilnahme: 'ja', zimmerId: 'z1' });
  const h = P.zimmerLeer(plan, f);
  assert.ok(h.includes('Jungenzimmer (1 Zimmer, 3 Betten)') && h.includes('Mädchenzimmer (1 Zimmer, 4 Betten)'));
  assert.equal((h.match(/<li><\/li>/g) || []).length, 7);
  assert.ok(!h.includes('Geheim') && !h.includes('Tom'));
});

test('Fehlende Standard-Schritte ergänzen', () => {
  const f = V.neueFahrt('schnee');
  f.checkliste[0].erledigt = true;
  const weg = f.checkliste.splice(2, 2);
  f.checkliste.push({ id: 'x', text: 'Eigener Schritt', ebene: 0, erledigt: false });
  assert.equal(V.fehlendeSchritte(f).length, 2);
  assert.equal(V.ergaenzeSchritte(f), 2);
  assert.equal(f.checkliste[2].text, weg[0].text); assert.equal(f.checkliste[3].text, weg[1].text);
  assert.ok(f.checkliste[0].erledigt && !f.checkliste[2].erledigt);
  assert.equal(f.checkliste.at(-1).text, 'Eigener Schritt');
  assert.equal(V.fehlendeSchritte(f).length, 0);
});

test('Negative Beträge: Anzeige lässt sich wieder einlesen', () => {
  for (const c of [-500, -123456, 0, 1999]) assert.equal(A.zuCent(A.euro(c)), c);
  assert.equal(A.zuCent('–5,00'), -500);
  assert.throws(() => A.zuCent('5−3'));
});

test('Zahlungsstand: Einzahlungen werden der Reihe nach auf Raten angerechnet', () => {
  const f = fahrtMit(4);
  f.schueler[3].teilnahme = 'nein';
  f.raten = [{ id: 'c', titel: 'Extra', betragCent: 1000, faellig: '' }, { id: 'b', titel: 'Rest', betragCent: 30000, faellig: '2027-01-15' }, { id: 'a', titel: 'Anzahlung', betragCent: 10000, faellig: '2026-11-01' }];
  f.einzahlungen = [{ schuelerId: 's0', betragCent: 41000 }, { schuelerId: 's1', betragCent: 15000 }, { schuelerId: 's1', betragCent: -2000 }];
  const z = A.zahlungsstand(f, '2026-12-21');
  assert.deepEqual(z.raten.map((r) => r.id), ['a', 'b', 'c']);
  assert.deepEqual(z.liste.map((x) => x.raten), [[0, 0, 0], [0, 27000, 1000], [10000, 30000, 1000]]);
  assert.deepEqual(z.liste.map((x) => x.ueberfaelligCent), [0, 0, 10000]);
  assert.equal(z.anzahlUeberfaellig, 1);
  assert.equal(z.summeOffen, 28000 + 41000);
  assert.equal(A.zahlungsstand(f, '2027-01-15').summeUeberfaellig, 10000); // am Fälligkeitstag noch nicht überfällig
  assert.equal(A.zahlungsstand(f, '2027-01-16').summeUeberfaellig, 10000 + 27000 + 30000);
});

test('Überwiesene Rückzahlungen: offen ist nur die Differenz', () => {
  const f = fahrtMit(2);
  f.einzahlungen = [{ schuelerId: 's0', betragCent: 5000 }, { schuelerId: 's1', betragCent: 5000 }];
  f.schueler[0].rueckCent = 3000;
  const e = A.berechne(f);
  assert.deepEqual(e.liste.map(A.offeneRueckzahlung), [2000, 5000]);
  assert.equal(e.summeUeberwiesen, 3000);
  f.schueler[0].rueckCent = 6000;
  assert.equal(A.offeneRueckzahlung(A.berechne(f).liste[0]), 0);
});

test('Elternbrief: nicht mitgefahren, vorläufig, schon überwiesen', () => {
  const iban = 'DE89370400440532013000';
  const brief = (s, r, opt = {}, kosten = 1000) => P.elternbriefe({ dienststelle: {} }, { name: 'Berlin' }, [{ schueler: { vorname: 'Anna', nachname: 'A', teilnahme: 'ja', iban, ...s }, posten: [], kostenCent: kosten, einzahlungCent: 0, rueckzahlungCent: r }], opt, A);
  assert.match(brief({}, 500), /genossen[\s\S]*alle Rechnungen vor[\s\S]*übrig geblieben: den Betrag von <b>5,00 €<\/b> überweise ich/);
  const nicht = brief({ teilnahme: 'nein' }, 500, {}, 0);
  assert.doesNotMatch(nicht, /genossen|Erfreulicherweise/);
  assert.match(nicht, /nicht teilnehmen[\s\S]*keine Kosten entstanden\.[\s\S]*<p>Den Betrag/);
  for (const r of [500, -500, 0]) {
    const v = brief({}, r, { vorlaeufig: true });
    assert.doesNotMatch(v, /alle Rechnungen vor,|nächsten Tagen/);
    assert.match(v, /vorläufige Abrechnung[\s\S]*Nach jetzigem Stand[\s\S]*endgültige Abrechnung/);
  }
  assert.match(brief({ rueckCent: 500, rueckDatum: '2027-03-01' }, 500), /habe ich am 01\.03\.2027 auf das von Ihnen angegebene Konto überwiesen/);
});
