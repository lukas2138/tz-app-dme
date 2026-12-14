// Fachlogik rund um einen Bestand: anlegen, Zeile anlegen, umsetzen (Zuordnung ändern, auch auf eine freie Position),
// RIC-Programmierung eintragen, Bestände zusammenführen.

import { hatDme } from './auswertung';
import type { Bestand, Vermerk, Zeile, Zuordnung } from './typen';
import { einstellungenVorgabe } from './vorgaben';

export function neueId(): string {
  return crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 16) : Math.random().toString(36).slice(2, 18);
}

export function neuerBestand(name = ''): Bestand {
  const jetzt = new Date().toISOString();
  return { id: neueId(), name, einstellungen: einstellungenVorgabe(), zeilen: [], erstellt: jetzt, geaendert: jetzt };
}

export function neueZeile(vorlage: Partial<Zeile> = {}): Zeile {
  return {
    pos: 0,
    vergeben: true,
    gruppe: '',
    funktion: '',
    name: '',
    bei: '',
    hersteller: '',
    typ: '',
    sn: '',
    ladestation: '',
    thwinHelfer: '',
    thwinEinheit: '',
    bemerkung: '',
    rics: [],
    ricDatum: '',
    ricVon: '',
    verlauf: [],
    ...vorlage,
    id: neueId(),
    geaendert: new Date().toISOString(),
  };
}

/** Nächste Zeilenfolge (ans Ende) */
export const naechstePos = (b: Bestand): number => Math.max(0, ...b.zeilen.filter((z) => !z.geloescht).map((z) => z.pos)) + 1;

export const zuordnungVon = (z: Zuordnung): Zuordnung => ({ vergeben: z.vergeben, gruppe: z.gruppe, funktion: z.funktion, name: z.name, bei: z.bei });

const LEER: Zuordnung = { vergeben: true, gruppe: '', funktion: '', name: '', bei: '' };

const neuerVermerk = (art: Vermerk['art'], datum: string, von: string, bemerkung: string, jetzt: Date): Vermerk => ({
  art,
  datum,
  vorher: { ...LEER },
  nachher: { ...LEER },
  rics: [],
  von: von.trim(),
  bemerkung: bemerkung.trim(),
  erfasst: jetzt.toISOString(),
});

/** Datum der jüngsten Umsetzung im Verlauf ('' = keine) */
const letzteUmsetzung = (z: Zeile): string =>
  z.verlauf
    .filter((v) => v.art === 'zuordnung')
    .map((v) => v.datum)
    .sort()
    .pop() ?? '';

/** Zuordnung bereinigt: vergeben ohne „bei“, nicht vergeben ohne Gruppe/Funktion/Name */
export function zuordnungBereinigt(z: Zuordnung): Zuordnung {
  return z.vergeben
    ? { vergeben: true, gruppe: z.gruppe.trim(), funktion: z.funktion.trim(), name: z.name.trim(), bei: '' }
    : { vergeben: false, gruppe: '', funktion: '', name: '', bei: z.bei.trim() };
}

export const gleicheZuordnung = (a: Zuordnung, c: Zuordnung): boolean => JSON.stringify(zuordnungBereinigt(a)) === JSON.stringify(zuordnungBereinigt(c));

/**
 * Setzt eine Zeile um: neue Zuordnung (Gruppe, Funktion, Name oder nicht vergeben/bei wem). Vermerk im Verlauf mit
 * vorher/nachher. Ist das Datum älter als die letzte vermerkte Umsetzung, wird nur der Verlauf ergänzt.
 * Liefert true, wenn die Zuordnung fortgeschrieben wurde.
 */
export function umsetzen(z: Zeile, ziel: Zuordnung, datum: string, von: string, bemerkung: string, jetzt = new Date()): boolean {
  const v = neuerVermerk('zuordnung', datum, von, bemerkung, jetzt);
  v.vorher = zuordnungVon(z);
  v.nachher = zuordnungBereinigt(ziel);
  const aktuell = datum >= letzteUmsetzung(z);
  z.verlauf.push(v);
  if (aktuell) Object.assign(z, v.nachher);
  z.geaendert = jetzt.toISOString();
  return aktuell;
}

/** Positionen ohne DME (Zeilen mit Funktion/Name, aber ohne Typ und Seriennummer) */
export const freiePositionen = (b: Bestand): Zeile[] => b.zeilen.filter((z) => !z.geloescht && z.vergeben && !hatDme(z));

