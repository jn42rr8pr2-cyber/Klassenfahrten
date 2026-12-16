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
    ['Neuzugänge informieren'],
    ['Verbindliche Anmeldung an Klühspies'],
    ['Dienstreiseantrag'],
    ['A1-Bescheinigung'],
    ['Datenabfrage SuS für Skimaterial'],
    ['Planung AG-Treffen'],
    ['Dokumente an SuS geben'],
    ['Packliste', 1],
    ['Telefonnummern', 1],
    ['Reiseversicherungsunterlagen', 1],
    ['Absprache Schulleitung Abfahrtzeitpunkt'],
    ['Schlüssel beantragen'],
    ['Listen für Fahrt fertig machen und stempeln lassen']
  ];

  const FAHRTARTEN = {
    schnee: {
      name: 'Schneefahrt',
      checkliste: CHECKLISTE_SCHNEE,
      ski: true,           // Skimaterial-Daten und -Export
      veranstalter: 'Klühspies'
    }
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
      rechnungen: []
    };
  }

  function neuerPlan() {
    return { format: 'klassenfahrten', version: 1, schule: 'Gymnasium Lütjenburg', lehrkraft: '', fahrten: [neueFahrt('schnee')], aktiv: null };
  }

  const api = { FAHRTARTEN, CHECKLISTE_SCHNEE, neueFahrt, neuerPlan, neueId };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KfVorlagen = api;
})(typeof window !== 'undefined' ? window : globalThis);
