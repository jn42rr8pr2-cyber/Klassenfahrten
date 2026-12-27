# Klassenfahrten

Desktop-Programm (Windows und Mac) zur Planung von Klassenfahrten. Reiter: Schneefahrt, Trappenkamp, Schwerin, Berlin, Studienfahrt, Trier, Frankreich, Dänemark, Estland (Skidaten nur bei der Schneefahrt).
Weitere Fahrtarten kommen als eigene Reiter dazu (Vorlage in `src/vorlagen.js`, `FAHRTARTEN`).

- **Checkliste** der Planungsschritte (vorgegebene Liste, frei erweiterbar, Unterpunkte, Fälligkeit, Notiz)
- **Teilnehmende**: einzeln anlegen oder per Excel/CSV einlesen (Spalten wie „Nachname“, „Vorname“, „Klasse“, „Geburtsdatum“ oder „Name“ = „Nachname, Vorname (Rufname)“; Skidaten wie „Schuhgröße“, „Größe“, „Gewicht“ werden erkannt; Umfrage-Exporte mit Fragen zu Sportart und Können ebenfalls)
- **Abrechnung**: Einzahlungen, Rechnungen für alle, nur Ski/Snowboard oder einzelne SuS, Gutschriften/Zuschüsse, Belege (PDF/Bild), geplante Ausgaben ohne Rechnung (gehen in die voraussichtlichen Kosten und Rückzahlungen ein, nicht in den Kassenstand). Gesamtkosten und Rück-/Nachzahlung je SuS. Ausgezahlt wird der größtmögliche Betrag, in der Kasse bleiben höchstens n−1 Cent (n = Personen).
- **Zimmer**: Zimmer anlegen (Betten, Notiz), Teilnehmende zuteilen, PDF der Zimmeraufteilung.
- **A1-Bescheinigung** (nur Auslandsfahrten): füllt das amtliche Formular „Anzeige zur Entsendung“ des DLZP SH (EU/EWR/Schweiz, Stand 06/2026, `vorlagen/A1-EU.pdf`) je Lehrkraft/Begleitperson aus. Dienststelle und Personen werden einmal für alle Fahrten gespeichert.
- **PDF-Export**: Teilnehmerliste für die Schulleitung (Stempel/Unterschrift), Teilnehmerdaten für die Reiseversicherung, für den Skiverleih (quer, mit Summen), Teilnehmerliste nach Sportart (Ski/Snowboard), Zimmeraufteilung, Abrechnung.

Installer: GitHub → Actions → „Installer bauen“ → Run workflow. Windows und Mac werden getrennt gebaut und freigegeben und erscheinen danach unabhängig voneinander unter Releases. Fehlende Installer baut GitHub etwa alle 30 Minuten von selbst nach (`nachbauen.yml`), veröffentlicht wird weiterhin erst nach Freigabe.

Entwicklung: `npm install`, `npm start`, `npm test`, `npm run test:app` (echte App: Speichern, Sperren, Schließen, Konflikte). Beide Testläufe starten bei jedem Pull Request automatisch.

## Speichern

- Die ganze Planung steht in **einer verschlüsselten Datei** (`Klassenfahrten.kfp`, Standard: Ordner Downloads, änderbar über „Datei …“ → „Speicherort ändern“, z. B. iCloud Drive).
- Jede Änderung wird sofort gespeichert. Beim Start wird der letzte Stand geöffnet, nachdem das Passwort eingegeben wurde (es wird nie gespeichert).
- **Geräteübergreifend**: Datei in iCloud Drive o. ä. legen (Datei … → Speicherort ändern) und auf dem anderen Gerät öffnen (Datei … → Andere Planung öffnen). Änderungen anderer Geräte werden beim Wechsel ins Fenster bzw. alle 20 s geladen. Wurde die Datei anderswo geändert, während hier ungespeicherte Änderungen bestehen, wird nichts überschrieben: man wählt, welche Fassung gilt.
- Die vorige Fassung wird im Programmordner (`userData/Sicherungen`) gesichert, ebenfalls verschlüsselt. Neben der Planungsdatei entstehen keine weiteren Dateien (wichtig für iCloud/OneDrive).
- Das Passwort lässt sich nicht wiederherstellen.

## Datenschutz und Sicherheit

- Verschlüsselung: AES-256-GCM, Schlüssel per scrypt (N = 2^17) aus dem Passwort. Die Datei ist auf jedem Gerät mit dem Passwort lesbar, ohne Passwort nicht – auch nicht in der Cloud.
- Das Passwort wird bei jedem Start abgefragt und nicht gespeichert (ein in v0.3.0 gemerktes Passwort wird beim Start gelöscht).
- Keine Netzwerkzugriffe (alle Anfragen außer lokalen Dateien werden blockiert), contextIsolation, Sandbox, feste Funktionsliste (`preload.js`), keine Navigation.
- Datenminimierung: nur Daten für Teilnehmerliste, Versicherung und Skiverleih.
- Reiter „Datenschutz“: Skidaten löschen, Belege entfernen, Fahrt zurücksetzen.
- Exporte (PDF, Excel, PDF-Belege) sind mit dem Export-Passwort verschlüsselt; ohne Export-Passwort sind keine Exporte möglich. Unverschlüsselt (Haken „verschlüsseln“ entfernen, gilt nur für den nächsten Export; CSV, Bild-Belege) nur nach Angabe des Empfängers – jeder Export steht im Exportprotokoll (Reiter Datenschutz). Nur zweckgebunden weitergeben, nach der Fahrt löschen.
- Alle Passwörter: mind. 9 Zeichen mit Groß- und Kleinbuchstaben, Zahl und Sonderzeichen. Automatische Sperre nach 15 Minuten ohne Eingabe.

