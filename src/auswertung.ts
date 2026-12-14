// Auswertung eines Bestands: Status je Zeile (Vergeben / Ohne DME / Nicht vergeben), Zählung wie „Anzahl Melder im TZ“
// der Vorlage, Gruppierung nach Gruppe und nach Zuordnung Einheit THWin, RIC-Programmierung.
// Als DME zählt eine Zeile mit Typ oder Seriennummer (die Vorlage zählt die Spalte „Typ“).

import type { Bestand, Zeile } from './typen';

export type Status = 'Vergeben' | 'Ohne DME' | 'Nicht vergeben';
export const STATUS: Status[] = ['Vergeben', 'Ohne DME', 'Nicht vergeben'];

/** Programmiert = mindestens ein RIC eingetragen; Keine Angabe = DME ohne eingetragene RICs */
export type RicStatus = 'Programmiert' | 'Keine Angabe';
export const RIC_STATUS: RicStatus[] = ['Programmiert', 'Keine Angabe'];

/** Heutiges Datum (Ortszeit) als JJJJ-MM-TT */
export function heute(jetzt = new Date()): string {
  const z = (n: number): string => String(n).padStart(2, '0');
  return `${jetzt.getFullYear()}-${z(jetzt.getMonth() + 1)}-${z(jetzt.getDate())}`;
}

/** JJJJ-MM-TT → TT.MM.JJJJ */
export function datumDe(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}

export const hatDme = (z: Zeile): boolean => !!(z.typ.trim() || z.sn.trim());

export function status(z: Zeile): Status {
  if (!z.vergeben) return 'Nicht vergeben';
  return hatDme(z) ? 'Vergeben' : 'Ohne DME';
}

export const ricStatus = (z: Zeile): RicStatus | '' => (hatDme(z) ? (z.rics.length ? 'Programmiert' : 'Keine Angabe') : '');

export const aktive = (b: Bestand): Zeile[] => b.zeilen.filter((z) => !z.geloescht);

const index = (liste: string[], w: string): number => {
  const i = liste.indexOf(w);
  return i < 0 ? liste.length + (w ? 0 : 1) : i;
};

/** Reihenfolge wie in der Vorlage: vergebene Zeilen nach Gruppe und Funktion (Reihenfolge der Einstellungen), dann Zeilenfolge; nicht vergebene am Ende */
export function sortierer(b: Bestand): (a: Zeile, c: Zeile) => number {
  const { gruppen, funktionen } = b.einstellungen;
  return (a, c) =>
    Number(!a.vergeben) - Number(!c.vergeben) ||
    (a.vergeben ? index(gruppen, a.gruppe) - index(gruppen, c.gruppe) || a.gruppe.localeCompare(c.gruppe, 'de') : 0) ||
    (a.vergeben ? index(funktionen, a.funktion) - index(funktionen, c.funktion) || a.funktion.localeCompare(c.funktion, 'de') : 0) ||
    a.pos - c.pos ||
    a.name.localeCompare(c.name, 'de') ||
    a.sn.localeCompare(c.sn, 'de');
}

export const sortiert = (b: Bestand, liste = aktive(b)): Zeile[] => [...liste].sort(sortierer(b));

export interface Zaehlung {
  /** Zeilen mit Position (vergeben, mit oder ohne DME) */
  positionen: number;
  /** alle DME (vergeben und nicht vergeben) */
  dme: number;
  /** vergebene DME – entspricht „Anzahl Melder im TZ“ der Vorlage */
  vergeben: number;
  nichtVergeben: number;
  /** Positionen ohne DME */
  ohneDme: number;
  /** vergebene DME, bei denen „Zuordnung Helfer THWin“ nicht „OK“ ist */
  thwinOffen: number;
  /** DME ohne eingetragene RICs */
  ohneRic: number;
  /** DME je Typ */
  typen: Record<string, number>;
}

export function zaehlen(liste: Zeile[]): Zaehlung {
  const z: Zaehlung = { positionen: 0, dme: 0, vergeben: 0, nichtVergeben: 0, ohneDme: 0, thwinOffen: 0, ohneRic: 0, typen: {} };
  for (const x of liste) {
    const s = status(x);
    if (x.vergeben) z.positionen++;
    if (s === 'Vergeben') z.vergeben++;
    if (s === 'Nicht vergeben') z.nichtVergeben++;
    if (s === 'Ohne DME') z.ohneDme++;
    if (!hatDme(x) && s !== 'Nicht vergeben') continue;
    z.dme++;
    if (s === 'Vergeben' && x.thwinHelfer !== 'OK') z.thwinOffen++;
    if (!x.rics.length) z.ohneRic++;
    const t = x.typ.trim() || '(ohne Typ)';
    z.typen[t] = (z.typen[t] ?? 0) + 1;
  }
  return z;
}

