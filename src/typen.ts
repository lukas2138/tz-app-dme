// Datenmodell der DME-Überwachung – entspricht dem Tabellenblatt „Aktuell“ der Excel-Vorlage
// „Melder-TZ-Lehrte - 03.2023.xlsx“:
//   Gruppen (Zugtrupp, Bergungsgruppe, Fachgruppen …) als Zwischenüberschriften, darunter je Zeile
//   Funk. (Funktion), Name, Vorname, Hersteller & Modell, Typ, Seriennummer, Ladestation - Seriennummer,
//   Zuordnung Helfer THWin, Zuordnung Einheit THWin und eine Bemerkung (Spalte I ohne Überschrift).
//   Darunter „Im THWin verzeichnete, im Zug nicht vergebene DME“ (Seriennummer, Modell, Einheit THWin, bei wem, Bemerkung).
// Ergänzt (vom Nutzer so entschieden): je DME die programmierten RICs (Radio Identification Codes) mit Datum und
// „programmiert von“, eine RIC-Liste (RIC und Bezeichnung) und ein Verlauf je Zeile (Umsetzungen und Programmierungen).
// Datumsangaben als Text JJJJ-MM-TT, leer = nicht eingetragen.

/** Zuordnung einer Zeile: vergeben (Gruppe, Funktion, Name) oder nicht vergeben (bei wem) */
import { gruppeName } from './vorgaben';

export interface Zuordnung {
  vergeben: boolean;
  gruppe: string;
  funktion: string;
  name: string;
  /** nur bei „nicht vergeben“: bei wem der DME liegt */
  bei: string;
}

export type VermerkArt = 'zuordnung' | 'programmierung';

/** Eintrag im Verlauf einer Zeile */
export interface Vermerk {
  art: VermerkArt;
  /** Datum der Umsetzung bzw. Programmierung */
  datum: string;
  /** Umsetzung: vorher und nachher */
  vorher: Zuordnung;
  nachher: Zuordnung;
  /** Programmierung: die programmierten RICs */
  rics: string[];
  /** durchgeführt von */
  von: string;
  bemerkung: string;
  /** Zeitpunkt der Erfassung */
  erfasst: string;
}

/** Eine Zeile der Vorlage: Position (Funktion, Name) mit oder ohne DME, oder ein nicht vergebener DME */
export interface Zeile extends Zuordnung {
  id: string;
  /** Reihenfolge innerhalb von Gruppe und Funktion (Zeilenfolge der Vorlage) */
  pos: number;
  /** Spalte „Hersteller & Modell“, z. B. Swissphone - BOSS 935 */
  hersteller: string;
  /** Spalte „Typ“, z. B. DE10A */
  typ: string;
  /** Spalte „Seriennummer“ */
  sn: string;
  /** Spalte „Ladestation - Seriennummer“ */
  ladestation: string;
  /** Spalte „Zuordnung Helfer THWin“: 'OK', 'Nein' oder '' (keine Angabe) */
  thwinHelfer: string;
  /** Spalte „Zuordnung Einheit THWin“, z. B. B, N, SB, ZTr */
  thwinEinheit: string;
  bemerkung: string;
  /** Programmierte RICs (RIC-Nummern) */
  rics: string[];
  ricDatum: string;
  ricVon: string;
  verlauf: Vermerk[];
  geaendert: string;
  /** Gelöscht (bleibt als Vermerk, damit das Löschen beim Zusammenführen nicht verloren geht) */
  geloescht?: string;
}

/** Ein Eintrag der RIC-Liste */
export interface Ric {
  ric: string;
  bezeichnung: string;
}

export interface Einstellungen {
  /** Gruppen (Zwischenüberschriften der Vorlage) in Reihenfolge */
  gruppen: string[];
  /** Auswahlliste „Funk.“ in Reihenfolge */
  funktionen: string[];
  /** Auswahlliste „Zuordnung Einheit THWin“ */
  thwinEinheiten: string[];
  /** RIC-Liste */
  rics: Ric[];
  /** Zeitpunkt der letzten Änderung (für das Zusammenführen) */
  geaendert: string;
}

export interface Bestand {
  id: string;
  name: string;
  einstellungen: Einstellungen;
  zeilen: Zeile[];
  erstellt: string;
  geaendert: string;
}

// ---------- Normalisieren (Einlesen fremder bzw. älterer Daten) ----------

