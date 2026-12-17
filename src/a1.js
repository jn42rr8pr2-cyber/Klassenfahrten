// Klassenfahrten – A1-Bescheinigung (Anzeige zur Entsendung in EU/EWR/Schweiz, Formular DLZP SH, Stand 06/2026).
// Füllt das amtliche PDF-Formular (vorlagen/A1-EU.pdf) aus. Nur Hauptprozess (Node).
const { PDFDocument } = require('pdf-lib');

const dat = (iso) => (iso ? String(iso).split('-').reverse().join('.') : '');
const GESCHLECHT = { m: 'männlich', w: 'weiblich', d: 'divers' };

// Feldnamen exakt wie im Formular (inkl. #C3#A4 usw.)
const F = {
  dst: {
    bezeichnung: '1. Kontaktdaten der Dienststelle - Bezeichnung der Dienststelle',
    laufzeichen: '1. Kontaktdaten der Dienststelle - Laufzeichen',
    vorname: '1. Kontaktdaten der Dienststelle - Vorname',
    name: '1. Kontaktdaten der Dienststelle - Name',
    telefon: '1. Kontaktdaten der Dienststelle - Telefon',
    email: '1. Kontaktdaten der Dienststelle - E-Mail',
    betriebsnr: '1. Kontaktdaten der Dienststelle - Betriebs-Nr.Widget'
  },
  p: {
    name: '2. Angaben zur Person - Name:',
    vorname: '2. Angaben zur Person - Vorname:',
    personalnummer: '2. Angaben zur Person - Personalnummer:',
    vorsatz: '2. Angaben zur Person - Vorsatz:',
    zusatz: '2. Angaben zur Person - Zusatz:',
    titel: '2. Angaben zur Person - Titel:',
    geburtsname: '2. Angaben zur Person - Geburtsname:',
    geburtsdatum: '2. Angaben zur Person - Geburtsdatum:',
    geschlecht: '2. Angaben zur Person - Geschlecht:',
    geburtsort: '2. Angaben zur Person - Geburtsort',
    geburtsland: '2. Angaben zur Person - Geburtsland',
    staatsangehoerigkeit: '2. Angaben zur Person - Staatsangeh#C3#B6rigkeit',
    strasse: '2. Angaben zur Person - Stra#C3#9Fe:',
    hausnummer: '2. Angaben zur Person - Hausnummer:',
    anschriftzusatz: '2. Angaben zur Person - Anschriftzusatz:',
    land: '2. Angaben zur Person - Land:',
    plz: '2. Angaben zur Person - PLZ:',
    ort: '2. Angaben zur Person - Ort:',
    svnr: 'Sozialversicherungsnummer:',
    versorgungswerkName: 'Angabe des Vorsorgungswerkes:',
    kvName: 'einer gesetzlichen Krankenversicherung und zwar bei der'
  },
  cb: {
    beamte: '2. Angaben zur Person - Beamtenverh#C3#A4ltnis - x ',
    beschaeftigt: '2. Angaben zur Person - Besch#C3#A4ftigungsverh#C3#A4ltnis - x',
    vwJa: 'Sind Sie Mitglied eines Versorgungswerkes? Ja',
    vwNein: 'Sind Sie Mitglied eines Versorgungswerkes? nein',
    andereTaetigkeit: 'W#C3#A4hrend des Auslandseinsatzes #C3#BCbt die genannte Person eine Besch#C3#A4ftigung beieinem anderen Arbeitgeber oder eine Selbstst#C3#A4ndige T#C3#A4tigkeit aus - ',
    beamtFort: 'a) uneingeschr#C3#A4nkt fort ',
    beurlaubt: 'a) von ihrem Dienstherrn beurlaubt ',
    beschFort: 'b) in Deutschland uneingeschr#C3#A4nkt fort ',
    dtRecht: 'b) Rechtsvorschriften #C3#BCber soziale Sicherheit ',
    kvGesetzlich: 'c) Der Beamte / Die Beamtin ist krankenversichert bei einer gesetzlichen Krankenversicherung und zwar bei der ',
    kvPrivat: 'c) Der Beamte / Die Beamtin ist bei einer privaten Krankenversicherung'
  },
  einsatz: [
    { bezeichnung: 'Bezeichnung', strasse: 'Stra#C3#9Fe und Hausnummer', plzOrt: 'Postleitzahl und Ort', staat: 'Staat',
      von: '4. Angaben zum Auslandseinsatz 1. Einsatzort von ', bis: '4. Angaben zum Auslandseinsatz 1. Einsatzort bis' }
  ],
  ortDatum: '5. Erkl#C3#A4rung des Dienstherrn/#C3#B6ffentlichen Arbeitgebers',
  druckname: '5. Erkl#C3#A4rung des Dienstherrn/#C3#B6ffentlichen Arbeitgebers Name in Druckbuchstaben'
};

