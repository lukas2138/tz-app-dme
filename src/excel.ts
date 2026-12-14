// Excel (.xlsx) im Aufbau des Tabellenblatts „Aktuell“ der Vorlage „Melder-TZ-Lehrte - 03.2023.xlsx“:
//   Zeile 1 Bezeichnung, Zeile 2 „Übersicht DME“, Zeile 3 „Stand: …“, Zeile 4 Kopf mit den Spalten A–I wie die Vorlage
//   (Funk., Name, Vorname, Hersteller & Modell, Typ, Seriennummer, Ladestation - Seriennummer, Zuordnung Helfer THWin,
//   Zuordnung Einheit THWin, Bemerkung). Die App ergänzt rechts J–L: RIC, Programmiert am, Programmiert von.
//   Je Gruppe eine Zwischenüberschrift (Spalte B), darunter die Zeilen; danach „Anzahl Melder im TZ =“ und der Abschnitt
//   „Im THWin verzeichnete, im Zug nicht vergebene DME“ (Spalte B = bei wem).
//   Von der App zusätzlich: Blätter „RIC“ (RIC-Liste), „RIC-Programmierung“ (DME × RIC), „Verlauf“ und „Einstellungen“.
// Eingelesen werden die bisherige Vorlage (Blatt „Aktuell“, auch mit dem dortigen Abschnitt der nicht vergebenen DME in
// den Spalten E–I) und die von der App erzeugten Dateien. Spalten werden über die Kopfzeile erkannt. exceljs wird erst
// beim ersten Gebrauch geladen.

import type { Cell, Fill, Workbook, Worksheet } from 'exceljs';
import { aktive, datumDe, gruppieren, hatDme, heute, ricsGeordnet, sortiert, zaehlen, zuordnungText } from './auswertung';
import { neuerBestand, neueZeile } from './bestand';
import type { Bestand, Ric, Vermerk, Zeile, Zuordnung } from './typen';
import { einstellungenVorgabe, FUNKTIONEN_VORGABE, gruppeName, THWIN_EINHEITEN_VORGABE } from './vorgaben';

type ExcelModul = typeof import('exceljs');

async function exceljs(): Promise<ExcelModul> {
  const m = (await import('exceljs')) as ExcelModul & { default?: ExcelModul };
  return typeof m.Workbook === 'function' ? m : (m.default as ExcelModul);
}

// ---------- Hilfen ----------

const DATUM = 'DD.MM.YYYY';
const BLAU = 'FF003399';
export const BLATT_AKTUELL = 'Aktuell';
export const NICHT_VERGEBEN_TITEL = 'Im THWin verzeichnete, im Zug nicht vergebene DME';
const ANZAHL_TEXT = 'Anzahl Melder im TZ =';