export const text = (x: unknown): string => (typeof x === 'string' ? x : typeof x === 'number' && Number.isFinite(x) ? String(x) : '');
const zahl = (x: unknown): number => {
  const n = typeof x === 'number' ? x : typeof x === 'string' && x.trim() ? Number(x.replace(',', '.')) : 0;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const datum = (x: unknown): string => {
  const t = text(x);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : '';
};
const liste = (x: unknown): string[] => [...new Set((Array.isArray(x) ? x : []).map((e) => text(e).trim()).filter(Boolean))];
const helfer = (x: unknown): string => (x === 'OK' || x === 'Nein' ? x : '');

export function zuordnungNormalisieren(o: unknown): Zuordnung {
  const r = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  return { vergeben: r.vergeben !== false, gruppe: text(r.gruppe), funktion: text(r.funktion), name: text(r.name), bei: text(r.bei) };
}

function vermerkNormalisieren(o: unknown): Vermerk | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  if ((r.art !== 'zuordnung' && r.art !== 'programmierung') || !datum(r.datum)) return null;
  return {
    art: r.art,
    datum: datum(r.datum),
    vorher: zuordnungNormalisieren(r.vorher),
    nachher: zuordnungNormalisieren(r.nachher),
    rics: liste(r.rics),
    von: text(r.von),
    bemerkung: text(r.bemerkung),
    erfasst: text(r.erfasst),
  };
}

export function zeileNormalisieren(o: unknown): Zeile | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  const id = text(r.id);
  if (!id) return null;
  const z: Zeile = {
    id,
    pos: zahl(r.pos),
    ...zuordnungNormalisieren(r),
    hersteller: text(r.hersteller),
    typ: text(r.typ),
    sn: text(r.sn),
    ladestation: text(r.ladestation),
    thwinHelfer: helfer(r.thwinHelfer),
    thwinEinheit: text(r.thwinEinheit),
    bemerkung: text(r.bemerkung),
    rics: liste(r.rics),
    ricDatum: datum(r.ricDatum),
    ricVon: text(r.ricVon),
    verlauf: (Array.isArray(r.verlauf) ? r.verlauf : []).map(vermerkNormalisieren).filter((v): v is Vermerk => !!v),
    geaendert: text(r.geaendert) || new Date(0).toISOString(),
  };
  if (text(r.geloescht)) z.geloescht = text(r.geloescht);
  z.gruppe = gruppeName(z.gruppe);
  return z;
}

function ricsNormalisieren(x: unknown): Ric[] {
  const aus: Ric[] = [];
  for (const e of Array.isArray(x) ? x : []) {
    if (!e || typeof e !== 'object') continue;
    const r = e as Record<string, unknown>;
    const ric = text(r.ric).trim();
    if (ric && !aus.some((a) => a.ric === ric)) aus.push({ ric, bezeichnung: text(r.bezeichnung).trim() });
  }
  return aus;
}

export function einstellungenNormalisieren(o: unknown, vorgabe: () => Einstellungen): Einstellungen {
  const v = vorgabe();
  if (!o || typeof o !== 'object') return v;
  const r = o as Record<string, unknown>;
  return {
    gruppen: Array.isArray(r.gruppen) ? [...new Set(liste(r.gruppen).map(gruppeName))] : v.gruppen,
    funktionen: Array.isArray(r.funktionen) ? liste(r.funktionen) : v.funktionen,
    thwinEinheiten: Array.isArray(r.thwinEinheiten) ? liste(r.thwinEinheiten) : v.thwinEinheiten,
    rics: Array.isArray(r.rics) ? ricsNormalisieren(r.rics) : v.rics,
    geaendert: text(r.geaendert) || new Date(0).toISOString(),
  };
}

export function bestandNormalisieren(o: unknown, vorgabe: () => Einstellungen): Bestand | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  const id = text(r.id);
  if (!id) return null;
  return {
    id,
    name: text(r.name),
    einstellungen: einstellungenNormalisieren(r.einstellungen, vorgabe),
    zeilen: (Array.isArray(r.zeilen) ? r.zeilen : []).map(zeileNormalisieren).filter((z): z is Zeile => !!z),
    erstellt: text(r.erstellt) || new Date().toISOString(),
    geaendert: text(r.geaendert) || new Date(0).toISOString(),
  };
}
