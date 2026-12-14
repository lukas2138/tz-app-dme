# TZ-App DME

Web-App zur **Überwachung der digitalen Meldeempfänger (DME)**: Verteilung an Gruppen, Funktionen und Helfer, nicht
vergebene DME, Zuordnung im THWin und **Programmierung der RICs** (Radio Identification Codes) – mit Verlauf. Inhalte
und Spalten entsprechen dem Tabellenblatt „Aktuell“ der bisherigen Excel-Vorlage „Melder-TZ-Lehrte - 03.2023.xlsx“.
Alles läuft im Browser, kein Login, kein Server.

**Aufruf:** https://dme.tz-lehrte.de/ (DNS: CNAME `dme` → `lukas2138.github.io`)

## Funktionen

Die ausführliche Bedienungsanleitung steht in der App unter **„Anleitung“** (auf dem Handy „?“) (`anleitung.html`).
**Sie wird bei jeder Änderung der App mit angepasst** (siehe `CLAUDE.md`).

- **Übersicht**: DME vergeben („Anzahl Melder im TZ“), nicht vergeben, Positionen ohne DME, Zuordnung Helfer THWin nicht
  OK, DME ohne RIC; nach Gruppe, nach Zuordnung Einheit THWin; Verteilung (je Gruppe und Funktion die Namen); DME je RIC;
  Hinweis auf mehrfach eingetragene Seriennummern. Antippen öffnet die gefilterte Liste bzw. die Zeile.
- **DME** wie Blatt „Aktuell“: je Zeile Funk., Name, Hersteller & Modell, Typ, Seriennummer, Ladestation - Seriennummer,
  Zuordnung Helfer THWin, Zuordnung Einheit THWin, Bemerkung, RIC; Status Vergeben / Ohne DME / Nicht vergeben (bei wem).
  Filter, Suche, Sortierung wie Vorlage (Gruppen-Überschriften).
- **Umsetzen** (einzeln oder mehrere): neue Zuordnung (Gruppe/Funktion/Name, freie Position übernehmen oder nicht vergeben
  mit „bei“), bisherige Position optional als Zeile ohne DME behalten, Datum, durchgeführt von, Bemerkung – Vermerk im
  Verlauf mit vorher/nachher. Direkte Änderung in der Zeile wird ebenfalls vermerkt.
- **RIC**: RIC-Liste (RIC + Bezeichnung, eingeben oder als CSV/Text einlesen); **RIC-Programmierung eintragen** je DME
  (angehakte RICs, Datum, von) mit Verlauf; Tabelle DME × RIC.
- **Einstellungen**: Gruppen, Funktionen (Funk.), Zuordnung Einheit THWin.
- **Excel einlesen**: bisherige Vorlage (Blatt „Aktuell“: Kopf über drei Zeilen, Gruppen, Formeln mit Ergebnis,
  FALSCH/OK, Abschnitt der nicht vergebenen DME) oder von der App erzeugte Datei → neue Übersicht.
- **Weitergabe**: PDF-Bericht (A4 quer, mit eingebetteten Daten `tz-dme.json`, wieder einlesbar), Excel (.xlsx im
  Aufbau der Vorlage plus Blätter „RIC“, „RIC-Programmierung“, „Verlauf“, „Einstellungen“), App-Datei (`.dme.json`,
  vollständig), Link (`#b=…`) und QR-Code (mehrteilig `#q=…`, ohne Verlauf), Handy als QR-Scanner für den PC.
- **Zusammenführen** beim Einlesen einer vorhandenen Übersicht: je Zeile gilt die zuletzt geänderte Fassung,
  Verlaufseinträge bleiben erhalten, Löschungen werden übernommen (`src/bestand.ts`).
- **Speicherung**: localStorage mit `navigator.storage.persist()`; zusätzlich optional **Ordner auf dem PC**
  (File System Access API, Chrome/Edge): jede Übersicht wird nach jeder Änderung als App-Datei geschrieben, beim Start und
  beim Zurückkehren in die App wird der Ordner eingelesen und zusammengeführt.
- Darstellung hell/dunkel, offline-fähig (PWA).

RICs, Namen und Seriennummern stehen bewusst nicht im Quellcode (öffentliches Repo).

## Aufbau

TypeScript (strict) mit [Vite](https://vite.dev/), Tests mit Vitest. GitHub Actions baut bei jedem Push auf `main`
und veröffentlicht `dist/` auf GitHub Pages (`.github/workflows/pages.yml`). Aufbau, Design und Weitergabe wie
[tz-app-funkgeraete](https://github.com/lukas2138/tz-app-funkgeraete) und
[tz-app-einsatztagebuch](https://github.com/lukas2138/tz-app-einsatztagebuch).

| Pfad | Inhalt |
|---|---|
| `index.html`, `src/style.css` | Oberfläche (Design wie TZ-App Einsatztagebuch) |
| `anleitung.html` | Anleitung – bei jeder Änderung mitpflegen |
| `src/main.ts` | Bedienung |
| `src/typen.ts`, `src/vorgaben.ts` | Datenmodell, Vorgaben (Auswahllisten der Vorlage) |
| `src/auswertung.ts` | Status, Zählung, Gruppierung, RIC-Auswertung |
| `src/bestand.ts` | Zeile, Umsetzen (auch auf freie Position), RIC-Programmierung, Zusammenführen |
| `src/ricliste.ts` | RIC-Liste aus Text/CSV |
| `src/speicher.ts`, `src/ordner.ts` | Browser-Speicher, Ordner auf dem PC |
| `src/codec.ts` | Link/QR-Kodierung, App-Datei |
| `src/pdf.ts`, `src/pdfdaten.ts` | PDF-Bericht; Daten in der PDF (`pdfdaten.ts` gleichlautend wie in den anderen TZ-Apps) |
| `src/excel.ts` | Excel ausgeben und einlesen (exceljs, erst bei Bedarf geladen) |
| `src/qr.ts`, `src/qrleser.ts`, `src/fernscanner.ts` | QR-Code erzeugen/lesen, Handy als Scanner |
| `src/thema.ts` | Darstellung hell/dunkel |

```bash
npm install
npm run dev     # Entwicklung
npm run build   # Typprüfung + Tests + Build nach dist/
```
