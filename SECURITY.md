# Sicherheit

## Sicherheitslücke melden

Bitte Sicherheitsprobleme nicht als öffentliches Issue melden, sondern über
GitHub → Security → „Report a vulnerability“ (private Meldung) oder direkt an Felix Bartels.

## Unterstützte Versionen

Nur die jeweils neueste Version (Releases) erhält Korrekturen.

## Grundsätze

- Das Programm arbeitet nur lokal und baut keine Netzwerkverbindungen auf.
- Die Planung liegt in einer mit Passwort verschlüsselten Datei (AES-256-GCM, scrypt).
  Das Passwort wird bei jedem Start abgefragt und nicht gespeichert.
  PDF- und Excel-Exporte werden mit dem Export-Passwort verschlüsselt, sofern eines festgelegt und der Haken gesetzt ist (PDF: AES-256 R6, Excel: ECMA-376 Agile, eigene Umsetzung ohne Zusatzbibliothek). CSV-Exporte und aus der Planung gespeicherte Belege sind unverschlüsselt.
- Oberfläche mit contextIsolation, Sandbox, fester Funktionsliste (preload.js) und ohne Navigation.
- Importdateien höchstens 20 MB, Belege höchstens 10 MB.
- Installer werden in GitHub Actions gebaut (Actions auf Commit-Hashes festgelegt), nur nach
  manueller Freigabe veröffentlicht und mit SHA-256-Prüfsummen versehen. Sie sind nicht code-signiert.