const fuellung = (argb: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const RAHMEN = { style: 'thin' as const, color: { argb: 'FFBFBFBF' } };
const alleRahmen = { top: RAHMEN, bottom: RAHMEN, left: RAHMEN, right: RAHMEN };

const alsDatum = (iso: string): Date | null => {
  if (!iso) return null;
  const [j, m, t] = iso.split('-').map(Number);
  return new Date(Date.UTC(j ?? 1970, (m ?? 1) - 1, t ?? 1));
};

function kopfzeile(ws: Worksheet, zeile: number, texte: string[], spalte = 1): void {
  texte.forEach((t, i) => {
    const z = ws.getCell(zeile, spalte + i);
    z.value = t;
    z.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    z.fill = fuellung(BLAU);
    z.alignment = { wrapText: true, vertical: 'middle' };
    z.border = alleRahmen;
  });
}

/** Spalten des Blatts „Aktuell“ (A–I wie Vorlage, J–L von der App) */
export const AKTUELL_KOPF = [
  'Funk.',
  'Name, Vorname',
  'Hersteller & Modell',
  'Typ',
  'Seriennummer',
  'Ladestation - Seriennummer',
  'Zuordnung Helfer THWin',
  'Zuordnung Einheit THWin',
  'Bemerkung',
  'RIC',
  'Programmiert am',
  'Programmiert von',
];

export const VERLAUF_KOPF = ['Funk.', 'Name, Vorname', 'Seriennummer', 'Art', 'Datum', 'Zuordnung vorher', 'Zuordnung nachher', 'RIC', 'Durchgeführt von', 'Bemerkung', 'Erfasst'];

const ricText = (b: Bestand, rics: string[]): string => ricsGeordnet(b, rics).join(', ');

// ---------- Ausgabe ----------

function zeileSchreiben(ws: Worksheet, r: number, b: Bestand, z: Zeile): void {
  const werte: (string | Date | null)[] = [
    z.vergeben ? z.funktion : '',
    z.vergeben ? z.name : z.bei,
    z.hersteller,
    z.typ,
    z.sn,
    z.ladestation,
    z.thwinHelfer,
    z.thwinEinheit,
    z.bemerkung,
    ricText(b, z.rics),
    alsDatum(z.ricDatum),
    z.ricVon,
  ];
  werte.forEach((w, i) => {
    const c = ws.getCell(r, i + 1);
    c.value = w === '' ? null : w;
    if (w instanceof Date) c.numFmt = DATUM;
    c.border = alleRahmen;
  });
  if (z.thwinHelfer === 'Nein') ws.getCell(r, 7).font = { bold: true, color: { argb: 'FF991B1B' } };
}

function zwischenzeile(ws: Worksheet, r: number, t: string): void {
  for (let c = 1; c <= AKTUELL_KOPF.length; c++) {
    const z = ws.getCell(r, c);
    z.fill = fuellung('FFE5EAF5');
    z.border = alleRahmen;
  }
  ws.getCell(r, 2).value = t;
  ws.getCell(r, 2).font = { bold: true, color: { argb: BLAU } };
}

function blattAktuell(wb: Workbook, b: Bestand, jetzt: Date): void {
  const ws = wb.addWorksheet(BLATT_AKTUELL, { views: [{ state: 'frozen', ySplit: 4 }] });
  ws.getCell('A1').value = b.name || 'Übersicht DME';
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.getCell('A2').value = 'Übersicht DME';
  ws.getCell('A2').font = { bold: true, size: 12, color: { argb: BLAU } };
  ws.getCell('A3').value = `Stand: ${datumDe(heute(jetzt))}`;
  for (const r of [1, 2, 3]) ws.mergeCells(r, 1, r, 8);
  kopfzeile(ws, 4, AKTUELL_KOPF);
  ws.getRow(4).height = 30;
  let r = 5;
  for (const g of gruppieren(b)) {
    zwischenzeile(ws, r++, g.name || '(ohne Gruppe)');
    for (const z of g.liste) zeileSchreiben(ws, r++, b, z);
  }
  const alle = aktive(b);
  r++;
  ws.getCell(r, 3).value = ANZAHL_TEXT;
  ws.getCell(r, 3).font = { bold: true };
  ws.getCell(r, 4).value = zaehlen(alle).vergeben;
  ws.getCell(r, 4).font = { bold: true };
  r += 2;
  const nv = sortiert(b).filter((z) => !z.vergeben);
  zwischenzeile(ws, r++, NICHT_VERGEBEN_TITEL);
  for (const z of nv) zeileSchreiben(ws, r++, b, z);
  [9, 24, 26, 13, 17, 19, 13, 13, 40, 26, 13, 18].forEach((w, i) => (ws.getColumn(i + 1).width = w));
}

function blattRic(wb: Workbook, b: Bestand): void {
  const ws = wb.addWorksheet('RIC', { views: [{ state: 'frozen', ySplit: 1 }] });
  kopfzeile(ws, 1, ['RIC', 'Bezeichnung', 'Anzahl DME']);
  const alle = aktive(b);
  b.einstellungen.rics.forEach((x, i) => {
    ws.getCell(2 + i, 1).value = /^\d{1,15}$/.test(x.ric) ? Number(x.ric) : x.ric;
    ws.getCell(2 + i, 2).value = x.bezeichnung || null;
    ws.getCell(2 + i, 3).value = alle.filter((z) => z.rics.includes(x.ric)).length;
  });
  [12, 40, 12].forEach((w, i) => (ws.getColumn(i + 1).width = w));
}

function blattMatrix(wb: Workbook, b: Bestand): void {
  const rics = ricsGeordnet(b, [...new Set([...b.einstellungen.rics.map((r) => r.ric), ...aktive(b).flatMap((z) => z.rics)])]);
  const ws = wb.addWorksheet('RIC-Programmierung', { views: [{ state: 'frozen', ySplit: 1, xSplit: 4 }] });
  const bez = (r: string): string => b.einstellungen.rics.find((x) => x.ric === r)?.bezeichnung ?? '';
  kopfzeile(ws, 1, ['Gruppe', 'Funk.', 'Name, Vorname / bei', 'Seriennummer', ...rics.map((r) => (bez(r) ? `${r}\n${bez(r)}` : r)), 'Programmiert am', 'Programmiert von']);
  ws.getRow(1).height = 60;
  let r = 2;
  for (const z of sortiert(b).filter((x) => hatDme(x) || !x.vergeben)) {
    const werte: (string | Date | null)[] = [z.vergeben ? z.gruppe : 'nicht vergeben', z.funktion, z.vergeben ? z.name : z.bei, z.sn, ...rics.map((x) => (z.rics.includes(x) ? 'x' : null)), alsDatum(z.ricDatum), z.ricVon];
    werte.forEach((w, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = w === '' ? null : w;
      if (w instanceof Date) c.numFmt = DATUM;
      if (i >= 4 && i < 4 + rics.length) c.alignment = { horizontal: 'center' };
      c.border = alleRahmen;
    });
    r++;
  }
  [20, 8, 24, 17, ...rics.map(() => 11), 13, 18].forEach((w, i) => (ws.getColumn(i + 1).width = w));
}

function blattVerlauf(wb: Workbook, b: Bestand): void {
  const ws = wb.addWorksheet('Verlauf', { views: [{ state: 'frozen', ySplit: 1 }] });
  kopfzeile(ws, 1, VERLAUF_KOPF);
  let r = 2;
  const eintraege = aktive(b)
    .flatMap((z) => z.verlauf.map((v) => ({ z, v })))
    .sort((a, c) => (c.v.datum + c.v.erfasst).localeCompare(a.v.datum + a.v.erfasst));
  for (const { z, v } of eintraege) {
    const p = v.art === 'programmierung';
    const werte: (string | Date | null)[] = [
      z.funktion,
      z.vergeben ? z.name : z.bei,
      z.sn,
      p ? 'Programmierung' : 'Umsetzung',
      alsDatum(v.datum),
      p ? '' : zuordnungText(v.vorher),
      p ? '' : zuordnungText(v.nachher),
      p ? ricText(b, v.rics) : '',
      v.von,
      v.bemerkung,
      v.erfasst ? new Date(v.erfasst) : null,
    ];
    werte.forEach((w, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = w === '' ? null : w;
      if (w instanceof Date) c.numFmt = i === 10 ? 'DD.MM.YYYY HH:MM' : DATUM;
    });
    r++;
  }
  [8, 22, 17, 15, 12, 36, 36, 26, 18, 30, 17].forEach((w, i) => (ws.getColumn(i + 1).width = w));
}

function blattEinstellungen(wb: Workbook, b: Bestand): void {
  const ws = wb.addWorksheet('Einstellungen');
  ws.getCell('A1').value = 'Einstellungen';
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: BLAU } };
  ws.getCell('A2').value = 'Erzeugt mit der App „DME“. Änderungen bitte in der App unter „Einstellungen“ vornehmen.';
  kopfzeile(ws, 4, ['Gruppe', 'Funk.', 'Zuordnung Einheit THWin']);
  const spalten = [b.einstellungen.gruppen, b.einstellungen.funktionen, b.einstellungen.thwinEinheiten];
  spalten.forEach((l, s) => l.forEach((w, i) => (ws.getCell(5 + i, s + 1).value = w || null)));
  [26, 14, 24].forEach((w, i) => (ws.getColumn(i + 1).width = w));
}

