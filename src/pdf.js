// Klassenfahrten – HTML für die PDF-Exporte (wird im Hauptprozess ohne JavaScript gedruckt).
(function (root) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dat = (iso) => (iso ? iso.split('-').reverse().join('.') : '');
  const heute = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`; };
  const zeitraum = (f) => (f.von || f.bis ? `${dat(f.von)} – ${dat(f.bis)}` : '');
  const sortiert = (liste) => [...liste].sort((a, b) => (a.nachname || '').localeCompare(b.nachname || '', 'de') || (a.vorname || '').localeCompare(b.vorname || '', 'de'));
  const GESCHLECHT = { m: 'm', w: 'w', d: 'd', o: 'o' };

  const CSS = `
    @page { size: A4; margin: 14mm 12mm 16mm; }
    * { box-sizing: border-box; }
    body { font: 10.5pt/1.35 "Segoe UI", system-ui, -apple-system, Arial, sans-serif; color: #111; margin: 0; }
    h1 { font-size: 16pt; margin: 0 0 2mm; }
    .kopf { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.5pt solid #222; padding-bottom: 2mm; margin-bottom: 4mm; }
    .kopf .schule { font-weight: 600; } .kopf .rechts { text-align: right; font-size: 9.5pt; }
    dl { display: grid; grid-template-columns: max-content 1fr max-content 1fr; gap: 1mm 4mm; margin: 0 0 4mm; font-size: 10pt; }
    dt { color: #555; } dd { margin: 0; font-weight: 500; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
    th, td { border: 0.6pt solid #888; padding: 1.4mm 2mm; text-align: left; vertical-align: top; }
    th { background: #eef0f4; font-weight: 600; }
    td.n, th.n { text-align: right; white-space: nowrap; } td.nr { width: 9mm; text-align: right; color: #555; } td.iban { font-size: 8.5pt; white-space: nowrap; }
    tr { page-break-inside: avoid; }
    .stempel { display: flex; gap: 10mm; margin-top: 10mm; page-break-inside: avoid; }
    .stempel > div { flex: 1; border-top: 0.8pt solid #222; padding-top: 1.5mm; font-size: 9pt; color: #444; }
    .stempel .feld { height: 32mm; border: 0.8pt dashed #999; border-radius: 2mm; margin-bottom: 2mm; display: flex; align-items: center; justify-content: center; color: #aaa; font-size: 9pt; }
    .fuss { margin-top: 6mm; font-size: 8pt; color: #666; }
    .summe td { font-weight: 600; background: #f6f7f9; }
    .hinweis { font-size: 8.5pt; color: #555; margin-top: 3mm; }`;

  function seite(titel, plan, fahrt, inhalt, hinweis, quer) {
    return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>${esc(titel)}</title><style>${CSS}${quer ? '@page { size: A4 landscape; }' : ''}</style></head><body>
      <div class="kopf"><div><div class="schule">${esc(plan.schule)}</div><h1>${esc(titel)}</h1></div>
      <div class="rechts">${esc(fahrt.name)}${fahrt.ziel ? ' · ' + esc(fahrt.ziel) : ''}<br>${esc(zeitraum(fahrt))}</div></div>
      ${inhalt}
      <div class="fuss">Erstellt am ${heute()}${plan.lehrkraft ? ' von ' + esc(plan.lehrkraft) : ''}. ${esc(hinweis || 'Enthält personenbezogene Daten: nur für den angegebenen Zweck verwenden, nicht weitergeben und nach der Fahrt vernichten.')}</div>
      </body></html>`;
  }

  const teilnehmende = (fahrt) => sortiert(fahrt.schueler.filter((s) => s.teilnahme === 'ja'));
  const begleitung = (f) => String(f.begleitung || '').split(/[\n;]+/).map((s) => s.trim()).filter(Boolean);

  function eckdaten(f) {
    const z = [
      ['Ziel', f.ziel], ['Unterkunft', f.unterkunft], ['Zeitraum', zeitraum(f)], ['Abfahrt', f.abfahrt],
      ['Rückkehr', f.rueckkehr], ['Veranstalter', f.veranstalter], ['Begleitung', begleitung(f).join(', ')]
    ].filter(([, v]) => v);
    return `<dl>${z.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  }

  // 1. Teilnehmerliste zur Genehmigung durch die Schulleitung (Layout nach Vorlage der Schule)
  function schuleGenitiv(name) {
    const n = String(name || '').trim();
    if (!n) return '';
    const m = /^(Gymnasium|Gemeinschaftsschule|Schule|Grundschule|Realschule|Gesamtschule|Berufsschule)\b\s*(.*)$/i.exec(n);
    if (!m) return `– ${n}`;
    const g = /schule$/i.test(m[1]) ? `der ${m[1]}` : `des ${m[1]}s`;
    return `${g}${m[2] ? ' ' + m[2] : ''}`;
  }
  function ddmm(iso) { const [, mo, d] = String(iso || '').split('-'); return d && mo ? `${d}.${mo}.` : ''; }
  function teilnehmerliste(plan, fahrt, begleiter) {
    const tn = teilnehmende(fahrt);
    const bg = Array.isArray(begleiter) ? begleiter
      : begleitung(fahrt).map((t) => { const w = t.replace(/^(frau|herr)\s+/i, '').split(/\s+/); return { nachname: w.slice(-1)[0], vorname: w.slice(0, -1).join(' '), geburtsdatum: '' }; });
    const schule = (plan.dienststelle && plan.dienststelle.bezeichnung) || plan.schule || '';
    const von = fahrt.von && fahrt.bis && fahrt.von.slice(0, 4) === fahrt.bis.slice(0, 4) ? ddmm(fahrt.von) : dat(fahrt.von);
    const zeit = fahrt.von || fahrt.bis ? ` vom ${von} – ${dat(fahrt.bis || fahrt.von)}` : '';
    const u = String(fahrt.unterkunft || '').trim();
    const unterkunft = u ? (/hotel|haus|heim|gasthof|resort|camp|zentrum/i.test(u.split(/\s+/)[0]) ? ` in das ${u}` : ` (Unterkunft: ${u})`) : '';
    const zeile = (p, i) => `<tr><td class="nr">${i + 1}</td><td>${esc(p.nachname)}</td><td>${esc(p.vorname)}</td><td>${dat(p.geburtsdatum)}</td></tr>`;
    const klein = tn.length + bg.length > 30; // ab 30 Personen kompakter, damit z. B. 3 + 35 auf eine Seite passen
    const tabelle = (liste) => `<table class="tl"><colgroup><col style="width:10mm"><col style="width:32%"><col style="width:32%"><col></colgroup>
      <thead><tr><th>Nr.</th><th>Nachname</th><th>Vorname</th><th>Geburtsdatum</th></tr></thead><tbody>${liste.map(zeile).join('')}</tbody></table>`;
    return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Teilnehmerliste</title><style>${CSS}
      @page { size: A4; margin: 10mm 12mm 10mm; }
      body { font-size: 10pt; line-height: 1.25; } p { margin: 0 0 1.5mm; }
      .tl { margin: 0.5mm 0 3mm; font-size: ${klein ? 9 : 9.5}pt; line-height: 1.15; } .tl th, .tl td { border: 0.6pt solid #000; padding: ${klein ? '0.45mm' : '0.6mm'} 1.5mm; }
      .tl th { background: none; } .tl td.nr { color: #000; } .tl tbody tr:nth-child(even) td { background: #d9d9d9; }
      .gen { margin-top: 3mm; page-break-inside: avoid; } .gen .linie { margin-top: 14mm; width: 95mm; border-top: 0.8pt solid #000; padding-top: 1mm; }
      </style></head><body>
      <p>Teilnehmerliste ${esc(schuleGenitiv(schule))}</p>
      <p>Für die ${esc(fahrt.name || 'Fahrt')}${esc(zeit)}${fahrt.ziel ? ' nach ' + esc(fahrt.ziel) : ''}${esc(unterkunft)}:</p>
      <p>Begleiterinnen und Begleiter</p>${tabelle(bg)}
      <p>Schülerinnen und Schüler</p>${tabelle(tn)}
      <div class="gen">Genehmigt durch die Schulleitung:<div class="linie">Datum, Unterschrift, Schulstempel</div></div>
      </body></html>`;
  }

  // 2. Teilnehmerdaten für die Reiseversicherung
  function versicherung(plan, fahrt) {
    const tn = teilnehmende(fahrt);
    const zeilen = tn.map((s, i) => `<tr><td class="nr">${i + 1}</td><td>${esc(s.nachname)}</td><td>${esc(s.vorname)}</td><td>${dat(s.geburtsdatum)}</td><td>${esc(GESCHLECHT[s.geschlecht] || '')}</td></tr>`).join('');
    const bg = begleitung(fahrt).map((n, i) => `<tr><td class="nr">${tn.length + i + 1}</td><td colspan="4">${esc(n)} (Begleitperson)</td></tr>`).join('');
    const kopf = [['Versicherung', fahrt.versicherung], ['Vertrags-/Buchungsnr.', fahrt.versicherungsnummer], ['Reisezeitraum', zeitraum(fahrt)], ['Reiseziel', fahrt.ziel]].filter(([, v]) => v);
    const inhalt = `<dl>${kopf.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <table><thead><tr><th class="nr">Nr.</th><th>Nachname</th><th>Vorname</th><th>Geburtsdatum</th><th>Geschl.</th></tr></thead><tbody>${zeilen}${bg}</tbody></table>
      <p>Versicherte Personen: <b>${tn.length + begleitung(fahrt).length}</b></p>`;
    return seite('Teilnehmerdaten Reiseversicherung', plan, fahrt, inhalt);
  }

  // 3. Teilnehmerdaten für den Skiverleih
  function skimaterial(plan, fahrt) {
    const tn = teilnehmende(fahrt);
    const ja = (b) => (b ? '✓' : '–');
    const zeilen = tn.map((s, i) => {
      const m = s.material || {};
      return `<tr><td class="nr">${i + 1}</td><td>${esc(s.nachname)}, ${esc(s.vorname)}</td><td>${esc(GESCHLECHT[s.geschlecht] || '')}</td><td>${esc(s.sportart)}</td><td>${esc(s.koennen)}</td>
        <td class="n">${esc(s.groesse)}</td><td class="n">${esc(s.gewicht)}</td><td class="n">${esc(s.schuhgroesse)}</td><td class="n">${esc(s.kopfumfang)}</td>
        <td>${ja(m.brett)}</td><td>${ja(m.schuhe)}</td><td>${ja(m.stoecke)}</td><td>${ja(m.helm)}</td></tr>`;
    }).join('');
    const z = (f) => tn.filter((s) => (s.material || {})[f]).length;
    const inhalt = `<dl>${[['Skiverleih', fahrt.skiverleih], ['Zeitraum', zeitraum(fahrt)], ['Ziel', fahrt.ziel]].filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <table><thead><tr><th class="nr">Nr.</th><th>Name</th><th>G.</th><th>Sportart</th><th>Können</th><th class="n">Größe cm</th><th class="n">Gew. kg</th><th class="n">Schuh</th><th class="n">Kopf cm</th>
      <th>Ski/ Board</th><th>Schuhe</th><th>Stöcke</th><th>Helm</th></tr></thead><tbody>${zeilen}
      <tr class="summe"><td></td><td colspan="8">Leihmaterial gesamt</td><td>${z('brett')}</td><td>${z('schuhe')}</td><td>${z('stoecke')}</td><td>${z('helm')}</td></tr></tbody></table>`;
    return seite('Teilnehmerdaten Skimaterial', plan, fahrt, inhalt, '', true);
  }

  // 4. Abrechnung (Übersicht)
  function abrechnung(plan, fahrt, erg, A) {
    const r = fahrt.rechnungen.map((x) => `<tr><td>${dat(x.datum)}</td><td>${esc(x.titel)}${x.gutschrift ? ' (Gutschrift)' : ''}${x.geplant ? ' <i>(geplant, noch ohne Rechnung)</i>' : ''}</td><td>${x.fuer === 'einzeln' ? `${(x.schuelerIds || []).length} SuS${x.jeSus ? ` je ${A.euro(x.betragCent)}` : ''}` : x.fuer === 'individuell' ? `eigener Betrag je SuS (${Object.values(x.betraege || {}).filter(Boolean).length})` : x.fuer && x.fuer !== 'alle' ? `alle ${esc(x.fuer)}` : 'alle'}</td><td class="n">${A.euro((x.gutschrift ? -1 : 1) * A.gesamtCent(x, fahrt))}</td></tr>`).join('');
    const p = sortiert(erg.liste.map((z) => ({ ...z.schueler, _z: z }))).map((s, i) => {
      const z = s._z;
      return `<tr><td class="nr">${i + 1}</td><td>${esc(s.nachname)}, ${esc(s.vorname)}</td><td class="n">${A.euro(z.einzahlungCent)}</td><td class="n">${A.euro(z.kostenCent)}</td>
        <td class="n">${z.rueckzahlungCent >= 0 ? A.euro(z.rueckzahlungCent) : ''}</td><td class="n">${z.rueckzahlungCent < 0 ? A.euro(-z.rueckzahlungCent) : ''}</td>
        <td class="iban">${s.amt ? `Amt: ${esc(s.amtName || '–')}` : z.rueckzahlungCent > 0 ? esc(s.iban || '') + (s.kontoinhaber ? `<br>${esc(s.kontoinhaber)}` : '') : ''}${s.rueckCent ? `<br>${A.euro(s.rueckCent)} überwiesen${s.rueckDatum ? ` am ${dat(s.rueckDatum)}` : ''}` : ''}</td></tr>`;
    }).join('');
    const inhalt = `<h2 style="font-size:12pt">Rechnungen und Gutschriften</h2>
      <table><thead><tr><th>Datum</th><th>Posten</th><th>für</th><th class="n">Betrag</th></tr></thead><tbody>${r}
      <tr class="summe"><td colspan="3">Summe${erg.summeGeplant ? ' (inkl. geplanter Ausgaben)' : ''}</td><td class="n">${A.euro(erg.summeRechnungen + erg.summeGeplant)}</td></tr></tbody></table>
      <h2 style="font-size:12pt;margin-top:6mm">Je Schülerin/Schüler</h2>
      <table><thead><tr><th class="nr">Nr.</th><th>Name</th><th class="n">Eingezahlt</th><th class="n">Kosten</th><th class="n">Rückzahlung</th><th class="n">Nachzahlung</th><th>IBAN (Rückzahlung) bzw. Amt</th></tr></thead><tbody>${p}
      <tr class="summe"><td></td><td>Summe</td><td class="n">${A.euro(erg.summeEinzahlungen)}</td><td class="n"></td><td class="n">${A.euro(erg.summeRueckzahlung)}</td><td class="n">${A.euro(erg.summeNachzahlung)}</td><td></td></tr></tbody></table>
      ${erg.summeGeplant ? `<p class="hinweis"><b>Vorläufig:</b> enthält geplante Ausgaben von ${A.euro(erg.summeGeplant)}, für die noch keine Rechnung vorliegt. Rück- und Nachzahlungen sind voraussichtliche Werte.</p>` : ''}
      <p>Einzahlungen ${A.euro(erg.summeEinzahlungen)} − Rechnungen ${A.euro(erg.summeRechnungen)}${erg.summeGeplant ? ` − geplant ${A.euro(erg.summeGeplant)}` : ''} = Kassenstand ${A.euro(erg.kasseErwartet)}.
      Nach Rück- und Nachzahlungen verbleiben <b>${A.euro(erg.rest)}</b> (Rundungsrest, höchstens ${Math.max(erg.personen - 1, 0)} Cent bei ${erg.personen} Personen).</p>
      <div class="stempel"><div><div class="feld"></div>Ort, Datum</div><div><div class="feld"></div>Unterschrift Fahrtleitung</div></div>`;
    return seite('Abrechnung', plan, fahrt, inhalt);
  }

  // 5. Zimmeraufteilung
  // Zimmer: je eine Seite Jungen- und Mädchenzimmer, nur Vornamen (bei gleichen Vornamen + Initial)
  function zimmer(plan, fahrt) {
    const tn = teilnehmende(fahrt);
    const zi = fahrt.zimmer || [];
    const anzahl = {};
    for (const s of tn) { const v = (s.vorname || '').trim().toLowerCase(); anzahl[v] = (anzahl[v] || 0) + 1; }
    const ruf = (s) => { const v = (s.vorname || '').trim(); return v && anzahl[v.toLowerCase()] > 1 && s.nachname ? `${v} ${s.nachname.trim()[0]}.` : v || s.nachname || ''; };
    const block = (z) => {
      const l = tn.filter((s) => s.zimmerId === z.id).sort((a, b) => ruf(a).localeCompare(ruf(b), 'de'));
      return `<div class="zi"><div class="zikopf"><b>Zimmer ${esc(z.name)}</b><span>${l.length}${z.betten ? ' / ' + esc(z.betten) : ''} Betten${z.notiz ? ' · ' + esc(z.notiz) : ''}</span></div>
        <ul>${l.map((s) => `<li>${esc(ruf(s))}</li>`).join('') || '<li class="leer">leer</li>'}</ul></div>`;
    };
    const gruppen = [['m', 'Jungenzimmer'], ['w', 'Mädchenzimmer'], ['', 'Weitere Zimmer']]
      .map(([art, titel]) => [titel, zi.filter((z) => (z.art || '') === art)])
      .filter(([titel, l]) => l.length || titel !== 'Weitere Zimmer');
    const css = `<style>.zigrid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4mm}.zi{border:0.6pt solid #888;border-radius:2mm;padding:2mm 3mm;page-break-inside:avoid}
      .zikopf{display:flex;justify-content:space-between;border-bottom:0.6pt solid #ccc;margin-bottom:1mm}.zikopf span{color:#555;font-size:9pt}
      .zi ul{margin:1mm 0 0;padding-left:5mm;font-size:12pt;line-height:1.5}.leer{color:#999;list-style:none}.zh{font-size:14pt;margin:0 0 3mm}</style>`;
    const seiten = gruppen.map(([titel, l], i) => `<div style="${i ? 'page-break-before:always' : ''}"><h2 class="zh">${titel}</h2>
      ${l.length ? `<div class="zigrid">${l.map(block).join('')}</div>` : '<p class="hinweis">Keine Zimmer dieser Art angelegt.</p>'}</div>`);
    const ohne = tn.filter((s) => !zi.some((z) => z.id === s.zimmerId)).length;
    return seite('Zimmeraufteilung', plan, fahrt, css + seiten.join('') + (ohne ? `<p class="hinweis">${ohne} Teilnehmende noch ohne Zimmer.</p>` : ''));
  }

  // 5b. Leere Zimmerliste zum handschriftlichen Eintragen (keine Namen)
  function zimmerLeer(plan, fahrt) {
    const zi = fahrt.zimmer || [];
    const block = (z) => {
      const n = Math.max(1, parseInt(z.betten, 10) || 4);
      return `<div class="zi"><div class="zikopf"><b>Zimmer ${esc(z.name)}</b><span>${n} ${n === 1 ? 'Bett' : 'Betten'}${z.notiz ? ' · ' + esc(z.notiz) : ''}</span></div>
        <ol>${Array.from({ length: n }, () => '<li></li>').join('')}</ol></div>`;
    };
    const gruppen = [['m', 'Jungenzimmer'], ['w', 'Mädchenzimmer'], ['', 'Weitere Zimmer']]
      .map(([art, titel]) => [titel, zi.filter((z) => (z.art || '') === art)])
      .filter(([titel, l]) => l.length || titel !== 'Weitere Zimmer');
    const css = `<style>.zigrid{display:grid;grid-template-columns:1fr 1fr;gap:5mm}.zi{border:0.8pt solid #444;border-radius:2mm;padding:2mm 3mm;page-break-inside:avoid}
      .zikopf{display:flex;justify-content:space-between;border-bottom:0.8pt solid #444;margin-bottom:1mm;font-size:12pt}.zikopf span{font-size:11pt}
      .zi ol{margin:0;padding-left:6mm}.zi li{height:8mm;border-bottom:0.5pt solid #999}.zh{font-size:14pt;margin:0 0 3mm}</style>`;
    const seiten = gruppen.map(([titel, l], i) => `<div style="${i ? 'page-break-before:always' : ''}"><h2 class="zh">${titel} (${l.length} Zimmer, ${l.reduce((a, z) => a + (parseInt(z.betten, 10) || 4), 0)} Betten)</h2>
      ${l.length ? `<div class="zigrid">${l.map(block).join('')}</div>` : '<p class="hinweis">Keine Zimmer dieser Art angelegt.</p>'}</div>`);
    return seite('Zimmerliste zum Eintragen', plan, fahrt, css + seiten.join(''), 'Zum handschriftlichen Eintragen. Ausgefüllt enthält die Liste personenbezogene Daten: nach der Fahrt vernichten.');
  }

  // 6. Gruppenliste nach Sportart (Ski / Snowboard), je Sportart eine Seite
  function sportarten(plan, fahrt, nur) {
    const tn = teilnehmende(fahrt);
    const arten = nur ? [nur] : ['Ski', 'Snowboard'];
    const seiten = arten.map((a, i) => {
      const l = a === 'ohne' ? tn.filter((s) => !s.sportart) : tn.filter((s) => s.sportart === a);
      const zeilen = l.map((s, j) => `<tr><td class="nr">${j + 1}</td><td>${esc(s.nachname)}</td><td>${esc(s.vorname)}</td><td>${esc(s.klasse)}</td><td>${esc(s.koennen)}</td><td></td></tr>`).join('');
      return `<div style="${i ? 'page-break-before:always' : ''}"><h2 style="font-size:13pt;margin:0 0 2mm">${a === 'ohne' ? 'Ohne Angabe' : esc(a)} – ${l.length} Teilnehmende</h2>
        <table><thead><tr><th class="nr">Nr.</th><th>Nachname</th><th>Vorname</th><th>Klasse</th><th>Können</th><th style="width:35%">Notiz / Gruppe</th></tr></thead><tbody>${zeilen}</tbody></table></div>`;
    });
    const ohne = tn.filter((s) => !s.sportart).length;
    const titel = nur && nur !== 'ohne' ? `Teilnehmerliste ${nur}` : 'Teilnehmerliste nach Sportart';
    return seite(titel, plan, fahrt, seiten.join('') + (!nur && ohne ? `<p class="hinweis">${ohne} Teilnehmende ohne Angabe zur Sportart sind nicht enthalten.</p>` : ''));
  }

  // Verpflegung (für die Unterkunft)
  function verpflegung(plan, fahrt) {
    const tn = teilnehmende(fahrt);
    const vegan = tn.filter((s) => s.vegan), veg = tn.filter((s) => s.vegetarisch && !s.vegan);
    const mit = tn.filter((s) => s.vegan || s.vegetarisch || s.essen);
    const inhalt = `${eckdaten(fahrt)}
      <table style="width:auto;margin-bottom:6mm"><tbody>
        <tr><td>Teilnehmende Schülerinnen und Schüler</td><td class="n"><b>${tn.length}</b></td></tr>
        <tr><td>davon vegetarisch</td><td class="n"><b>${veg.length}</b></td></tr>
        <tr><td>davon vegan</td><td class="n"><b>${vegan.length}</b></td></tr>
        <tr><td>ohne besondere Kost</td><td class="n"><b>${tn.length - veg.length - vegan.length}</b></td></tr>
        ${begleitung(fahrt).length ? `<tr><td>Begleitpersonen</td><td class="n"><b>${begleitung(fahrt).length}</b></td></tr>` : ''}
      </tbody></table>
      ${mit.length ? `<table><thead><tr><th class="nr">Nr.</th><th>Name</th><th>Kost</th><th>Hinweis</th></tr></thead><tbody>
        ${mit.map((s, i) => `<tr><td class="nr">${i + 1}</td><td>${esc(s.nachname)}, ${esc(s.vorname)}</td><td>${s.vegan ? 'vegan' : s.vegetarisch ? 'vegetarisch' : ''}</td><td>${esc(s.essen || '')}</td></tr>`).join('')}</tbody></table>` : '<p>Keine besonderen Essenswünsche.</p>'}`;
    return seite('Verpflegung', plan, fahrt, inhalt);
  }

  // Genehmigungsschreiben der Schulleitung (Briefform)
  function genehmigung(plan, fahrt, g) {
    const d = plan.dienststelle || {};
    const zeit = [fahrt.von, fahrt.bis].filter(Boolean).map((x) => dat(x)).join(' – ');
    const absatz = `Hiermit genehmige ich die offizielle Schulveranstaltung ${esc(g.gruppe || '')} vom ${esc(zeit)} nach ${esc(fahrt.ziel || '')}${fahrt.unterkunft ? ` in die Unterkunft ${esc(fahrt.unterkunft)}` : ''}.${g.betreuer ? ` Verantwortliche Betreuer werden ${esc(g.betreuer)} sein.` : ''}`;
    return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>${esc(g.titel)}</title><style>
      @page { size: A4; margin: 20mm 22mm 20mm 25mm; }
      body { font: 11.5pt/1.5 "Segoe UI", system-ui, -apple-system, Arial, sans-serif; color: #111; margin: 0; }
      .kopf { display: flex; justify-content: space-between; border-bottom: 1px solid #999; padding-bottom: 4mm; }
      .schule { font-size: 15pt; font-weight: 700; }
      .adr { font-size: 10pt; color: #333; }
      .datum { text-align: right; margin: 12mm 0 20mm; }
      h1 { font-size: 14pt; margin: 0; }
      .unter { font-size: 12pt; margin: 0 0 12mm; }
      .text { max-width: 150mm; }
      .sig { margin-top: 28mm; }
      .linie { border-top: 1px solid #111; width: 85mm; margin-top: 22mm; padding-top: 1.5mm; font-size: 10pt; }
    </style></head><body>
      <div class="kopf"><div><div class="schule">${esc(d.bezeichnung || plan.schule || '')}</div>
        <div class="adr">${[d.strasse, d.plzOrt].filter(Boolean).map(esc).join('<br>')}</div></div>
        <div class="adr" style="text-align:right">${d.telefon ? `Telefon: ${esc(d.telefon)}<br>` : ''}${d.email ? `E-Mail: ${esc(d.email)}` : ''}</div></div>
      <div class="datum">${esc(g.datum || '')}</div>
      <h1>${esc(g.titel || '')}</h1><p class="unter">${esc(g.untertitel || '')}</p>
      <p class="text">${absatz}</p>
      <div class="sig"><b>Genehmigt durch die Schulleitung:</b>${d.unterzeichner ? `<br>${esc(d.unterzeichner)}` : ''}
        <div class="linie">Datum, Unterschrift, Schulstempel</div></div>
    </body></html>`;
  }

  // Abrechnungsbriefe an die Eltern: eine Seite je Schüler/in
  function elternbriefe(plan, fahrt, briefe, opt, A) {
    const d = plan.dienststelle || {};
    const zeile = (t, c, fett) => `<tr${fett ? ' class="summe"' : ''}><td>${esc(t).replace(/\n/g, '<br>')}</td><td class="n">${A.euro(c)}</td></tr>`;
    // Doppelte Vornamen: Anfangsbuchstabe des Nachnamens anhängen („Anna B.“)
    const anzahl = {};
    for (const b of briefe) { const v = (b.schueler.vorname || '').trim().toLowerCase(); anzahl[v] = (anzahl[v] || 0) + 1; }
    const rufname = (s) => { const v = (s.vorname || '').trim(); return v && anzahl[v.toLowerCase()] > 1 && s.nachname ? `${v} ${s.nachname.trim()[0]}.` : v; };
    const seiten = briefe.map((b) => {
      const s = { ...b.schueler, vorname: rufname(b.schueler) };
      const kind = `${b.schueler.vorname || ""} ${b.schueler.nachname || ""}`.trim();
      const r = b.rueckzahlungCent;
      const vn = esc(s.vorname || kind);
      const mit = s.teilnahme === undefined || s.teilnahme === 'ja'; // sonst: hat gezahlt, ist aber nicht mitgefahren
      const vorl = !!opt.vorlaeufig;
      const nochmal = '<p>Sobald alle Rechnungen da sind, bekommen Sie die endgültige Abrechnung.';
      const uebrig = mit ? 'Erfreulicherweise ist etwas Geld übrig geblieben: ' : '';
      const satz = (t) => (uebrig ? uebrig + t : t[0].toUpperCase() + t.slice(1));
      const ueberwiesen = r > 0 && (s.rueckCent || 0) >= r;
      let text;
      if (ueberwiesen) text = `<p>${satz(`den Betrag von <b>${A.euro(r)}</b> habe ich${s.rueckDatum ? ` am ${dat(s.rueckDatum)}` : ' bereits'} ${s.amt ? `an das zuständige Amt${s.amtName ? ` (${esc(s.amtName)})` : ''} zurückgezahlt` : 'auf das von Ihnen angegebene Konto überwiesen'}.`)}</p>`;
      else if (r > 0 && vorl) text = `<p>Nach jetzigem Stand ${s.amt ? `gehen voraussichtlich <b>${A.euro(r)}</b> an das zuständige Amt${s.amtName ? ` (${esc(s.amtName)})` : ''} zurück` : `bekommen Sie voraussichtlich <b>${A.euro(r)}</b> zurück`}.</p>${nochmal}${s.amt || (s.iban && A.ibanOk(s.iban)) ? '' : ' Für die Rückzahlung fehlt mir noch Ihre Bankverbindung. Schicken Sie mir Kontoinhaber/in und IBAN bitte kurz per Mail.'}</p>`;
      else if (r < 0 && vorl) text = `<p>Nach jetzigem Stand fehlen voraussichtlich noch <b>${A.euro(-r)}</b>.</p>${nochmal} Bitte überweisen Sie erst dann.</p>`;
      else if (vorl) text = `<p>Nach jetzigem Stand decken Ihre Zahlungen die Kosten genau.</p>${nochmal}</p>`;
      else if (r > 0 && s.amt) text = `<p>Da die Kosten für ${vn} über das zuständige Amt${s.amtName ? ` (${esc(s.amtName)})` : ''} getragen werden, zahle ich den übrigen Betrag von <b>${A.euro(r)}</b> direkt dorthin zurück. Sie müssen dafür nichts weiter tun.</p>`;
      else if (r > 0 && s.iban && A.ibanOk(s.iban)) text = `<p>${satz(`den Betrag von <b>${A.euro(r)}</b> überweise ich Ihnen in den nächsten Tagen auf das von Ihnen angegebene Konto (IBAN ${esc(A.ibanFormat(s.iban))}${s.kontoinhaber ? `, ${esc(s.kontoinhaber)}` : ''}).`)} Sollte sich Ihre Bankverbindung inzwischen geändert haben, geben Sie mir bitte kurz Bescheid.</p>`;
      else if (r > 0) text = `<p>${uebrig}Sie bekommen <b>${A.euro(r)}</b> zurück. Damit ich Ihnen den Betrag überweisen kann, fehlt mir noch Ihre Bankverbindung. Schicken Sie mir Kontoinhaber/in und IBAN bitte kurz per Mail oder geben Sie ${vn} den ausgefüllten Abschnitt unten mit.</p>
        <div class="ruecklauf"><b>Rückzahlung ${esc(opt.titel || '')} – ${esc(kind)}</b><br>
        <div class="feld">Kontoinhaber/in</div><div class="feld">IBAN</div></div>`;
      else if (r < 0) text = `<p>Leider haben die bisherigen Zahlungen die Kosten nicht ganz gedeckt. Ich möchte Sie daher bitten, den fehlenden Betrag von <b>${A.euro(-r)}</b> ${d.kontoIban ? `auf das Konto ${esc(A.ibanFormat(d.kontoIban))}${d.kontoInhaber ? ` (${esc(d.kontoInhaber)})` : ''}` : 'auf das Schulkonto'} mit dem Verwendungszweck „Nachzahlung ${esc(fahrt.name)} ${esc(kind)}“ zu überweisen. Vielen Dank!</p>`;
      else text = '<p>Ihre Zahlungen decken die Kosten genau, es ergibt sich also weder eine Rück- noch eine Nachzahlung.</p>';
      const kv = esc(s.vorname || 'Ihr Kind');
      const stand = vorl ? 'Einzelne Rechnungen stehen noch aus, deshalb ist dies eine vorläufige Abrechnung.' : 'Inzwischen liegen alle Rechnungen vor, sodass ich Ihnen heute die Abrechnung schicken kann.';
      const einleitung = mit ? `ich hoffe, ${kv} hat die ${esc(fahrt.name)} genauso genossen wie wir! ${stand} Für ${kv} sind folgende Kosten entstanden:`
        : `leider konnte ${kv} an der ${esc(fahrt.name)} nicht teilnehmen. ${stand} ${b.kostenCent ? `Für ${kv} sind dennoch folgende Kosten entstanden:` : `Für ${kv} sind keine Kosten entstanden.`}`;
      return `<section class="brief">
        <div class="kopf"><div><div class="schule">${esc(d.bezeichnung || plan.schule || '')}</div><div class="adr">${[d.strasse, d.plzOrt].filter(Boolean).map(esc).join(' · ')}</div></div><div class="adr" style="text-align:right">${esc(opt.datum || '')}</div></div>
        <h1>${esc(opt.titel || '')}</h1>
        <p>Liebe Eltern von ${esc(s.vorname || kind)},</p>
        <p>${einleitung}</p>
        <table class="kosten"><tbody>${b.posten.map((p) => zeile(p.titel, p.cent)).join('')}${zeile('Gesamtkosten', b.kostenCent, true)}
          ${zeile('Von Ihnen gezahlt', b.einzahlungCent)}${zeile(r >= 0 ? 'Differenz (Rückzahlung)' : 'Differenz (Nachzahlung)', Math.abs(r), true)}</tbody></table>
        ${text}
        <p>${esc(opt.schluss || '')}</p>
        <p>Vielen Dank für Ihre Unterstützung rund um die Fahrt!</p>
        <p>Herzliche Grüße</p><p class="name">${esc(plan.lehrkraft || '')}</p>
      </section>`;
    }).join('');
    return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>${esc(opt.titel || 'Abrechnung')}</title><style>
      @page { size: A4; margin: 18mm 22mm 18mm 25mm; }
      body { font: 11pt/1.45 "Segoe UI", system-ui, -apple-system, Arial, sans-serif; color: #111; margin: 0; }
      .brief { page-break-after: always; } .brief:last-child { page-break-after: auto; }
      .kopf { display: flex; justify-content: space-between; border-bottom: 1px solid #999; padding-bottom: 3mm; margin-bottom: 10mm; }
      .schule { font-size: 14pt; font-weight: 700; } .adr { font-size: 9.5pt; color: #333; }
      h1 { font-size: 14pt; margin: 0 0 6mm; }
      table.kosten { width: 100%; border-collapse: collapse; margin: 4mm 0 6mm; }
      table.kosten td { padding: 1.6mm 2mm; border-bottom: 0.5pt solid #bbb; vertical-align: top; }
      table.kosten td.n { text-align: right; white-space: nowrap; width: 32mm; }
      table.kosten tr.summe td { font-weight: 700; border-top: 1pt solid #111; }
      .ruecklauf { border: 1pt dashed #666; padding: 4mm; margin: 6mm 0; }
      .ruecklauf .feld { border-bottom: 0.6pt solid #111; height: 9mm; margin-top: 3mm; font-size: 8.5pt; color: #555; display: flex; align-items: flex-end; }
      .name { margin-top: 10mm; }
    </style></head><body>${seiten}</body></html>`;
  }

  const api = { elternbriefe, verpflegung, genehmigung, teilnehmerliste, versicherung, skimaterial, abrechnung, zimmer, zimmerLeer, sportarten, esc, dat };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KfPdf = api;
})(typeof window !== 'undefined' ? window : globalThis);