/**
 * Umsetzen eines DME auf eine freie Position (Zeile ohne DME): der DME übernimmt Gruppe, Funktion, Name und Zeilenfolge
 * der freien Zeile, die freie Zeile entfällt. Mit `behalten` bleibt die bisherige Position als Zeile ohne DME stehen.
 * Liefert die neu angelegte Zeile ohne DME (oder null).
 */
export function aufPosition(b: Bestand, z: Zeile, frei: Zeile, behalten: boolean, datum: string, von: string, bemerkung: string, jetzt = new Date()): Zeile | null {
  const alt = zuordnungVon(z);
  const altPos = z.pos;
  const aktuell = umsetzen(z, zuordnungVon(frei), datum, von, bemerkung, jetzt);
  if (!aktuell) return null;
  z.pos = frei.pos;
  frei.geloescht = jetzt.toISOString();
  frei.geaendert = jetzt.toISOString();
  return behalten ? bisherigeBehalten(b, alt, altPos, jetzt) : null;
}

/** Legt für eine bisherige Position (vergeben) eine Zeile ohne DME an */
export function bisherigeBehalten(b: Bestand, alt: Zuordnung, pos: number, jetzt = new Date()): Zeile | null {
  if (!alt.vergeben || (!alt.gruppe && !alt.funktion && !alt.name)) return null;
  const neu = neueZeile({ ...zuordnungBereinigt(alt), pos });
  neu.geaendert = jetzt.toISOString();
  b.zeilen.push(neu);
  return neu;
}

/**
 * Trägt eine RIC-Programmierung ein: Vermerk im Verlauf und – wenn das Datum nicht älter ist als die eingetragene
 * Programmierung – aktuelle RICs, Datum und „von“. Liefert true, wenn die aktuelle Programmierung fortgeschrieben wurde.
 */
export function programmieren(z: Zeile, rics: string[], datum: string, von: string, bemerkung: string, jetzt = new Date()): boolean {
  const v = neuerVermerk('programmierung', datum, von, bemerkung, jetzt);
  v.rics = [...new Set(rics)];
  z.verlauf.push(v);
  const aktuell = !z.ricDatum || datum >= z.ricDatum;
  if (aktuell) {
    z.rics = [...v.rics];
    z.ricDatum = datum;
    z.ricVon = von.trim();
  }
  z.geaendert = jetzt.toISOString();
  return aktuell;
}

const vermerkSchluessel = (v: Vermerk): string => `${v.art}|${v.datum}|${v.erfasst}`;

export interface Zusammengefuehrt {
  bestand: Bestand;
  neu: number;
  aktualisiert: number;
}

/**
 * Führt zwei Fassungen desselben Bestands zusammen (gleiche ID): je Zeile gilt die zuletzt geänderte Fassung,
 * Verlaufseinträge beider Fassungen bleiben erhalten, Löschungen bleiben bestehen, wenn sie jünger sind. Für die
 * Einstellungen (mit RIC-Liste) gilt die zuletzt geänderte Fassung. Was nur in einer Fassung steht, geht nicht verloren.
 */
export function zusammenfuehren(lokal: Bestand, fremd: Bestand): Zusammengefuehrt {
  const ergebnis: Bestand = structuredClone(lokal);
  const index = new Map(ergebnis.zeilen.map((z, i) => [z.id, i]));
  let neu = 0;
  let aktualisiert = 0;
  for (const f of fremd.zeilen) {
    const i = index.get(f.id);
    if (i === undefined) {
      ergebnis.zeilen.push(structuredClone(f));
      if (!f.geloescht) neu++;
      continue;
    }
    const l = ergebnis.zeilen[i] as Zeile;
    const vorher = JSON.stringify(l);
    const verlauf = new Map([...l.verlauf, ...f.verlauf].map((v) => [vermerkSchluessel(v), v]));
    const juenger = f.geaendert > l.geaendert ? structuredClone(f) : l;
    juenger.verlauf = [...verlauf.values()].sort((a, b) => (a.datum + a.erfasst).localeCompare(b.datum + b.erfasst));
    ergebnis.zeilen[i] = juenger;
    if (JSON.stringify(juenger) !== vorher) aktualisiert++;
  }
  if (fremd.einstellungen.geaendert > lokal.einstellungen.geaendert) ergebnis.einstellungen = structuredClone(fremd.einstellungen);
  if (fremd.geaendert > lokal.geaendert) {
    ergebnis.name = fremd.name || ergebnis.name;
    ergebnis.geaendert = fremd.geaendert;
  }
  return { bestand: ergebnis, neu, aktualisiert };
}

/** Inhaltlich gleich? (für „nichts Neues“) */
export function gleich(a: Bestand, b: Bestand): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
