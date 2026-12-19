// Klassenfahrten – Hauptprozess (Electron)
const { app, BrowserWindow, ipcMain, dialog, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const K = require('./src/krypto');

let win;
const STANDARD_NAME = 'Klassenfahrten.kfp';
const einstDatei = () => path.join(app.getPath('userData'), 'einstellungen.json');

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 880, minWidth: 980, minHeight: 640,
    title: 'Klassenfahrten',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}
app.setAboutPanelOptions({ copyright: 'Felix Bartels · erstellt mit Claude Opus 5.5' });
app.whenReady().then(() => {
  // Datenschutz: keinerlei Netzwerkzugriffe (nur lokale Dateien und data:-URLs für den PDF-Druck).
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|devtools|blob):/i.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  createWindow();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });

// ---------- Sicherheit ----------
const vomFenster = (e) => {
  const f = e.senderFrame;
  return !!f && !f.parent && /^file:\/\/.*\/renderer\/index\.html$/.test(f.url.split(/[?#]/)[0]);
};
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (ev, url) => { if (url !== wc.getURL()) ev.preventDefault(); });
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
});
const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
  if (!vomFenster(e)) return { ok: false, error: 'Nicht erlaubt' };
  try { return { ok: true, data: await fn(...args) }; }
  catch (err) { return { ok: false, error: err.message || String(err), code: err.code }; }
});

// ---------- Einstellungen (kein Inhalt der Planung, nur Speicherort) ----------
function einst() {
  try { return JSON.parse(fs.readFileSync(einstDatei(), 'utf8')); } catch (e) { return {}; }
}
function einstSetzen(neu) {
  const e = { ...einst(), ...neu };
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  fs.mkdirSync(path.dirname(einstDatei()), { recursive: true });
  fs.writeFileSync(einstDatei(), JSON.stringify(e, null, 1));
  return e;
}
const planPfad = () => einst().pfad || path.join(app.getPath('downloads'), STANDARD_NAME);

// ---------- Speichern / Laden ----------
let sk = null;          // abgeleiteter Schlüssel der offenen Datei
// Zwei-Faktor (Authenticator-App): Einstellungen liegen verschlüsselt in der Planung, werden aber nur hier im
// Hauptprozess verwaltet. Die Oberfläche bekommt die Planung erst nach gültigem Code und sieht das Geheimnis nie.
const T = require('./src/totp');
let zf = null;           // { geheimnis, notfall: [sha256], seit, zuletzt }
let zfOffen = null;      // entschlüsselte Planung, die noch auf den Code wartet
let zfKandidat = null;   // Zwei-Faktor-Stand einer Fassung von einem anderen Gerät
let zfEinrichtung = null;
let zfFehl = 0, zfSperreBis = 0;
const ohneZf = (daten) => { const d = { ...daten }; delete d.zweiFaktor; return d; };
function zuruecksetzen() { sk = null; stand = null; zf = null; zfOffen = null; zfKandidat = null; zfEinrichtung = null; }
const pruefeRegel = (pw) => { const f = require('./src/vorlagen').passwortFehler(pw); if (f) throw new Error(f); };
const MAX_PLAN = 300e6;

// Geräteübergreifend (z. B. iCloud): Prüfsumme der Fassung, die dieses Fenster zuletzt gelesen
// oder geschrieben hat. Hat sich die Datei seitdem geändert, wird nicht überschrieben.
let stand = null;
const pruefsumme = (pfad) => (fs.existsSync(pfad) ? require('crypto').createHash('sha256').update(fs.readFileSync(pfad)).digest('hex') : null);

