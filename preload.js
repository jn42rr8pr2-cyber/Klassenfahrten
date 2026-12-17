const { contextBridge, ipcRenderer } = require('electron');

// Nur diese Funktionen des Hauptprozesses sind für die Oberfläche freigegeben.
const ERLAUBT = new Set([
  'start', 'entsperren', 'neu-anlegen', 'speichern', 'speichern-unter', 'datei-waehlen', 'neue-datei-ort',
  'passwort-aendern', 'passwort-vergessen', 'import-datei', 'beleg-laden', 'beleg-speichern', 'export-pdf', 'a1-pdf', 'show-file'
]);

const call = async (name, ...args) => {
  if (!ERLAUBT.has(name)) throw new Error('Unbekannte Funktion: ' + name);
  const r = await ipcRenderer.invoke(name, ...args);
  if (!r.ok) { const e = new Error(r.error); e.code = r.code; throw e; }
  return r.data;
};

contextBridge.exposeInMainWorld('api', { call });