/** Excel-Datei des Bestands */
export async function excelErzeugen(b: Bestand, jetzt = new Date()): Promise<Blob> {
  const E = await exceljs();
  const wb = new E.Workbook();
  wb.creator = 'TZ-App DME';
  wb.created = jetzt;
  blattAktuell(wb, b, jetzt);
  blattRic(wb, b);
  blattMatrix(wb, b);
  blattVerlauf(wb, b);
  blattEinstellungen(wb, b);
  const puffer = await wb.xlsx.writeBuffer();
  return new Blob([puffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ---------- Einlesen ----------

/** Zellwert; Formeln liefern ihr gespeichertes Ergebnis, Verweise auf eine Zelle (z. B. „=G6“) ohne Ergebnis werden aufgelöst. */
function wert(ws: Worksheet, z: Cell | undefined, tiefe = 0): unknown {
  const v = z?.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const o = v as { formula?: string; sharedFormula?: string; result?: unknown };
    if (o.formula !== undefined || o.sharedFormula !== undefined) {
      if (o.result !== undefined && o.result !== null && typeof o.result !== 'object') return o.result;
      if (o.result instanceof Date) return o.result;
      const ref = (o.formula ?? '').replace(/\$/g, '').match(/^([A-Z]{1,3}\d+)$/);
      if (ref?.[1] && tiefe < 10) return wert(ws, ws.getCell(ref[1]), tiefe + 1);
      return null;
    }
  }
  return v;
}

function zellText(ws: Worksheet, z: Cell | undefined): string {
  // Folgezellen verbundener Bereiche (z. B. Kopfzeile der Vorlage über drei Zeilen) gelten als leer
  if (z?.isMerged && z.master.address !== z.address) return '';
  const v = wert(ws, z);
  if (v === null || v === undefined || v instanceof Date) return '';
  let t: string;
  if (typeof v === 'object') {
    const o = v as { richText?: { text: string }[]; text?: unknown; error?: unknown };
    if (o.richText) t = o.richText.map((x) => x.text).join('');
    else if (o.text !== undefined) t = String(o.text);
    else return '';
  } else if (typeof v === 'boolean') t = v ? 'WAHR' : 'FALSCH';
  else t = String(v);
  t = t.replace(/\s+/g, ' ').trim();
  return t === '-' || t === '–' ? '' : t;
}

const iso = (j: number, m: number, t: number): string => `${String(j).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(t).padStart(2, '0')}`;

/** Datum aus einer Zelle: Excel-Datum, Seriennummer oder Text TT.MM.JJJJ / JJJJ-MM-TT */
function zellDatum(ws: Worksheet, z: Cell | undefined): string {
  const v = wert(ws, z);
  if (v instanceof Date) return iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === 'number' && v > 0) {
    const t = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  if (typeof v === 'string') {
    const s = v.trim();
    let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
    if (m) return iso(Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  return '';
}

/** „Zuordnung Helfer THWin“: OK / WAHR → 'OK', FALSCH / Nein → 'Nein' */
function helferWert(ws: Worksheet, z: Cell | undefined): string {
  const v = wert(ws, z);
  if (v === true) return 'OK';
  if (v === false) return 'Nein';
  const t = zellText(ws, z).toLowerCase();
  if (['ok', 'ja', 'wahr', 'true', 'x'].includes(t)) return 'OK';
  if (['nein', 'falsch', 'false', 'fehlt', 'nicht ok'].includes(t)) return 'Nein';
  return '';
}

export const ricsAusText = (t: string): string[] => [...new Set(t.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean))];

const kopfSchluessel = (t: string): string => t.toLowerCase().replace(/[\s.\-,]+/g, '');

interface Spalten {
  funktion: number;
  name: number;
  hersteller: number;
  typ: number;
  sn: number;
  ladestation: number;
  thwinHelfer: number;
  thwinEinheit: number;
  bemerkung: number;
  ric: number;
  ricDatum: number;
  ricVon: number;
}

const KOPF_SPALTEN: Record<keyof Spalten, string[]> = {
  funktion: ['funk', 'funktion'],
  name: ['namevorname', 'name'],
  hersteller: ['hersteller&modell', 'herstellerundmodell', 'herstellermodell', 'hersteller', 'modell'],
  typ: ['typ'],
  sn: ['seriennummer', 'sn', 'seriennr'],
  ladestation: ['ladestationseriennummer', 'ladestation', 'ladestationsn'],
  thwinHelfer: ['zuordnunghelferthwin'],
  thwinEinheit: ['zuordnungeinheitthwin'],
  bemerkung: ['bemerkung'],
  ric: ['ric', 'rics'],
  ricDatum: ['programmiertam'],
  ricVon: ['programmiertvon'],
};

/** Sucht in den ersten Zeilen die Kopfzeile mit „Funk.“ und „Seriennummer“. */
function kopfFinden(ws: Worksheet): { zeile: number; sp: Spalten } | null {
  for (let r = 1; r <= Math.min(12, ws.rowCount); r++) {
    const sp: Partial<Spalten> = {};
    const anzahl = Math.max(ws.getRow(r).cellCount, ws.columnCount);
    for (let c = 1; c <= anzahl; c++) {
      const k = kopfSchluessel(zellText(ws, ws.getCell(r, c)));
      if (!k) continue;
      for (const [feld, namen] of Object.entries(KOPF_SPALTEN) as [keyof Spalten, string[]][]) if (!sp[feld] && namen.includes(k)) sp[feld] = c;
    }
    if (sp.funktion && sp.sn) {
      const alle: Spalten = { funktion: 0, name: 0, hersteller: 0, typ: 0, sn: 0, ladestation: 0, thwinHelfer: 0, thwinEinheit: 0, bemerkung: 0, ric: 0, ricDatum: 0, ricVon: 0, ...sp };
      // Vorlage: Spalte I (Bemerkung) hat keine Überschrift – die Spalte rechts von „Zuordnung Einheit THWin“
      if (!alle.bemerkung) alle.bemerkung = Math.max(alle.thwinEinheit, alle.thwinHelfer, alle.ladestation, alle.sn) + 1;
      return { zeile: r, sp: alle };
    }
  }
  return null;
}

function ricListeLesen(ws: Worksheet | undefined): Ric[] {
  if (!ws) return [];
  const kopf = ws.getRow(1);
  let sRic = 0;
  let sBez = 0;
  for (let c = 1; c <= ws.columnCount; c++) {
    const k = kopfSchluessel(zellText(ws, kopf.getCell(c)));
    if (k === 'ric' && !sRic) sRic = c;
    if (k === 'bezeichnung' && !sBez) sBez = c;
  }
  if (!sRic) return [];
  const aus: Ric[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const ric = zellText(ws, ws.getCell(r, sRic));
    if (ric && !aus.some((x) => x.ric === ric)) aus.push({ ric, bezeichnung: sBez ? zellText(ws, ws.getCell(r, sBez)) : '' });
  }
  return aus;
}

function einstellungenLesen(ws: Worksheet | undefined): { gruppen: string[]; funktionen: string[]; thwinEinheiten: string[] } | null {
  if (!ws) return null;
  let kopf = 0;
  ws.eachRow((row, nr) => {
    if (!kopf && zellText(ws, row.getCell(1)) === 'Gruppe' && zellText(ws, row.getCell(2)) === 'Funk.') kopf = nr;
  });
  if (!kopf) return null;
  const spalte = (c: number): string[] => {
    const l: string[] = [];
    for (let r = kopf + 1; r <= ws.rowCount; r++) {
      const t = zellText(ws, ws.getCell(r, c));
      if (t && !l.includes(t)) l.push(t);
    }
    return l;
  };
  return { gruppen: [...new Set(spalte(1).map(gruppeName))], funktionen: spalte(2), thwinEinheiten: spalte(3) };
}

/** „Zugtrupp / ZFü / Muster, Max“ bzw. „nicht vergeben (bei …)“ → Zuordnung */
function zuordnungAusText(t: string): Zuordnung {
  const m = t.match(/^nicht vergeben(?: \(bei (.*)\))?$/);
  if (m) return { vergeben: false, gruppe: '', funktion: '', name: '', bei: m[1] ?? '' };
  const [gruppe, funktion, ...name] = t.split(' / ').map((x) => (x === '–' ? '' : x));
  return { vergeben: true, gruppe: gruppe ?? '', funktion: funktion ?? '', name: name.join(' / '), bei: '' };
}

function verlaufLesen(ws: Worksheet | undefined, zeilen: Zeile[]): number {
  if (!ws || zellText(ws, ws.getCell(1, 4)) !== 'Art' || zellText(ws, ws.getCell(1, 5)) !== 'Datum') return 0;
  let n = 0;
  for (let r = 2; r <= ws.rowCount; r++) {
    const t = (c: number): string => zellText(ws, ws.getCell(r, c));
    const name = t(2);
    const sn = t(3);
    const z = (sn ? zeilen.find((x) => x.sn === sn) : undefined) ?? zeilen.find((x) => name && (x.vergeben ? x.name : x.bei) === name && x.funktion === t(1));
    const datum = zellDatum(ws, ws.getCell(r, 5));
    if (!z || !datum) continue;
    const erfasstZelle = wert(ws, ws.getCell(r, 11));
    const p = t(4) === 'Programmierung';
    const leer: Zuordnung = { vergeben: true, gruppe: '', funktion: '', name: '', bei: '' };
    const v: Vermerk = {
      art: p ? 'programmierung' : 'zuordnung',
      datum,
      vorher: p ? leer : zuordnungAusText(t(6)),
      nachher: p ? leer : zuordnungAusText(t(7)),
      rics: p ? ricsAusText(t(8)) : [],
      von: t(9),
      bemerkung: t(10),
      erfasst: erfasstZelle instanceof Date ? erfasstZelle.toISOString() : new Date().toISOString(),
    };
    z.verlauf.push(v);
    n++;
  }
  for (const z of zeilen) z.verlauf.sort((a, b) => (a.datum + a.erfasst).localeCompare(b.datum + b.erfasst));
  return n;
}

export interface ExcelErgebnis {
  bestand: Bestand;
  /** Anzahl Verlaufseinträge */
  verlauf: number;
}

/** Liest eine Excel-Datei im Aufbau der Vorlage (Blatt „Aktuell“) als neuen Bestand. */
export async function excelLesen(daten: ArrayBuffer, name: string): Promise<ExcelErgebnis> {
  const E = await exceljs();
  const wb = new E.Workbook();
  try {
    await wb.xlsx.load(daten);
  } catch {
    throw new Error('Die Datei ist keine lesbare Excel-Datei (.xlsx).');
  }
  // Blatt „Aktuell“ zuerst, sonst das erste Blatt mit passender Kopfzeile
  const blaetter = [...wb.worksheets].sort((a, c) => Number(c.name.trim() === BLATT_AKTUELL) - Number(a.name.trim() === BLATT_AKTUELL));
  let ws: Worksheet | undefined;
  let kopf: ReturnType<typeof kopfFinden> = null;
  for (const blatt of blaetter) {
    kopf = kopfFinden(blatt);
    if (kopf) {
      ws = blatt;
      break;
    }
  }
  if (!ws || !kopf) throw new Error(`Kein Blatt mit den Spalten der Vorlage gefunden (Kopfzeile mit „Funk.“, „Name, Vorname“, „Seriennummer“ … wie im Blatt „${BLATT_AKTUELL}“).`);
  const blatt = ws;
  const { zeile, sp } = kopf;
  const t = (r: number, c: number): string => (c ? zellText(blatt, blatt.getCell(r, c)) : '');

  // Bezeichnung aus Zeile 1 (Vorlage: „Technisches Hilfswerk / Ortsverband … / Technischer Zug“)
  const titel = zeile > 1 ? t(1, 1) : '';
  const b = neuerBestand(titel && !/^übersicht dme$/i.test(titel) ? titel : name);

  const zeilen: Zeile[] = [];
  let gruppe = '';
  /** Abschnitt der nicht vergebenen DME: 'app' = gleiche Spalten wie oben, 'vorlage' = Spalten E–I der Vorlage */
  let nv: '' | 'app' | 'vorlage' = '';
  let pos = 0;
  const gruppen: string[] = [];
  for (let r = zeile + 1; r <= blatt.rowCount; r++) {
    const anzahl = Math.max(blatt.getRow(r).cellCount, sp.ricVon, sp.bemerkung);
    const texte = Array.from({ length: anzahl }, (_, i) => t(r, i + 1));
    const belegt = texte.map((x, i) => [x, i + 1] as const).filter(([x]) => x);
    if (!belegt.length) continue;
    const nvZelle = belegt.find(([x]) => /nicht vergeben/i.test(x));
    if (nvZelle && belegt.length <= 2) {
      nv = nvZelle[1] === sp.name || nvZelle[1] < sp.sn ? 'app' : 'vorlage';
      continue;
    }
    if (belegt.some(([x]) => x.startsWith('Anzahl Melder'))) continue;
    const f = (c: number): string => t(r, c);
    if (!nv) {
      const daten = [sp.hersteller, sp.typ, sp.sn, sp.ladestation, sp.thwinHelfer, sp.thwinEinheit, sp.bemerkung, sp.ric].some((c) => f(c)) || helferWert(blatt, blatt.getCell(r, sp.thwinHelfer));
      // Zwischenüberschrift einer Gruppe: nur Spalte „Name, Vorname“ belegt, keine Funktion
      if (!f(sp.funktion) && f(sp.name) && !daten) {
        gruppe = gruppeName(f(sp.name));
        if (!gruppen.includes(gruppe)) gruppen.push(gruppe);
        continue;
      }
      zeilen.push(
        neueZeile({
          pos: ++pos,
          vergeben: true,
          gruppe,
          funktion: f(sp.funktion),
          name: f(sp.name),
          hersteller: f(sp.hersteller),
          typ: f(sp.typ),
          sn: f(sp.sn),
          ladestation: f(sp.ladestation),
          thwinHelfer: helferWert(blatt, blatt.getCell(r, sp.thwinHelfer)),
          thwinEinheit: f(sp.thwinEinheit),
          bemerkung: f(sp.bemerkung),
          rics: ricsAusText(f(sp.ric)),
          ricDatum: sp.ricDatum ? zellDatum(blatt, blatt.getCell(r, sp.ricDatum)) : '',
          ricVon: f(sp.ricVon),
        })
      );
    } else if (nv === 'app') {
      zeilen.push(
        neueZeile({
          pos: ++pos,
          vergeben: false,
          bei: f(sp.name),
          hersteller: f(sp.hersteller),
          typ: f(sp.typ),
          sn: f(sp.sn),
          ladestation: f(sp.ladestation),
          thwinHelfer: helferWert(blatt, blatt.getCell(r, sp.thwinHelfer)),
          thwinEinheit: f(sp.thwinEinheit),
          bemerkung: f(sp.bemerkung),
          rics: ricsAusText(f(sp.ric)),
          ricDatum: sp.ricDatum ? zellDatum(blatt, blatt.getCell(r, sp.ricDatum)) : '',
          ricVon: f(sp.ricVon),
        })
      );
    } else {
      // Vorlage: Seriennummer (E), Modell (F), Bemerkung (G), Einheit THWin (H), bei wem (I)
      zeilen.push(
        neueZeile({
          pos: ++pos,
          vergeben: false,
          typ: f(sp.typ),
          sn: f(sp.sn),
          hersteller: f(sp.ladestation),
          bemerkung: f(sp.thwinHelfer),
          thwinEinheit: f(sp.thwinEinheit),
          bei: f(sp.bemerkung),
        })
      );
    }
  }
  if (!zeilen.length) throw new Error(`Im Blatt „${blatt.name}“ stehen unter der Kopfzeile keine Zeilen.`);

  // Einstellungen: aus dem Blatt der App, sonst Vorgaben ergänzt um die vorkommenden Werte
  const v = einstellungenVorgabe();
  const einst = einstellungenLesen(wb.getWorksheet('Einstellungen'));
  const mit = (vorgabe: string[], werte: string[]): string[] => [...new Set([...vorgabe, ...werte.filter(Boolean)])];
  const ricListe = ricListeLesen(wb.getWorksheet('RIC'));
  for (const r of zeilen.flatMap((z) => z.rics)) if (!ricListe.some((x) => x.ric === r)) ricListe.push({ ric: r, bezeichnung: '' });
  b.einstellungen = {
    gruppen: einst?.gruppen.length ? mit(einst.gruppen, gruppen) : gruppen.length ? gruppen : v.gruppen,
    funktionen: mit(einst?.funktionen.length ? einst.funktionen : FUNKTIONEN_VORGABE, zeilen.map((z) => z.funktion)),
    thwinEinheiten: mit(einst?.thwinEinheiten.length ? einst.thwinEinheiten : THWIN_EINHEITEN_VORGABE, zeilen.map((z) => z.thwinEinheit)),
    rics: ricListe,
    geaendert: new Date().toISOString(),
  };
  const verlauf = verlaufLesen(wb.getWorksheet('Verlauf'), zeilen);
  b.zeilen = zeilen;
  return { bestand: b, verlauf };
}
