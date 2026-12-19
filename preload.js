const { contextBridge, ipcRenderer } = require('electron');

// Nur diese Funktionen des Hauptprozesses sind für die Oberfläche freigegeben.
const ERLAUBT = new Set([
  'start', 'entsperren', 'neu-anlegen', 'speichern', 'speichern-unter', 'datei-waehlen', 'neue-datei-ort',
  'passwort-aendern', 'sperren', 'pruefen', 'uebernehmen', 'import-datei', 'beleg-laden', 'beleg-speichern', 'export-pdf', 'a1-pdf', 'vorlage-laden', 'excel-export', 'export-csv', 'export-xlsx', 'show-file', 'zf-code', 'zf-status', 'zf-start', 'zf-bestaetigen', 'zf-aus', 'zf-neue-notfallcodes'
]);

const call = async (name, ...args) => {
  if (!ERLAUBT.has(name)) throw new Error('Unbekannte Funktion: ' + name);
  const r = await ipcRenderer.invoke(name, ...args);
  // Fehlercode im Text mitgeben (contextBridge überträgt keine Zusatzfelder von Fehlern)
  if (!r.ok) throw new Error(r.code ? `[${r.code}] ${r.error}` : r.error);
  return r.data;
};

contextBridge.exposeInMainWorld('api', { call });
