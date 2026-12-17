# Klassenfahrten

Desktop-Programm (Windows und Mac) zur Planung von Klassenfahrten. Reiter: Schneefahrt, Trappenkamp, Schwerin, Berlin, Studienfahrt, Trier, Frankreich, Dänemark, Estland (Skidaten nur bei der Schneefahrt).
Weitere Fahrtarten kommen als eigene Reiter dazu (Vorlage in `src/vorlagen.js`, `FAHRTARTEN`).

- **Checkliste** der Planungsschritte (vorgegebene Liste, frei erweiterbar, Unterpunkte, Fälligkeit, Notiz)
- **Teilnehmende**: einzeln anlegen oder per Excel/CSV einlesen (Spalten wie „Nachname“, „Vorname“, „Klasse“, „Geburtsdatum“ oder „Name“ = „Nachname, Vorname (Rufname)“; Skidaten wie „Schuhgröße“, „Größe“, „Gewicht“ werden erkannt)
- **Abrechnung**: Einzahlungen, Rechnungen für alle oder einzelne SuS, Gutschriften/Zuschüsse, Belege (PDF/Bild). Gesamtkosten und Rück-/Nachzahlung je SuS. Ausgezahlt wird der größtmögliche Betrag, in der Kasse bleiben höchstens n−1 Cent (n = Personen).
- **Zimmer**: Zimmer anlegen (Betten, Notiz), Teilnehmende zuteilen, PDF der Zimmeraufteilung.
- **A1-Bescheinigung** (nur Auslandsfahrten): füllt das amtliche Formular „Anzeige zur Entsendung“ des DLZP SH (EU/EWR/Schweiz, Stand 06/2026, `vorlagen/A1-EU.pdf`) je Lehrkraft/Begleitperson aus. Dienststelle und Personen werden einmal für alle Fahrten gespeichert.
- **PDF-Export**: Teilnehmerliste für die Schulleitung (Stempel/Unterschrift), Teilnehmerdaten für die Reiseversicherung, für den Skiverleih (quer, mit Summen), Teilnehmerliste nach Sportart (Ski/Snowboard), Zimmeraufteilung, Abrechnung.

Installer: GitHub → Actions → „Installer bauen“ → Run workflow. Installer erscheinen nach Freigabe unter Releases.

Entwicklung: `npm install`, `npm start`, `npm test`.

## Speichern

- Die ganze Planung steht in **einer verschlüsselten Datei** (`Klassenfahrten.kfp`, Standard: Ordner Downloads, änderbar über „Datei …“ → „Speicherort ändern“, z. B. iCloud Drive).
- Jede Änderung wird sofort gespeichert. Beim Start wird der letzte Stand automatisch geöffnet, wenn das Passwort auf dem Gerät gemerkt ist; sonst wird nach dem Passwort gefragt.
- Neben der Datei liegt die vorige Fassung als `.kfp.bak` (ebenfalls verschlüsselt).
- Das Passwort lässt sich nicht wiederherstellen.

## Datenschutz und Sicherheit

- Verschlüsselung: AES-256-GCM, Schlüssel per scrypt (N = 2^17) aus dem Passwort. Die Datei ist auf jedem Gerät mit dem Passwort lesbar, ohne Passwort nicht – auch nicht in der Cloud.
- „Passwort merken“ speichert das Passwort mit dem Schutz des Betriebssystems (Windows: DPAPI, macOS: Schlüsselbund). Auf geteilten Rechnern nicht merken.
- Keine Netzwerkzugriffe (alle Anfragen außer lokalen Dateien werden blockiert), contextIsolation, Sandbox, feste Funktionsliste (`preload.js`), keine Navigation.
- Datenminimierung: nur Daten für Teilnehmerliste, Versicherung und Skiverleih. Keine Gesundheitsdaten.
- Reiter „Datenschutz“: Skidaten löschen, Belege entfernen, Fahrt zurücksetzen.
- PDFs und gespeicherte Belege sind nicht verschlüsselt: nur zweckgebunden weitergeben, nach der Fahrt löschen.

## Lizenz

MIT, © 2026 Felix Bartels (siehe LICENSE).