// Fehlende Pflichtangaben (für Hinweise in der Oberfläche)
function fehlend(dst, person, fahrt, einsatz) {
  const f = [];
  if (!dst.bezeichnung) f.push('Dienststelle');
  if (!person.name || !person.vorname) f.push('Name');
  if (!person.geburtsdatum) f.push('Geburtsdatum');
  if (!person.strasse || !person.plz || !person.ort) f.push('Anschrift');
  if (!person.svnr) f.push('Sozialversicherungsnummer');
  if (!person.verhaeltnis) f.push('Beamten-/Beschäftigungsverhältnis');
  if (!einsatz.staat) f.push('Staat des Einsatzorts');
  if (!fahrt.von || !fahrt.bis) f.push('Zeitraum der Fahrt');
  return f;
}

async function fuelle(vorlageBytes, { dst, person, fahrt, einsatz, ortDatum }) {
  const doc = await PDFDocument.load(vorlageBytes);
  const form = doc.getForm();
  const text = (name, wert) => { if (wert) form.getTextField(name).setText(String(wert)); };
  const kreuz = (name, an) => { const c = form.getCheckBox(name); if (an) c.check(); else c.uncheck(); };
  const janein = (basis, wert) => { if (wert === true || wert === false) { kreuz(basis + 'ja', wert); kreuz(basis + 'nein', !wert); } };

  for (const [k, n] of Object.entries(F.dst)) text(n, dst[k]);
  const p = { ...person, geburtsdatum: dat(person.geburtsdatum), geschlecht: GESCHLECHT[person.geschlecht] || person.geschlecht || '', land: person.land || 'Deutschland' };
  for (const [k, n] of Object.entries(F.p)) text(n, p[k]);

  const beamt = person.verhaeltnis === 'beamte';
  kreuz(F.cb.beamte, beamt);
  kreuz(F.cb.beschaeftigt, person.verhaeltnis === 'beschaeftigt');
  kreuz(F.cb.vwJa, !!person.versorgungswerkName);
  kreuz(F.cb.vwNein, !person.versorgungswerkName);
  // Klassenfahrt: keine andere Tätigkeit, Dienstverhältnis läuft weiter, keine Beurlaubung
  janein(F.cb.andereTaetigkeit, false);
  if (beamt) { janein(F.cb.beamtFort, true); janein(F.cb.beurlaubt, false); }
  else if (person.verhaeltnis === 'beschaeftigt') { janein(F.cb.beschFort, true); janein(F.cb.dtRecht, true); }
  kreuz(F.cb.kvGesetzlich, person.kv === 'gesetzlich');
  kreuz(F.cb.kvPrivat, person.kv === 'privat');
  if (person.kv !== 'gesetzlich') form.getTextField(F.p.kvName).setText('');

  const e = F.einsatz[0];
  text(e.bezeichnung, einsatz.bezeichnung);
  text(e.strasse, einsatz.strasse);
  text(e.plzOrt, einsatz.plzOrt);
  text(e.staat, einsatz.staat);
  text(e.von, dat(fahrt.von));
  text(e.bis, dat(fahrt.bis));
  text(F.ortDatum, ortDatum);
  text(F.druckname, dst.unterzeichner ? String(dst.unterzeichner).toUpperCase() : '');
  // Formular bleibt ausfüllbar (Korrekturen und Signatur möglich)
  return Buffer.from(await doc.save({ updateFieldAppearances: true }));
}

module.exports = { fuelle, fehlend, F };
