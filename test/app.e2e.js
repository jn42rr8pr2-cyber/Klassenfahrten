'use strict';
// Test mit der echten App (Electron, main.js + Oberfläche): Speichern, Sperren, Schließen, Konflikte.
// Start: npm run test:app (unter Linux ohne Bildschirm: xvfb-run -a npm run test:app)
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const K = require('../src/krypto');
const V = require('../src/vorlagen');

const PW = 'Test-Passwort1';
const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-test-'));
app.setPath('userData', path.join(ordner, 'app'));
app.setPath('downloads', ordner);
const datei = path.join(ordner, 'Klassenfahrten.kfp');

// Speicherfehler simulieren (z. B. volle Festplatte): betrifft nur die Planungsdatei
let platteVoll = false;
const schreiben = fs.writeFileSync;
fs.writeFileSync = (f, ...a) => {
  if (platteVoll && f === datei) throw new Error('ENOSPC: Festplatte voll');
  return schreiben(f, ...a);
};
app.on('window-all-closed', () => {}); // App zwischen den Tests offen lassen
app.quit = () => {};
require('../main.js');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let w;
const js = (code) => w.webContents.executeJavaScript(`(async () => { const $ = (s) => document.querySelector(s); ${code} })()`, true);
async function warte(bedingung, was) {
  for (let i = 0; i < 100; i++) { if (await bedingung()) return; await pause(50); }
  throw new Error('Zeit abgelaufen: ' + was);
}
const lies = () => K.entschluesseln(fs.readFileSync(datei), PW);
const ziel = () => lies().daten.fahrten.find((f) => f.art === 'schnee').ziel;
const gesperrt = () => js('return !$("#sperre").hidden');
const dialogOffen = () => js('return $("#dlg").open && $("#dlgForm h2").textContent');
const knopf = (text) => js(`[...document.querySelectorAll('#dlgForm button')].find((b) => b.textContent === ${JSON.stringify(text)}).click()`);
const eingeben = (text) => js(`const e = $('[data-fk="ue-ziel"]'); e.focus(); e.value = ${JSON.stringify(text)}; e.dispatchEvent(new Event('change', { bubbles: true }))`);
function anderesGeraet(text) {
  const { daten, sk } = lies();
  daten.fahrten.find((f) => f.art === 'schnee').ziel = text;
  schreiben(datei, K.verschluesseln(daten, sk));
}

// Jeder Test beginnt mit einer frisch entsperrten Planung
async function oeffnen() {
  platteVoll = false;
  for (const x of BrowserWindow.getAllWindows()) x.destroy();
  const plan = V.neuerPlan(); plan.aktiv = plan.fahrten[0].id; plan.fahrten[0].ziel = 'Start';
  schreiben(datei, K.verschluesseln(plan, K.neuerSchluessel(PW)));
  app.emit('activate');
  w = BrowserWindow.getAllWindows()[0];
  await new Promise((r) => w.webContents.once('did-finish-load', r));
  await warte(gesperrt, 'Sperrbildschirm');
  await js(`$('#pw1').value = ${JSON.stringify(PW)}; $('#btnSperrOk').click()`);
  await warte(async () => !(await gesperrt()), 'Entsperren');
}

