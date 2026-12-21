// Klassenfahrten – Vorlagen je Fahrtart. Eine neue Fahrtart = ein neuer Eintrag in FAHRTARTEN.
(function (root) {
  let zaehler = 0;
  const neueId = (p) => `${p || 'x'}${Date.now().toString(36)}${(zaehler++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  // Checkliste der Schneefahrt in sinnvoller Reihenfolge. ebene 1 = Unterpunkt.
  const CHECKLISTE_SCHNEE = [
    ['Abfrage SuS 10. Klasse'],
    ['Voranmeldung Klühspies'],
    ['Infoabend planen'],
    ['Infoabend durchführen'],
    ['Verbindliche Anmeldung an SuS geben'],
    ['Einverständniserklärungen der Eltern einsammeln', 1],
    ['Neuzugänge informieren'],
    ['Verbindliche Anmeldung an Klühspies'],
    ['Dienstreiseantrag'],
    ['A1-Bescheinigung'],
    ['Datenabfrage SuS für Skimaterial'],
    ['Skiverleih-Liste an den Verleih senden (spätestens 2 Wochen vor der Fahrt)'],
    ['Planung AG-Treffen'],
    ['Regeln besprechen: Busfahrt, Hausordnung, Handy, Alkohol- und Rauchverbot', 1],
    ['Dokumente an SuS geben'],
    ['Packliste', 1],
    ['Telefonnummern', 1],
    ['Reiseversicherungsunterlagen', 1],
    ['Telefonliste der Eltern / Chatgruppe einrichten'],
    ['Unterkunft über Essgewohnheiten und Besonderheiten informieren'],
    ['Absprache Schulleitung Abfahrtzeitpunkt'],
    ['Telefonat Klühspies zu Abfahrtszeiten (ca. 5 Werktage vorher, Angaben zum Ski-/Boardmaterial bereithalten)'],
    ['Schlüssel beantragen'],
    ['Listen für Fahrt fertig machen und stempeln lassen'],
    ['Mitnehmen: Voucher (ausgedruckt), Teilnehmerliste und Genehmigung je 2-fach, Police HanseMerkur, Skiverleihliste, Einverständniserklärungen, Bargeld/EC-Karte, Erste-Hilfe-Set', 1],
    ['Abfahrtstag: Mail mit Bustelefonnummer bestätigen (Link anklicken)'],
    ['Nach der Fahrt: Voucher bis Montagvormittag an skiwochen@kluehspies.com, Bewertungsbogen, Voranmeldung nächster Winter'],
    ['Abrechnung und Rückzahlung an SuS']
  ];

  // Allgemeine Checkliste für die übrigen Fahrten (Vorschlag, per Hand anpassbar).
  function checklisteAllgemein(ausland) {
    return [
      ['Abfrage Interesse SuS / Eltern'],
      ['Unterkunft und Programm anfragen'],
      ['Genehmigung Schulleitung / Klassenkonferenz'],
      ['Infoabend planen'],
      ['Infoabend durchführen'],
      ['Verbindliche Anmeldung an SuS geben'],
      ['Unterkunft und Fahrt verbindlich buchen'],
      ['Dienstreiseantrag'],
      ...(ausland ? [['A1-Bescheinigung'], ['Ausweisdokumente der SuS prüfen']] : []),
      ['Reiseversicherung abschließen'],
      ['Dokumente an SuS geben'],
      ['Packliste', 1],
      ['Telefonnummern', 1],
      ['Reiseversicherungsunterlagen', 1],
      ['Absprache Schulleitung Abfahrtzeitpunkt'],
      ['Listen für Fahrt fertig machen und stempeln lassen']
    ];
  }

  // Reihenfolge = Reihenfolge der Reiter
  const FAHRTARTEN = {
    schnee: { name: 'Schneefahrt', checkliste: CHECKLISTE_SCHNEE, ski: true, ausland: true, veranstalter: 'Klühspies' },
    trappenkamp: { name: 'Trappenkamp', checkliste: checklisteAllgemein(false) },
    schwerin: { name: 'Schwerin', checkliste: checklisteAllgemein(false) },
    berlin: { name: 'Berlin', checkliste: checklisteAllgemein(false) },
    studienfahrt: { name: 'Studienfahrt', checkliste: checklisteAllgemein(true), ausland: true },
    trier: { name: 'Trier', checkliste: checklisteAllgemein(false) },
    frankreich: { name: 'Frankreich', checkliste: checklisteAllgemein(true), ausland: true },
    daenemark: { name: 'Dänemark', checkliste: checklisteAllgemein(true), ausland: true },
    estland: { name: 'Estland', checkliste: checklisteAllgemein(true), ausland: true }
  };

  function neueFahrt(art) {
    const v = FAHRTARTEN[art] || FAHRTARTEN.schnee;
    return {
      id: neueId('f'),
      art: FAHRTARTEN[art] ? art : 'schnee',
      name: v.name,
      ziel: '', unterkunft: '', von: '', bis: '', abfahrt: '', rueckkehr: '',
      veranstalter: v.veranstalter || '',
      versicherung: '', versicherungsnummer: '', skiverleih: '',
      begleitung: '',
      checkliste: v.checkliste.map(([text, ebene]) => ({ id: neueId('c'), text, ebene: ebene || 0, erledigt: false, erledigtAm: '', faellig: '', notiz: '' })),
      schueler: [],
      einzahlungen: [],
      rechnungen: [],
      raten: [],
      zimmer: [],
      a1: { einsatz: { bezeichnung: '', strasse: '', plzOrt: '', staat: '' }, personIds: [] }
    };
  }

  function neuerPlan() {
    return ergaenzeFahrten({ format: 'klassenfahrten', version: 1, schule: 'Gymnasium Lütjenburg', lehrkraft: '', dienststelle: { bezeichnung: 'Gymnasium Lütjenburg', ort: 'Lütjenburg' }, lehrkraefte: [], fahrten: [], aktiv: null });
  }

  // Fehlende Fahrtarten als Reiter ergänzen (auch in älteren Dateien), Reihenfolge wie FAHRTARTEN.
  function ergaenzeFahrten(plan) {
    const reihe = Object.keys(FAHRTARTEN);
    for (const art of reihe) if (!plan.fahrten.some((f) => f.art === art)) plan.fahrten.push(neueFahrt(art));
    plan.fahrten.sort((a, b) => reihe.indexOf(a.art) - reihe.indexOf(b.art));
    return plan;
  }

  // Passwortregeln für alle Passwörter (Planung und Exporte): mind. 9 Zeichen, Groß-, Kleinbuchstabe, Zahl, Sonderzeichen
  const PASSWORT_REGEL = 'mind. 9 Zeichen mit Groß- und Kleinbuchstaben, Zahl und Sonderzeichen';
  function passwortFehler(pw) {
    const s = String(pw || '');
    const fehlt = [];
    if ([...s].length < 9) fehlt.push('mindestens 9 Zeichen');
    if (!/\p{Lu}/u.test(s)) fehlt.push('einen Großbuchstaben');
    if (!/\p{Ll}/u.test(s)) fehlt.push('einen Kleinbuchstaben');
    if (!/\p{N}/u.test(s)) fehlt.push('eine Zahl');
    if (!/[^\p{L}\p{N}\s]/u.test(s)) fehlt.push('ein Sonderzeichen');
    if (s.length > 128) return 'Das Passwort darf höchstens 128 Zeichen haben.';
    // Zeichen wie ², ﬁ oder Vollbreite werden von PDF-Programmen unterschiedlich behandelt
    if (s.normalize('NFKC') !== s) return 'Das Passwort enthält Sonderformen von Zeichen (z. B. ², ﬁ, geschütztes Leerzeichen). Bitte normale Zeichen verwenden.';
    return fehlt.length ? `Das Passwort braucht noch ${fehlt.join(', ').replace(/, ([^,]*)$/, ' und $1')}.` : '';
  }

  // Standard-Schritte, die in einer (älteren) Checkliste fehlen, als offen einfügen –
  // jeweils hinter dem letzten vorhandenen Vorgänger aus der Vorlage. Gibt die Anzahl zurück.
  const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
  function fehlendeSchritte(f) {
    const v = FAHRTARTEN[f.art] || FAHRTARTEN.schnee;
    const da = new Set((f.checkliste || []).map((c) => norm(c.text)));
    return v.checkliste.filter(([t]) => !da.has(norm(t)));
  }
  function ergaenzeSchritte(f) {
    const v = FAHRTARTEN[f.art] || FAHRTARTEN.schnee;
    f.checkliste = f.checkliste || [];
    let n = 0, nach = -1;
    for (const [text, ebene] of v.checkliste) {
      const i = f.checkliste.findIndex((c) => norm(c.text) === norm(text));
      if (i >= 0) { nach = i; continue; }
      f.checkliste.splice(nach + 1, 0, { id: neueId('c'), text, ebene: ebene || 0, erledigt: false, erledigtAm: '', faellig: '', notiz: '' });
      nach++; n++;
    }
    return n;
  }

  const api = { FAHRTARTEN, fehlendeSchritte, ergaenzeSchritte, ergaenzeFahrten, CHECKLISTE_SCHNEE, neueFahrt, neuerPlan, neueId, PASSWORT_REGEL, passwortFehler };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KfVorlagen = api;
})(typeof window !== 'undefined' ? window : globalThis);
