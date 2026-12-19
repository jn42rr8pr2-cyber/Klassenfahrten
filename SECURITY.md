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
  PDF- und Excel-Exporte (auch PDF-Belege) werden mit dem Export-Passwort verschlüsselt; ohne Export-Passwort sind keine Exporte möglich, unverschlüsselt nur einzeln mit Empfängerangabe und Protokoll (PDF: AES-256 R6, Excel: ECMA-376 Agile, eigene Umsetzung ohne Zusatzbibliothek). CSV-Exporte und Bild-Belege sind unverschlüsselt (nur mit Empfängerangabe). Automatische Sperre nach 15 Minuten ohne Eingabe.
- Oberfläche mit contextIsolation, Sandbox, fester Funktionsliste (preload.js) und ohne Navigation.
- Importdateien höchstens 20 MB, Belege höchstens 10 MB.
- Installer werden in GitHub Actions gebaut (Actions auf Commit-Hashes festgelegt), nur nach
  manueller Freigabe veröffentlicht und mit SHA-256-Prüfsummen versehen. Sie sind nicht code-signiert.

## Zwei-Faktor (ab 0.4.0)
- TOTP nach RFC 6238 (HMAC-SHA1, 30 s, 6 Ziffern, ±1 Schritt, kein zweimal verwendeter Code), Geheimnis 160 Bit, verschlüsselt in der Planung, nur im Hauptprozess verwendet. Notfallcodes nur als SHA-256. Ab 5 Fehlversuchen steigende Wartezeit.
- Der zweite Faktor ist eine Zugangssperre der App, kein Teil der Verschlüsselung: Wer Datei und Passwort hat, kann die Datei mit eigener Software ohne Code entschlüsseln.

## Grenzen (Stand 0.3.8, Krypto-Prüfung 19.12.2026)
- Nach einer Passwortänderung können ältere Fassungen mit dem alten Passwort bestehen bleiben (Versionsverlauf von iCloud/OneDrive, Sicherungen an früheren Speicherorten).
- Ein Export-Passwort gilt für alle Exporte: Wer es für eine Datei erhält, kann auch andere Exporte öffnen. Lange Passphrasen erhöhen den Schutz gegen Offline-Raten.
- PDF-Verschlüsselung (R6) schützt die Vertraulichkeit, nicht die Unveränderbarkeit des Inhalts.
- Dateinamen von Exporten (z. B. mit Namen) sind nicht verschlüsselt.
