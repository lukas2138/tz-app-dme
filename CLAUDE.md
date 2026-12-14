# Regeln für Änderungen an tz-app-dme

## Anleitung immer mitpflegen (verbindlich)

`anleitung.html` beschreibt die Nutzung und alle Möglichkeiten der App. **Bei jeder Änderung** an Funktionen,
Bedienung, Knopf- oder Feldbeschriftungen, Auswertung (Status, Zählung, RIC), PDF- oder Excel-Ausgabe,
Speicherung (Browser, Ordner), Weitergabe/Einlesen, Grenzen oder Verhalten **wird `anleitung.html` im selben Commit
angepasst**. Die Anleitung darf nie etwas beschreiben, das es nicht (mehr) gibt, und muss jede neue Funktion enthalten.
Danach `README.md` auf Stimmigkeit prüfen. `test/anleitung.test.ts` prüft, dass jeder Knopf und Reiter der App in der
Anleitung vorkommt.

Ausnahme: rein interne Änderungen ohne sichtbare Auswirkung (Refactoring, Tests, Build).

## Weitere Arbeitsweise

- Vom Nutzer im Chat genannte Issues als GitHub-Issue im Repo anlegen und mit `Fixes #n` im Commit schließen.
- Sprache in Oberfläche, Anleitung, Commits und Issues: Deutsch.
- `npm run build` (Typprüfung + Tests + Build) muss vor dem Push durchlaufen.
- Link und QR-Code verwenden die feste Adresse `https://dme.tz-lehrte.de/` (`src/codec.ts`, `APP_ADRESSE`).
- Grundsätze der App: Inhalte und Spalten nach dem Tabellenblatt „Aktuell“ der Excel-Vorlage
  „Melder-TZ-Lehrte - 03.2023.xlsx“ (Gruppen als Zwischenüberschriften, Spalten Funk. bis Zuordnung Einheit THWin,
  Bemerkung, Abschnitt „Im THWin verzeichnete, im Zug nicht vergebene DME“) – keine eigenen Regeln erfinden.
  Ergänzt (vom Nutzer so entschieden): RIC-Liste (RIC + Bezeichnung) und je DME die programmierten RICs direkt
  (ohne Soll-Vergleich) mit Datum, „von“ und Verlauf; Status je Zeile (Vergeben / Ohne DME / Nicht vergeben) statt
  getrennter Liste; Verlauf der Umsetzungen. Daten bleiben lokal (Browser, optional Ordner auf dem PC). Beim Einlesen
  wird zusammengeführt, nie überschrieben.
- Datenmodell (`src/typen.ts`): Zeile = eine Zeile der Vorlage (Position mit/ohne DME oder nicht vergebener DME).
  Als DME zählt eine Zeile mit Typ oder Seriennummer (`hatDme`). Verlaufseinträge werden nie geändert.
  Gruppe „Bergungsgruppe“ (Issue #1): frühere Namen „1. Bergungsgruppe“/„1Bergungsgruppe“ werden beim Einlesen und
  Laden umbenannt (`GRUPPEN_UMBENANNT` in `src/vorgaben.ts`), Verlaufseinträge bleiben unverändert.
- Excel-Ausgabe und -Einlesen nutzen den Aufbau der Vorlage (Spalten über die Kopfzeile erkannt, „-“ = leer,
  verbundene Kopfzellen, Formeln mit gespeichertem Ergebnis, FALSCH/WAHR in „Zuordnung Helfer THWin“).
- Die Vorlage selbst, echte Namen, Seriennummern und **RICs gehören nicht ins Repo** (das Repo ist öffentlich; auch nicht
  in Tests – dort erfundene Daten aus `test/beispiel.ts`). Die RIC-Liste kommt per „RIC-Liste einlesen“ oder Eingabe.
- PDFs tragen die Datei `tz-dme.json` (Format `tz-dme`, siehe `src/codec.ts`). `src/pdfdaten.ts` ist gleichlautend in
  tz-app-meldung, tz-app-atemschutzueberwachung, tz-app-einsatztagebuch, tz-app-atemschutzprueftermine und
  tz-app-funkgeraete – nicht abweichend ändern.
