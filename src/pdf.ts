// PDF-Bericht (A4 quer) mit pdf-lib: Übersicht (Gesamt, nach Gruppe, nach Zuordnung Einheit THWin, RIC-Liste mit
// Anzahl), danach die Übersicht DME wie Blatt „Aktuell“ der Vorlage (je Gruppe), die nicht vergebenen DME, die
// RIC-Programmierung je DME (DME × RIC) und der Verlauf.
// Die Daten des Bestands stecken zusätzlich als Datei „tz-dme.json“ in der PDF; die PDF lässt sich deshalb in der App
// wieder einlesen.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import { aktive, datumDe, gruppieren, hatDme, heute, nachRic, nachThwinEinheit, ricsGeordnet, sortiert, zaehlen, zuordnungText, type Gruppe } from './auswertung';
import { APP_ADRESSE, PDF_DATEN_DME, dateiInhalt, dateiStamm } from './codec';
import { datenEinbetten } from './pdfdaten';
import type { Bestand, Vermerk } from './typen';

const B = 841.89;
const H = 595.28;
const RAND = 32;
const ZEILE = 14;
const SCHRIFT = 8;
const BREITE = B - 2 * RAND;

const BLAU = rgb(0, 0.2, 0.6);
const LINIE = rgb(0.75, 0.75, 0.75);
const KOPF_BG = rgb(0.9, 0.92, 0.96);
type Farbe = { bg: RGB; text: RGB };
const ROT: Farbe = { bg: rgb(0.996, 0.886, 0.886), text: rgb(0.6, 0.106, 0.106) };
const GELB: Farbe = { bg: rgb(0.996, 0.953, 0.78), text: rgb(0.573, 0.251, 0.055) };
const GRAU: Farbe = { bg: rgb(0.898, 0.906, 0.922), text: rgb(0.216, 0.255, 0.318) };

interface Spalte {
  titel: string;
  breite: number;
  rechts?: boolean;
}
/** Zellwert: Text oder farbig hinterlegter Text */
type Wert = string | { text: string; farbe: Farbe };

class Bericht {
  seite!: PDFPage;
  y = 0;
  readonly seiten: PDFPage[] = [];

  constructor(
    readonly doc: PDFDocument,
    readonly n: PDFFont,
    readonly f: PDFFont,
    readonly titel: string,
    readonly stand: string
  ) {}

  /** Nur Zeichen, die die Standardschrift darstellen kann */
  sauber(t: string): string {
    const satz = this.n.getCharacterSet();
    return [...t.replace(/\s+/g, ' ')].map((z) => (satz.includes(z.codePointAt(0) ?? 0) ? z : z === '⚠' ? '!' : z === '→' ? '>' : '?')).join('');
  }

  kuerzen(t: string, breite: number, font: PDFFont, groesse = SCHRIFT): string {
    let s = this.sauber(t);
    if (font.widthOfTextAtSize(s, groesse) <= breite) return s;
    while (s.length > 1 && font.widthOfTextAtSize(s + '…', groesse) > breite) s = s.slice(0, -1);
    return s + '…';
  }

  text(t: string, x: number, y: number, o: { font?: PDFFont; groesse?: number; farbe?: RGB } = {}): void {
    this.seite.drawText(this.sauber(t), { x, y, size: o.groesse ?? SCHRIFT, font: o.font ?? this.n, color: o.farbe ?? rgb(0, 0, 0) });
  }

  neueSeite(): void {
    this.seite = this.doc.addPage([B, H]);
    this.seiten.push(this.seite);
    this.seite.drawRectangle({ x: 0, y: H - 34, width: B, height: 34, color: BLAU });
    this.text('Übersicht DME – Verteilung und RIC-Programmierung', RAND, H - 22, { font: this.f, groesse: 13, farbe: rgb(1, 1, 1) });
    const rechts = this.sauber(`${this.titel ? this.titel + ' · ' : ''}Stand: ${this.stand}`);
    this.text(rechts, B - RAND - this.n.widthOfTextAtSize(rechts, 10), H - 21, { groesse: 10, farbe: rgb(1, 1, 1) });
    this.y = H - 34 - 22;
  }

