// Klassenfahrten – Abrechnung. Alle Beträge in Cent (ganze Zahlen).
//
// Kosten einer Rechnung werden gleichmäßig auf ihre Gruppe verteilt (alle Teilnehmenden oder
// ausgewählte SuS). Der Anteil wird exakt als Bruch gerechnet (BigInt). Erst am Ende wird je
// Person auf ganze Cent abgerundet: Rückzahlung_i = floor(Guthaben_i). So wird der größtmögliche
// Betrag ausgezahlt; in der Kasse bleiben höchstens n−1 Cent (n = Personen in der Abrechnung).
(function (root) {
  const ggT = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
  const kgV = (a, b) => (a / ggT(a, b)) * b;
  const floorDiv = (a, b) => { const q = a / b; return (a % b !== 0n && (a < 0n) !== (b < 0n)) ? q - 1n : q; };

  // Euro-Text → Cent. Akzeptiert „1.234,56“, „1234,5“, „12.50“, „-3“.
  function zuCent(text) {
    if (typeof text === 'number') return Math.round(text * 100);
    let s = String(text || '').replace(/[€\s]/g, '').replace(/^[−–]/, '-'); // auch das Minuszeichen aus euro()
    if (!s) return 0;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s);
    if (!Number.isFinite(n)) throw new Error(`Kein gültiger Betrag: ${text}`);
    return Math.round(n * 100);
  }
  function euro(cent, ohneZeichen) {
    const neg = cent < 0; const c = Math.abs(Math.round(cent));
    const e = Math.floor(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${neg ? '−' : ''}${e},${String(c % 100).padStart(2, '0')}${ohneZeichen ? '' : ' €'}`;
  }

  // Wer fährt mit? (teilnahme 'ja')
  const teilnehmende = (fahrt) => fahrt.schueler.filter((s) => s.teilnahme === 'ja');

  // fuer: 'alle' (Standard), 'einzeln' (ausgewählte SuS), 'individuell' (eigener Betrag je SuS, eigene Spalte)
  // oder eine Sportart ('Ski', 'Snowboard'). Bei 'einzeln' mit jeSus zahlt jede gewählte Person den vollen Betrag.
  const betraegeVon = (r, fahrt) => Object.entries(r.betraege || {}).filter(([id, c]) => c && fahrt.schueler.some((s) => s.id === id));
  const summeIndividuell = (r, fahrt) => betraegeVon(r, fahrt).reduce((a, [, c]) => a + c, 0);
  // Betrag, der tatsächlich gezahlt wird (für die Kasse)
  function gesamtCent(r, fahrt) {
    if (r.fuer === 'individuell') return r.geplant || !r.betragCent ? summeIndividuell(r, fahrt) : r.betragCent;
    if (r.fuer === 'einzeln' && r.jeSus) return r.betragCent * gruppeVon(r, fahrt).length;
    return r.betragCent;
  }
  function gruppeVon(rechnung, fahrt) {
    const f = rechnung.fuer || 'alle';
    if (f === 'individuell') return betraegeVon(rechnung, fahrt).map(([id]) => id);
    const ids = f === 'einzeln'
      ? (rechnung.schuelerIds || []).filter((id) => fahrt.schueler.some((s) => s.id === id))
      : f === 'alle' ? teilnehmende(fahrt).map((s) => s.id)
        : teilnehmende(fahrt).filter((s) => s.sportart === f).map((s) => s.id);
    return [...new Set(ids)];
  }

  // Geplante Ausgaben (rechnung.geplant) sind erwartete Zahlungen ohne Rechnung. Sie fließen in die
  // voraussichtlichen Kosten und Rückzahlungen ein, nicht in den aktuellen Kassenstand.
  // opt.ohneGeplant: nur vorliegende Rechnungen berücksichtigen.
  function berechne(fahrt, opt) {
    opt = opt || {};
    fahrt = { ...fahrt, rechnungen: fahrt.rechnungen.filter((r) => !(opt.ohneGeplant && r.geplant)) };
    // Personen in der Abrechnung: Teilnehmende + alle, die eine Einzahlung oder Einzelrechnung haben.
    const inAbr = new Set(teilnehmende(fahrt).map((s) => s.id));
    for (const e of fahrt.einzahlungen) if (e.schuelerId) inAbr.add(e.schuelerId);
    for (const r of fahrt.rechnungen) if (r.fuer === 'einzeln') for (const id of r.schuelerIds || []) inAbr.add(id);
    for (const r of fahrt.rechnungen) if (r.fuer === 'individuell') for (const [id] of betraegeVon(r, fahrt)) inAbr.add(id);
    const personen = fahrt.schueler.filter((s) => inAbr.has(s.id));
    const hinweise = [];

    let L = 1n;
    const gruppen = fahrt.rechnungen.map((r) => {
      const g = gruppeVon(r, fahrt);
      if (r.fuer === 'individuell' && !r.geplant && r.betragCent && r.betragCent !== summeIndividuell(r, fahrt)) {
        const d = r.betragCent - summeIndividuell(r, fahrt);
        hinweise.push(`„${r.titel || 'Rechnung'}“: Rechnung ${euro(r.betragCent)}, Summe der Einzelbeträge ${euro(summeIndividuell(r, fahrt))} (Differenz ${euro(d)}). Bitte die Einzelbeträge anpassen.`);
      }
      if (!g.length && gesamtCent(r, fahrt)) hinweise.push(`Rechnung „${r.titel || 'ohne Titel'}“ ist niemandem zugeordnet und wird nicht verteilt.`);
      if (g.length) L = kgV(L, BigInt(g.length));
      return g;
    });

    const zeilen = new Map(personen.map((s) => [s.id, { schueler: s, einzahlungCent: 0, kostenL: 0n, gemeinsamL: 0n, einzelnL: 0n, indiv: {} }]));
    for (const e of fahrt.einzahlungen) {
      const z = zeilen.get(e.schuelerId);
      if (z) z.einzahlungCent += e.betragCent;
    }
    let summeRechnungen = 0, summeGeplant = 0, nichtVerteilt = 0;
    fahrt.rechnungen.forEach((r, i) => {
      const vz = r.gutschrift ? -1n : 1n;
      const g = gruppen[i];
      const gesamt = gesamtCent(r, fahrt);
      if (r.geplant) summeGeplant += (r.gutschrift ? -1 : 1) * gesamt;
      else summeRechnungen += (r.gutschrift ? -1 : 1) * gesamt;
      if (!g.length) { nichtVerteilt += (r.gutschrift ? -1 : 1) * gesamt; return; }
      const indiv = r.fuer === 'individuell' ? Object.fromEntries(betraegeVon(r, fahrt)) : null;
      const gleich = vz * BigInt(r.betragCent) * (L / BigInt(g.length));
      for (const id of g) {
        const z = zeilen.get(id); if (!z) continue;
        const anteil = indiv ? vz * BigInt(indiv[id]) * L : r.fuer === 'einzeln' && r.jeSus ? vz * BigInt(r.betragCent) * L : gleich;
        z.kostenL += anteil;
        if (indiv) z.indiv[r.id] = (z.indiv[r.id] || 0) + Number(vz) * indiv[id];
        if (r.fuer && r.fuer !== 'alle') z.einzelnL += anteil; else z.gemeinsamL += anteil;
      }
    });

    let summeRueck = 0;
    const liste = [...zeilen.values()].map((z) => {
      const guthabenL = BigInt(z.einzahlungCent) * L - z.kostenL;
      const rueck = Number(floorDiv(guthabenL, L));          // > 0 Rückzahlung, < 0 Nachzahlung
      summeRueck += rueck;
      return {
        schueler: z.schueler,
        einzahlungCent: z.einzahlungCent,
        gemeinsamCent: Number(z.gemeinsamL) / Number(L),      // nur zur Anzeige (exakt als Kommazahl)
        einzelnCent: Number(z.einzelnL) / Number(L),
        individuellCent: z.indiv,                              // je Rechnung mit eigenem Betrag je SuS
        kostenCent: z.einzahlungCent - rueck,                 // Gesamtkosten inkl. Rundung (ganze Cent)
        rueckzahlungCent: rueck
      };
    });
    const summeEinzahlungen = fahrt.einzahlungen.reduce((a, e) => a + e.betragCent, 0);
    const kasse = summeEinzahlungen - summeRechnungen;        // Kontostand nach vorliegenden Rechnungen
    const kasseErwartet = kasse - summeGeplant;                // nach Zahlung der geplanten Ausgaben
    const rest = kasseErwartet - summeRueck;                   // bleibt nach Auszahlung in der Kasse
    if (nichtVerteilt) hinweise.push(`Nicht verteilt: ${euro(nichtVerteilt)}.`);
    const ohneZuordnung = fahrt.einzahlungen.filter((e) => !zeilen.has(e.schuelerId));
    if (ohneZuordnung.length) hinweise.push(`${ohneZuordnung.length} Einzahlung(en) ohne Zuordnung zu Teilnehmenden.`);
    return {
      liste, personen: personen.length, summeEinzahlungen, summeRechnungen, summeGeplant, kasse, kasseErwartet,
      summeRueckzahlung: liste.filter((z) => z.rueckzahlungCent > 0).reduce((a, z) => a + z.rueckzahlungCent, 0),
      summeNachzahlung: -liste.filter((z) => z.rueckzahlungCent < 0).reduce((a, z) => a + z.rueckzahlungCent, 0),
      summeUeberwiesen: fahrt.schueler.reduce((a, s) => a + (s.rueckCent || 0), 0),
      rest, hinweise
    };
  }

  // Rückzahlung, die noch nicht überwiesen ist (schueler.rueckCent = bereits überwiesener Betrag)
  const offeneRueckzahlung = (z) => Math.max(0, z.rueckzahlungCent - (z.schueler.rueckCent || 0));

  // Zahlungsstand: fahrt.raten = [{ id, titel, betragCent, faellig }], Betrag je Person. Einzahlungen werden der
  // Reihe nach (frühestes Fälligkeitsdatum zuerst, ohne Datum zuletzt) angerechnet. Überfällig ab dem Tag nach „fällig bis“.
  function zahlungsstand(fahrt, heute) {
    const raten = [...(fahrt.raten || [])].sort((a, b) => (a.faellig || '9999').localeCompare(b.faellig || '9999'));
    const liste = teilnehmende(fahrt).map((s) => {
      const einzahlungCent = fahrt.einzahlungen.reduce((a, e) => a + (e.schuelerId === s.id ? e.betragCent : 0), 0);
      let rest = einzahlungCent, offenCent = 0, ueberfaelligCent = 0;
      const offenJeRate = raten.map((r) => {
        const offen = Math.max(0, r.betragCent - Math.max(rest, 0));
        rest -= r.betragCent;
        offenCent += offen;
        if (r.faellig && r.faellig < heute) ueberfaelligCent += offen;
        return offen;
      });
      return { schueler: s, einzahlungCent, raten: offenJeRate, offenCent, ueberfaelligCent };
    });
    const summe = (k) => liste.reduce((a, z) => a + z[k], 0);
    return { raten, liste, summeOffen: summe('offenCent'), summeUeberfaellig: summe('ueberfaelligCent'), anzahlUeberfaellig: liste.filter((z) => z.ueberfaelligCent > 0).length };
  }

  const FUER_SPORT = ['Ski', 'Snowboard'];
  // IBAN: Leerzeichen raus, Großbuchstaben, in Vierergruppen; Prüfung nach ISO 13616 (mod 97)
  const ibanRoh = (v) => String(v || '').replace(/\s+/g, '').toUpperCase();
  const ibanFormat = (v) => ibanRoh(v).replace(/(.{4})(?=.)/g, '$1 ');
  function ibanOk(v) {
    const s = ibanRoh(v);
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
    if (s.startsWith('DE') && s.length !== 22) return false;
    const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
    let rest = 0;
    for (const ch of r) rest = (rest * 10 + Number(ch)) % 97;
    return rest === 1;
  }
  const api = { FUER_SPORT, gesamtCent, summeIndividuell, berechne, offeneRueckzahlung, zahlungsstand, zuCent, euro, teilnehmende, floorDiv, ibanOk, ibanFormat };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KfAbrechnung = api;
})(typeof window !== 'undefined' ? window : globalThis);
