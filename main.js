// Klassenfahrten – Hauptprozess (Electron)
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, session } = require('electron');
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

// Passwort auf diesem Gerät merken (Windows: DPAPI, macOS: Schlüsselbund) – nur wenn gewünscht.
function passwortMerken(pw) {
  if (!safeStorage.isEncryptionAvailable()) return false;
  einstSetzen({ passwort: safeStorage.encryptString(pw).toString('base64') });
  return true;
}
function gemerktesPasswort() {
  const p = einst().passwort;
  if (!p || !safeStorage.isEncryptionAvailable()) return null;
  try { return safeStorage.decryptString(Buffer.from(p, 'base64')); } catch (e) { return null; }
}

// ---------- Speichern / Laden ----------
let sk = null;          // abgeleiteter Schlüssel der offenen Datei
const MAX_PLAN = 300e6;

function schreibe(pfad, plan) {
  if (!sk) throw new Error('Keine Datei entsperrt.');
  const buf = K.verschluesseln(plan, sk);
  const tmp = pfad + '.tmp';
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  fs.writeFileSync(tmp, buf);
  if (fs.existsSync(pfad)) fs.copyFileSync(pfad, pfad + '.bak');   // vorige Fassung als Sicherung
  fs.renameSync(tmp, pfad);
  return pfad;
}
function lies(pfad, pw) {
  if (fs.statSync(pfad).size > MAX_PLAN) throw new Error('Datei ist zu groß.');
  const buf = fs.readFileSync(pfad);
  if (!K.istVerschluesselt(buf)) throw new Error(`${path.basename(pfad)} ist keine Klassenfahrten-Datei.`);
  const r = K.entschluesseln(buf, pw);
  sk = r.sk;
  return r.daten;
}

// Start: letzten Speicherstand automatisch einlesen
handle('start', async () => {
  const pfad = planPfad();
  const info = { pfad, merkenMoeglich: safeStorage.isEncryptionAvailable(), gemerkt: !!einst().passwort };
  if (!fs.existsSync(pfad)) return { ...info, status: 'neu' };
  const pw = gemerktesPasswort();
  if (pw) {
    try { return { ...info, status: 'geladen', plan: lies(pfad, pw) }; }
    catch (e) { return { ...info, status: 'passwort', meldung: e.code === 'PASSWORT' ? 'Das gemerkte Passwort passt nicht mehr (wurde es auf einem anderen Gerät geändert?).' : e.message }; }
  }
  return { ...info, status: 'passwort' };
});

handle('entsperren', async (pw, merken) => {
  const plan = lies(planPfad(), pw);
  if (merken) passwortMerken(pw); else einstSetzen({ passwort: undefined });
  return { plan, pfad: planPfad() };
});

// Neue Datei am aktuellen Speicherort anlegen (nur wenn dort noch keine liegt)
handle('neu-anlegen', async (pw, merken, plan) => {
  if (String(pw).length < 8) throw new Error('Das Passwort muss mindestens 8 Zeichen haben.');
  if (fs.existsSync(planPfad())) throw new Error('Am Speicherort liegt bereits eine Datei.');
  sk = K.neuerSchluessel(pw);
  schreibe(planPfad(), plan);
  if (merken) passwortMerken(pw); else einstSetzen({ passwort: undefined });
  return planPfad();
});

handle('speichern', async (plan) => schreibe(planPfad(), plan));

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
  sk = null;
  const gemerkt = einst().passwort;
  einstSetzen({ pfad: r.filePaths[0], passwort: undefined });
  return { pfad: r.filePaths[0], warGemerkt: !!gemerkt };
});

// Standardpfad (Downloads) wiederherstellen bzw. neuen leeren Ort wählen
handle('neue-datei-ort', async () => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Neue Planung anlegen', defaultPath: path.join(app.getPath('downloads'), STANDARD_NAME),
    filters: [{ name: 'Klassenfahrten-Planung (verschlüsselt)', extensions: ['kfp'] }]
  });
  if (r.canceled || !r.filePath) return null;
  if (fs.existsSync(r.filePath)) throw new Error('Dort liegt bereits eine Datei. Bitte einen anderen Namen wählen oder die Datei öffnen.');
  sk = null;
  einstSetzen({ pfad: r.filePath, passwort: undefined });
  return r.filePath;
});

handle('passwort-aendern', async (alt, neu, merken, plan) => {
  if (String(neu).length < 8) throw new Error('Das neue Passwort muss mindestens 8 Zeichen haben.');
  K.entschluesseln(fs.readFileSync(planPfad()), alt);   // prüft das alte Passwort
  sk = K.neuerSchluessel(neu);
  schreibe(planPfad(), plan);
  const bak = planPfad() + '.bak';
  if (fs.existsSync(bak)) fs.rmSync(bak, { force: true });  // Sicherung mit altem Passwort entfernen
  if (merken) passwortMerken(neu); else einstSetzen({ passwort: undefined });
  return true;
});

handle('passwort-vergessen', async () => { einstSetzen({ passwort: undefined }); return true; });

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

handle('beleg-speichern', async (beleg) => {
  const name = path.basename(String(beleg && beleg.name || 'Beleg')).replace(/[\\/:*?"<>|]/g, '_');
  const r = await dialog.showSaveDialog(win, { title: 'Beleg speichern', defaultPath: path.join(app.getPath('downloads'), name) });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, Buffer.from(String(beleg.daten || ''), 'base64'));
  return merke(r.filePath);
});

// ---------- PDF ----------
handle('export-pdf', async (html, baseName) => {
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
    fs.writeFileSync(r.filePath, pdf);
  } finally { pw.destroy(); }
  return merke(r.filePath);
});

// ---------- A1-Bescheinigung (amtliches Formular ausfüllen) ----------
const str = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 200) : '']));
handle('a1-pdf', async (d, baseName) => {
  const daten = { dst: str(d.dst), person: str(d.person), fahrt: str(d.fahrt), einsatz: str(d.einsatz), ortDatum: String(d.ortDatum || '').slice(0, 100) };
  const name = String(baseName || 'A1-Bescheinigung').replace(/[\\/:*?"<>|]/g, '_');
  const r = await dialog.showSaveDialog(win, {
    title: 'A1-Bescheinigung speichern', defaultPath: path.join(app.getPath('downloads'), `${name}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (r.canceled || !r.filePath) return null;
  const pdf = await require('./src/a1').fuelle(fs.readFileSync(path.join(__dirname, 'vorlagen', 'A1-EU.pdf')), daten);
  fs.writeFileSync(r.filePath, pdf);
  return merke(r.filePath);
});

handle('show-file', async (f) => { if (!gespeichert.has(f) && f !== planPfad()) return false; shell.showItemInFolder(f); return true; });