// Sicherung und Zwischendatei liegen im Programmordner, nicht neben der Planung: Cloud-Ordner (iCloud, OneDrive)
// legen sonst bei jedem Speichern Konfliktkopien an („… .kfp 2.bak“).
function sicherungsPfad(pfad) {
  const h = require('crypto').createHash('sha256').update(path.resolve(pfad).toLowerCase()).digest('hex').slice(0, 10);
  const dir = path.join(app.getPath('userData'), 'Sicherungen');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${path.basename(pfad, '.kfp').replace(/[^\w.-]+/g, '_')}-${h}.kfp`);
}
// Sicherungskopie im Ordner der Planung („… (Sicherung).kfp“), damit auch bei einem kaputten Speichervorgang
// oder Geräteverlust ein Stand bleibt. Höchstens alle 15 Minuten neu, sonst erzeugen Cloud-Ordner Konfliktkopien.
const KOPIE_ABSTAND = 15 * 60 * 1000;
const kopiePfad = (pfad) => path.join(path.dirname(pfad), `${path.basename(pfad, '.kfp')} (Sicherung).kfp`);
function sicherungskopie(pfad, buf, sofort) {
  try {
    if (/\(Sicherung\)$/.test(path.basename(pfad, '.kfp'))) return;
    const ziel = kopiePfad(pfad);
    if (!sofort && fs.existsSync(ziel) && Date.now() - fs.statSync(ziel).mtimeMs < KOPIE_ABSTAND) return;
    fs.writeFileSync(ziel + '.neu', buf);
    if (!fs.readFileSync(ziel + '.neu').equals(buf)) { fs.rmSync(ziel + '.neu', { force: true }); return; }
    fs.renameSync(ziel + '.neu', ziel);
  } catch { /* Sicherungskopie ist ein Zusatz – Speichern selbst ist schon erfolgt */ }
}
function schreibe(pfad, plan, erzwingen) {
  if (!sk) throw new Error('Keine Datei entsperrt.');
  if (zfOffen) throw new Error('Bitte zuerst den Code aus der Authenticator-App eingeben.');
  plan = ohneZf(plan && typeof plan === 'object' ? plan : {});
  if (zf) plan.zweiFaktor = zf;
  if (!erzwingen && pfad === planPfad() && stand && pruefsumme(pfad) !== stand) {
    const e = new Error('Die Datei wurde inzwischen auf einem anderen Gerät geändert.'); e.code = 'KONFLIKT'; throw e;
  }
  const buf = K.verschluesseln(plan, sk);
  const sich = sicherungsPfad(pfad);
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  // 1. neue Fassung vollständig lokal schreiben und prüfen, 2. vorige Fassung sichern, 3. Datei in einem Schritt überschreiben
  fs.writeFileSync(sich + '.neu', buf);
  if (!fs.readFileSync(sich + '.neu').equals(buf)) throw new Error('Speichern fehlgeschlagen (Zwischendatei fehlerhaft).');
  if (fs.existsSync(pfad)) fs.copyFileSync(pfad, sich + '.bak');
  fs.writeFileSync(pfad, buf);
  fs.rmSync(sich + '.neu', { force: true });
  sicherungskopie(pfad, buf);
  // alte Sicherung neben der Datei (bis 0.3.4) entfernen
  try { if (fs.existsSync(pfad + '.bak')) fs.rmSync(pfad + '.bak', { force: true }); } catch { /* egal */ }
  stand = require('crypto').createHash('sha256').update(buf).digest('hex');
  return pfad;
}
function lies(pfad, pw) {
  if (fs.statSync(pfad).size > MAX_PLAN) throw new Error('Datei ist zu groß.');
  const buf = fs.readFileSync(pfad);
  if (!K.istVerschluesselt(buf)) throw new Error(`${path.basename(pfad)} ist keine Klassenfahrten-Datei.`);
  const r = K.entschluesseln(buf, pw);
  sk = r.sk;
  sicherungskopie(pfad, buf); // geprüfter, lesbarer Stand
  stand = require('crypto').createHash('sha256').update(buf).digest('hex');
  return r.daten;
}

// Start: letzten Speicherstand öffnen – das Passwort wird immer abgefragt und nie gespeichert.
handle('start', async () => {
  if (einst().passwort) einstSetzen({ passwort: undefined });   // früher gemerktes Passwort (bis v0.3.0) löschen
  const pfad = planPfad();
  return { pfad, status: fs.existsSync(pfad) ? 'passwort' : 'neu' };
});

handle('entsperren', async (pw) => {
  const daten = lies(planPfad(), pw);
  zf = daten && daten.zweiFaktor && daten.zweiFaktor.geheimnis ? daten.zweiFaktor : null;
  if (zf) { zfOffen = daten; return { zweiFaktor: true, pfad: planPfad() }; }
  return { plan: ohneZf(daten), pfad: planPfad() };
});

// Zweiter Schritt: 6-stelliger Code oder Notfallcode. Nach 5 Fehlversuchen steigende Wartezeit.
function zfPruefen(eingabe) {
  if (Date.now() < zfSperreBis) throw new Error(`Zu viele Fehlversuche – bitte ${Math.ceil((zfSperreBis - Date.now()) / 1000)} s warten.`);
  const e = String(eingabe || '').trim();
  const schritt = T.pruefe(zf.geheimnis, e, zf.zuletzt ?? -1);
  if (schritt >= 0) { zf = { ...zf, zuletzt: schritt }; zfFehl = 0; return 'code'; }
  const h = T.notfallHash(e);
  if (e.replace(/[^A-Za-z0-9]/g, '').length === 10 && (zf.notfall || []).includes(h)) {
    zf = { ...zf, notfall: zf.notfall.filter((x) => x !== h) }; zfFehl = 0; return 'notfall';
  }
  zfFehl++;
  if (zfFehl >= 5) zfSperreBis = Date.now() + Math.min(15 * 60, 30 * 2 ** (zfFehl - 5)) * 1000;
  throw new Error('Der Code ist falsch oder abgelaufen.');
}
handle('zf-code', async (eingabe) => {
  if (!zfOffen || !zf) throw new Error('Keine Anmeldung offen.');
  const art = zfPruefen(eingabe);
  const daten = zfOffen; zfOffen = null;
  try { schreibe(planPfad(), daten); } catch { /* wird beim nächsten Speichern nachgeholt */ } // verbrauchten Code festhalten
  return { plan: ohneZf(daten), pfad: planPfad(), notfall: art === 'notfall', notfallRest: (zf.notfall || []).length };
});
handle('zf-status', async () => ({ aktiv: !!zf, notfallRest: zf ? (zf.notfall || []).length : 0, seit: zf ? zf.seit : '' }));
handle('zf-start', async () => {
  if (!sk || zfOffen) throw new Error('Keine Datei entsperrt.');
  zfEinrichtung = T.neuesGeheimnis();
  const qr = require('qrcode-generator')(0, 'M');
  qr.addData(T.otpauth(zfEinrichtung, path.basename(planPfad(), '.kfp'))); qr.make();
  const svg = qr.createSvgTag({ cellSize: 5, margin: 4, scalable: true });
  return { geheimnis: zfEinrichtung.replace(/(.{4})/g, '$1 ').trim(), qr: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64') };
});
handle('zf-bestaetigen', async (eingabe, plan) => {
  if (!sk || !zfEinrichtung) throw new Error('Einrichtung nicht gestartet.');
  const schritt = T.pruefe(zfEinrichtung, eingabe);
  if (schritt < 0) throw new Error('Der Code passt nicht. Bitte den aktuellen Code aus der App eingeben (Uhrzeit von Handy und Computer prüfen).');
  const codes = T.notfallcodes();
  zf = { geheimnis: zfEinrichtung, notfall: codes.map(T.notfallHash), seit: new Date().toISOString().slice(0, 10), zuletzt: schritt };
  zfEinrichtung = null;
  schreibe(planPfad(), plan, true);
  return { notfallcodes: codes };
});
handle('zf-aus', async (eingabe, plan) => {
  if (!sk || !zf) throw new Error('Zwei-Faktor ist nicht aktiv.');
  zfPruefen(eingabe);
  zf = null;
  schreibe(planPfad(), plan, true);
  return true;
});
handle('zf-neue-notfallcodes', async (eingabe, plan) => {
  if (!sk || !zf) throw new Error('Zwei-Faktor ist nicht aktiv.');
  zfPruefen(eingabe);
  const codes = T.notfallcodes();
  zf = { ...zf, notfall: codes.map(T.notfallHash) };
  schreibe(planPfad(), plan, true);
  return { notfallcodes: codes };
});

// Neue Datei am aktuellen Speicherort anlegen (nur wenn dort noch keine liegt)
handle('neu-anlegen', async (pw, plan) => {
  pruefeRegel(pw);
  if (fs.existsSync(planPfad())) throw new Error('Am Speicherort liegt bereits eine Datei.');
  zuruecksetzen(); sk = K.neuerSchluessel(pw);
  schreibe(planPfad(), plan);
  return planPfad();
});

handle('speichern', async (plan, erzwingen) => schreibe(planPfad(), plan, !!erzwingen));

// Hat ein anderes Gerät die Datei geändert? Dann neue Fassung liefern (ohne Passwort, solange es gleich ist).
handle('pruefen', async () => {
  const pfad = planPfad();
  if (!sk || !stand || !fs.existsSync(pfad)) return { geaendert: false };
  const buf = fs.readFileSync(pfad);
  const h = require('crypto').createHash('sha256').update(buf).digest('hex');
  if (h === stand) return { geaendert: false };
  if (zfOffen) return { geaendert: false };
  const daten = K.entschluesselnMitSchluessel(buf, sk);
  if (!daten) return { geaendert: true, passwort: true };
  zfKandidat = { hash: h, zf: daten.zweiFaktor && daten.zweiFaktor.geheimnis ? daten.zweiFaktor : null };
  return { geaendert: true, plan: ohneZf(daten), hash: h };
});
handle('uebernehmen', async (hash) => {
  stand = String(hash);
  if (zfKandidat && zfKandidat.hash === stand) { zf = zfKandidat.zf; zfKandidat = null; }
  return true;
});

// Speicherort ändern: aktuelle Planung an neuen Ort schreiben und dort weiterarbeiten
handle('speichern-unter', async (plan) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Speicherort der Planung wählen', defaultPath: planPfad(),
    filters: [{ name: 'Klassenfahrten-Planung (verschlüsselt)', extensions: ['kfp'] }]
  });
  if (r.canceled || !r.filePath) return null;
  schreibe(r.filePath, plan);
  einstSetzen({ pfad: r.filePath });
  return r.filePath;
});

// Andere vorhandene Planungsdatei wählen (danach Passwort eingeben)
handle('datei-waehlen', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Planung öffnen', defaultPath: path.dirname(planPfad()), properties: ['openFile'],
    filters: [{ name: 'Klassenfahrten-Planung', extensions: ['kfp'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  zuruecksetzen();
  einstSetzen({ pfad: r.filePaths[0] });
  return { pfad: r.filePaths[0] };
});

// Standardpfad (Downloads) wiederherstellen bzw. neuen leeren Ort wählen
handle('neue-datei-ort', async () => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Neue Planung anlegen', defaultPath: path.join(app.getPath('downloads'), STANDARD_NAME),
    filters: [{ name: 'Klassenfahrten-Planung (verschlüsselt)', extensions: ['kfp'] }]
  });
  if (r.canceled || !r.filePath) return null;
  if (fs.existsSync(r.filePath)) throw new Error('Dort liegt bereits eine Datei. Bitte einen anderen Namen wählen oder die Datei öffnen.');
  zuruecksetzen();
  einstSetzen({ pfad: r.filePath });
  return r.filePath;
});

handle('passwort-aendern', async (alt, neu, plan) => {
  pruefeRegel(neu);
  K.entschluesseln(fs.readFileSync(planPfad()), alt);   // prüft das alte Passwort
  const altSk = sk;
  sk = K.neuerSchluessel(neu);
  try { schreibe(planPfad(), plan); } catch (e) { sk = altSk; throw e; } // bei Fehler gilt weiter das alte Passwort
  sicherungskopie(planPfad(), fs.readFileSync(planPfad()), true); // Kopie mit altem Passwort ersetzen
  fs.rmSync(sicherungsPfad(planPfad()) + '.bak', { force: true });  // Sicherung mit altem Passwort entfernen
  return true;
});

handle('sperren', async () => { zuruecksetzen(); return true; });

// ---------- Import / Belege ----------
const MAX_DATEI = 20e6;
function pruefeGroesse(f, max = MAX_DATEI) {
  if (fs.statSync(f).size > max) throw new Error(`${path.basename(f)} ist zu groß (höchstens ${max / 1e6} MB).`);
  return f;
}

handle('import-datei', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Schülerdaten einlesen', properties: ['openFile'], defaultPath: app.getPath('downloads'),
    filters: [{ name: 'Excel oder CSV', extensions: ['xlsx', 'xls', 'ods', 'csv', 'txt'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = pruefeGroesse(r.filePaths[0]);
  const ext = path.extname(f).toLowerCase();
  if (ext === '.csv' || ext === '.txt') return { name: path.basename(f), bytes: new Uint8Array(fs.readFileSync(f)) };
  const XLSX = require('xlsx');
  const wb = XLSX.read(fs.readFileSync(f), { type: 'buffer', cellDates: false });
  return {
    name: path.basename(f),
    blaetter: wb.SheetNames.map((n) => ({ name: n, zeilen: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: false, dateNF: 'dd.mm.yyyy' }) }))
  };
});

const MIME = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.heic': 'image/heic' };
handle('beleg-laden', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Beleg (Rechnung) hinzufügen', properties: ['openFile'], defaultPath: app.getPath('downloads'),
    filters: [{ name: 'PDF oder Bild', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'heic'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = pruefeGroesse(r.filePaths[0], 10e6);
  return { name: path.basename(f), mime: MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', daten: fs.readFileSync(f).toString('base64') };
});

const gespeichert = new Set();
const merke = (f) => { if (f) gespeichert.add(f); return f; };

handle('beleg-speichern', async (beleg, exportPw) => {
  const name = path.basename(String(beleg && beleg.name || 'Beleg')).replace(/[\\/:*?"<>|]/g, '_');
  const daten = Buffer.from(String(beleg.daten || ''), 'base64');
  const istPdf = daten.subarray(0, 5).toString('latin1') === '%PDF-';
  const frei = !!(exportPw && typeof exportPw === 'object' && exportPw.unverschluesselt);
  if (!frei && !istPdf) throw new Error('Nur PDF-Belege lassen sich verschlüsseln.');
  const inhalt = await schuetze('pdf', daten, exportPw).catch((e) => { throw new Error(frei ? e.message : 'Der Beleg ließ sich nicht verschlüsseln (evtl. schon geschützt): ' + e.message); });
  const r = await dialog.showSaveDialog(win, { title: 'Beleg speichern', defaultPath: path.join(app.getPath('downloads'), name) });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, inhalt);
  return merke(r.filePath);
});

// ---------- PDF ----------
const EK = () => require('./src/exportkrypto');
// Export-Passwort: eigenes Passwort aus der (verschlüsselten) Planung; leer = Export unverschlüsselt.
// Unverschlüsselt nur mit ausdrücklicher Freigabe samt Empfänger (wird auch hier im Hauptprozess geprüft).
const schuetze = async (art, buf, exportPw) => {
  if (exportPw && typeof exportPw === 'object' && exportPw.unverschluesselt === true) {
    if (!String(exportPw.empfaenger || '').trim()) throw new Error('Für einen unverschlüsselten Export fehlt der Empfänger.');
    return buf;
  }
  if (typeof exportPw !== 'string' || !exportPw) throw new Error('Kein Export-Passwort – Export nicht möglich.');
  const pw = String(exportPw);
  pruefeRegel(pw);
  return art === 'pdf' ? EK().pdf(buf, pw) : EK().excel(buf, pw);
};
handle('export-pdf', async (html, baseName, verschl) => {
  const name = String(baseName || 'Export').replace(/[\\/:*?"<>|]/g, '_');
  const r = await dialog.showSaveDialog(win, {
    title: 'Als PDF speichern', defaultPath: path.join(app.getPath('downloads'), `${name}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (r.canceled || !r.filePath) return null;
  const pw = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await pw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(String(html)));
    const pdf = await pw.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
    fs.writeFileSync(r.filePath, await schuetze('pdf', pdf, verschl));
  } finally { pw.destroy(); }
  return merke(r.filePath);
});

