# Sicherheit

## Sicherheitslücke melden

Bitte Sicherheitsprobleme nicht als öffentliches Issue melden, sondern über
GitHub → Security → „Report a vulnerability“ (private Meldung) oder direkt an Felix Bartels.

## Unterstützte Versionen

Nur die jeweils neueste Version (Releases) erhält Korrekturen.

## Grundsätze

- Das Programm arbeitet nur lokal und baut keine Netzwerkverbindungen auf.
- Die Planung liegt in einer mit Passwort verschlüsselten Datei (AES-256-GCM, scrypt).
  Das Passwort kann optional per Electron safeStorage auf dem Gerät gemerkt werden.
  PDF-Exporte und gespeicherte Belege sind unverschlüsselt.
- Oberfläche mit contextIsolation, Sandbox, fester Funktionsliste (preload.js) und ohne Navigation.
- Importdateien höchstens 20 MB, Belege höchstens 10 MB.
- Installer werden in GitHub Actions gebaut (Actions auf Commit-Hashes festgelegt), nur nach
  manueller Freigabe veröffentlicht und mit SHA-256-Prüfsummen versehen. Sie sind nicht code-signiert.