## Lizenz

MIT, © 2026 Felix Bartels (siehe LICENSE).

### Neu in 0.3.3
- **Excel-Vorlagen der Veranstalter** (Reiter „PDF-Export“): Vorlage einmal wählen, sie wird verschlüsselt in der Planung gespeichert. Formatierung, Logo und Kopf bleiben erhalten.
  - Skiverleih: Name, Vorname, Gewicht, Größe, Können (L/A/S), aktuelles Alter, Skimaterial (AC/SB), Schuhgröße, Helm (Ja/Nein). Weitere Zeilen werden bei Bedarf angehängt.
  - Teilnehmerliste (z. B. Klühspies): Schule, Fahrtleitung mit Handy/E-Mail, Unterkunft, Aufenthalt, Abholort/-tag der Skipässe, Vorgangsnummer; Begleitpersonen (Lehrkräfte aus dem A1-Reiter bzw. Feld „Begleitpersonen“) und SuS mit Geschlecht und Geburtsdatum.
- **Genehmigungsschreiben** der Schulleitung als PDF (Briefkopf aus der Dienststelle, Klassen und Betreuer vorbelegt, im Dialog änderbar).
- **IBAN und Kontoinhaber** je Schüler/in in der Abrechnung (Prüfziffer wird geprüft), im Abrechnungs-PDF bei Rückzahlungen; unter „Datenschutz“ löschbar.
- **Vegetarisch, vegan, Essenshinweise** bei den Teilnehmenden, PDF „Verpflegung“ für die Unterkunft.
- Umfragen mit Größe, Gewicht und Schuhgröße („164cm“, „1,62m“, „75 Kg“, „38/39“) werden über „Excel/CSV einlesen …“ gelesen.
- Abrechnung: Schnellauswahl „alle Skifahrer/innen“ bzw. „alle Snowboarder/innen“ unter „einzelne SuS“.

### Neu in 0.3.4
- Abrechnung: „einzelne SuS“ mit Haken „je SuS“: jede gewählte Person zahlt den eingegebenen Betrag (ohne Haken wird geteilt).
- Abrechnung: „eigener Betrag je SuS“ (z. B. Skimaterial) bekommt eine eigene Spalte unter „Je Schüler/in“; Beträge per „Beträge setzen …“ (alle, Ski, Snowboard, Leihende) und einzeln änderbar. Liegt die Gesamtrechnung vor, meldet das Programm Abweichungen zur Summe der Einzelbeträge.
- Speichern: keine `.bak`/`.tmp` mehr neben der Datei (iCloud legte davon Konfliktkopien an), Speichern 3 s nach der letzten Änderung bzw. beim Verlassen des Fensters.
- Checkliste Schneefahrt (Vorlage für neue Planungen) um die Punkte aus der Klühspies-Checkliste ergänzt.
- Tabellen: Kopfzeile bleibt beim Scrollen sichtbar, Linien zwischen den Spalten.
- Teilnehmende: Spalte mit aktuellem Alter, 🎂 bei Geburtstag während der Fahrt (auch im Überblick).
- Import: Spalte „m/w/d/o“ wird als Geschlecht erkannt.

### Neu in 0.5.0

- Speichern: Klappt das Speichern nicht (Konflikt, volle Festplatte, Datei gesperrt), bleibt die Planung beim Sperren und Schließen offen und fragt nach, statt Änderungen zu verwerfen. Es erscheint eine Warnung, und das Speichern wird alle 15 s erneut versucht. Auch die automatische Sperre wartet dann. Fassungen anderer Geräte werden nicht mehr geladen, während getippt wird oder ein Dialog offen ist.
- Abrechnung: „Raten und Zahlungsstand“ – Betrag je SuS mit Fälligkeit eintragen, offene und überfällige Zahlungen sehen (auch als Hinweis im Überblick).
- Abrechnung: Rückzahlungen mit Datum als „überwiesen“ abhaken, einzeln oder alle. Die Rückzahlungsliste (Excel/CSV) enthält nur noch offene Beträge; ändert sich die Abrechnung später, wird die Differenz angezeigt. Der Kassenstand berücksichtigt überwiesene Rückzahlungen.
- Elternbrief: eigene Texte für SuS, die nicht mitgefahren sind, für vorläufige Abrechnungen und für bereits überwiesene Rückzahlungen; Standardtext der Kosten ohne Skibus/Skipass bei anderen Fahrten.
- Negative Beträge lassen sich wieder bearbeiten.

