// Klassenfahrten – Oberfläche
/* global KfVorlagen, KfAbrechnung, KfImport, KfPdf */
(function () {
  const V = KfVorlagen, A = KfAbrechnung, I = KfImport, P = KfPdf;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = P.esc;
  const api = async (n, ...a) => {
    try { return await window.api.call(n, ...a); }
    catch (e) {
      const m = /^\[([A-Z]+)\] ([\s\S]*)$/.exec(String(e.message || ''));
      if (!m) throw e;
      const x = new Error(m[2]); x.code = m[1]; throw x;
    }
  };

  let plan = null, pfad = '', tab = 'ueberblick', sperrModus = 'passwort', filterTn = 'alle', skiSpalten = true;

  // ---------- Hilfen ----------
  function toast(t, ms = 2600) {
    const el = $('#toast'); el.textContent = t; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, ms);
  }
  const fehler = (e) => { if (e && e.abbruch) return; toast('Fehler: ' + (e.message || e), 5000); };
  const fahrt = () => plan.fahrten.find((f) => f.id === plan.aktiv) || plan.fahrten[0];
  const heuteIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const name = (s) => `${s.nachname}, ${s.vorname}`;
  const sortName = (a, b) => (a.nachname || '').localeCompare(b.nachname || '', 'de') || (a.vorname || '').localeCompare(b.vorname || '', 'de');
  const dateiname = (t) => `${t} ${fahrt().name}${fahrt().von ? ' ' + fahrt().von.slice(0, 4) : ''}`;

  // ---------- Speichern ----------
  // aenderung/gesichert: Zähler der letzten Änderung bzw. des zuletzt gespeicherten Stands. Ungleich = es gibt
  // Ungespeichertes; dann wird weder gesperrt noch geschlossen noch eine andere Planung geöffnet, ohne nachzufragen.
  const NEUVERSUCH = 15000;
  let speicherTimer = null, laeuft = null, konflikt = false, aenderung = 0, gesichert = 0, speicherFehler = '';
  const ungespeichert = () => !!plan && aenderung !== gesichert;
  function geaendert() {
    aenderung++;
    if (!speicherFehler) $('#speicherStatus').textContent = 'Ungespeicherte Änderungen …';
    clearTimeout(speicherTimer);
    speicherTimer = setTimeout(() => speichern(), 3000); // seltener speichern schont Cloud-Ordner; beim Verlassen des Fensters sofort
  }
  function zeigeSpeicherstand() {
    $('#konflikt').hidden = !konflikt;
    $('#speicherfehler').hidden = !speicherFehler || konflikt;
    $('#speicherfehlerText').textContent = speicherFehler;
  }
  // Nach Öffnen, Sperren oder Verwerfen: kein offener Speicherstand mehr
  function speicherstandZuruecksetzen() {
    clearTimeout(speicherTimer); speicherTimer = null;
    gesichert = aenderung; konflikt = false; speicherFehler = '';
    $('#speicherStatus').textContent = '';
    zeigeSpeicherstand();
  }
  // Gibt true zurück, wenn danach alles gespeichert ist.
  async function speichern(erzwingen) {
    clearTimeout(speicherTimer); speicherTimer = null;
    while (laeuft) await laeuft;
    if (!plan || !$('#sperre').hidden) return true;
    if (konflikt && !erzwingen) return false;
    if (!ungespeichert() && !erzwingen) return true;
    const nr = aenderung;
    laeuft = (async () => {
      try {
        await api('speichern', plan, !!erzwingen);
        gesichert = nr; konflikt = false; speicherFehler = '';
        const d = new Date();
        $('#speicherStatus').textContent = `✓ verschlüsselt gespeichert ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      } catch (e) {
        if (e.code === 'KONFLIKT') { konflikt = true; $('#speicherStatus').textContent = '⚠ Nicht gespeichert: Konflikt'; }
        else {
          speicherFehler = e.message; $('#speicherStatus').textContent = '⚠ Nicht gespeichert';
          clearTimeout(speicherTimer); speicherTimer = setTimeout(() => speichern(), NEUVERSUCH);
        }
      } finally { laeuft = null; zeigeSpeicherstand(); }
    })();
    await laeuft;
    return !ungespeichert();
  }
  // Vor Sperren/Schließen: auch die Eingabe im gerade aktiven Feld übernehmen (löst dessen change-Ereignis aus)
  function eingabeUebernehmen() {
    const el = document.activeElement;
    if (el && $('#main').contains(el) && el.blur) el.blur();
  }
  const verwerfenFragen = (was, knopf, fn) => dialog('Änderungen sind nicht gespeichert', `
      <p>${konflikt ? 'Die Planung wurde inzwischen auf einem anderen Gerät geändert.' : `Das Speichern ist fehlgeschlagen: ${esc(speicherFehler)}`}</p>
      <p>Wenn du jetzt ${was}, gehen deine letzten Änderungen verloren.</p>
      <p class="muted small">Mit „Zurück“ bleibt die Planung offen. ${konflikt ? 'Oben kannst du dann wählen, welche Fassung gilt.' : 'Das Speichern wird automatisch erneut versucht; über „Datei …“ → „Speicherort ändern“ kannst du sie an einem anderen Ort sichern.'}</p>`,
  [['Zurück', 'primary'], [knopf, 'danger', fn]]);
  // Änderungen von anderen Geräten (iCloud o. ä.) übernehmen, wenn hier nichts Ungespeichertes ist.
  // Während ein Dialog offen ist oder gerade getippt wird, nicht neu laden – die Eingabe ginge sonst verloren.
  function eingabeOffen() {
    const el = document.activeElement;
    return $('#dlg').open || !!document.querySelector('dialog.empf')
      || !!(el && $('#main').contains(el) && /^(INPUT|TEXTAREA)$/.test(el.tagName) && !['checkbox', 'radio'].includes(el.type) && el.value !== el.defaultValue);
  }
  async function fremdPruefen() {
    if (!plan || !$('#sperre').hidden || konflikt || laeuft || eingabeOffen()) return;
    try {
      const r = await api('pruefen');
      if (!r.geaendert || !plan || laeuft || eingabeOffen()) return;
      if (ungespeichert()) { konflikt = true; zeigeSpeicherstand(); return; }
      if (r.passwort) { plan = null; $('#main').innerHTML = ''; await api('sperren'); return zeigeSperre('passwort', `Datei: ${pfad}`, 'Die Datei wurde auf einem anderen Gerät mit neuem Passwort gespeichert.'); }
      plan = migriere(r.plan); await api('uebernehmen', r.hash);
      render(); toast('Neuere Fassung von einem anderen Gerät geladen.');
    } catch (e) { /* Datei gerade nicht lesbar (Synchronisation) – später erneut */ }
  }
  window.addEventListener('focus', fremdPruefen);
  setInterval(fremdPruefen, 20000);
  $('#btnKonfBehalten').onclick = () => speichern(true);
  $('#btnKonfLaden').onclick = async () => {
    try {
      const r = await api('pruefen');
      if (!r.geaendert) { konflikt = false; zeigeSpeicherstand(); speichern(); return; }
      speicherstandZuruecksetzen();
      if (r.plan) { plan = migriere(r.plan); await api('uebernehmen', r.hash); render(); toast('Andere Fassung geladen.'); }
      else if (r.passwort) { plan = null; $('#main').innerHTML = ''; await api('sperren'); zeigeSperre('passwort', `Datei: ${pfad}`); }
    } catch (e) { fehler(e); }
  };
  // Fenster schließen: ausstehende Änderungen erst speichern, dann schließen. Klappt das nicht, bleibt das Fenster offen.
  let darfSchliessen = false;
  window.addEventListener('beforeunload', (e) => {
    if (darfSchliessen) return;
    eingabeUebernehmen();
    if (!ungespeichert() && !laeuft) return;
    e.preventDefault(); e.returnValue = false;
    speichern().then((ok) => {
      if (ok) { darfSchliessen = true; window.close(); return; }
      verwerfenFragen('schließt', 'Trotzdem schließen', () => { darfSchliessen = true; window.close(); });
    });
  });
  $('#btnErneutSpeichern').onclick = () => speichern();
  window.addEventListener('blur', () => { if (speicherTimer) speichern(); });

  // ---------- Start / Sperre ----------
  // Sperren (Menü oder automatisch nach 15 Minuten ohne Eingabe): erst speichern, dann Schlüssel im Hauptprozess verwerfen
  const AUTO_LOCK = 15 * 60 * 1000;
  let letzteEingabe = Date.now();
  for (const ev of ['mousedown', 'keydown', 'wheel', 'touchstart', 'mousemove']) document.addEventListener(ev, () => { letzteEingabe = Date.now(); }, { passive: true, capture: true });
  async function sperrenJetzt(meldung, verwerfen) {
    if (!plan) return;
    if (!verwerfen) {
      eingabeUebernehmen();
      // Nicht gespeichert: nie einfach sperren. Automatisch → offen lassen (Warnung oben), sonst nachfragen.
      if (!(await speichern())) {
        if (!meldung) verwerfenFragen('sperrst', 'Trotzdem sperren', () => sperrenJetzt('', true));
        return;
      }
    }
    await api('sperren');
    speicherstandZuruecksetzen(); plan = null; ohneVerschl = false; $('#main').innerHTML = '';
    if ($('#dlg').open) $('#dlg').close();
    document.querySelectorAll('dialog.empf').forEach((d) => { d.close(); d.remove(); });
    zeigeSperre('passwort', `Datei: ${pfad}`, meldung);
  }
  setInterval(() => {
    if (plan && Date.now() - letzteEingabe > AUTO_LOCK) sperrenJetzt('Automatisch gesperrt nach 15 Minuten ohne Eingabe.').catch(() => {});
  }, 20000);
  function zeigeSperre(modus, text, fehlertext) {
    sperrModus = modus;
    $('#sperre').hidden = false;
    $('#sperrTitel').textContent = modus === 'neu' ? 'Neue Planung anlegen' : modus === 'code' ? 'Bestätigungscode' : 'Planung entsperren';
    const code = modus === 'code';
    $('#pw1Label').textContent = code ? 'Code aus der Authenticator-App' : 'Passwort';
    $('#pw1').type = code ? 'text' : 'password'; $('#pw1').inputMode = code ? 'numeric' : 'text';
    $('#pw1').autocomplete = code ? 'one-time-code' : 'off';
    $('#sperrText').textContent = text || '';
    $('#sperrFehler').hidden = !fehlertext; $('#sperrFehler').textContent = fehlertext || '';
    $('#pw2Zeile').hidden = modus !== 'neu';
    $('#btnSperrOk').textContent = modus === 'neu' ? 'Anlegen' : code ? 'Bestätigen' : 'Entsperren';
    $('#pw1').value = ''; $('#pw2').value = '';
    setTimeout(() => $('#pw1').focus(), 30);
  }
  function geoeffnet(p, pf) {
    plan = migriere(p); pfad = pf;
    speicherstandZuruecksetzen();
    $('#sperre').hidden = true;
    $('#pw1').value = ''; $('#pw2').value = ''; // Passwort nicht im (versteckten) Feld stehen lassen
    letzteEingabe = Date.now();
    $('#pfad').textContent = pfad; $('#pfad').title = 'Speicherort: ' + pfad + ' (klicken: im Ordner zeigen)';
    render();
  }
  function migriere(p) {
    if (!p || p.format !== 'klassenfahrten') throw new Error('Unbekanntes Dateiformat.');
    if (!Array.isArray(p.fahrten)) p.fahrten = [];
    V.ergaenzeFahrten(p);
    p.dienststelle ||= { bezeichnung: p.schule || '', ort: 'Lütjenburg' };
    p.lehrkraefte ||= [];
    for (const f of p.fahrten) {
      f.checkliste ||= []; f.schueler ||= []; f.einzahlungen ||= []; f.rechnungen ||= [];
      f.zimmer ||= []; f.raten ||= [];
      f.a1 ||= { einsatz: { bezeichnung: '', strasse: '', plzOrt: '', staat: '' }, personIds: [] };
    }
    if (!p.fahrten.some((f) => f.id === p.aktiv)) p.aktiv = p.fahrten[0].id;
    return p;
  }
  async function start() {
    try {
      const s = await api('start');
      pfad = s.pfad;
      if (s.status === 'geladen') return geoeffnet(s.plan, s.pfad);
      if (s.status === 'neu') return zeigeSperre('neu', `Es gibt noch keine Planung unter ${s.pfad}. Lege ein Passwort fest (${V.PASSWORT_REGEL}). Ohne Passwort kann die Datei nicht geöffnet werden – bitte gut aufbewahren.`);
      zeigeSperre('passwort', `Datei: ${s.pfad}`, s.meldung);
    } catch (e) { zeigeSperre('passwort', '', e.message); }
  }
  $('#btnSperrOk').onclick = async () => {
    const pw = $('#pw1').value;
    try {
      if (sperrModus === 'neu') {
        if (V.passwortFehler(pw)) throw new Error(V.passwortFehler(pw));
        if (pw !== $('#pw2').value) throw new Error('Die Passwörter stimmen nicht überein.');
        const p = V.neuerPlan(); p.aktiv = p.fahrten[0].id;
        const pf = await api('neu-anlegen', pw, p);
        geoeffnet(p, pf); toast('Neue Planung angelegt.');
      } else {
        $('#btnSperrOk').disabled = true;
        if (sperrModus === 'code') {
          const r = await api('zf-code', pw);
          geoeffnet(r.plan, r.pfad); ohneVerschl = false;
          if (r.notfall) setTimeout(() => toast(`Notfallcode verbraucht – noch ${r.notfallRest} übrig.${r.notfallRest < 3 ? ' Bitte unter Datei → „Zwei-Faktor …“ neue erzeugen.' : ''}`, 6000), 500);
          return;
        }
        const r = await api('entsperren', pw);
        if (r.zweiFaktor) return zeigeSperre('code', 'Gib den 6-stelligen Code aus deiner Authenticator-App ein (oder einen Notfallcode).');
        geoeffnet(r.plan, r.pfad);
        ohneVerschl = false;
        if (V.passwortFehler(pw)) setTimeout(() => toast(`Hinweis: Das Passwort der Planung erfüllt die neuen Regeln nicht (${V.PASSWORT_REGEL}). Bitte über Datei → „Passwort ändern …“ ändern.`), 800);
      }
    } catch (e) { $('#sperrFehler').hidden = false; $('#sperrFehler').textContent = e.message; }
    finally { $('#btnSperrOk').disabled = false; }
  };
  $('#pw1').onkeydown = $('#pw2').onkeydown = (e) => { if (e.key === 'Enter') $('#btnSperrOk').click(); };
  $('#btnAndereDatei').onclick = async () => {
    try { const r = await api('datei-waehlen'); if (r) { speicherstandZuruecksetzen(); plan = null; zeigeSperre('passwort', `Datei: ${r.pfad}`); } } catch (e) { fehler(e); }
  };
  $('#btnNeueDatei').onclick = async () => {
    try { const p = await api('neue-datei-ort'); if (p) { speicherstandZuruecksetzen(); plan = null; zeigeSperre('neu', `Neue Planung unter ${p}. Lege ein Passwort fest (${V.PASSWORT_REGEL}).`); } } catch (e) { fehler(e); }
  };
  $('#pfad').onclick = () => api('show-file', pfad).catch(fehler);

  // ---------- Datei-Menü ----------
  $('#btnSperren').onclick = () => sperrenJetzt().catch((e) => toast('Sperren nicht möglich: ' + e.message));
  $('#btnDatei').onclick = () => dialog('Datei', `
    <p class="muted small">Die Planung wird bei jeder Änderung automatisch verschlüsselt gespeichert (AES-256, Passwort).<br>Speicherort: <code>${esc(pfad)}</code></p>
    <div class="menue">
      <button type="button" data-m="unter">Speicherort ändern …</button><span class="muted small">Planung an einen neuen Ort (z. B. iCloud Drive) verschieben und dort weiterarbeiten.</span>
      <button type="button" data-m="oeffnen">Andere Planung öffnen …</button><span class="muted small">Vorhandene .kfp-Datei wählen.</span>
      <button type="button" data-m="neu">Neue Planung …</button><span class="muted small">Leere Planung in einer neuen Datei.</span>
      <button type="button" data-m="zf">Zwei-Faktor (Authenticator) …</button><span class="muted small">Beim Öffnen zusätzlich einen Code aus Google Authenticator o. Ä. abfragen.</span>
      <button type="button" data-m="pw">Passwort ändern …</button><span class="muted small"></span>
      <button type="button" data-m="sperren">Jetzt sperren</button><span class="muted small">Planung schließen, Passwort erneut eingeben.</span>
    </div>`, [['Schließen']], async (form) => {
    form.onclick = async (e) => {
      const m = e.target.dataset && e.target.dataset.m; if (!m) return;
      $('#dlg').close();
      try {
        if (m === 'sperren') return await sperrenJetzt();
        // „Speicherort ändern“ geht auch, wenn am bisherigen Ort nicht gespeichert werden kann
        if (!(await speichern()) && m !== 'unter') throw new Error('Deine letzten Änderungen sind noch nicht gespeichert. Bitte zuerst speichern (siehe Hinweis oben).');
        if (m === 'unter') { const p = await api('speichern-unter', plan); if (p) { speicherstandZuruecksetzen(); pfad = p; $('#pfad').textContent = p; toast('Gespeichert unter ' + p); } }
        if (m === 'oeffnen') $('#btnAndereDatei').click();
        if (m === 'neu') $('#btnNeueDatei').click();
        if (m === 'pw') passwortAendern();
        if (m === 'zf') zweiFaktor();
      } catch (err) { fehler(err); }
    };
  });
  // ---------- Zwei-Faktor (TOTP) ----------
  const notfallListe = (codes) => `<p><b>Notfallcodes</b> – jeder funktioniert genau einmal, falls das Handy fehlt. Jetzt ausdrucken oder notieren und sicher aufbewahren (nicht in derselben Cloud wie die Planung). Sie werden nicht noch einmal angezeigt.</p>
    <pre class="notfall">${codes.map(esc).join('\n')}</pre>`;
  async function zweiFaktor() {
    const st = await api('zf-status');
    if (!st.aktiv) {
      const s = await api('zf-start');
      return dialog('Zwei-Faktor einrichten', `
        <p>1. In Google Authenticator (oder Microsoft Authenticator, 1Password …) „Code hinzufügen“ → QR-Code scannen.</p>
        <p style="text-align:center"><img src="${esc(s.qr)}" alt="QR-Code" style="width:200px;height:200px;background:#fff;padding:6px;border-radius:6px"></p>
        <p class="muted small">Ohne Kamera: Schlüssel von Hand eingeben: <code>${esc(s.geheimnis)}</code> (zeitbasiert)</p>
        <label>2. Angezeigten 6-stelligen Code eingeben <input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></label>
        <p class="muted small">Danach fragt die App beim Öffnen nach Passwort <i>und</i> Code. Der Code schützt die App; die Datei selbst bleibt durch das Passwort verschlüsselt.</p>`,
      [['Abbrechen'], ['Aktivieren', 'primary', async (d) => {
        const r = await api('zf-bestaetigen', d.code, plan);
        setTimeout(() => dialog('Zwei-Faktor aktiv', notfallListe(r.notfallcodes), [['Ich habe die Codes gesichert', 'primary']]), 0);
      }]]);
    }
    dialog('Zwei-Faktor (Authenticator)', `<p>Aktiv seit ${esc(P.dat ? P.dat(st.seit) : st.seit)}. Noch <b>${st.notfallRest}</b> Notfallcodes übrig.</p>
      <label>Aktueller Code (oder Notfallcode) <input name="code" autocomplete="one-time-code"></label>`,
    [['Schließen'], ['Neue Notfallcodes', '', async (d) => {
      const r = await api('zf-neue-notfallcodes', d.code, plan);
      setTimeout(() => dialog('Neue Notfallcodes', notfallListe(r.notfallcodes) + '<p class="muted small">Die alten Notfallcodes gelten nicht mehr.</p>', [['Ich habe die Codes gesichert', 'primary']]), 0);
    }], ['Abschalten', 'danger', async (d) => { await api('zf-aus', d.code, plan); toast('Zwei-Faktor abgeschaltet.'); }]]);
  }
  function passwortAendern() {
    dialog('Passwort ändern', `
      <label>Altes Passwort <input name="alt" type="password"></label>
      <label>Neues Passwort <input name="neu" type="password"></label>
      <label>Neues Passwort wiederholen <input name="neu2" type="password"></label>
`,
    [['Abbrechen'], ['Ändern', 'primary', async (d) => {
      if (V.passwortFehler(d.neu)) throw new Error(V.passwortFehler(d.neu));
      if (d.neu !== d.neu2) throw new Error('Die neuen Passwörter stimmen nicht überein.');
      await api('passwort-aendern', d.alt, d.neu, plan);
      toast('Passwort geändert. Auf anderen Geräten neu eingeben.');
    }]]);
  }

  // ---------- Dialog ----------
  // knoepfe: [[Text, Klasse?, async fn(formDaten, form)?]] – fn wirft → Dialog bleibt offen
  // Passwortfelder beim Schließen eines Dialogs leeren
  $('#dlg').addEventListener('close', () => { $('#dlgForm').querySelectorAll('input[type=password]').forEach((x) => { x.value = ''; }); });
  function dialog(titel, html, knoepfe, init) {
    const form = $('#dlgForm');
    form.onclick = null;
    form.innerHTML = `<h2>${esc(titel)}</h2>${html}<div class="warnbox" id="dlgFehler" hidden></div><div class="dlgbtn">${knoepfe.map((k, i) => `<button type="button" data-k="${i}" class="${k[1] || ''}">${esc(k[0])}</button>`).join('')}</div>`;
    form.querySelectorAll('[data-k]').forEach((b) => {
      b.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const k = knoepfe[Number(b.dataset.k)];
        if (k[2]) {
          const daten = {};
          for (const el of form.elements) if (el.name) daten[el.name] = el.type === 'checkbox' ? el.checked : el.value;
          try { await k[2](daten, form); } catch (e) { const f = $('#dlgFehler'); f.hidden = false; f.textContent = e.message; return; }
        }
        $('#dlg').close();
      });
    });
    if (init) init(form);
    $('#dlg').showModal();
  }
  const bestaetige = (titel, text, knopf, fn) => dialog(titel, `<p>${text}</p>`, [['Abbrechen'], [knopf, 'danger', fn]]);

  // ---------- Darstellung ----------
  function theme(t) {
    if (t) localStorage.setItem('theme', t); else t = localStorage.getItem('theme') || 'auto';
    if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    $('#btnTheme').textContent = { auto: '◐ Automatisch', light: '☀ Hell', dark: '☾ Dunkel' }[t];
    $('#btnTheme').dataset.t = t;
  }
  $('#btnTheme').onclick = () => theme({ auto: 'light', light: 'dark', dark: 'auto' }[$('#btnTheme').dataset.t]);
  theme();

  $('#tabs').onclick = (e) => { const b = e.target.closest('button[data-tab]'); if (!b) return; tab = b.dataset.tab; render(); };
  $('#fahrtTabs').onclick = (e) => { const b = e.target.closest('button[data-fahrt]'); if (!b) return; plan.aktiv = b.dataset.fahrt; geaendert(); render(); };

  // Fokus über Neuzeichnen hinweg behalten
  function render() {
    if (!plan) return;
    const fokus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fk : null;
    const scroll = $('#main').scrollTop;
    $('#fahrtTabs').innerHTML = plan.fahrten.map((f) => `<button data-fahrt="${esc(f.id)}" class="${f.id === fahrt().id ? 'active' : ''}">${esc(f.name || 'Fahrt')}</button>`).join('');
    const ausland = !!(V.FAHRTARTEN[fahrt().art] || {}).ausland;
    $('#tabA1').hidden = !ausland;
    if (tab === 'a1' && !ausland) tab = 'ueberblick';
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    const m = $('#main');
    // Entfernen eines fokussierten Feldes löst blur/change aus (und damit ein weiteres render) – nicht verschachteln
    if (imRender) return;
    imRender = true;
    try {
      [...m.children].forEach((c) => { if (!c.classList.contains('signatur') && c.parentNode === m) c.remove(); });
      const box = document.createElement('div');
      box.innerHTML = ({ ueberblick, checkliste, teilnehmende, zimmer: zimmerTab, abrechnung, export: exporte, a1: a1Tab, datenschutz })[tab]();
      m.insertBefore(box, m.firstChild);
    } finally { imRender = false; }
    if (fokus) { const el = m.querySelector(`[data-fk="${CSS.escape(fokus)}"]`); if (el) el.focus(); }
    m.scrollTop = scroll;
  }

  let imRender = false;
  // Eingaben: data-f="pfad.zum.feld" an Objekt (über data-obj gewählt)
  function objektVon(el) {
    const f = fahrt();
    const t = el.closest('[data-obj]');
    const o = t ? t.dataset.obj : 'fahrt';
    const id = t ? t.dataset.id : null;
    if (o === 'plan') return plan;
    if (o === 'fahrt') return f;
    if (o === 'check') return f.checkliste.find((c) => c.id === id);
    if (o === 'sus') return f.schueler.find((s) => s.id === id);
    if (o === 'ein') return f.einzahlungen.find((x) => x.id === id);
    if (o === 'rech') return f.rechnungen.find((x) => x.id === id);
    if (o === 'dst') return plan.dienststelle;
    if (o === 'lk') return plan.lehrkraefte.find((x) => x.id === id);
    if (o === 'a1e') return f.a1.einsatz;
    if (o === 'rate') return f.raten.find((x) => x.id === id);
    if (o === 'zi') return f.zimmer.find((x) => x.id === id);
    return null;
  }
  $('#main').addEventListener('change', (e) => {
    const el = e.target; const feld = el.dataset.f; if (!feld) return;
    const obj = objektVon(el); if (!obj) return;
    let wert = el.type === 'checkbox' ? el.checked : el.value;
    try {
      if (el.dataset.typ === 'cent') wert = A.zuCent(wert);
      if (feld === 'iban') wert = A.ibanFormat(wert);
      if (feld === 'fuer' && wert === 'einzeln' && obj.jeSus === undefined) obj.jeSus = true; // neu: Betrag gilt je SuS
      if (feld.includes('.')) { const [a, b] = feld.split('.'); obj[a] = obj[a] || {}; obj[a][b] = wert; }
      else obj[feld] = wert;
      if (feld === 'erledigt') obj.erledigtAm = wert ? heuteIso() : '';
    } catch (err) { fehler(err); }
    geaendert();
    // Datumsfelder melden schon während der Tastatureingabe Änderungen (z. B. Jahr „2“).
    // Neu zeichnen erst beim Verlassen des Feldes, sonst springt die Eingabe zurück.
    if (el.type === 'date' && document.activeElement === el) { spaeterZeichnen = true; return; }
    render();
  });
  let spaeterZeichnen = false;
  $('#main').addEventListener('focusout', (e) => {
    if (!spaeterZeichnen || e.target.type !== 'date') return;
    spaeterZeichnen = false;
    setTimeout(render, 0);
  });
  $('#main').addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const fn = AKTIONEN[b.dataset.a];
    if (fn) Promise.resolve(fn(b, objektVon(b))).catch(fehler);
  });

  const inp = (obj, f, fk, attrs = '') => `<input data-f="${f}" data-fk="${fk}" value="${esc(obj[f] ?? '')}" ${attrs}>`;

  // ---------- Überblick ----------
  // Datenschutz: 30 Tage nach der Fahrt an das Löschen der personenbezogenen Daten erinnern
  function loeschFaellig(f, heute = heuteIso()) {
    const ende = f.bis || f.von;
    if (!ende || !(f.schueler || []).length) return 0;
    const d = new Date(ende + 'T00:00'); d.setDate(d.getDate() + 30);
    const faellig = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const ab = (f.loeschErinnerung || '') > faellig ? f.loeschErinnerung : faellig;
    if (heute < ab) return 0;
    return Math.round((new Date(heute + 'T00:00') - new Date(ende + 'T00:00')) / 864e5);
  }
  function loeschHinweis(f) {
    const tage = loeschFaellig(f);
    if (!tage) return '';
    return `<div class="warnbox"><b>Löscherinnerung:</b> Die Fahrt ist seit ${tage} Tagen vorbei. Sobald die Abrechnung abgeschlossen ist, bitte die personenbezogenen Daten löschen: Bankdaten, Belege bzw. die ganze Fahrt – und exportierte PDFs/Excel-/CSV-Dateien (z. B. im Download-Ordner) sowie die Sicherungskopie im Ordner der Planung, falls sie nicht mehr gebraucht wird.
      <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button class="mini" data-a="loeschIban">Bankdaten löschen …</button><button class="mini" data-a="loeschBelege">Belege entfernen …</button><button class="mini danger" data-a="loeschFahrt">Fahrt zurücksetzen …</button><button class="mini" data-a="loeschSpaeter">In 30 Tagen erinnern</button></div></div>`;
  }
  function ueberblick() {
    const f = fahrt();
    const erl = f.checkliste.filter((c) => c.erledigt).length;
    const tn = A.teilnehmende(f).length;
    const erg = A.berechne(f);
    const naechste = f.checkliste.filter((c) => !c.erledigt).slice(0, 3);
    const feld = (lbl, k, attrs = '') => `<label>${lbl} ${inp(f, k, 'ue-' + k, attrs)}</label>`;
    return `${loeschHinweis(f)}<div class="cols">
      <div class="card grow form" data-obj="fahrt">
        <h2>Eckdaten der Fahrt</h2>
        ${feld('Bezeichnung', 'name')}
        ${feld('Ziel / Skigebiet', 'ziel')}
        ${feld('Unterkunft', 'unterkunft')}
        ${feld('Von', 'von', 'type="date"')}
        ${feld('Bis', 'bis', 'type="date"')}
        ${feld('Abfahrt (Zeit, Ort)', 'abfahrt', 'placeholder="z. B. 06:30 Uhr, Schulhof"')}
        ${feld('Rückkehr', 'rueckkehr')}
        ${feld('Veranstalter', 'veranstalter')}
        ${feld('Reiseversicherung', 'versicherung')}
        ${feld('Vertrags-/Buchungsnr.', 'versicherungsnummer')}
        ${feld('Skiverleih', 'skiverleih')}
        ${feld('Vorgangs-/Vouchernr. Veranstalter', 'vorgangsnummer')}
        ${(V.FAHRTARTEN[f.art] || {}).ski ? `${feld('Abholort Skipässe', 'skipassOrt')}${feld('Abholtag Skipässe', 'skipassTag', 'type="date"')}` : ''}
        <label class="top">Begleitpersonen <textarea data-f="begleitung" data-fk="ue-beg" rows="3" placeholder="eine Person je Zeile">${esc(f.begleitung)}</textarea></label>
      </div>
      <div class="grow">
        <div class="card form" data-obj="plan">
          <h2>Schule</h2>
          <label>Schule ${inp(plan, 'schule', 'ue-schule')}</label>
          <label>Fahrtleitung ${inp(plan, 'lehrkraft', 'ue-lk')}</label>
          <label>Handy Fahrtleitung ${inp(plan, 'lehrkraftTelefon', 'ue-lktel')}</label>
          <label>E-Mail Fahrtleitung ${inp(plan, 'lehrkraftEmail', 'ue-lkmail')}</label>
        </div>
        <div class="card">
          <h2>Stand</h2>
          <div class="kennz">
            <div><b>${erl}/${f.checkliste.length}</b><span>Schritte erledigt</span></div>
            <div><b>${tn}</b><span>Teilnehmende</span></div>
            <div><b>${A.euro(erg.kasse - erg.summeUeberwiesen)}</b><span>Kassenstand</span></div>
          </div>
          <div class="balken"><div style="width:${f.checkliste.length ? Math.round(100 * erl / f.checkliste.length) : 0}%"></div></div>
          ${(() => { const g = A.teilnehmende(f).filter((s) => geburtstagAufFahrt(s.geburtsdatum, f)); return g.length ? `<h2 style="margin-top:14px">🎂 Geburtstage auf der Fahrt</h2><ul class="naechste">${g.map((s) => { const d = geburtstagAufFahrt(s.geburtsdatum, f); return `<li>${esc(name(s))} <span class="muted">· ${P.dat(d)}, wird ${Number(d.slice(0, 4)) - Number(s.geburtsdatum.slice(0, 4))}</span></li>`; }).join('')}</ul>` : ''; })()}
          ${(() => { const st = A.zahlungsstand(f, heuteIso()); return st.anzahlUeberfaellig ? `<div class="hinweisbox klein">${st.anzahlUeberfaellig} SuS mit überfälliger Zahlung (${A.euro(st.summeUeberfaellig)}), siehe Abrechnung.</div>` : ''; })()}
          ${naechste.length ? `<h2 style="margin-top:14px">Als Nächstes</h2><ul class="naechste">${naechste.map((c) => `<li>${esc(c.text)}${c.faellig ? ` <span class="muted">· bis ${P.dat(c.faellig)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="ok-box">Alle Schritte erledigt.</p>'}
        </div>
      </div>
    </div>`;
  }

  // ---------- Checkliste ----------
  function checkliste() {
    const f = fahrt();
    const erl = f.checkliste.filter((c) => c.erledigt).length;
    const heute = heuteIso();
    const zeilen = f.checkliste.map((c, i) => `
      <tr data-obj="check" data-id="${esc(c.id)}" class="${c.erledigt ? 'erledigt' : ''} ${c.ebene ? 'unter' : ''} ${!c.erledigt && c.faellig && c.faellig < heute ? 'ueberfaellig' : ''}">
        <td class="cb"><input type="checkbox" data-f="erledigt" data-fk="c-e-${esc(c.id)}" ${c.erledigt ? 'checked' : ''}></td>
        <td class="txt">${inp(c, 'text', 'c-t-' + c.id)}</td>
        <td><input type="date" data-f="faellig" data-fk="c-f-${esc(c.id)}" value="${esc(c.faellig)}" title="fällig bis"></td>
        <td class="muted small nowrap">${c.erledigt ? '✓ ' + P.dat(c.erledigtAm) : ''}</td>
        <td>${inp(c, 'notiz', 'c-n-' + c.id, 'placeholder="Notiz"')}</td>
        <td class="nowrap">
          <button class="mini" data-a="checkHoch" title="nach oben" ${i ? '' : 'disabled'}>↑</button><button class="mini" data-a="checkRunter" title="nach unten" ${i < f.checkliste.length - 1 ? '' : 'disabled'}>↓</button><button class="mini" data-a="checkEbene" title="${c.ebene ? 'ausrücken' : 'als Unterpunkt einrücken'}">${c.ebene ? '⇤' : '⇥'}</button><button class="mini" data-a="checkLoeschen" title="löschen">✕</button>
        </td>
      </tr>`).join('');
    return `<div class="card">
      <div class="toolbar">
        <h2 style="margin:0">Planungsschritte</h2>
        <span class="muted">${erl} von ${f.checkliste.length} erledigt</span>
        <div class="balken klein"><div style="width:${f.checkliste.length ? Math.round(100 * erl / f.checkliste.length) : 0}%"></div></div>
        <div class="spacer"></div>
        ${V.fehlendeSchritte(f).length ? `<button data-a="checkErgaenzen" title="Punkte aus der aktuellen Standard-Checkliste, die hier fehlen, als offen einfügen">${V.fehlendeSchritte(f).length} neue Standard-Schritte ergänzen</button>` : ''}
        <input id="neuerSchritt" data-fk="neuerSchritt" placeholder="Neuer Schritt …" style="width:260px">
        <button data-a="checkNeu" class="primary">+ Schritt</button>
      </div>
      <table class="edit check"><thead><tr><th></th><th>Schritt</th><th>fällig bis</th><th>erledigt</th><th>Notiz</th><th></th></tr></thead><tbody>${zeilen}</tbody></table>
    </div>`;
  }

  // Geburtstag während der Fahrt? Liefert das Datum (ISO) oder ''.
  function geburtstagAufFahrt(geb, f) {
    if (!geb || !f.von) return '';
    const bis = f.bis || f.von;
    for (let j = Number(f.von.slice(0, 4)); j <= Number(bis.slice(0, 4)); j++) {
      const d = `${j}${geb.slice(4)}`;
      if (d >= f.von && d <= bis) return d;
    }
    return '';
  }
  const torte = (s, f) => { const d = geburtstagAufFahrt(s.geburtsdatum, f); return d ? ` <span class="gebtag" title="Hat am ${P.dat(d)} Geburtstag (wird ${Number(d.slice(0, 4)) - Number(s.geburtsdatum.slice(0, 4))})">🎂</span>` : ''; };

  // ---------- Teilnehmende ----------
  const KOENNEN = ['', 'Anfänger', 'Fortgeschritten', 'Könner'];
  function teilnehmende() {
    const f = fahrt();
    const alle = [...f.schueler].sort(sortName);
    const liste = alle.filter((s) => filterTn === 'alle' || s.teilnahme === filterTn);
    const anz = (t) => f.schueler.filter((s) => s.teilnahme === t).length;
    const ski = skiSpalten && (V.FAHRTARTEN[f.art] || {}).ski;
    const sel = (s, feld, opts, fk) => `<select data-f="${feld}" data-fk="${fk}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(s[feld] ?? '') === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    const cb = (s, k) => `<input type="checkbox" data-f="material.${k}" data-fk="s-m${k}-${esc(s.id)}" ${(s.material || {})[k] ? 'checked' : ''}>`;
    const zeilen = liste.map((s) => `
      <tr data-obj="sus" data-id="${esc(s.id)}" class="tn-${esc(s.teilnahme)}">
        <td>${inp(s, 'nachname', 's-nn-' + s.id)}</td>
        <td>${inp(s, 'vorname', 's-vn-' + s.id)}</td>
        <td class="k">${inp(s, 'klasse', 's-kl-' + s.id)}</td>
        <td class="nowrap"><input type="date" data-f="geburtsdatum" data-fk="s-gb-${esc(s.id)}" value="${esc(s.geburtsdatum)}">${torte(s, f)}</td>
        <td class="z muted">${alterAm(s.geburtsdatum)}</td>
        <td>${sel(s, 'geschlecht', [['', '–'], ['w', 'w'], ['m', 'm'], ['d', 'd'], ['o', 'o']], 's-g-' + s.id)}</td>
        <td>${sel(s, 'teilnahme', [['offen', 'offen'], ['ja', 'fährt mit'], ['nein', 'fährt nicht']], 's-t-' + s.id)}</td>
        <td>${inp(s, 'elternEmail', 's-em-' + s.id, 'type="email" placeholder="E-Mail Eltern" style="min-width:170px"')}</td>
        <td>${inp(s, 'elternTelefon', 's-et-' + s.id, 'type="tel" placeholder="Telefon Eltern" style="min-width:120px"')}</td>
        ${ski ? `<td>${sel(s, 'sportart', [['', '–'], ['Ski', 'Ski'], ['Snowboard', 'Snowboard']], 's-sp-' + s.id)}</td>
        <td>${sel(s, 'koennen', KOENNEN.map((k) => [k, k || '–']), 's-ko-' + s.id)}</td>
        <td class="z">${inp(s, 'groesse', 's-gr-' + s.id, 'inputmode="numeric"')}</td>
        <td class="z">${inp(s, 'gewicht', 's-ge-' + s.id, 'inputmode="numeric"')}</td>
        <td class="z">${inp(s, 'schuhgroesse', 's-sg-' + s.id, 'inputmode="decimal"')}</td>
        <td class="z">${inp(s, 'kopfumfang', 's-ku-' + s.id, 'inputmode="numeric"')}</td>
        <td class="cb">${cb(s, 'brett')}</td><td class="cb">${cb(s, 'schuhe')}</td><td class="cb">${cb(s, 'stoecke')}</td><td class="cb">${cb(s, 'helm')}</td>` : ''}
        <td class="cb"><input type="checkbox" data-f="vegetarisch" data-fk="s-veg-${esc(s.id)}" ${s.vegetarisch ? 'checked' : ''}></td>
        <td class="cb"><input type="checkbox" data-f="vegan" data-fk="s-vgn-${esc(s.id)}" ${s.vegan ? 'checked' : ''}></td>
        <td>${inp(s, 'essen', 's-es-' + s.id, 'placeholder="z. B. kein Schweinefleisch"')}</td>
        <td><button class="mini" data-a="susLoeschen" title="löschen">✕</button></td>
      </tr>`).join('');
    return `<div class="card">
      <div class="toolbar">
        <button data-a="susNeu" class="primary">+ Schüler/in</button>
        <button data-a="susImport">Excel/CSV einlesen …</button>
        <label>Zeigen <select id="filterTn">${[['alle', `alle (${f.schueler.length})`], ['ja', `fährt mit (${anz('ja')})`], ['offen', `offen (${anz('offen')})`], ['nein', `fährt nicht (${anz('nein')})`]].map(([v, t]) => `<option value="${v}" ${filterTn === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        ${(V.FAHRTARTEN[f.art] || {}).ski ? `<label class="check"><input type="checkbox" id="skiSpalten" ${skiSpalten ? 'checked' : ''}> Skidaten</label>` : ''}
        <div class="spacer"></div>
        <button data-a="alleJa" title="Alle mit Status „offen“ auf „fährt mit“ setzen">Offene → fährt mit</button>
      </div>
      ${f.schueler.length ? `<div class="tabwrap"><table class="edit sus"><thead><tr><th>Nachname</th><th>Vorname</th><th>Klasse</th><th>Geburtsdatum</th><th title="aktuelles Alter">Alter</th><th>G.</th><th>Teilnahme</th><th>E-Mail Eltern</th><th>Telefon Eltern</th>
        ${ski ? '<th>Sportart</th><th>Können</th><th>Größe cm</th><th>Gew. kg</th><th>Schuh</th><th>Kopf cm</th><th title="Ski bzw. Snowboard leihen">Ski/Board</th><th title="Schuhe leihen">Schuhe</th><th title="Stöcke leihen">Stöcke</th><th title="Helm leihen">Helm</th>' : ''}
        <th title="vegetarisch">veget.</th><th>vegan</th><th>Essen (Hinweise)</th><th></th></tr></thead><tbody>${zeilen}</tbody></table></div>`
        : '<p class="muted">Noch keine Schülerinnen und Schüler. Lege sie einzeln an oder lies eine Excel-/CSV-Liste ein (Spalten z. B. „Nachname“, „Vorname“, „Klasse“, „Geburtsdatum“ oder „Name“ im Format „Nachname, Vorname“).</p>'}
      <p class="muted small" style="margin-top:10px">Nur die Daten erfassen, die für die Fahrt nötig sind.</p>
    </div>`;
  }
  $('#main').addEventListener('change', (e) => {
    if (e.target.id === 'filterTn') { filterTn = e.target.value; render(); }
    if (e.target.id === 'skiSpalten') { skiSpalten = e.target.checked; render(); }
    if (e.target.id === 'exportVerschl') ohneVerschl = !e.target.checked;
  });

  function neuerSchueler(d) {
    return { id: V.neueId('s'), nachname: '', vorname: '', klasse: '', geburtsdatum: '', geschlecht: '', teilnahme: 'offen', sportart: '', koennen: '', groesse: '', gewicht: '', schuhgroesse: '', kopfumfang: '', material: {}, ...d };
  }

  async function importieren() {
    const r = await api('import-datei');
    if (!r) return;
    let blaetter = r.blaetter || [{ name: r.name, zeilen: I.parseCsv(I.dekodiere(new Uint8Array(r.bytes))) }];
    const ergebnisse = blaetter.map((b) => ({ name: b.name, ...I.zeilenZuSchuelern(b.zeilen) }));
    const brauchbar = ergebnisse.filter((e) => e.schueler.length);
    if (!brauchbar.length) throw new Error(ergebnisse[0] ? ergebnisse[0].fehler : 'Datei ist leer.');
    const f = fahrt();
    const vorhanden = new Map(f.schueler.map((s) => [I.schluessel({ ...s, geburtsdatum: '' }), s]));
    const optBl = brauchbar.length > 1
      ? `<label class="check"><span>Tabellenblätter:</span></label>${brauchbar.map((e, i) => `<label class="check"><input type="checkbox" name="bl${i}" checked> ${esc(e.name)} (${e.schueler.length})</label>`).join('')}` : '';
    const sp = brauchbar[0].spalten;
    dialog('Schülerdaten einlesen', `
      <p><b>${esc(r.name)}</b>: ${brauchbar.reduce((a, e) => a + e.schueler.length, 0)} Einträge gefunden.</p>
      <p class="muted small">Erkannte Spalten: ${Object.entries(sp).map(([k, v]) => `${esc(I.FELDER[k].label)} ← „${esc(v)}“`).join(', ')}</p>
      ${optBl}
      <label>Teilnahme für neue Einträge <select name="tn"><option value="offen">offen</option><option value="ja">fährt mit</option></select></label>
      <p class="muted small">Bereits vorhandene Schüler/innen (gleicher Nach- und Vorname) werden ergänzt, nicht doppelt angelegt.</p>`,
    [['Abbrechen'], ['Einlesen', 'primary', (d) => {
      let neu = 0, akt = 0;
      brauchbar.forEach((e, i) => {
        if (brauchbar.length > 1 && !d['bl' + i]) return;
        for (const s of e.schueler) {
          const alt = vorhanden.get(I.schluessel({ ...s, geburtsdatum: '' }));
          if (alt) { for (const [k, v] of Object.entries(s)) if (v) alt[k] = v; akt++; }
          else { const n = neuerSchueler({ ...s, teilnahme: d.tn }); f.schueler.push(n); vorhanden.set(I.schluessel({ ...n, geburtsdatum: '' }), n); neu++; }
        }
      });
      geaendert(); render();
      toast(`${neu} neu, ${akt} ergänzt.`);
    }]]);
  }


  // ---------- Zimmer ----------
  // Filter Mädchen/Jungen: zeigt nur passende Zimmer (und Zimmer ohne Zuordnung) sowie nur passende SuS.
  // SuS mit „d“/„o“ oder ohne Angabe erscheinen in beiden Filtern.
  let ziFilter = '';
  const ZI_ART = { w: 'Mädchen', m: 'Jungen' };
  const passtSus = (s) => !ziFilter || !['w', 'm'].includes(s.geschlecht) || s.geschlecht === ziFilter;
  const passtZi = (z) => !ziFilter || !z.art || z.art === ziFilter;
  function zimmerTab() {
    const f = fahrt();
    const alle = A.teilnehmende(f).sort(sortName);
    const tn = alle.filter(passtSus);
    const ohne = alle.filter((s) => !f.zimmer.some((z) => z.id === s.zimmerId));
    const falsch = (s, z) => z && z.art && ['w', 'm'].includes(s.geschlecht) && s.geschlecht !== z.art;
    const opt = (s) => `<select data-a2="zuweisen" data-sid="${esc(s.id)}"><option value="">– kein Zimmer –</option>${f.zimmer.filter((z) => passtZi(z) || s.zimmerId === z.id).map((z) => `<option value="${esc(z.id)}" ${s.zimmerId === z.id ? 'selected' : ''}>Zimmer ${esc(z.name)}${z.art ? ' (' + ZI_ART[z.art] + ')' : ''}</option>`).join('')}</select>`;
    const karten = f.zimmer.filter(passtZi).map((z) => {
      const l = alle.filter((s) => s.zimmerId === z.id);
      const voll = z.betten && l.length > Number(z.betten);
      return `<div class="card zimmer ${voll ? 'ueber' : ''}" data-obj="zi" data-id="${esc(z.id)}">
        <div class="toolbar"><label>Zimmer <input data-f="name" data-fk="zi-n-${esc(z.id)}" value="${esc(z.name)}" style="width:80px"></label>
          <label>Betten <input data-f="betten" data-fk="zi-b-${esc(z.id)}" value="${esc(z.betten)}" inputmode="numeric" style="width:50px"></label>
          <select data-f="art" title="Mädchen- oder Jungenzimmer"><option value="">–</option><option value="w" ${z.art === 'w' ? 'selected' : ''}>Mädchen</option><option value="m" ${z.art === 'm' ? 'selected' : ''}>Jungen</option></select>
          <span class="${voll ? 'warn' : 'muted'} small">${l.length} belegt</span><div class="spacer"></div><button class="mini" data-a="ziLoeschen" title="Zimmer löschen">✕</button></div>
        <input data-f="notiz" data-fk="zi-x-${esc(z.id)}" value="${esc(z.notiz)}" placeholder="Notiz (z. B. Etage, Betreuung)" style="width:100%;margin-bottom:6px">
        <ul class="bewohner">${l.map((s) => `<li>${esc(name(s))} <span class="muted small">${esc(s.klasse)}</span>${falsch(s, z) ? ' <span class="warn small" title="Geschlecht passt nicht zum Zimmer">⚠</span>' : ''} <button class="mini" data-a="ziRaus" data-sid="${esc(s.id)}" title="aus dem Zimmer nehmen">✕</button></li>`).join('') || '<li class="muted small">leer</li>'}</ul>
      </div>`;
    }).join('');
    const fb = (w, t) => `<button class="${ziFilter === w ? 'primary' : ''}" data-a="ziFilter" data-w="${w}">${t}</button>`;
    return `<div class="toolbar"><button class="primary" data-a="ziNeu">+ Zimmer</button><button data-a="ziMehr">Mehrere anlegen …</button>
      <span class="muted small">Anzeigen:</span>${fb('', 'Alle')}${fb('w', 'Mädchen')}${fb('m', 'Jungen')}
      <span class="muted small">${alle.length} Teilnehmende, ${alle.length - ohne.length} zugeteilt${ziFilter ? ` · gezeigt: ${tn.length}` : ''}. Berücksichtigt werden alle mit „fährt mit“.</span></div>
      <div class="zilayout"><div class="zigrid">${karten || '<p class="muted">Noch keine Zimmer.</p>'}</div>
      <div class="card zuteilung"><h2>Zuteilung</h2>${tn.length ? `<table>${tn.map((s) => `<tr class="${s.zimmerId && f.zimmer.some((z) => z.id === s.zimmerId) ? '' : 'offen'}"><td>${esc(name(s))}${s.geschlecht ? ` <span class="muted small">${esc(s.geschlecht)}</span>` : ''}${falsch(s, f.zimmer.find((z) => z.id === s.zimmerId)) ? ' <span class="warn small" title="Geschlecht passt nicht zum Zimmer">⚠</span>' : ''}</td><td>${opt(s)}</td></tr>`).join('')}</table>` : '<p class="muted">Keine Teilnehmenden.</p>'}</div></div>`;
  }
  $('#main').addEventListener('change', (e) => {
    const el = e.target;
    if (!el.dataset.indiv) return;
    const r = fahrt().rechnungen.find((x) => x.id === el.dataset.indiv);
    if (!r) return;
    try { r.betraege ||= {}; const c = A.zuCent(el.value); if (c) r.betraege[el.dataset.sid] = c; else delete r.betraege[el.dataset.sid]; } catch (err) { fehler(err); }
    geaendert(); render();
  });
  $('#main').addEventListener('change', (e) => {
    if (e.target.dataset.a2 !== 'zuweisen') return;
    const s = fahrt().schueler.find((x) => x.id === e.target.dataset.sid);
    if (s) { s.zimmerId = e.target.value; geaendert(); render(); }
  });

  // ---------- Abrechnung ----------
  function fuerSel(x) {
    const ski = (V.FAHRTARTEN[fahrt().art] || {}).ski;
    const tn = A.teilnehmende(fahrt());
    // Ski/Snowboard wählt man unter „einzelne SuS“ per Schnellauswahl; ältere Einträge mit „alle Ski“ bleiben lesbar
    const opts = [['alle', 'alle Teilnehmenden'], ['einzeln', 'einzelne SuS'], ['individuell', 'eigener Betrag je SuS'], ...(ski ? A.FUER_SPORT.filter((sp) => x.fuer === sp).map((sp) => [sp, `alle ${sp} (${tn.filter((s) => s.sportart === sp).length})`]) : [])];
    if (x.fuer && !opts.some(([v]) => v === x.fuer)) opts.push([x.fuer, x.fuer]);
    const akt = x.fuer || 'alle';
    return `<select data-f="fuer" data-fk="r-f-${esc(x.id)}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${akt === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  }

  // Zelle „für“ einer Rechnung/geplanten Ausgabe (mit Zusatzfeldern je nach Art)
  function fuerZelle(x) {
    const f = fahrt();
    const n = (x.schuelerIds || []).length;
    if (x.fuer === 'einzeln') {
      return `${fuerSel(x)} <button class="link" data-a="rechSus">${n ? `${n} SuS` : 'SuS wählen …'}</button>
        <label class="check small" title="an: jede gewählte Person zahlt den vollen Betrag; aus: Betrag wird geteilt"><input type="checkbox" data-f="jeSus" data-fk="r-js-${esc(x.id)}" ${x.jeSus ? 'checked' : ''}> je SuS</label>
        ${x.jeSus && n ? `<span class="muted small">= ${A.euro(x.betragCent * n)}</span>` : ''}`;
    }
    if (x.fuer === 'individuell') {
      const summe = A.summeIndividuell(x, f);
      const anz = Object.values(x.betraege || {}).filter(Boolean).length;
      const diff = !x.geplant && x.betragCent ? x.betragCent - summe : 0;
      return `${fuerSel(x)} <button class="link" data-a="indivSetzen">Beträge setzen …</button>
        <div class="small ${diff ? 'warn' : 'muted'}">${anz} SuS, Summe ${A.euro(summe)}${!x.geplant && x.betragCent ? (diff ? ` · Differenz zur Rechnung ${A.euro(diff)}` : ' · stimmt mit der Rechnung überein ✓') : ''}</div>`;
    }
    return fuerSel(x);
  }
  // Betragsfeld: bei „eigener Betrag je SuS“ ohne Rechnung ist der Betrag die Summe der Einzelbeträge
  function betragZelle(x) {
    if (x.fuer === 'individuell' && x.geplant) return `<td class="z"><input value="${A.euro(A.summeIndividuell(x, fahrt()), true)}" disabled title="Summe der Einzelbeträge (Spalte in „Je Schüler/in“)"></td>`;
    const titel = x.fuer === 'individuell' ? 'Betrag der Gesamtrechnung' : x.fuer === 'einzeln' && x.jeSus ? 'Betrag je Schüler/in' : '';
    return `<td class="z"><input data-f="betragCent" data-typ="cent" data-fk="r-b-${esc(x.id)}" value="${A.euro(x.betragCent, true)}" ${titel ? `title="${titel}"` : ''}></td>`;
  }

  function indivSetzen(x) {
    const f = fahrt();
    const ski = (V.FAHRTARTEN[f.art] || {}).ski;
    dialog(`„${x.titel || 'Posten'}“: Betrag je SuS setzen`, `
      <label>Betrag je Schüler/in (€) <input name="betrag" placeholder="z. B. 45,00"></label>
      <label>für <select name="wer"><option value="alle">alle Teilnehmenden</option>${ski ? '<option value="Ski">alle Skifahrer/innen</option><option value="Snowboard">alle Snowboarder/innen</option><option value="brett">alle, die Ski/Board leihen</option>' : ''}<option value="leer">nur SuS ohne Betrag</option></select></label>
      <p class="muted small">Einzelne Beträge änderst du danach direkt in der Spalte „${esc(x.titel || 'Posten')}“ unter „Je Schüler/in“.</p>`,
    [['Abbrechen'], ['Setzen', 'primary', (d) => {
      const c = A.zuCent(d.betrag);
      const tn = A.teilnehmende(f);
      x.betraege ||= {};
      const wer = tn.filter((s) => d.wer === 'alle' || (d.wer === 'brett' ? (s.material || {}).brett : d.wer === 'leer' ? !x.betraege[s.id] : s.sportart === d.wer));
      for (const s of wer) x.betraege[s.id] = c;
      geaendert(); render(); toast(`${wer.length} Beträge gesetzt.`);
    }]]);
  }

  function abrechnung() {
    const f = fahrt();
    const erg = A.berechne(f);
    const susOpt = (sel) => `<option value="">– wählen –</option>${[...f.schueler].sort(sortName).map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(name(s))}${s.teilnahme === 'ja' ? '' : s.teilnahme === 'nein' ? ' (fährt nicht)' : ' (offen)'}</option>`).join('')}`;
    const ein = [...f.einzahlungen].sort((a, b) => (a.datum || '').localeCompare(b.datum || '')).map((x) => `
      <tr data-obj="ein" data-id="${esc(x.id)}">
        <td><input type="date" data-f="datum" data-fk="e-d-${esc(x.id)}" value="${esc(x.datum)}"></td>
        <td><select data-f="schuelerId" data-fk="e-s-${esc(x.id)}">${susOpt(x.schuelerId)}</select></td>
        <td class="z"><input data-f="betragCent" data-typ="cent" data-fk="e-b-${esc(x.id)}" value="${A.euro(x.betragCent, true)}"></td>
        <td>${inp(x, 'notiz', 'e-n-' + x.id, 'placeholder="z. B. Anzahlung"')}</td>
        <td><button class="mini" data-a="einLoeschen" title="löschen">✕</button></td>
      </tr>`).join('');
    const geplant = f.rechnungen.filter((x) => x.geplant);
    const plan_ = geplant.map((x) => {
      const n = (x.schuelerIds || []).length;
      return `<tr data-obj="rech" data-id="${esc(x.id)}">
        <td><input type="date" data-f="datum" data-fk="r-d-${esc(x.id)}" value="${esc(x.datum)}" title="erwartet am"></td>
        <td>${inp(x, 'titel', 'r-t-' + x.id, 'placeholder="z. B. Eintritt Therme"')}</td>
        ${betragZelle(x)}
        <td>${fuerZelle(x)}</td>
        <td class="cb"><input type="checkbox" data-f="gutschrift" data-fk="r-g-${esc(x.id)}" ${x.gutschrift ? 'checked' : ''} title="erwartete Gutschrift/Zuschuss"></td>
        <td class="nowrap"><button class="mini" data-a="planIstDa" title="Rechnung ist eingegangen: in die Rechnungen verschieben">✓ Rechnung liegt vor</button></td>
        <td><button class="mini" data-a="rechLoeschen" title="löschen">✕</button></td>
      </tr>`;
    }).join('');
    const rech = f.rechnungen.filter((x) => !x.geplant).map((x) => {
      const n = (x.schuelerIds || []).length;
      return `<tr data-obj="rech" data-id="${esc(x.id)}">
        <td><input type="date" data-f="datum" data-fk="r-d-${esc(x.id)}" value="${esc(x.datum)}"></td>
        <td>${inp(x, 'titel', 'r-t-' + x.id, 'placeholder="z. B. Busunternehmen"')}</td>
        ${betragZelle(x)}
        <td>${fuerZelle(x)}</td>
        <td class="cb"><input type="checkbox" data-f="gutschrift" data-fk="r-g-${esc(x.id)}" ${x.gutschrift ? 'checked' : ''} title="Gutschrift/Zuschuss (verringert die Kosten)"></td>
        <td class="nowrap">${x.beleg ? `<button class="link" data-a="belegSpeichern" title="Beleg speichern">📎 ${esc(x.beleg.name)}</button> <button class="mini" data-a="belegWeg" title="Beleg entfernen">✕</button>` : '<button class="mini" data-a="belegLaden">Beleg …</button>'}</td>
        <td><button class="mini" data-a="rechLoeschen" title="löschen">✕</button></td>
      </tr>`;
    }).join('');
    const indivPosten = f.rechnungen.filter((r) => r.fuer === 'individuell');
    const ergZeilen = [...erg.liste].sort((a, b) => sortName(a.schueler, b.schueler)).map((z) => `
      <tr><td>${esc(name(z.schueler))}${z.schueler.teilnahme !== 'ja' ? ' <span class="muted small">(fährt nicht mit)</span>' : ''}</td>
      <td class="z">${A.euro(z.einzahlungCent)}</td>
      <td class="z muted">${A.euro(z.gemeinsamCent)}</td>
      <td class="z muted">${A.euro(z.einzelnCent)}</td>
      ${indivPosten.map((r) => `<td class="z"><input class="indiv" data-indiv="${esc(r.id)}" data-sid="${esc(z.schueler.id)}" data-fk="iv-${esc(r.id)}-${esc(z.schueler.id)}" value="${(r.betraege || {})[z.schueler.id] ? A.euro(r.betraege[z.schueler.id], true) : ''}" placeholder="0,00"></td>`).join('')}
      <td class="z"><b>${A.euro(z.kostenCent)}</b></td>
      <td class="z ${z.rueckzahlungCent < 0 ? 'neg' : 'pos'}">${z.rueckzahlungCent >= 0 ? A.euro(z.rueckzahlungCent) : ''}</td>
      <td class="z neg">${z.rueckzahlungCent < 0 ? A.euro(-z.rueckzahlungCent) : ''}</td>
      ${rueckZelle(z)}
      <td class="cb" data-obj="sus" data-id="${esc(z.schueler.id)}"><input type="checkbox" data-f="amt" data-fk="s-amt-${esc(z.schueler.id)}" ${z.schueler.amt ? 'checked' : ''} title="Kosten trägt ein Amt (z. B. Bildung und Teilhabe): Rückzahlung an das Amt statt aufs Konto"></td>
      ${z.schueler.amt ? `<td colspan="2" data-obj="sus" data-id="${esc(z.schueler.id)}"><input data-f="amtName" data-fk="s-amtn-${esc(z.schueler.id)}" value="${esc(z.schueler.amtName || '')}" placeholder="zuständiges Amt, z. B. Jobcenter …" style="width:100%"></td>` : `<td data-obj="sus" data-id="${esc(z.schueler.id)}"><input class="iban ${z.schueler.iban && !A.ibanOk(z.schueler.iban) ? 'fehler' : ''}" data-f="iban" data-fk="s-iban-${esc(z.schueler.id)}" value="${esc(z.schueler.iban || '')}" placeholder="DE.." title="${z.schueler.iban && !A.ibanOk(z.schueler.iban) ? 'IBAN ungültig (Prüfziffer)' : 'IBAN für die Rückzahlung'}" spellcheck="false"></td>
      <td data-obj="sus" data-id="${esc(z.schueler.id)}"><input data-f="kontoinhaber" data-fk="s-ki-${esc(z.schueler.id)}" value="${esc(z.schueler.kontoinhaber || '')}" placeholder="falls abweichend"></td>`}</tr>`).join('');
    return `
    <div class="card"><h2>Übersicht</h2>
      <div class="kennz">
        <div><b>${A.euro(erg.summeEinzahlungen)}</b><span>Einzahlungen</span></div>
        <div><b>${A.euro(erg.summeRechnungen)}</b><span>Rechnungen</span></div>
        <div><b>${A.euro(erg.kasse - erg.summeUeberwiesen)}</b><span>Kassenstand aktuell</span></div>
        ${geplant.length ? `<div><b>${A.euro(erg.summeGeplant)}</b><span>Geplante Ausgaben</span></div>
        <div><b>${A.euro(erg.kasseErwartet - erg.summeUeberwiesen)}</b><span>Kassenstand voraussichtlich</span></div>` : ''}
        <div><b>${A.euro(erg.summeRueckzahlung)}</b><span>Rückzahlungen${geplant.length ? ' voraussichtl.' : ''}</span></div>
        ${erg.summeUeberwiesen ? `<div><b>${A.euro(erg.summeUeberwiesen)}</b><span>davon überwiesen</span></div>` : ''}
        <div><b>${A.euro(erg.summeNachzahlung)}</b><span>Nachzahlungen</span></div>
        <div><b>${A.euro(erg.rest)}</b><span>Rest in der Kasse</span></div>
      </div>
    </div>
      <div class="card">
        <div class="toolbar"><h2 style="margin:0">Rechnungen</h2><div class="spacer"></div><button data-a="rechNeu" class="primary">+ Rechnung</button></div>
        <table class="edit"><thead><tr><th>Datum</th><th>Posten</th><th class="z">Betrag €</th><th>für</th><th title="Gutschrift/Zuschuss">Gutschr.</th><th>Beleg</th><th></th></tr></thead><tbody>${rech}</tbody></table>
        <p class="muted small">Summe: <b>${A.euro(erg.summeRechnungen)}</b> · „für alle“ wird gleichmäßig auf alle verteilt, die mitfahren. „einzelne SuS“ mit „je SuS“: jede gewählte Person zahlt den Betrag (ohne Haken: Betrag wird geteilt). „eigener Betrag je SuS“: eigene Spalte unter „Je Schüler/in“; liegt die Gesamtrechnung vor, prüft das Programm, ob die Summe passt. Belege werden verschlüsselt in der Planung gespeichert.</p>
      </div>
      <div class="card">
        <div class="toolbar"><h2 style="margin:0">Geplante Ausgaben</h2><span class="muted small">erwartete Zahlungen ohne Rechnung</span><div class="spacer"></div><button data-a="planNeu" class="primary">+ Geplante Ausgabe</button></div>
        ${geplant.length ? `<table class="edit"><thead><tr><th>erwartet am</th><th>Posten</th><th class="z">Betrag €</th><th>für</th><th title="Gutschrift/Zuschuss">Gutschr.</th><th></th><th></th></tr></thead><tbody>${plan_}</tbody></table>
        <p class="muted small">Summe: <b>${A.euro(erg.summeGeplant)}</b> · Geht in die voraussichtlichen Kosten und Rückzahlungen ein. Liegt die Rechnung vor: Betrag anpassen und „Rechnung liegt vor“.</p>` : '<p class="muted small">Keine geplanten Ausgaben. Hier trägst du Kosten ein, die noch kommen (z. B. Eintritte, Rückfahrt), damit die Rückzahlung realistisch berechnet wird.</p>'}
      </div>
      <div class="card">
        <div class="toolbar"><h2 style="margin:0">Einzahlungen</h2><div class="spacer"></div>
          <button data-a="einAlle" title="Für alle Teilnehmenden denselben Betrag eintragen">Für alle …</button>
          <button data-a="einNeu" class="primary">+ Einzahlung</button></div>
        <table class="edit"><thead><tr><th>Datum</th><th>Schüler/in</th><th class="z">Betrag €</th><th>Notiz</th><th></th></tr></thead><tbody>${ein}</tbody></table>
        <p class="muted small">Summe: <b>${A.euro(erg.summeEinzahlungen)}</b></p>
      </div>
      ${zahlungen(f)}
    <div class="card">
      <div class="toolbar"><h2 style="margin:0">Kosten und Rückzahlung je Schüler/in${geplant.length ? ' <span class="muted small">(voraussichtlich, inkl. geplanter Ausgaben)</span>' : ''}</h2><div class="spacer"></div>
        ${erg.liste.some((z) => A.offeneRueckzahlung(z) > 0) ? '<button data-a="rueckAlle">Als überwiesen markieren …</button>' : ''}</div>
      ${erg.hinweise.map((h) => `<div class="hinweisbox klein">${esc(h)}</div>`).join('')}
      <p class="muted small">Ausgezahlt wird der größtmögliche Betrag: Jede Rückzahlung ist auf ganze Cent abgerundet, in der Kasse bleiben höchstens ${Math.max(erg.personen - 1, 0)} Cent (${erg.personen} Personen).</p>
      ${erg.liste.length ? `<table class="erg"><thead><tr><th>Name</th><th class="z">eingezahlt</th><th class="z">Anteil gemeinsam</th><th class="z">Einzelkosten</th>${indivPosten.map((r) => `<th class="z" title="eigener Betrag je SuS">${esc(r.titel || 'Posten')}${r.geplant ? ' (geplant)' : ''}</th>`).join('')}<th class="z">Gesamtkosten</th><th class="z">Rückzahlung</th><th class="z">Nachzahlung</th><th title="Rückzahlung überwiesen am">überwiesen</th><th class="cb" title="Kosten trägt ein Amt">Amt</th><th>IBAN bzw. Amt</th><th>Kontoinhaber/in</th></tr></thead><tbody>${ergZeilen}</tbody></table>` : '<p class="muted">Noch keine Teilnehmenden („fährt mit“) oder Einzahlungen.</p>'}
    </div>`;
  }

  // ---------- Raten und Zahlungsstand ----------
  let nurOffene = false;
  function zahlungen(f) {
    const heute = heuteIso();
    const st = A.zahlungsstand(f, heute);
    const raten = st.raten.map((x) => `<tr data-obj="rate" data-id="${esc(x.id)}">
      <td>${inp(x, 'titel', 'ra-t-' + x.id, 'placeholder="z. B. Anzahlung"')}</td>
      <td class="z"><input data-f="betragCent" data-typ="cent" data-fk="ra-b-${esc(x.id)}" value="${A.euro(x.betragCent, true)}"></td>
      <td><input type="date" data-f="faellig" data-fk="ra-f-${esc(x.id)}" value="${esc(x.faellig)}"></td>
      <td><button class="mini" data-a="rateLoeschen" title="löschen">✕</button></td></tr>`).join('');
    const liste = st.liste.filter((z) => !nurOffene || z.offenCent > 0).sort((a, b) => sortName(a.schueler, b.schueler));
    const zeilen = liste.map((z) => `<tr><td>${esc(name(z.schueler))}${z.schueler.amt ? ' <span class="muted small">(Amt)</span>' : ''}</td>
      ${z.raten.map((c, i) => `<td class="z ${c <= 0 ? 'pos' : st.raten[i].faellig && st.raten[i].faellig < heute ? 'neg' : 'muted'}">${c <= 0 ? '✓' : A.euro(c)}</td>`).join('')}
      <td class="z">${A.euro(z.einzahlungCent)}</td><td class="z">${z.offenCent > 0 ? A.euro(z.offenCent) : ''}</td>
      <td class="z neg">${z.ueberfaelligCent > 0 ? A.euro(z.ueberfaelligCent) : ''}</td></tr>`).join('');
    return `<div class="card">
      <div class="toolbar"><h2 style="margin:0">Raten und Zahlungsstand</h2><div class="spacer"></div><button data-a="rateNeu" class="primary">+ Rate</button></div>
      ${st.raten.length ? `<table class="edit"><thead><tr><th>Rate</th><th class="z">Betrag je SuS €</th><th>fällig bis</th><th></th></tr></thead><tbody>${raten}</tbody></table>
      <div class="toolbar" style="margin-top:12px"><span>${st.anzahlUeberfaellig ? `<b class="warn">${st.anzahlUeberfaellig} SuS überfällig</b> (${A.euro(st.summeUeberfaellig)})` : 'Keine überfälligen Zahlungen.'} <span class="muted">· insgesamt offen: ${A.euro(st.summeOffen)}</span></span><div class="spacer"></div>
        <label class="check"><input type="checkbox" id="nurOffene" ${nurOffene ? 'checked' : ''}> nur offene zeigen</label></div>
      ${zeilen ? `<table class="erg"><thead><tr><th>Name</th>${st.raten.map((x) => `<th class="z">${esc(x.titel || 'Rate')}${x.faellig ? `<br><span class="muted small">${P.dat(x.faellig)}</span>` : ''}</th>`).join('')}<th class="z">eingezahlt</th><th class="z">offen</th><th class="z">überfällig</th></tr></thead><tbody>${zeilen}</tbody></table>` : `<p class="muted">${st.liste.length ? 'Alle haben gezahlt.' : 'Noch keine Teilnehmenden („fährt mit“).'}</p>`}
      <p class="muted small">Einzahlungen werden der Reihe nach auf die Raten angerechnet (frühestes Datum zuerst). Berücksichtigt werden alle mit „fährt mit“. Die Raten ändern nichts an Kosten und Rückzahlung.</p>`
    : '<p class="muted small">Trage hier ein, was jede Person bis wann zahlen soll (z. B. Anzahlung und Restzahlung). Dann siehst du sofort, wer noch nicht gezahlt hat.</p>'}
    </div>`;
  }

  // ---------- Rückzahlung überwiesen ----------
  function rueckZelle(z) {
    const s = z.schueler, offen = A.offeneRueckzahlung(z), gezahlt = s.rueckCent || 0;
    if (z.rueckzahlungCent <= 0 && !gezahlt) return '<td></td>';
    const zuViel = gezahlt - Math.max(z.rueckzahlungCent, 0);
    return `<td class="rueck" data-obj="sus" data-id="${esc(s.id)}"><input type="checkbox" data-rueck="${esc(s.id)}" data-fk="s-rz-${esc(s.id)}" ${gezahlt && !offen ? 'checked' : ''} title="Rückzahlung ist überwiesen">
      ${gezahlt ? `<input type="date" data-f="rueckDatum" data-fk="s-rd-${esc(s.id)}" value="${esc(s.rueckDatum)}" title="überwiesen am">` : ''}
      ${gezahlt && offen ? `<div class="warn small">${A.euro(gezahlt)} überwiesen, noch ${A.euro(offen)} offen</div>` : ''}${zuViel > 0 ? `<div class="warn small">${A.euro(zuViel)} zu viel überwiesen</div>` : ''}</td>`;
  }
  const rueckMarkieren = (z, datum) => { z.schueler.rueckCent = z.rueckzahlungCent; z.schueler.rueckDatum = datum; };
  $('#main').addEventListener('change', (e) => {
    if (e.target.id === 'nurOffene') { nurOffene = e.target.checked; render(); return; }
    const id = e.target.dataset.rueck; if (!id) return;
    const z = A.berechne(fahrt()).liste.find((x) => x.schueler.id === id); if (!z) return;
    if (e.target.checked) rueckMarkieren(z, heuteIso());
    else { delete z.schueler.rueckCent; delete z.schueler.rueckDatum; }
    geaendert(); render();
  });
  function rueckAlle() {
    const offen = A.berechne(fahrt()).liste.filter((z) => A.offeneRueckzahlung(z) > 0);
    const bereit = offen.filter((z) => z.schueler.amt || A.ibanOk(z.schueler.iban || ''));
    if (!bereit.length) throw new Error(offen.length ? 'Bei allen offenen Rückzahlungen fehlt eine gültige IBAN.' : 'Es sind keine Rückzahlungen offen.');
    dialog('Rückzahlungen als überwiesen markieren', `
      <p>${bereit.length} Rückzahlungen, zusammen <b>${A.euro(bereit.reduce((a, z) => a + A.offeneRueckzahlung(z), 0))}</b>.</p>
      ${offen.length > bereit.length ? `<p class="muted small">${offen.length - bereit.length} ohne gültige IBAN bleiben offen.</p>` : ''}
      <label>Überwiesen am <input name="datum" type="date" value="${heuteIso()}"></label>`,
    [['Abbrechen'], ['Markieren', 'primary', (d) => {
      for (const z of bereit) rueckMarkieren(z, d.datum || heuteIso());
      geaendert(); render(); toast(`${bereit.length} Rückzahlungen als überwiesen markiert.`);
    }]]);
  }

  async function einAlle() {
    const tn = A.teilnehmende(fahrt());
    if (!tn.length) throw new Error('Keine Teilnehmenden mit „fährt mit“.');
    dialog('Einzahlung für alle Teilnehmenden', `
      <p class="muted small">Legt für jede der ${tn.length} Personen, die mitfahren, eine Einzahlung an.</p>
      <label>Betrag € <input name="betrag" placeholder="z. B. 450,00"></label>
      <label>Datum <input name="datum" type="date" value="${heuteIso()}"></label>
      <label>Notiz <input name="notiz" placeholder="z. B. 1. Rate"></label>`,
    [['Abbrechen'], ['Anlegen', 'primary', (d) => {
      const c = A.zuCent(d.betrag);
      if (!c) throw new Error('Bitte einen Betrag eingeben.');
      for (const s of tn) fahrt().einzahlungen.push({ id: V.neueId('e'), schuelerId: s.id, betragCent: c, datum: d.datum, notiz: d.notiz });
      geaendert(); render();
    }]]);
  }

  function rechSus(rech) {
    const f = fahrt();
    const ids = new Set(rech.schuelerIds || []);
    dialog(`„${rech.titel || 'Rechnung'}“ betrifft …`, `
      <div class="toolbar"><button type="button" id="alleAn">alle</button><button type="button" id="alleAus">keine</button>
        ${(V.FAHRTARTEN[f.art] || {}).ski ? `<label>Auswahl <select id="sportSel"><option value="">–</option><option value="Ski">alle Skifahrer/innen</option><option value="Snowboard">alle Snowboarder/innen</option></select></label>` : ''}</div>
      <div class="susliste">${[...f.schueler].sort(sortName).map((s) => `<label class="check"><input type="checkbox" name="s_${esc(s.id)}" data-sport="${esc(s.sportart || '')}" data-tn="${esc(s.teilnahme)}" ${ids.has(s.id) ? 'checked' : ''}> ${esc(name(s))}${s.sportart ? ` <span class="muted small">${esc(s.sportart)}</span>` : ''}${s.teilnahme === 'ja' ? '' : ' <span class="muted small">(' + (s.teilnahme === 'nein' ? 'fährt nicht' : 'offen') + ')</span>'}</label>`).join('')}</div>
      <p class="muted small">Der Betrag wird gleichmäßig auf die gewählten Personen verteilt.</p>`,
    [['Abbrechen'], ['Übernehmen', 'primary', (d) => {
      rech.schuelerIds = Object.keys(d).filter((k) => k.startsWith('s_') && d[k]).map((k) => k.slice(2));
      geaendert(); render();
    }]], (form) => {
      form.querySelector('#alleAn').onclick = () => form.querySelectorAll('.susliste input').forEach((c) => { c.checked = true; });
      form.querySelector('#alleAus').onclick = () => form.querySelectorAll('.susliste input').forEach((c) => { c.checked = false; });
      const sel = form.querySelector('#sportSel');
      // Schnellauswahl: hakt genau die Teilnehmenden („fährt mit“) dieser Sportart an; danach einzeln anpassbar
      if (sel) sel.onchange = () => { if (!sel.value) return; form.querySelectorAll('.susliste input').forEach((c) => { c.checked = c.dataset.sport === sel.value && c.dataset.tn === 'ja'; }); };
    });
  }

  // ---------- PDF-Export ----------
  function vorlageZeile(art, titel, text, warn) {
    const v = (fahrt().vorlagen || {})[art];
    const tn = A.teilnehmende(fahrt());
    return `<div class="io"><div><b>${titel}</b><div class="muted small">${text} Formatierung und Kopf der Vorlage bleiben erhalten.</div>
      <div class="small">${v ? `Vorlage: <b>${esc(v.name)}</b> <button class="mini" data-a="vorlage" data-art="${art}">andere wählen</button>` : '<span class="warn">Noch keine Vorlage hinterlegt.</span>'}</div>${warn ? `<div class="warn small">${esc(warn)}</div>` : ''}</div>
      ${v ? `<button class="primary" data-a="excel" data-art="${art}" ${tn.length ? '' : 'disabled'}>Excel …</button>` : `<button class="primary" data-a="vorlage" data-art="${art}">Vorlage wählen …</button>`}</div>`;
  }
  // Export-Passwort (eigenes, in der Planung gespeichert). Ohne Passwort keine Exporte.
  // Der Haken „verschlüsseln“ gilt nur für den nächsten Export und springt danach wieder auf an.
  let ohneVerschl = false, letzterVerschl = true;
  function brauchtExportPw() {
    if (!plan.exportPasswort) {
      setTimeout(() => AKTIONEN.exportPw(), 0);
      throw new Error('Bitte zuerst ein Export-Passwort festlegen (Reiter PDF-Export).');
    }
  }
  function hakenZurueck() { ohneVerschl = false; const cb = $('#exportVerschl'); if (cb) cb.checked = true; }
  let letzterExport = null;
  const abbruch = () => Object.assign(new Error('Export abgebrochen.'), { abbruch: true });
  // Unverschlüsselter Export: Empfänger abfragen (eigenes Dialogfenster, da oft aus einem anderen Dialog heraus)
  function empfaengerFragen(titel) {
    return new Promise((ok) => {
      const d = document.createElement('dialog'); d.className = 'empf';
      d.innerHTML = `<form method="dialog"><h2>Unverschlüsselter Export</h2>
        <p><b>${esc(titel)}</b> wird ohne Passwort gespeichert.</p>
        <div class="warnbox small"><b>Datenminimierung (Art. 5 DSGVO):</b> Nur die Daten weitergeben, die der Empfänger wirklich braucht, nur auf dem vorgesehenen Weg (z. B. Dienst-E-Mail, Portal des Veranstalters) und die Datei danach löschen – auch im Download-Ordner.</div>
        <label>An wen geht die Datei? <input name="emp" required maxlength="120" placeholder="z. B. Skiverleih, Klühspies, Schulleitung"></label>
        <div class="dlgbtn"><button value="" type="button" data-x="0">Abbrechen</button><button value="ok" class="primary" data-x="1">Unverschlüsselt speichern</button></div></form>`;
      document.body.appendChild(d);
      const fertig = (v) => { d.close(); d.remove(); ok(v); };
      d.querySelector('[data-x="0"]').onclick = () => fertig('');
      d.querySelector('form').onsubmit = (e) => { e.preventDefault(); const v = d.querySelector('input').value.trim(); if (v) fertig(v); };
      d.addEventListener('cancel', (e) => { e.preventDefault(); fertig(''); });
      d.showModal(); d.querySelector('input').focus();
    });
  }
  async function verschl(titel) {
    brauchtExportPw();
    if (!ohneVerschl) { letzterExport = { titel, verschluesselt: true }; return plan.exportPasswort; }
    hakenZurueck();
    const empfaenger = await empfaengerFragen(titel);
    if (!empfaenger) throw abbruch();
    letzterExport = { titel, verschluesselt: false, empfaenger };
    return { unverschluesselt: true, empfaenger };
  }
  // Nach erfolgreichem Speichern: im Exportprotokoll der Planung vermerken
  function gespeichertToast(art) {
    const x = letzterExport || { titel: art, verschluesselt: true };
    plan.exportProtokoll = [{ zeit: new Date().toISOString().slice(0, 16).replace('T', ' '), titel: x.titel, verschluesselt: x.verschluesselt, empfaenger: x.empfaenger || '' }, ...(plan.exportProtokoll || [])].slice(0, 300);
    letzterExport = null; geaendert();
    toast(`${art} gespeichert${x.verschluesselt ? ' (mit Export-Passwort verschlüsselt)' : ` (unverschlüsselt, an ${x.empfaenger})`}.`);
  }
  function exporte() {
    const f = fahrt();
    const tn = A.teilnehmende(f);
    const ohneGeb = tn.filter((s) => !s.geburtsdatum).length;
    const ohneSki = tn.filter((s) => !s.sportart || !s.schuhgroesse || !s.groesse).length;
    const ski = (V.FAHRTARTEN[f.art] || {}).ski;
    const zeile = (a, titel, text, warn) => `<div class="io"><div><b>${titel}</b><div class="muted small">${text}</div>${warn ? `<div class="warn small">${warn}</div>` : ''}</div><button class="primary" data-a="${a}" ${tn.length ? '' : 'disabled'}>PDF …</button></div>`;
    return `<div class="card form" style="max-width:820px">
      <h2>PDF-Export</h2>
      <p class="muted small">Enthalten sind alle ${tn.length} Schülerinnen und Schüler mit „fährt mit“, alphabetisch. Nur an die vorgesehenen Stellen geben und nach der Fahrt löschen.</p>
      <div class="io"><div><b>Export-Passwort</b><div class="muted small">Eigenes Passwort für PDF- und Excel-Exporte (nicht das Passwort der Planung), ${V.PASSWORT_REGEL}. Für Verleih, Veranstalter usw. den Haken entfernen – das gilt nur für den nächsten Export. CSV lässt sich nicht verschlüsseln und geht nur mit entferntem Haken.</div>
        ${!plan.exportPasswort ? '<div class="warn small">Noch kein Export-Passwort festgelegt – ohne Passwort sind keine Exporte möglich.</div>' : ''}</div>
        <div><label class="check" title="Gilt nur für den nächsten Export, danach wieder an"><input type="checkbox" id="exportVerschl" ${ohneVerschl ? '' : 'checked'}> verschlüsseln</label>
        <button class="mini" data-a="exportPw">${plan.exportPasswort ? 'Passwort ändern …' : 'Passwort festlegen …'}</button></div></div>
      ${zeile('pdfTn', 'Teilnehmerliste für die Schulleitung', 'Nach Vorlage der Schule: Begleitpersonen und SuS mit Nachname, Vorname, Geburtsdatum; Feld für Datum, Unterschrift, Schulstempel.', ohneGeb ? `${ohneGeb} ohne Geburtsdatum.` : '')}
      ${zeile('pdfVers', 'Teilnehmerdaten für die Reiseversicherung', 'Name, Vorname, Geburtsdatum, Geschlecht; Begleitpersonen; Versicherung und Buchungsnummer.', ohneGeb ? `${ohneGeb} ohne Geburtsdatum.` : '')}
      ${ski ? zeile('pdfSki', 'Teilnehmerdaten für den Skiverleih', 'Sportart, Können, Größe, Gewicht, Schuhgröße, Kopfumfang, Leihmaterial (mit Summen).', ohneSki ? `${ohneSki} mit unvollständigen Skidaten.` : '') : ''}
      ${ski ? vorlageZeile('ski', 'Excel-Liste für den Skiverleih', 'Füllt die Excel-Vorlage des Verleihs (Name, Vorname, Gewicht, Größe, Können L/A/S, Alter, Material AC/SB, Schuhgröße, Helm).', ohneSki ? `${ohneSki} mit unvollständigen Skidaten.` : '') : ''}
      ${vorlageZeile('tn', 'Teilnehmerliste des Veranstalters (Excel)', 'Füllt z. B. die Klühspies-Vorlage: Kopfdaten (Schule, Fahrtleitung, Unterkunft, Skipässe, Vorgangsnummer), Begleitpersonen und SuS mit Geschlecht und Geburtsdatum.', [ohneGeb ? `${ohneGeb} SuS ohne Geburtsdatum.` : '', begleitPersonen(f).length ? '' : 'Keine Begleitpersonen (Reiter A1-Bescheinigung bzw. Feld „Begleitpersonen“).'].filter(Boolean).join(' '))}
      <div class="io"><div><b>Rückzahlungsliste (Excel oder CSV)</b><div class="muted small">Schüler/in, IBAN, Kontoinhaber/in, Rückzahlungsbetrag und Verwendungszweck – alle mit offener Rückzahlung, z. B. für Sammelüberweisungen. Was in der Abrechnung als überwiesen markiert ist, fehlt hier. Wer über ein Amt läuft, steht mit dem Amt in der Liste.</div></div><div style="display:flex;gap:6px"><button class="primary" data-a="rueckXlsx" ${tn.length ? '' : 'disabled'}>Excel …</button><button data-a="rueckCsv" ${tn.length ? '' : 'disabled'}>CSV …</button></div></div>
      <div class="io"><div><b>Abrechnungsbrief an die Eltern</b><div class="muted small">Je Schüler/in eine Seite: Kostenaufstellung, eingezahlter Betrag, Rück- oder Nachzahlung. Text passt sich an: Überweisung auf die hinterlegte IBAN, Bitte um Bankverbindung, Amt oder Nachzahlung aufs Schulkonto.</div></div><button class="primary" data-a="elternbrief" ${tn.length ? '' : 'disabled'}>PDF …</button></div>
      <div class="io"><div><b>Genehmigungsschreiben der Schulleitung</b><div class="muted small">Schreiben „Genehmigung der ${esc(f.name)} zur Vorlage beim Skigebiet/Veranstalter“ mit Klassen, Zeitraum, Ziel, Unterkunft und Betreuern, Feld für Unterschrift und Stempel.</div></div><button class="primary" data-a="genehmigung">PDF …</button></div>
      ${ski ? `<div class="io"><div><b>Teilnehmerliste nach Sportart</b><div class="muted small">Name, Klasse, Können und Notizspalte, z. B. für die Einteilung in Ski- und Snowboardgruppen. Ski: ${tn.filter((s) => s.sportart === 'Ski').length}, Snowboard: ${tn.filter((s) => s.sportart === 'Snowboard').length}${tn.filter((s) => !s.sportart).length ? `, ohne Angabe: ${tn.filter((s) => !s.sportart).length}` : ''}.</div></div>
        <select id="sportWahl"><option value="">Ski und Snowboard (je eine Seite)</option><option value="Ski">nur Ski</option><option value="Snowboard">nur Snowboard</option><option value="ohne">ohne Angabe</option></select>
        <button class="primary" data-a="pdfSport" ${tn.length ? '' : 'disabled'}>PDF …</button></div>` : ''}
      ${zeile('pdfEssen', 'Verpflegung für die Unterkunft', `Anzahl vegetarisch/vegan und Liste mit Essenshinweisen. Vegetarisch: ${tn.filter((s) => s.vegetarisch && !s.vegan).length}, vegan: ${tn.filter((s) => s.vegan).length}, mit Hinweis: ${tn.filter((s) => s.essen).length}.`)}
      ${zeile('pdfZiLeer', 'Zimmerliste zum Eintragen', 'Leere Liste je Jungen- und Mädchenzimmer mit Zimmernummer und Bettenzahl zum handschriftlichen Ausfüllen.', (fahrt().zimmer || []).length ? '' : 'Noch keine Zimmer angelegt (Reiter „Zimmer“).')}
      ${zeile('pdfZi', 'Zimmeraufteilung', 'Je eine Seite Jungen- und Mädchenzimmer, nur Vornamen (Bearbeitung im Reiter „Zimmer“).', (fahrt().zimmer || []).length ? (tn.filter((s) => !(fahrt().zimmer || []).some((z) => z.id === s.zimmerId)).length ? `${tn.filter((s) => !(fahrt().zimmer || []).some((z) => z.id === s.zimmerId)).length} noch ohne Zimmer.` : '') : 'Noch keine Zimmer angelegt.')}
      ${zeile('pdfAbr', 'Abrechnung', 'Rechnungen, Einzahlungen, Kosten und Rück-/Nachzahlung je Schüler/in.')}
    </div>`;
  }
  async function pdf(art) {
    const f = fahrt();
    const html = { pdfZi: () => P.zimmer(plan, f), pdfZiLeer: () => P.zimmerLeer(plan, f), pdfEssen: () => P.verpflegung(plan, f), pdfSport: () => P.sportarten(plan, f, ($('#sportWahl') || {}).value || ''), pdfTn: () => P.teilnehmerliste(plan, f, begleitPersonen(f)), pdfVers: () => P.versicherung(plan, f), pdfSki: () => P.skimaterial(plan, f), pdfAbr: () => P.abrechnung(plan, f, A.berechne(f), A) }[art]();
    const sw = ($('#sportWahl') || {}).value;
    const titel = { pdfEssen: 'Verpflegung', pdfZi: 'Zimmeraufteilung', pdfZiLeer: 'Zimmerliste zum Eintragen', pdfSport: sw && sw !== 'ohne' ? `Teilnehmerliste ${sw}` : 'Teilnehmerliste Sportart', pdfTn: 'Teilnehmerliste', pdfVers: 'Reiseversicherung', pdfSki: 'Skimaterial', pdfAbr: 'Abrechnung' }[art];
    const datei = await api('export-pdf', html, dateiname(titel), await verschl(titel));
    if (datei) { gespeichertToast('PDF'); api('show-file', datei).catch(() => {}); }
  }


  // Excel-Vorlagen (Skiverleih, Teilnehmerliste): liegen verschlüsselt in der Planung (gehen mit auf andere Geräte)
  async function vorlageWaehlen(art) {
    const v = await api('vorlage-laden', art);
    if (!v) return;
    const f = fahrt();
    f.vorlagen ||= {};
    f.vorlagen[art] = { name: v.name, daten: v.daten };
    geaendert(); render();
    toast(`Vorlage übernommen (${v.info}).`);
  }
  const KOENNEN_KUERZEL = { 'Anfänger': 'L', 'Fortgeschritten': 'A', 'Könner': 'S' };
  const MATERIAL_KUERZEL = { Ski: 'AC', Snowboard: 'SB' };
  function alterAm(geb, stichtag) {
    if (!geb) return '';
    const g = new Date(geb + 'T00:00:00'), t = stichtag ? new Date(stichtag + 'T00:00:00') : new Date();
    if (isNaN(g) || isNaN(t)) return '';
    let a = t.getFullYear() - g.getFullYear();
    if (t.getMonth() < g.getMonth() || (t.getMonth() === g.getMonth() && t.getDate() < g.getDate())) a--;
    return a >= 0 && a < 120 ? String(a) : '';
  }
  // Begleitpersonen: Lehrkräfte, die im Reiter A1 für diese Fahrt angehakt sind; sonst Freitextfeld „Begleitpersonen“
  function begleitPersonen(f) {
    const lk = plan.lehrkraefte.filter((p) => (f.a1 || { personIds: [] }).personIds.includes(p.id));
    if (lk.length) return lk.map((p) => ({ nachname: p.name || '', vorname: p.vorname || '', geschlecht: p.geschlecht || '', geburtsdatum: p.geburtsdatum || '' }));
    return String(f.begleitung || '').split(/[\n;]+/).map((t) => t.trim()).filter(Boolean).map((t) => {
      const sex = /^frau\s/i.test(t) ? 'w' : /^herr\s/i.test(t) ? 'm' : '';
      const ohne = t.replace(/^(frau|herr)\s+/i, '');
      if (ohne.includes(',')) { const [n, v] = ohne.split(',').map((x) => x.trim()); return { nachname: n, vorname: v, geschlecht: sex, geburtsdatum: '' }; }
      const w = ohne.split(/\s+/); return { nachname: w.slice(-1)[0], vorname: w.slice(0, -1).join(' '), geschlecht: sex, geburtsdatum: '' };
    });
  }
  const deDatum = (iso) => (iso ? iso.split('-').reverse().join('.') : '');
  async function excelExport(art) {
    const f = fahrt();
    const v = (f.vorlagen || {})[art];
    if (!v) return vorlageWaehlen(art);
    const tn = A.teilnehmende(f).sort(sortName);
    let daten, titel;
    if (art === 'ski') {
      titel = 'Skimaterial';
      daten = { personen: tn.map((s) => ({
        nachname: s.nachname || '', vorname: s.vorname || '',
        gewicht: String(s.gewicht || ''), groesse: String(s.groesse || ''),
        koennen: KOENNEN_KUERZEL[s.koennen] || '', alter: alterAm(s.geburtsdatum),
        material: MATERIAL_KUERZEL[s.sportart] || '', schuhgroesse: String(s.schuhgroesse || ''),
        helm: (s.material || {}).helm ? 'Ja' : 'Nein'
      })) };
    } else {
      titel = 'Teilnehmerliste Veranstalter';
      daten = {
        kopf: {
          schule: plan.dienststelle.bezeichnung || plan.schule || '', leitung: plan.lehrkraft || '',
          telefon: plan.lehrkraftTelefon || '', email: plan.lehrkraftEmail || '',
          unterkunft: f.unterkunft || '', aufenthalt: [deDatum(f.von), deDatum(f.bis)].filter(Boolean).join(' – '),
          skipassOrt: f.skipassOrt || '', skipassTag: f.skipassTag || '', vorgang: f.vorgangsnummer || ''
        },
        begleitung: begleitPersonen(f),
        schueler: tn.map((s) => ({ nachname: s.nachname || '', vorname: s.vorname || '', geschlecht: ['m', 'w'].includes(s.geschlecht) ? s.geschlecht : '', geburtsdatum: s.geburtsdatum || '' }))
      };
    }
    const datei = await api('excel-export', art, v.daten, daten, dateiname(titel), await verschl(titel));
    if (datei) { gespeichertToast('Excel'); api('show-file', datei).catch(() => {}); }
  }

  // Genehmigungsschreiben der Schulleitung (Vorlage beim Skigebiet/Veranstalter)
  function klassenText(tn) {
    const k = [...new Set(tn.map((s) => String(s.klasse || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
    if (!k.length) return '';
    return k.length === 1 ? `der Klasse ${k[0]}` : `der Klassen ${k.slice(0, -1).join(', ')} und ${k[k.length - 1]}`;
  }
  function betreuerText(f) {
    const b = begleitPersonen(f).map((p) => `${p.geschlecht === 'w' ? 'Frau ' : p.geschlecht === 'm' ? 'Herr ' : ''}${p.vorname} ${p.nachname}`.trim());
    return b.length > 1 ? `${b.slice(0, -1).join(', ')} und ${b[b.length - 1]}` : (b[0] || '');
  }
  // Abrechnungsbriefe an die Eltern (eine Seite je Schüler/in)
  function anteilVon(r, s, f) {
    if (r.fuer === 'individuell') return (r.betraege || {})[s.id] || 0;
    const g = r.fuer === 'einzeln' ? (r.schuelerIds || []) : A.teilnehmende(f).filter((x) => r.fuer === 'alle' || !r.fuer || x.sportart === r.fuer).map((x) => x.id);
    if (!g.includes(s.id)) return 0;
    return r.fuer === 'einzeln' && r.jeSus ? r.betragCent : r.betragCent / g.length;
  }
  // CSV-Zelle: Semikolon-getrennt, Formeln unschädlich machen (=, +, -, @ am Anfang)
  const csvZelle = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  async function rueckCsv(alsExcel) {
    const f = fahrt();
    const erg = A.berechne(f);
    const liste = [...erg.liste].filter((z) => A.offeneRueckzahlung(z) > 0).sort((a, b) => sortName(a.schueler, b.schueler));
    if (!liste.length) throw new Error('Es gibt keine offenen Rückzahlungen.');
    const kopf = ['Nachname', 'Vorname', 'IBAN', 'Kontoinhaber', 'Rückzahlung', 'Verwendungszweck', 'Amt'];
    const zeilen = liste.map((z) => { const s = z.schueler; return [s.nachname, s.vorname, s.amt ? '' : A.ibanFormat(s.iban || ''), s.amt ? '' : (s.kontoinhaber || ''), A.euro(A.offeneRueckzahlung(z), true), `Rückzahlung ${f.name} ${s.vorname} ${s.nachname}`.trim(), s.amt ? (s.amtName || 'Amt') : '']; });
    const ohne = liste.filter((z) => !z.schueler.amt && !A.ibanOk(z.schueler.iban || '')).length;
    if (alsExcel) {
      const daten = liste.map((z, i) => { const s = z.schueler; return [s.nachname, s.vorname, zeilen[i][2], zeilen[i][3], A.offeneRueckzahlung(z) / 100, zeilen[i][5], zeilen[i][6]]; });
      const datei = await api('export-xlsx', 'Rückzahlungen', [kopf, ...daten], dateiname('Rückzahlungen'), await verschl('Rückzahlungsliste (Excel)'));
      if (datei) { gespeichertToast(`Excel (${liste.length} Rückzahlungen${ohne ? `, ${ohne} ohne gültige IBAN` : ''})`); api('show-file', datei).catch(() => {}); }
      return;
    }
    const text = [kopf, ...zeilen].map((z) => z.map(csvZelle).join(';')).join('\r\n') + '\r\n';
    brauchtExportPw();
    if (!ohneVerschl) throw new Error('CSV-Dateien lassen sich nicht verschlüsseln. Für diesen Export den Haken „verschlüsseln“ entfernen oder „Excel …“ nehmen.');
    const freigabe = await verschl('Rückzahlungsliste (CSV)');
    const datei = await api('export-csv', text, dateiname('Rückzahlungen'), freigabe);
    if (datei) { gespeichertToast(`CSV (${liste.length} Rückzahlungen${ohne ? `, ${ohne} ohne gültige IBAN` : ''}).`); api('show-file', datei).catch(() => {}); }
  }
  function elternbrief() {
    const f = fahrt();
    const h = new Date();
    const heute = `${String(h.getDate()).padStart(2, '0')}.${String(h.getMonth() + 1).padStart(2, '0')}.${h.getFullYear()}`;
    const g = { titel: `Abrechnung ${f.name}`, gemeinsam: (V.FAHRTARTEN[f.art] || {}).ski ? 'Reisekosten inkl. Hin- und Rückfahrt, Übernachtungen mit Vollverpflegung, Skibus, Skipass, Reiserücktrittversicherung, Müllgebühren' : 'Reisekosten inkl. Hin- und Rückfahrt, Übernachtungen, Verpflegung und Programm', schluss: `Wenn Sie Fragen zur Abrechnung haben, schreiben Sie mir gern eine Mail${plan.lehrkraftEmail ? ` (${plan.lehrkraftEmail})` : ''}.`, ...(f.elternbrief || {}) };
    const geplant = f.rechnungen.some((r) => r.geplant);
    dialog('Abrechnungsbrief an die Eltern', `
      <label>Überschrift <input name="titel" value="${esc(g.titel)}"></label>
      <label class="top">Beschreibung der gemeinsamen Kosten <textarea name="gemeinsam" rows="3">${esc(g.gemeinsam)}</textarea></label>
      <label class="top">Schlusssatz <textarea name="schluss" rows="2">${esc(g.schluss)}</textarea></label>
      <label>Ort, Datum <input name="datum" value="${esc(`${plan.dienststelle.ort || ''}${plan.dienststelle.ort ? ', ' : ''}${heute}`)}"></label>
      ${geplant ? '<div class="warnbox">Es gibt noch geplante Ausgaben ohne Rechnung – die Beträge sind vorläufig.</div>' : ''}
      ${plan.dienststelle.kontoIban ? '' : '<p class="muted small">Für Nachzahlungen fehlt die IBAN des Schulkontos (Reiter A1-Bescheinigung → Dienststelle).</p>'}`,
    [['Abbrechen'], ['PDF erzeugen', 'primary', async (x) => {
      f.elternbrief = { titel: x.titel, gemeinsam: x.gemeinsam, schluss: x.schluss };
      geaendert();
      const erg = A.berechne(f);
      const briefe = [...erg.liste].filter((z) => z.schueler.teilnahme === 'ja' || z.einzahlungCent).sort((a, b) => sortName(a.schueler, b.schueler)).map((z) => {
        const extra = f.rechnungen.filter((r) => r.fuer && r.fuer !== 'alle').map((r) => ({ titel: r.titel || 'Einzelposten', cent: Math.round((r.gutschrift ? -1 : 1) * anteilVon(r, z.schueler, f)) })).filter((p) => p.cent);
        const posten = [{ titel: x.gemeinsam, cent: z.kostenCent - extra.reduce((a, p) => a + p.cent, 0) }, ...extra].filter((p) => p.cent || z.schueler.teilnahme === 'ja');
        return { schueler: z.schueler, posten, kostenCent: z.kostenCent, einzahlungCent: z.einzahlungCent, rueckzahlungCent: z.rueckzahlungCent };
      });
      const datei = await api('export-pdf', P.elternbriefe(plan, f, briefe, { ...x, vorlaeufig: geplant }, A), dateiname('Abrechnung Eltern'), await verschl('Abrechnungsbriefe an die Eltern'));
      if (datei) { gespeichertToast('PDF'); api('show-file', datei).catch(() => {}); }
    }]]);
  }

  function genehmigung() {
    const f = fahrt();
    const d = plan.dienststelle;
    const h = new Date();
    const heute = `${String(h.getDate()).padStart(2, '0')}.${String(h.getMonth() + 1).padStart(2, '0')}.${h.getFullYear()}`;
    const ski = (V.FAHRTARTEN[f.art] || {}).ski;
    const g = { titel: ski ? 'Genehmigung der Skifahrt' : `Genehmigung der Klassenfahrt`, untertitel: ski ? 'zur Vorlage beim Skigebiet' : 'zur Vorlage beim Veranstalter',
      gruppe: klassenText(A.teilnehmende(f)), betreuer: betreuerText(f), datum: `${d.ort || ''}${d.ort ? ', den ' : ''}${heute}`, ...(f.genehmigung || {}) };
    const zeit = [f.von, f.bis].filter(Boolean).map(deDatum).join(' – ');
    dialog('Genehmigungsschreiben', `
      <label>Überschrift <input name="titel" value="${esc(g.titel)}"></label>
      <label>Zusatz <input name="untertitel" value="${esc(g.untertitel)}"></label>
      <label>Gruppe <input name="gruppe" value="${esc(g.gruppe)}" placeholder="z. B. des 10. Jahrgangs"></label>
      <label>Betreuer/innen <input name="betreuer" value="${esc(g.betreuer)}" placeholder="Frau … und Herr …"></label>
      <label>Ort, Datum <input name="datum" value="${esc(g.datum)}"></label>
      <p class="muted small">Text: „Hiermit genehmige ich die offizielle Schulveranstaltung ${esc(g.gruppe || '…')} vom ${esc(zeit || '…')} nach ${esc(f.ziel || '…')}${f.unterkunft ? ` in die Unterkunft ${esc(f.unterkunft)}` : ''}. Verantwortliche Betreuer werden ${esc(g.betreuer || '…')} sein.“ Briefkopf aus der Dienststelle (Reiter A1-Bescheinigung).</p>`,
    [['Abbrechen'], ['PDF erzeugen', 'primary', async (x) => {
      f.genehmigung = { titel: x.titel, untertitel: x.untertitel, gruppe: x.gruppe, betreuer: x.betreuer };
      geaendert();
      const datei = await api('export-pdf', P.genehmigung(plan, f, { ...x }), dateiname('Genehmigung'), await verschl('Genehmigungsschreiben'));
      if (datei) { gespeichertToast('PDF'); api('show-file', datei).catch(() => {}); }
    }]]);
  }

  // ---------- A1-Bescheinigung ----------
  const LK_FELDER = [
    ['name', 'Name'], ['vorname', 'Vorname'], ['titel', 'Titel'], ['personalnummer', 'Personalnummer'],
    ['geburtsname', 'Geburtsname'], ['geburtsdatum', 'Geburtsdatum', 'date'], ['geburtsort', 'Geburtsort'], ['geburtsland', 'Geburtsland'],
    ['staatsangehoerigkeit', 'Staatsangehörigkeit'], ['strasse', 'Straße'], ['hausnummer', 'Hausnummer'], ['plz', 'PLZ'], ['ort', 'Ort'],
    ['svnr', 'Sozialversicherungsnr.'], ['versorgungswerkName', 'Versorgungswerk (falls Mitglied)'], ['kvName', 'Gesetzliche Krankenkasse']
  ];
  function a1Fehlt(p, f) {
    const d = plan.dienststelle, e = f.a1.einsatz, x = [];
    if (!d.bezeichnung) x.push('Dienststelle');
    if (!p.name || !p.vorname) x.push('Name');
    if (!p.geburtsdatum) x.push('Geburtsdatum');
    if (!p.strasse || !p.plz || !p.ort) x.push('Anschrift');
    if (!p.svnr) x.push('Sozialversicherungsnr.');
    if (!p.verhaeltnis) x.push('Beamte/Beschäftigte');
    if (!p.kv) x.push('Krankenversicherung');
    if (!e.staat) x.push('Staat des Einsatzorts');
    if (!f.von || !f.bis) x.push('Zeitraum (Überblick)');
    return x;
  }
  function a1Tab() {
    const f = fahrt(), d = plan.dienststelle, e = f.a1.einsatz;
    const dfeld = (k, l) => `<label>${l} ${inp(d, k, 'dst-' + k)}</label>`;
    const efeld = (k, l, ph) => `<label>${l} ${inp(e, k, 'a1e-' + k, ph ? `placeholder="${esc(ph)}"` : '')}</label>`;
    const sel = (p, k, opts) => `<select data-f="${k}" data-fk="lk-${k}-${esc(p.id)}">${opts.map(([v, t]) => `<option value="${v}" ${String(p[k] || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const personen = plan.lehrkraefte.map((p) => {
      const mit = f.a1.personIds.includes(p.id);
      const fehlt = a1Fehlt(p, f);
      return `<div class="card lk" data-obj="lk" data-id="${esc(p.id)}">
        <div class="toolbar"><label class="check"><input type="checkbox" data-a="a1Mit" ${mit ? 'checked' : ''}> <b>${esc(p.vorname || '')} ${esc(p.name || 'Neue Person')}</b> fährt bei „${esc(f.name)}“ mit</label>
          <div class="spacer"></div>
          ${mit ? `<button class="primary" data-a="a1Pdf" ${fehlt.length ? `title="Es fehlt: ${esc(fehlt.join(', '))}"` : ''}>A1-PDF …</button>` : ''}
          <button class="mini" data-a="lkLoeschen" title="Person löschen">✕</button></div>
        ${mit && fehlt.length ? `<div class="hinweisbox klein">Es fehlt: ${esc(fehlt.join(', '))}</div>` : ''}
        <div class="lkgrid">${LK_FELDER.map(([k, l, t]) => `<label>${l}<input data-f="${k}" data-fk="lk-${k}-${esc(p.id)}" value="${esc(p[k] || '')}" ${t ? `type="${t}"` : ''}></label>`).join('')}
          <label>Geschlecht${sel(p, 'geschlecht', [['', '–'], ['w', 'weiblich'], ['m', 'männlich'], ['d', 'divers']])}</label>
          <label>Verhältnis${sel(p, 'verhaeltnis', [['', '–'], ['beamte', 'Beamtenverhältnis'], ['beschaeftigt', 'Beschäftigungsverhältnis']])}</label>
          <label>Krankenversicherung${sel(p, 'kv', [['', '–'], ['gesetzlich', 'gesetzlich'], ['privat', 'privat']])}</label>
        </div></div>`;
    }).join('');
    return `<div class="cols">
      <div class="card grow form" data-obj="dst">
        <h2>Dienststelle <span class="muted small">(für alle Fahrten)</span></h2>
        ${dfeld('bezeichnung', 'Bezeichnung')}${dfeld('laufzeichen', 'Laufzeichen')}${dfeld('vorname', 'Ansprechpartner Vorname')}${dfeld('name', 'Ansprechpartner Name')}
        ${dfeld('strasse', 'Straße und Nr.')}${dfeld('plzOrt', 'PLZ und Ort')}${dfeld('telefon', 'Telefon')}${dfeld('email', 'E-Mail')}${dfeld('betriebsnr', 'Betriebs-Nr.')}
        ${dfeld('kontoIban', 'Schulkonto IBAN (für Nachzahlungen)')}${dfeld('kontoInhaber', 'Schulkonto Inhaber')}${dfeld('ort', 'Ort (für „Ort, Datum“)')}${dfeld('unterzeichner', 'Unterzeichner/in (Schulleitung)')}
      </div>
      <div class="card grow form" data-obj="a1e">
        <h2>Einsatzort „${esc(f.name)}“</h2>
        ${efeld('bezeichnung', 'Bezeichnung', f.unterkunft || 'z. B. Name der Unterkunft')}${efeld('strasse', 'Straße und Hausnummer')}
        ${efeld('plzOrt', 'PLZ und Ort')}${efeld('staat', 'Staat', 'z. B. Österreich')}
        <p class="muted small">Zeitraum aus dem Überblick: <b>${f.von ? P.dat(f.von) + ' – ' + P.dat(f.bis) : 'noch nicht eingetragen'}</b>. Die Angaben zu Abschnitt 3 werden für eine Klassenfahrt gesetzt (keine andere Tätigkeit, Dienst-/Beschäftigungsverhältnis läuft weiter, keine Beurlaubung). Das PDF bleibt ausfüllbar und kann vor dem Versand geprüft und geändert werden. Unterschrift/Stempel fehlen.</p>
      </div>
    </div>
    <div class="toolbar"><h2 style="margin:0">Lehrkräfte und Begleitpersonen <span class="muted small">(für alle Fahrten gespeichert)</span></h2><div class="spacer"></div><button class="primary" data-a="lkNeu">+ Person</button></div>
    ${personen || '<p class="muted">Noch keine Personen. Lege dich und deine Begleitpersonen an.</p>'}
    <p class="muted small">Formular: Anzeige zur Entsendung (A1-Bescheinigung) für EU/EWR/Schweiz, DLZP Schleswig-Holstein, Stand 06/2026. Sozialversicherungsnummer und Anschrift werden nur verschlüsselt in der Planungsdatei gespeichert; das erzeugte PDF wird mit dem Export-Passwort verschlüsselt.</p>`;
  }
  async function a1Pdf(p) {
    const f = fahrt();
    const fehlt = a1Fehlt(p, f);
    const los = async () => {
      const d = plan.dienststelle;
      const h = new Date();
      const ortDatum = `${d.ort || ''}${d.ort ? ', ' : ''}${String(h.getDate()).padStart(2, '0')}.${String(h.getMonth() + 1).padStart(2, '0')}.${h.getFullYear()}`;
      const einsatz = { ...f.a1.einsatz, bezeichnung: f.a1.einsatz.bezeichnung || f.unterkunft || '' };
      const datei = await api('a1-pdf', { dst: d, person: p, fahrt: { von: f.von || '', bis: f.bis || '' }, einsatz, ortDatum }, `A1 ${p.name} ${p.vorname} ${f.name}${f.von ? ' ' + f.von.slice(0, 4) : ''}`, await verschl(`A1-Bescheinigung ${p.vorname} ${p.name}`));
      if (datei) { gespeichertToast('A1-Antrag'); api('show-file', datei).catch(() => {}); }
    };
    if (!fehlt.length) return los();
    dialog('Angaben unvollständig', `<p>Es fehlt: ${esc(fehlt.join(', '))}.</p><p>Trotzdem erzeugen? Die Felder können im PDF ergänzt werden.</p>`, [['Abbrechen'], ['Trotzdem erzeugen', 'primary', los]]);
  }

  // ---------- Datenschutz ----------
  function datenschutz() {
    const f = fahrt();
    const belege = f.rechnungen.filter((r) => r.beleg).length;
    return `<div class="card form" style="max-width:820px">
      <h2>Datenschutz und Sicherheit</h2>
      <ul class="liste">
        <li>Die Planung liegt nur in <b>einer verschlüsselten Datei</b> (AES-256-GCM, Schlüssel aus deinem Passwort mit scrypt). Ohne Passwort ist sie nicht lesbar, auch nicht in iCloud.</li>
        <li>Das Programm baut <b>keine Internetverbindung</b> auf. Daten verlassen den Rechner nur als PDF, die du selbst speicherst.</li>
        <li>Das Passwort wird bei jedem Start abgefragt und nirgends gespeichert. Beim Verlassen des Rechners „Datei → Jetzt sperren“ nutzen.</li>
        <li>Nur erforderliche Daten erfassen (Datenminimierung, Art. 5 DSGVO).</li>
        <li>Nach Abschluss der Fahrt und der Abrechnung die Daten löschen. Aufbewahrungsfristen für die Abrechnung (Schulverwaltung) beachten: dafür genügt das Abrechnungs-PDF.</li>
        <li>Geräteübergreifend: Datei in iCloud Drive (oder einen anderen synchronisierten Ordner) legen. Änderungen anderer Geräte werden automatisch geladen; überschrieben wird nie ungefragt.</li>
        <li>Eine Sicherung der vorigen Fassung liegt im Programmordner unter „Sicherungen“ (ebenfalls verschlüsselt), nicht neben der Datei.</li>
      </ul>
      <h2>Daten löschen</h2>
      <div class="io"><div><b>Skidaten löschen</b><div class="muted small">Größe, Gewicht, Schuhgröße, Kopfumfang, Können, Sportart und Leihmaterial aller SuS (z. B. nach der Rückgabe).</div></div><button class="danger" data-a="loeschSki">Löschen …</button></div>
      <div class="io"><div><b>Bankdaten löschen</b><div class="muted small">IBAN, Kontoinhaber und Amt aller SuS dieser Fahrt löschen (nach erfolgter Rückzahlung).</div></div><button class="danger" data-a="loeschIban">Löschen …</button></div>
      <div class="io"><div><b>Belege entfernen</b><div class="muted small">${belege} hochgeladene Belegdateien aus der Planung entfernen (Rechnungen bleiben).</div></div><button class="danger" data-a="loeschBelege" ${belege ? '' : 'disabled'}>Entfernen …</button></div>
      <div class="io"><div><b>Fahrt „${esc(f.name)}“ zurücksetzen</b><div class="muted small">Alle Schüler-, Abrechnungs- und Checklistendaten dieser Fahrt löschen und mit der leeren Vorlage neu beginnen.</div></div><button class="danger" data-a="loeschFahrt">Zurücksetzen …</button></div>
      <h3 style="margin-top:16px">Exportprotokoll</h3>
      ${(plan.exportProtokoll || []).length ? `<div class="tabwrap" style="max-height:260px"><table><thead><tr><th>Zeitpunkt</th><th>Export</th><th>Schutz</th><th>Empfänger</th></tr></thead><tbody>
        ${plan.exportProtokoll.map((x) => `<tr><td>${esc(x.zeit)}</td><td>${esc(x.titel || '')}</td><td>${x.verschluesselt ? 'verschlüsselt' : '<b>unverschlüsselt</b>'}</td><td>${esc(x.empfaenger || '')}</td></tr>`).join('')}
      </tbody></table></div><button class="mini" data-a="protokollLeeren" style="margin-top:6px">Protokoll leeren …</button>` : '<p class="muted small">Noch keine Exporte.</p>'}
    </div>`;
  }

  // ---------- Aktionen ----------
  const verschiebe = (arr, el, d) => { const i = arr.indexOf(el), j = i + d; if (i < 0 || j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
  const AKTIONEN = {
    planNeu: () => { fahrt().rechnungen.push({ id: V.neueId('r'), titel: '', betragCent: 0, datum: '', fuer: 'alle', schuelerIds: [], gutschrift: false, beleg: null, geplant: true }); geaendert(); render(); },
    indivSetzen: (b, x) => indivSetzen(x),
    planIstDa: (b, x) => { if (x.fuer === 'individuell' && !x.betragCent) x.betragCent = A.summeIndividuell(x, fahrt()); x.geplant = false; x.datum = heuteIso(); geaendert(); render(); toast(`„${x.titel || 'Ausgabe'}“ ist jetzt eine Rechnung. Beleg kannst du dort anhängen.`); },
    ziFilter: (b) => { ziFilter = b.dataset.w || ''; render(); },
    ziNeu: () => { const f = fahrt(); f.zimmer.push({ id: V.neueId('z'), name: String(f.zimmer.length + 1), betten: '4', notiz: '', art: ziFilter }); geaendert(); render(); },
    ziMehr: () => dialog('Mehrere Zimmer anlegen', `<label>Anzahl <input name="n" value="6"></label><label>Betten je Zimmer <input name="b" value="4"></label><label>Nummern ab <input name="ab" value="1"></label>
      <label>Zimmer für <select name="art"><option value="">–</option><option value="w" ${ziFilter === 'w' ? 'selected' : ''}>Mädchen</option><option value="m" ${ziFilter === 'm' ? 'selected' : ''}>Jungen</option></select></label>`,
      [['Abbrechen'], ['Anlegen', 'primary', (d) => {
        const n = Math.min(Number(d.n) || 0, 100), ab = Number(d.ab) || 1;
        if (n < 1) throw new Error('Bitte eine Anzahl eingeben.');
        for (let i = 0; i < n; i++) fahrt().zimmer.push({ id: V.neueId('z'), name: String(ab + i), betten: d.b, notiz: '', art: d.art || '' });
        geaendert(); render();
      }]]),
    ziLoeschen: (b, z) => bestaetige('Zimmer löschen', `Zimmer ${esc(z.name)} löschen? Die Bewohner/innen werden „ohne Zimmer“.`, 'Löschen', () => {
      const f = fahrt(); f.zimmer.splice(f.zimmer.indexOf(z), 1); for (const s of f.schueler) if (s.zimmerId === z.id) s.zimmerId = ''; geaendert(); render();
    }),
    ziRaus: (b) => { const s = fahrt().schueler.find((x) => x.id === b.dataset.sid); if (s) { s.zimmerId = ''; geaendert(); render(); } },
    lkNeu: () => { const p = { id: V.neueId('l'), land: 'Deutschland', staatsangehoerigkeit: 'deutsch' }; plan.lehrkraefte.push(p); fahrt().a1.personIds.push(p.id); geaendert(); render(); const el = document.querySelector(`[data-fk="lk-name-${CSS.escape(p.id)}"]`); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } },
    lkLoeschen: (b, p) => bestaetige('Person löschen', `${esc(p.vorname || '')} ${esc(p.name || '')} aus allen Fahrten löschen?`, 'Löschen', () => {
      plan.lehrkraefte.splice(plan.lehrkraefte.indexOf(p), 1);
      for (const f of plan.fahrten) f.a1.personIds = f.a1.personIds.filter((id) => id !== p.id);
      geaendert(); render();
    }),
    a1Mit: (b, p) => { const ids = fahrt().a1.personIds; const i = ids.indexOf(p.id); if (i >= 0) ids.splice(i, 1); else ids.push(p.id); geaendert(); render(); },
    a1Pdf: (b, p) => a1Pdf(p),
    vorlage: (b) => vorlageWaehlen(b.dataset.art), excel: (b) => excelExport(b.dataset.art), genehmigung: () => genehmigung(), elternbrief: () => elternbrief(), rueckCsv: () => rueckCsv(false), rueckXlsx: () => rueckCsv(true),
    checkErgaenzen: () => { const n = V.ergaenzeSchritte(fahrt()); geaendert(); render(); toast(`${n} Schritte als offen ergänzt.`); },
    checkNeu: () => {
      const t = $('#neuerSchritt').value.trim(); if (!t) return $('#neuerSchritt').focus();
      fahrt().checkliste.push({ id: V.neueId('c'), text: t, ebene: 0, erledigt: false, erledigtAm: '', faellig: '', notiz: '' });
      geaendert(); render(); $('#neuerSchritt').focus();
    },
    checkHoch: (b, c) => { verschiebe(fahrt().checkliste, c, -1); geaendert(); render(); },
    checkRunter: (b, c) => { verschiebe(fahrt().checkliste, c, 1); geaendert(); render(); },
    checkEbene: (b, c) => { c.ebene = c.ebene ? 0 : 1; geaendert(); render(); },
    checkLoeschen: (b, c) => bestaetige('Schritt löschen', `„${esc(c.text)}“ löschen?`, 'Löschen', () => { fahrt().checkliste.splice(fahrt().checkliste.indexOf(c), 1); geaendert(); render(); }),
    susNeu: () => { const s = neuerSchueler({ teilnahme: 'ja' }); fahrt().schueler.push(s); filterTn = 'alle'; geaendert(); render(); const el = document.querySelector(`[data-fk="s-nn-${CSS.escape(s.id)}"]`); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } },
    susImport: () => importieren(),
    susLoeschen: (b, s) => {
      const f = fahrt();
      const hatGeld = f.einzahlungen.some((e) => e.schuelerId === s.id);
      bestaetige('Schüler/in löschen', `${esc(name(s))} löschen?${hatGeld ? ' <b>Die Einzahlungen dieser Person werden ebenfalls gelöscht.</b> Wer nur nicht mitfährt, bekommt besser „fährt nicht“.' : ''}`, 'Löschen', () => {
        f.schueler.splice(f.schueler.indexOf(s), 1);
        f.einzahlungen = f.einzahlungen.filter((e) => e.schuelerId !== s.id);
        for (const r of f.rechnungen) r.schuelerIds = (r.schuelerIds || []).filter((id) => id !== s.id);
        geaendert(); render();
      });
    },
    alleJa: () => { fahrt().schueler.forEach((s) => { if (s.teilnahme === 'offen') s.teilnahme = 'ja'; }); geaendert(); render(); },
    rueckAlle: () => rueckAlle(),
    rateNeu: () => { const x = { id: V.neueId('ra'), titel: '', betragCent: 0, faellig: '' }; fahrt().raten.push(x); geaendert(); render(); const el = document.querySelector(`[data-fk="ra-t-${CSS.escape(x.id)}"]`); if (el) el.focus(); },
    rateLoeschen: (b, x) => bestaetige('Rate löschen', `„${esc(x.titel || 'Rate')}“ löschen? Einzahlungen bleiben erhalten.`, 'Löschen', () => { fahrt().raten.splice(fahrt().raten.indexOf(x), 1); geaendert(); render(); }),
    einNeu: () => { fahrt().einzahlungen.push({ id: V.neueId('e'), schuelerId: '', betragCent: 0, datum: heuteIso(), notiz: '' }); geaendert(); render(); },
    einAlle: () => einAlle(),
    einLoeschen: (b, x) => { fahrt().einzahlungen.splice(fahrt().einzahlungen.indexOf(x), 1); geaendert(); render(); },
    rechNeu: () => { fahrt().rechnungen.push({ id: V.neueId('r'), titel: '', betragCent: 0, datum: heuteIso(), fuer: 'alle', schuelerIds: [], gutschrift: false, beleg: null }); geaendert(); render(); },
    rechSus: (b, x) => rechSus(x),
    rechLoeschen: (b, x) => bestaetige('Rechnung löschen', `„${esc(x.titel || 'ohne Titel')}“ ${x.beleg ? 'samt Beleg ' : ''}löschen?`, 'Löschen', () => { fahrt().rechnungen.splice(fahrt().rechnungen.indexOf(x), 1); geaendert(); render(); }),
    belegLaden: async (b, x) => { const r = await api('beleg-laden'); if (r) { x.beleg = r; if (!x.titel) x.titel = r.name.replace(/\.[^.]+$/, ''); geaendert(); render(); } },
    belegSpeichern: async (b, x) => {
      // PDF-Belege werden mit dem Export-Passwort verschlüsselt, andere (Bilder) nur nach Empfängerabfrage unverschlüsselt
      const istPdf = /\.pdf$/i.test(x.beleg.name || '') || /^JVBERi0/.test(x.beleg.daten || '');
      if (!istPdf) ohneVerschl = true;
      const pw = await verschl(`Beleg „${x.beleg.name}“`);
      const f = await api('beleg-speichern', x.beleg, pw);
      if (f) { gespeichertToast('Beleg'); api('show-file', f).catch(() => {}); }
    },
    belegWeg: (b, x) => bestaetige('Beleg entfernen', `Beleg „${esc(x.beleg.name)}“ entfernen?`, 'Entfernen', () => { x.beleg = null; geaendert(); render(); }),
    pdfTn: () => pdf('pdfTn'), pdfVers: () => pdf('pdfVers'), pdfSki: () => pdf('pdfSki'), pdfAbr: () => pdf('pdfAbr'), pdfZi: () => pdf('pdfZi'), pdfZiLeer: () => pdf('pdfZiLeer'), pdfEssen: () => pdf('pdfEssen'), pdfSport: () => pdf('pdfSport'),
    exportPw: () => dialog('Export-Passwort', `<p class="muted small">Mit diesem Passwort werden PDF- und Excel-Exporte geschützt. Es wird verschlüsselt in der Planung gespeichert und ist unabhängig vom Passwort der Planung.</p>
      <label>Neues Export-Passwort <input type="password" name="a" autocomplete="new-password"></label>
      <label>Wiederholen <input type="password" name="b" autocomplete="new-password"></label>`,
    [['Abbrechen'],
      ['Speichern', 'primary', (d) => {
        if (V.passwortFehler(d.a)) throw new Error(V.passwortFehler(d.a));
        if (d.a !== d.b) throw new Error('Die Passwörter stimmen nicht überein.');
        plan.exportPasswort = d.a; delete plan.exportVerschluesseln; geaendert(); render(); toast('Export-Passwort gespeichert.');
      }]]),
    loeschSpaeter: () => { const d = new Date(); d.setDate(d.getDate() + 30); fahrt().loeschErinnerung = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; geaendert(); render(); },
    protokollLeeren: () => bestaetige('Exportprotokoll leeren', 'Alle Einträge des Exportprotokolls löschen?', 'Leeren', () => { plan.exportProtokoll = []; geaendert(); render(); }),
    loeschIban: () => bestaetige('Bankdaten löschen', 'IBAN, Kontoinhaber und Amt aller SuS dieser Fahrt löschen?', 'Löschen', () => {
      for (const s of fahrt().schueler) { delete s.iban; delete s.kontoinhaber; delete s.amt; delete s.amtName; }
      geaendert(); render(); toast('Bankdaten gelöscht.');
    }),
    loeschSki: () => bestaetige('Skidaten löschen', 'Alle Skidaten dieser Fahrt löschen?', 'Löschen', () => {
      for (const s of fahrt().schueler) Object.assign(s, { sportart: '', koennen: '', groesse: '', gewicht: '', schuhgroesse: '', kopfumfang: '', material: {} });
      geaendert(); render(); toast('Skidaten gelöscht.');
    }),
    loeschBelege: () => bestaetige('Belege entfernen', 'Alle Belegdateien dieser Fahrt entfernen?', 'Entfernen', () => { for (const r of fahrt().rechnungen) r.beleg = null; geaendert(); render(); }),
    loeschFahrt: () => bestaetige('Fahrt zurücksetzen', `Alle Daten der Fahrt „${esc(fahrt().name)}“ unwiderruflich löschen?`, 'Zurücksetzen', () => {
      const alt = fahrt(); const neu = V.neueFahrt(alt.art);
      plan.fahrten[plan.fahrten.indexOf(alt)] = neu; plan.aktiv = neu.id;
      geaendert(); render(); toast('Fahrt zurückgesetzt.');
    })
  };
  $('#main').addEventListener('keydown', (e) => { if (e.target.id === 'neuerSchritt' && e.key === 'Enter') AKTIONEN.checkNeu(); });

  start();
})();