  platz(hoehe: number): boolean {
    return this.y - hoehe >= RAND + 16;
  }

  ueberschrift(t: string, groesse = 11, x = RAND): void {
    if (!this.platz(groesse + 2 * ZEILE)) this.neueSeite();
    this.text(t, x, this.y, { font: this.f, groesse, farbe: BLAU });
    this.y -= groesse + 6;
  }

  absatz(t: string, farbe = rgb(0.3, 0.3, 0.3)): void {
    if (!this.platz(ZEILE)) this.neueSeite();
    this.text(this.kuerzen(t, BREITE, this.n), RAND, this.y, { groesse: SCHRIFT, farbe });
    this.y -= ZEILE;
  }

  /** Spaltentitel auf höchstens zwei Zeilen umbrechen */
  private titelZeilen(t: string, breite: number): string[] {
    const woerter = this.sauber(t).split(' ');
    const zeilen: string[] = [];
    let z = '';
    for (const w of woerter) {
      const probe = z ? z + ' ' + w : w;
      if (!z || this.f.widthOfTextAtSize(probe, 7.5) <= breite) z = probe;
      else {
        zeilen.push(z);
        z = w;
      }
    }
    zeilen.push(z);
    if (zeilen.length > 2) return [zeilen[0] ?? '', this.kuerzen(zeilen.slice(1).join(' '), breite, this.f, 7.5)];
    return zeilen.map((x) => this.kuerzen(x, breite, this.f, 7.5));
  }

  private kopf(spalten: Spalte[], x0: number): void {
    const breite = spalten.reduce((s, c) => s + c.breite, 0);
    const titel = spalten.map((c) => this.titelZeilen(c.titel, c.breite - 6));
    const zeilen = Math.max(...titel.map((t) => t.length));
    const hoehe = zeilen * 9 + 7;
    this.seite.drawRectangle({ x: x0, y: this.y - hoehe + 4, width: breite, height: hoehe, color: KOPF_BG, borderColor: LINIE, borderWidth: 0.5 });
    let x = x0;
    spalten.forEach((c, i) => {
      (titel[i] ?? []).forEach((t, n) => {
        const xt = c.rechts ? x + c.breite - 3 - this.f.widthOfTextAtSize(t, 7.5) : x + 3;
        this.text(t, xt, this.y - 6 - n * 9, { font: this.f, groesse: 7.5 });
      });
      x += c.breite;
    });
    this.y -= hoehe;
  }

  /** Tabelle mit Seitenumbruch; der Kopf wird auf jeder Seite wiederholt. `trenner(i)`: dicke Linie über Zeile i. */
  tabelle(spalten: Spalte[], zeilen: Wert[][], o: { x0?: number; fett?: (i: number) => boolean; trenner?: (i: number) => boolean; zwischen?: (i: number) => string | null } = {}): void {
    const x0 = o.x0 ?? RAND;
    if (!this.platz(2 * ZEILE + 4)) this.neueSeite();
    this.kopf(spalten, x0);
    const breite = spalten.reduce((s, c) => s + c.breite, 0);
    zeilen.forEach((z, i) => {
      if (!this.platz(ZEILE)) {
        this.neueSeite();
        this.kopf(spalten, x0);
      }
      let x = x0;
      const yo = this.y + 4;
      const zw = o.zwischen?.(i);
      if (zw !== undefined && zw !== null) {
        this.seite.drawRectangle({ x: x0, y: yo - ZEILE, width: breite, height: ZEILE, color: KOPF_BG, borderColor: LINIE, borderWidth: 0.5 });
        this.text(this.kuerzen(zw, breite - 6, this.f), x0 + 3, yo - ZEILE + 4, { font: this.f, farbe: BLAU });
        this.y -= ZEILE;
        return;
      }
      spalten.forEach((c, s) => {
        const w = z[s] ?? '';
        this.seite.drawRectangle({ x, y: yo - ZEILE, width: c.breite, height: ZEILE, borderColor: LINIE, borderWidth: 0.5 });
        const font = o.fett?.(i) ? this.f : this.n;
        if (typeof w === 'object') {
          if (w.text) {
            this.seite.drawRectangle({ x: x + 0.5, y: yo - ZEILE + 0.5, width: c.breite - 1, height: ZEILE - 1, color: w.farbe.bg });
            const t = this.kuerzen(w.text, c.breite - 6, this.f);
            this.text(t, c.rechts ? x + c.breite - 3 - this.f.widthOfTextAtSize(t, SCHRIFT) : x + 3, yo - ZEILE + 4, { font: this.f, farbe: w.farbe.text });
          }
        } else if (w) {
          const t = this.kuerzen(w, c.breite - 6, font);
          this.text(t, c.rechts ? x + c.breite - 3 - font.widthOfTextAtSize(t, SCHRIFT) : x + 3, yo - ZEILE + 4, { font });
        }
        x += c.breite;
      });
      if (o.trenner?.(i)) this.seite.drawLine({ start: { x: x0, y: yo }, end: { x: x0 + breite, y: yo }, thickness: 1.2, color: rgb(0.35, 0.35, 0.35) });
      this.y -= ZEILE;
    });
    this.y -= 10;
  }