### Neu in 0.4.4

- Knopf „🔒 Sperren“ oben rechts: speichert, schließt die Planung und verlangt zum Öffnen wieder Passwort und (falls eingerichtet) den Authenticator-Code.

## Neu in 0.4.3

- Checkliste: Knopf „… neue Standard-Schritte ergänzen“ fügt Punkte aus der aktuellen Standard-Checkliste, die in einer älteren Planung fehlen, als offen an passender Stelle ein. Erledigte und eigene Punkte bleiben unverändert.

## Neu in 0.4.2

- Teilnehmerliste für die Schulleitung passt bis etwa 4 Begleitpersonen und 40 SuS auf eine Seite (kompakteres Layout ab 30 Personen).
- PDF „Zimmerliste zum Eintragen“: leere Liste je Jungen- und Mädchenzimmer mit Zimmernummer und Bettenzahl zum handschriftlichen Ausfüllen.

## Neu in 0.4.1

- Zimmer: Filter „Alle / Mädchen / Jungen“. Jedes Zimmer bekommt die Angabe Mädchen oder Jungen; im Filter erscheinen nur passende Zimmer und Teilnehmende (divers/ohne Angabe immer). Neue Zimmer übernehmen den aktiven Filter. ⚠ markiert unpassende Zuteilungen.
- PDF Zimmeraufteilung: je eine Seite Jungenzimmer und Mädchenzimmer, nur Vornamen (bei gleichem Vornamen mit Nachnamen-Initial).

## Neu in 0.4.0
- Zwei-Faktor mit Google Authenticator & Co. (Datei → „Zwei-Faktor (Authenticator) …“): Einrichtung per QR-Code, danach beim Öffnen Passwort und 6-stelliger Code. 10 Notfallcodes (einmalig nutzbar, nur als Hash gespeichert), neue Notfallcodes und Abschalten nur mit gültigem Code. Die Planung geht erst nach gültigem Code an die Oberfläche; das Geheimnis bleibt im Hauptprozess. Grenze: Der Code schützt die App, die Datei ist weiterhin durch das Passwort verschlüsselt.

### Neu in 0.3.9
- Teilnehmerliste für die Schulleitung im Layout der Schule (Begleitpersonen und SuS mit Nr., Nachname, Vorname, Geburtsdatum; „Genehmigt durch die Schulleitung“).

### Neu in 0.3.8
- Ohne Export-Passwort keine Exporte. Der Haken „verschlüsseln“ gilt nur für den nächsten Export und springt danach wieder auf an.
- Unverschlüsselter Export nur mit Angabe des Empfängers und Hinweis auf Datenminimierung; Exportprotokoll im Reiter Datenschutz.
- Passwortregeln für alle Passwörter (mind. 9 Zeichen, Groß-/Kleinbuchstabe, Zahl, Sonderzeichen). Bestehende Planungen öffnen weiter, die App erinnert ans Ändern.
- Automatische Sperre nach 15 Minuten ohne Eingabe; Passwortfelder werden direkt nach dem Entsperren geleert.
- Rückzahlungsliste auch als (verschlüsselte) Excel-Datei; PDF-Belege werden verschlüsselt gespeichert.

### Neu in 0.3.7
- Export-Passwort (PDF-Export → „Passwort festlegen …“): eigenes Passwort, verschlüsselt in der Planung gespeichert. PDF (AES-256) und Excel (wie „Mit Kennwort verschlüsseln“ in Excel) werden damit geschützt; Haken „verschlüsseln“ zum Abschalten, z. B. für Verleih/Veranstalter. CSV bleibt unverschlüsselt.
- Sicherungskopie „… (Sicherung).kfp“ im Ordner der Planung: beim Öffnen und höchstens alle 15 Minuten beim Speichern erneuert. Zum Wiederherstellen über „Andere Planung öffnen“ wählen.
- Löscherinnerung: 30 Tage nach der Fahrt erscheint im Überblick ein Hinweis mit Knöpfen zum Löschen (oder „In 30 Tagen erinnern“).

### Neu in 0.3.5
- Abrechnung: Haken „Amt“ je Schüler/in. Ist er gesetzt, steht statt IBAN/Kontoinhaber ein Feld für das zuständige Amt (auch im Abrechnungs-PDF).
- Teilnehmende: Spalten „E-Mail Eltern“ und „Telefon Eltern“ (auch beim Excel/CSV-Import erkannt).
- PDF-Export: Abrechnungsbrief an die Eltern (eine Seite je Schüler/in, Text je nach Fall: Überweisung aufs angegebene Konto, Bitte um Bankverbindung, Amt, Nachzahlung) und Rückzahlungsliste als CSV (Schüler/in, IBAN, Kontoinhaber, Betrag, Verwendungszweck, Amt). Schulkonto-IBAN für Nachzahlungen unter Dienststelle.