// ---------- A1-Bescheinigung (amtliches Formular ausfüllen) ----------
const str = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 200) : '']));
handle('a1-pdf', async (d, baseName, verschl) => {
  const daten = { dst: str(d.dst), person: str(d.person), fahrt: str(d.fahrt), einsatz: str(d.einsatz), ortDatum: String(d.ortDatum || '').slice(0, 100) };
  const name = String(baseName || 'A1-Bescheinigung').replace(/[\\/:*?"<>|]/g, '_');
  const r = await dialog.showSaveDialog(win, {
    title: 'A1-Bescheinigung speichern', defaultPath: path.join(app.getPath('downloads'), `${name}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (r.canceled || !r.filePath) return null;
  const pdf = await require('./src/a1').fuelle(fs.readFileSync(path.join(__dirname, 'vorlagen', 'A1-EU.pdf')), daten);
  fs.writeFileSync(r.filePath, await schuetze('pdf', pdf, verschl));
  return merke(r.filePath);
});

// ---------- Excel-Vorlagen der Veranstalter ausfüllen (Skiverleih, Teilnehmerliste) ----------
const VORLAGE_ART = { ski: 'Excel-Vorlage des Skiverleihs wählen', tn: 'Teilnehmerliste des Veranstalters (Excel) wählen' };
handle('vorlage-laden', async (art) => {
  if (!VORLAGE_ART[art]) throw new Error('Unbekannte Vorlage.');
  const r = await dialog.showOpenDialog(win, {
    title: VORLAGE_ART[art], properties: ['openFile'], defaultPath: app.getPath('downloads'),
    filters: [{ name: 'Excel', extensions: ['xlsx'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const f = pruefeGroesse(r.filePaths[0], 5e6);
  const buf = fs.readFileSync(f);
  const X = require('./src/xlsxvorlage');
  let info;
  if (art === 'ski') info = `${X.analysiere(X.leseZip(buf)).zeilen.length} vorbereitete Zeilen`;
  else {
    const g = X.fuelleTeilnehmerliste(buf, { kopf: {}, begleitung: [], schueler: [] }).gefunden;
    const sus = g.bereiche.find((x) => x.art === 'schueler');
    if (!sus) throw new Error('In der Vorlage wurde keine Kopfzeile „Nachname (Schülerinnen und Schüler)“ gefunden.');
    const bg = g.bereiche.find((x) => x.art === 'begleitung');
    info = `${sus.freie.length} Zeilen für SuS${bg ? `, ${bg.freie.length} für Begleitpersonen` : ''}`;
  }
  return { name: path.basename(f), daten: buf.toString('base64'), info };
});

const kurz = (v) => (typeof v === 'string' ? v.slice(0, 200) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const personenListe = (l, felder) => (Array.isArray(l) ? l : []).slice(0, 500).map((p) => Object.fromEntries(felder.map((k) => [k, kurz((p || {})[k])])));

handle('excel-export', async (art, vorlage, daten, baseName, verschl) => {
  if (!VORLAGE_ART[art]) throw new Error('Unbekannte Vorlage.');
  const buf = Buffer.from(String(vorlage || ''), 'base64');
  if (!buf.length || buf.length > 5e6) throw new Error('Keine gültige Vorlage hinterlegt.');
  const X = require('./src/xlsxvorlage');
  const d = daten && typeof daten === 'object' ? daten : {};
  const erzeuge = art === 'ski'
    ? () => X.fuelle(buf, personenListe(d.personen, ['nachname', 'vorname', 'gewicht', 'groesse', 'koennen', 'alter', 'material', 'schuhgroesse', 'helm']))
    : () => X.fuelleTeilnehmerliste(buf, {
      kopf: Object.fromEntries(Object.entries(d.kopf && typeof d.kopf === 'object' ? d.kopf : {}).map(([k, v]) => [k, kurz(v)])),
      begleitung: personenListe(d.begleitung, ['nachname', 'vorname', 'geschlecht', 'geburtsdatum']),
      schueler: personenListe(d.schueler, ['nachname', 'vorname', 'geschlecht', 'geburtsdatum'])
    });
  const erg = erzeuge(); // vor dem Dialog, damit Fehler (zu wenige Zeilen) sofort kommen
  const name = String(baseName || 'Liste').replace(/[\\/:*?"<>|]/g, '_');
  const r = await dialog.showSaveDialog(win, {
    title: 'Excel speichern', defaultPath: path.join(app.getPath('downloads'), `${name}.xlsx`),
    filters: [{ name: 'Excel', extensions: ['xlsx'] }]
  });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, await schuetze('excel', erg.datei, verschl));
  return merke(r.filePath);
});

// ---------- Einfache Excel-Tabelle (z. B. Rückzahlungsliste) ----------
handle('export-xlsx', async (blatt, zeilen, baseName, exportPw) => {
  if (!Array.isArray(zeilen) || zeilen.length > 5000) throw new Error('Ungültige Tabelle.');
  const aoa = zeilen.map((z) => (Array.isArray(z) ? z.slice(0, 50) : []).map((v) => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const t = typeof v === 'string' ? v.slice(0, 500) : '';
    return /^[=+\-@\t\r]/.test(t) ? "'" + t : t; // keine Formeln einschleusen
  }));
  const X = require('xlsx');
  const ws = X.utils.aoa_to_sheet(aoa);
  for (let r = 1; r < aoa.length; r++) { const c = ws[X.utils.encode_cell({ r, c: 4 })]; if (c && c.t === 'n') c.z = '#,##0.00 "€"'; }
  ws['!cols'] = [18, 16, 28, 24, 14, 40, 20].map((wch) => ({ wch }));
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, String(blatt || 'Tabelle').replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Tabelle');
  const buf = X.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const name = String(baseName || 'Liste').replace(/[\\/:*?"<>|]/g, '_');
  const r = await dialog.showSaveDialog(win, {
    title: 'Excel speichern', defaultPath: path.join(app.getPath('downloads'), `${name}.xlsx`),
    filters: [{ name: 'Excel', extensions: ['xlsx'] }]
  });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, await schuetze('excel', buf, exportPw));
  return merke(r.filePath);
});

// ---------- CSV (z. B. Rückzahlungsliste für die Bank) ----------
handle('export-csv', async (text, baseName, freigabe) => {
  if (!(freigabe && freigabe.unverschluesselt)) throw new Error('CSV-Dateien lassen sich nicht verschlüsseln.');
  await schuetze('csv', Buffer.alloc(0), freigabe); // prüft, dass ein Empfänger angegeben ist
  const t = String(text || '');
  if (t.length > 5e6) throw new Error('Export zu groß.');
  const name = String(baseName || 'Export').replace(/[\\/:*?"<>|]/g, '_');
  const r = await dialog.showSaveDialog(win, {
    title: 'Als CSV speichern', defaultPath: path.join(app.getPath('downloads'), `${name}.csv`),
    filters: [{ name: 'CSV', extensions: ['csv'] }]
  });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, '\ufeff' + t, 'utf8'); // BOM, damit Excel Umlaute richtig zeigt
  return merke(r.filePath);
});

handle('show-file', async (f) => { if (!gespeichert.has(f) && f !== planPfad()) return false; shell.showItemInFolder(f); return true; });