const TESTS = {
  'Änderung wird automatisch gespeichert': async () => {
    await eingeben('Zell am See');
    await warte(() => ziel() === 'Zell am See', 'Speichern');
  },
  'Sperren speichert vorher': async () => {
    await eingeben('Kaprun');
    await js('$("#btnSperren").click()');
    await warte(gesperrt, 'Sperren');
    assert.equal(ziel(), 'Kaprun');
  },
  'Speicherfehler: Sperren fragt nach, danach wird nachgeholt': async () => {
    platteVoll = true;
    await eingeben('Flachau');
    await js('$("#btnSperren").click()');
    await warte(dialogOffen, 'Warnung');
    assert.equal(await gesperrt(), false);
    assert.equal(await js('return $("#speicherfehler").hidden'), false);
    await knopf('Zurück');
    platteVoll = false;
    await js('$("#btnErneutSpeichern").click()');
    await warte(() => ziel() === 'Flachau', 'erneutes Speichern');
    await warte(() => js('return $("#speicherfehler").hidden'), 'Warnung weg');
  },
  'Speicherfehler: „Trotzdem sperren“ sperrt': async () => {
    platteVoll = true;
    await eingeben('Verworfen');
    await js('$("#btnSperren").click()');
    await warte(dialogOffen, 'Warnung');
    await knopf('Trotzdem sperren');
    await warte(gesperrt, 'Sperren');
    assert.equal(ziel(), 'Start');
  },
  'Speicherfehler: Fenster bleibt beim Schließen offen': async () => {
    platteVoll = true;
    await eingeben('Obertauern');
    w.close();
    await warte(dialogOffen, 'Warnung');
    assert.equal(w.isDestroyed(), false);
    await knopf('Zurück');
    platteVoll = false;
    w.close();
    await warte(() => w.isDestroyed(), 'Schließen');
    assert.equal(ziel(), 'Obertauern');
  },
  'Schließen übernimmt auch die Eingabe im aktiven Feld': async () => {
    w.focus(); w.webContents.focus();
    await js('$(\'[data-fk="ue-ziel"]\').focus(); $(\'[data-fk="ue-ziel"]\').select()');
    await w.webContents.insertText('Gerlos');
    w.close();
    await warte(() => w.isDestroyed(), 'Schließen');
    assert.equal(ziel(), 'Gerlos');
  },
  'Konflikt: weder Sperren noch Schließen verwirft still': async () => {
    anderesGeraet('Vom Laptop');
    await eingeben('Von hier');
    await js('$("#btnSperren").click()');
    await warte(dialogOffen, 'Warnung');
    assert.equal(await gesperrt(), false);
    assert.equal(ziel(), 'Vom Laptop');
    await knopf('Zurück');
    w.close();
    await warte(dialogOffen, 'Warnung beim Schließen');
    await knopf('Zurück');
    await js('$("#btnKonfBehalten").click()');
    await warte(() => ziel() === 'Von hier', 'eigene Fassung behalten');
    await warte(() => js('return $("#konflikt").hidden'), 'Hinweis weg');
  },
  'Konflikt: andere Fassung laden': async () => {
    anderesGeraet('Vom Laptop');
    await eingeben('Von hier');
    await js('$("#btnSperren").click()');
    await warte(dialogOffen, 'Warnung');
    await knopf('Zurück');
    await js('$("#btnKonfLaden").click()');
    await warte(() => js('return $(\'[data-fk="ue-ziel"]\').value === "Vom Laptop"'), 'Laden');
    assert.equal(ziel(), 'Vom Laptop');
  },
  'Fassung vom anderen Gerät wird geladen, aber nicht während des Tippens': async () => {
    anderesGeraet('Vom Laptop');
    await js('const e = $(\'[data-fk="ue-ziel"]\'); e.focus(); e.value = "Halb get"; window.dispatchEvent(new Event("focus"))');
    await pause(400);
    assert.equal(await js('return $(\'[data-fk="ue-ziel"]\').value'), 'Halb get');
    await js('const e = $(\'[data-fk="ue-ziel"]\'); e.value = e.defaultValue; window.dispatchEvent(new Event("focus"))');
    await warte(() => js('return $(\'[data-fk="ue-ziel"]\').value === "Vom Laptop"'), 'Laden');
  },
  'Raten und überwiesene Rückzahlung in der Oberfläche': async () => {
    const { daten, sk } = lies();
    const f = daten.fahrten.find((x) => x.art === 'schnee');
    f.schueler = ['Anna', 'Ben'].map((v, i) => ({ id: 's' + i, nachname: 'Muster', vorname: v, teilnahme: 'ja', material: {}, iban: i ? '' : 'DE89 3704 0044 0532 0130 00' }));
    f.einzahlungen = [{ id: 'e', schuelerId: 's0', betragCent: 10000, datum: '2026-01-01', notiz: '' }];
    f.raten = [{ id: 'r1', titel: 'Anzahlung', betragCent: 8000, faellig: '2026-01-31' }];
    schreiben(datei, K.verschluesseln(daten, sk));
    await js('window.dispatchEvent(new Event("focus"))');
    await warte(() => js('return document.body.textContent.includes("1 SuS mit überfälliger Zahlung (80,00")'), 'Überblick');
    await js('$(\'[data-tab="abrechnung"]\').click(); $("[data-a=rueckAlle]").click()');
    await knopf('Markieren');
    await warte(() => lies().daten.fahrten.find((x) => x.art === 'schnee').schueler[0].rueckCent === 10000, 'Speichern');
    assert.equal(await js('return $("[data-rueck=s0]").checked && !$("[data-a=rueckAlle]")'), true);
    if (process.env.KF_BILD) schreiben(process.env.KF_BILD, (await w.webContents.capturePage()).toPNG());
    await js('$("[data-rueck=s0]").click()');
    await warte(() => js('return !$("[data-rueck=s0]").checked && !!$("[data-a=rueckAlle]")'), 'Haken weg');
  }
};

app.whenReady().then(async () => {
  await pause(300);
  let fehler = 0;
  for (const [name, fn] of Object.entries(TESTS)) {
    try { await oeffnen(); await fn(); console.log('✔', name); }
    catch (e) { fehler++; console.error('✖', name, '\n ', e.stack); }
  }
  platteVoll = false;
  for (const x of BrowserWindow.getAllWindows()) x.destroy();
  fs.rmSync(ordner, { recursive: true, force: true });
  console.log(`${Object.keys(TESTS).length - fehler} von ${Object.keys(TESTS).length} App-Tests bestanden`);
  app.exit(fehler ? 1 : 0);
});