  fusszeilen(): void {
    const n = this.seiten.length;
    this.seiten.forEach((s, i) => {
      this.seite = s;
      const links = `Erstellt mit der App „DME“ · ${APP_ADRESSE}`;
      this.text(links, RAND, 16, { groesse: 7, farbe: rgb(0.4, 0.4, 0.4) });
      const rechts = `Seite ${i + 1} von ${n}`;
      this.text(rechts, B - RAND - this.n.widthOfTextAtSize(rechts, 7), 16, { groesse: 7, farbe: rgb(0.4, 0.4, 0.4) });
    });
  }
}

const zahlText = (n: number): string => String(n);
const farbig = (n: number, f: Farbe): Wert => (n ? { text: String(n), farbe: f } : '0');

/** Text eines Verlaufseintrags, z. B. „Umgesetzt: Zugtrupp / He / A → nicht vergeben (bei B)“ */
export function vermerkText(v: Vermerk, rics: (r: string[]) => string[] = (r) => r): string {
  if (v.art === 'programmierung') return `RIC programmiert: ${rics(v.rics).join(', ') || '(keine)'}`;
  return `Umgesetzt: ${zuordnungText(v.vorher)} → ${zuordnungText(v.nachher)}`;
}

export async function pdfErzeugen(b: Bestand, jetzt = new Date()): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const n = await doc.embedFont(StandardFonts.Helvetica);
  const f = await doc.embedFont(StandardFonts.HelveticaBold);
  const h = heute(jetzt);
  const r = new Bericht(doc, n, f, b.name, datumDe(h));
  const alle = aktive(b);
  const gesamt = zaehlen(alle);
  const geordnet = (x: string[]): string[] => ricsGeordnet(b, x);

  // ---------- Übersicht ----------
  r.neueSeite();
  r.ueberschrift('Gesamt');
  r.tabelle(
    [
      { titel: 'Positionen', breite: 80, rechts: true },
      { titel: 'DME gesamt', breite: 80, rechts: true },
      { titel: 'DME vergeben (Anzahl Melder im TZ)', breite: 120, rechts: true },
      { titel: 'DME nicht vergeben', breite: 90, rechts: true },
      { titel: 'Positionen ohne DME', breite: 90, rechts: true },
      { titel: 'Zuordnung Helfer THWin nicht OK', breite: 120, rechts: true },
      { titel: 'DME ohne RIC', breite: 90, rechts: true },
    ],
    [[zahlText(gesamt.positionen), zahlText(gesamt.dme), zahlText(gesamt.vergeben), zahlText(gesamt.nichtVergeben), farbig(gesamt.ohneDme, GRAU), farbig(gesamt.thwinOffen, GELB), farbig(gesamt.ohneRic, GELB)]],
    { fett: () => true }
  );
  const typen = Object.keys(gesamt.typen).sort();
  if (typen.length) r.absatz(`DME je Typ: ${typen.map((t) => `${gesamt.typen[t]}× ${t}`).join(', ')}. Als DME zählt eine Zeile mit Typ oder Seriennummer.`);
  r.y -= 4;

  const halb = (BREITE - 20) / 2;
  const gruppenTabelle = (titel: string, gruppen: Gruppe[], x0: number, mitPositionen: boolean): void => {
    const sp = 56;
    const spalten: Spalte[] = [
      { titel, breite: halb - (mitPositionen ? 5 : 3) * sp },
      ...(mitPositionen ? [{ titel: 'Positionen', breite: sp, rechts: true }] : []),
      { titel: 'DME', breite: sp, rechts: true },
      ...(mitPositionen ? [{ titel: 'ohne DME', breite: sp, rechts: true }] : []),
      { titel: 'THWin Helfer nicht OK', breite: sp, rechts: true },
      { titel: 'ohne RIC', breite: sp, rechts: true },
    ];
    r.tabelle(
      spalten,
      gruppen.map((g) => [
        g.name || '(ohne)',
        ...(mitPositionen ? [zahlText(g.z.positionen)] : []),
        zahlText(g.z.dme),
        ...(mitPositionen ? [farbig(g.z.ohneDme, GRAU)] : []),
        farbig(g.z.thwinOffen, GELB),
        farbig(g.z.ohneRic, GELB),
      ]),
      { x0 }
    );
  };
  const yStart = r.y;
  r.ueberschrift('Nach Gruppe');
  gruppenTabelle('Gruppe', gruppieren(b), RAND, true);
  const yLinks = r.y;
  const xRechts = RAND + halb + 20;
  r.y = yStart;
  r.ueberschrift('Nach Zuordnung Einheit THWin (alle DME)', 11, xRechts);
  gruppenTabelle('Einheit THWin', nachThwinEinheit(b), xRechts, false);
  r.y = Math.min(r.y, yLinks);

  r.ueberschrift('RIC-Liste');
  const proRic = nachRic(b);
  if (proRic.length) {
    r.tabelle(
      [
        { titel: 'RIC', breite: 70 },
        { titel: 'Bezeichnung', breite: 260 },
        { titel: 'Anzahl DME', breite: 70, rechts: true },
      ],
      proRic.map((x) => [x.ric, x.bekannt ? x.bezeichnung : '(nicht in der RIC-Liste)', zahlText(x.liste.length)])
    );
  } else r.absatz('Keine RICs eingetragen.');

  // ---------- Übersicht DME (wie Blatt „Aktuell“) ----------
  const spaltenDme = (nameTitel: string): Spalte[] => [
    { titel: 'Funk.', breite: 40 },
    { titel: nameTitel, breite: 104 },
    { titel: 'Hersteller & Modell', breite: 104 },
    { titel: 'Typ', breite: 54 },
    { titel: 'Seriennummer', breite: 74 },
    { titel: 'Ladestation - Seriennummer', breite: 74 },
    { titel: 'Zuordnung Helfer THWin', breite: 60 },
    { titel: 'Zuordnung Einheit THWin', breite: 60 },
    { titel: 'RIC', breite: 80 },
    { titel: 'Bemerkung', breite: BREITE - 650 },
  ];
  const zeileWerte = (z: (typeof alle)[number]): Wert[] => [
    z.vergeben ? z.funktion : '',
    z.vergeben ? z.name : z.bei,
    z.hersteller,
    z.typ,
    z.sn,
    z.ladestation,
    z.thwinHelfer === 'Nein' ? { text: 'Nein', farbe: ROT } : z.thwinHelfer,
    z.thwinEinheit,
    geordnet(z.rics).join(', '),
    z.bemerkung,
  ];
  r.neueSeite();
  r.ueberschrift('Übersicht DME', 13);
  const zeilen: Wert[][] = [];
  const zwischen = new Map<number, string>();
  for (const g of gruppieren(b)) {
    zwischen.set(zeilen.length, g.name || '(ohne Gruppe)');
    zeilen.push([]);
    for (const z of g.liste) zeilen.push(zeileWerte(z));
  }
  r.tabelle(spaltenDme('Name, Vorname'), zeilen, { zwischen: (i) => zwischen.get(i) ?? null });
  r.absatz(`Anzahl Melder im TZ = ${gesamt.vergeben}`, rgb(0, 0, 0));
  r.y -= 6;
  const nv = sortiert(b).filter((z) => !z.vergeben);
  r.ueberschrift('Im THWin verzeichnete, im Zug nicht vergebene DME');
  if (nv.length) r.tabelle(spaltenDme('bei'), nv.map(zeileWerte));
  else r.absatz('Keine.');

  // ---------- RIC-Programmierung je DME ----------
  const dme = sortiert(b).filter((z) => hatDme(z) || !z.vergeben);
  const rics = geordnet([...new Set([...b.einstellungen.rics.map((x) => x.ric), ...alle.flatMap((z) => z.rics)])]);
  if (dme.length && rics.length) {
    const fest = 40 + 96 + 70 + 54 + 70;
    const proSeite = Math.max(1, Math.floor((BREITE - fest) / 32));
    for (let i = 0; i < rics.length; i += proSeite) {
      const teil = rics.slice(i, i + proSeite);
      r.neueSeite();
      r.ueberschrift(`RIC-Programmierung je DME${rics.length > proSeite ? ` (RIC ${i + 1}–${i + teil.length} von ${rics.length})` : ''}`, 13);
      const breiteRic = Math.min(60, (BREITE - fest) / teil.length);
      r.tabelle(
        [
          { titel: 'Funk.', breite: 40 },
          { titel: 'Name, Vorname / bei', breite: 96 },
          { titel: 'Seriennummer', breite: 70 },
          ...teil.map((x): Spalte => ({ titel: x, breite: breiteRic })),
          { titel: 'Programmiert am', breite: 54 },
          { titel: 'Programmiert von', breite: 70 },
        ],
        dme.map((z) => [
          z.vergeben ? z.funktion : 'n. v.',
          z.vergeben ? z.name : z.bei,
          z.sn,
          ...teil.map((x): Wert => (z.rics.includes(x) ? 'x' : '')),
          datumDe(z.ricDatum),
          z.ricVon,
        ])
      );
      const legende = teil.map((x) => `${x} = ${b.einstellungen.rics.find((k) => k.ric === x)?.bezeichnung || '(nicht in der RIC-Liste)'}`);
      for (const l of legende) r.absatz(l);
    }
  }

  // ---------- Verlauf ----------
  const verlauf = alle
    .flatMap((z) => z.verlauf.map((v) => ({ z, v })))
    .sort((a, c) => (c.v.datum + c.v.erfasst).localeCompare(a.v.datum + a.v.erfasst));
  if (verlauf.length) {
    r.neueSeite();
    r.ueberschrift('Verlauf (Umsetzungen und RIC-Programmierungen, neueste zuerst)', 13);
    r.tabelle(
      [
        { titel: 'Datum', breite: 58 },
        { titel: 'Seriennummer', breite: 80 },
        { titel: 'Vorgang', breite: 400 },
        { titel: 'Durchgeführt von', breite: 100 },
        { titel: 'Bemerkung', breite: BREITE - 638 },
      ],
      verlauf.map(({ z, v }) => [datumDe(v.datum), z.sn, vermerkText(v, geordnet), v.von, v.bemerkung])
    );
  }

  r.fusszeilen();
  doc.setTitle(`Übersicht DME${b.name ? ' – ' + b.name : ''} – Stand ${datumDe(h)}`);
  doc.setCreator('TZ-App DME');
  doc.setProducer('TZ-App DME');
  doc.setCreationDate(jetzt);
  doc.setModificationDate(jetzt);
  await datenEinbetten(doc, dateiInhalt([b], jetzt), jetzt, PDF_DATEN_DME);
  return doc.save();
}

/** Dateiname mit Stand, z. B. „DME TZ Lehrte Stand 2026-12-14.pdf“ */
export function dateiName(b: Bestand, endung: string, jetzt = new Date()): string {
  return `${dateiStamm(b)} Stand ${heute(jetzt)}${endung}`;
}