export interface Gruppe {
  name: string;
  /** false = Wert steht nicht in der Liste der Einstellungen */
  bekannt: boolean;
  liste: Zeile[];
  z: Zaehlung;
}

/** Vergebene Zeilen nach Gruppe in der Reihenfolge der Einstellungen; unbekannte Gruppen am Ende. */
export function gruppieren(b: Bestand): Gruppe[] {
  const alle = sortiert(b).filter((z) => z.vergeben);
  const reihenfolge = b.einstellungen.gruppen;
  const namen = [...reihenfolge, ...[...new Set(alle.map((z) => z.gruppe))].filter((n) => !reihenfolge.includes(n))];
  return namen
    .map((name) => {
      const liste = alle.filter((z) => z.gruppe === name);
      return { name, bekannt: reihenfolge.includes(name), liste, z: zaehlen(liste) };
    })
    .filter((g) => g.liste.length || g.bekannt);
}

/** Alle DME nach „Zuordnung Einheit THWin“ in der Reihenfolge der Einstellungen; ohne Angabe am Ende */
export function nachThwinEinheit(b: Bestand): Gruppe[] {
  const alle = sortiert(b).filter((z) => hatDme(z) || !z.vergeben);
  const reihenfolge = b.einstellungen.thwinEinheiten;
  const namen = [...reihenfolge, ...[...new Set(alle.map((z) => z.thwinEinheit))].filter((n) => !reihenfolge.includes(n)).sort((a, c) => (a ? 0 : 1) - (c ? 0 : 1) || a.localeCompare(c))];
  return namen
    .map((name) => {
      const liste = alle.filter((z) => z.thwinEinheit === name);
      return { name, bekannt: reihenfolge.includes(name), liste, z: zaehlen(liste) };
    })
    .filter((g) => g.liste.length || g.bekannt);
}

/** DME je RIC (Reihenfolge der RIC-Liste); RICs, die nicht in der Liste stehen, am Ende */
export function nachRic(b: Bestand): { ric: string; bezeichnung: string; bekannt: boolean; liste: Zeile[] }[] {
  const alle = sortiert(b);
  const bekannt = b.einstellungen.rics;
  const fremd = [...new Set(alle.flatMap((z) => z.rics))].filter((r) => !bekannt.some((k) => k.ric === r)).sort();
  return [...bekannt.map((r) => ({ ...r, bekannt: true })), ...fremd.map((ric) => ({ ric, bezeichnung: '', bekannt: false }))].map((r) => ({
    ...r,
    liste: alle.filter((z) => z.rics.includes(r.ric)),
  }));
}

/** Bezeichnung zu einem RIC laut RIC-Liste ('' = nicht in der Liste) */
export const ricBezeichnung = (b: Bestand, ric: string): string => b.einstellungen.rics.find((r) => r.ric === ric)?.bezeichnung ?? '';

/** RICs einer Zeile in der Reihenfolge der RIC-Liste */
export function ricsGeordnet(b: Bestand, rics: string[]): string[] {
  const reihenfolge = b.einstellungen.rics.map((r) => r.ric);
  return [...rics].sort((a, c) => index(reihenfolge, a) - index(reihenfolge, c) || a.localeCompare(c));
}

/** Seriennummern, die bei mehr als einer Zeile stehen (DME oder Ladestation) */
export function doppelteSn(b: Bestand): Set<string> {
  const n = new Map<string, number>();
  for (const z of aktive(b)) for (const s of new Set([z.sn.trim(), z.ladestation.trim()].filter(Boolean))) n.set(s, (n.get(s) ?? 0) + 1);
  return new Set([...n].filter(([, k]) => k > 1).map(([s]) => s));
}

/** Kurzbezeichnung einer Zeile: „ZFü · Muster, Max“, „nicht vergeben · SN …“ */
export function zeileKurz(z: Zeile): string {
  if (!z.vergeben) return ['nicht vergeben', z.sn || z.typ, z.bei ? `bei ${z.bei}` : ''].filter(Boolean).join(' · ');
  return [z.funktion, z.name || z.sn].filter(Boolean).join(' · ') || '(ohne Angaben)';
}

/** Text einer Zuordnung: „Zugtrupp / ZFü / Muster, Max“ bzw. „nicht vergeben (bei …)“ */
export function zuordnungText(z: { vergeben: boolean; gruppe: string; funktion: string; name: string; bei: string }): string {
  if (!z.vergeben) return `nicht vergeben${z.bei ? ` (bei ${z.bei})` : ''}`;
  return [z.gruppe || '–', z.funktion || '–', z.name || '–'].join(' / ');
}
