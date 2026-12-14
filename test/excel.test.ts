import { describe, expect, it } from 'vitest';
import { programmieren, umsetzen } from '../src/bestand';
import { PDF_DATEN_DME, dateiLesen } from '../src/codec';
import { AKTUELL_KOPF, BLATT_AKTUELL, excelErzeugen, excelLesen } from '../src/excel';
import { pdfErzeugen } from '../src/pdf';
import { datenAuslesen } from '../src/pdfdaten';
import { beispiel } from './beispiel';

type E = typeof import('exceljs');
const exceljs = async (): Promise<E> => {
  const m = (await import('exceljs')) as E & { default?: E };
  return typeof m.Workbook === 'function' ? m : (m.default as E);
};

const felder = (b: ReturnType<typeof beispiel>) =>
  b.zeilen
    .filter((z) => !z.geloescht)
    .map((z) => [z.vergeben, z.gruppe, z.funktion, z.name, z.bei, z.hersteller, z.typ, z.sn, z.ladestation, z.thwinHelfer, z.thwinEinheit, z.bemerkung, [...z.rics].sort(), z.ricDatum, z.ricVon]);

describe('Excel', () => {
  it('Ausgabe im Aufbau der Vorlage lässt sich wieder einlesen', async () => {
    const b = beispiel();
    programmieren(b.zeilen[1]!, ['100003', '100001'], '2026-11-01', 'Wart', '');
    umsetzen(b.zeilen[3]!, { vergeben: true, gruppe: '1. Bergungsgruppe', funktion: 'GrFü', name: 'Neu, Nina', bei: '' }, '2026-12-01', 'Wart', 'Tausch');
    const r = await excelLesen(await (await excelErzeugen(b, new Date('2026-12-14T10:00:00'))).arrayBuffer(), 'neu');
    expect(felder(r.bestand)).toEqual(felder(b));
    expect(r.bestand.name).toBe(b.name);
    expect(r.bestand.einstellungen.rics).toEqual(b.einstellungen.rics);
    expect(r.bestand.einstellungen.gruppen).toEqual(b.einstellungen.gruppen);
    expect(r.verlauf).toBe(2);
    expect(r.bestand.zeilen[3]!.verlauf[0]?.vorher.name).toBe('Probe, Carla');
  });

  it('liest die Vorlage: Kopf über drei Zeilen, Gruppen, Formel mit Ergebnis, FALSCH, Abschnitt nicht vergeben', async () => {
    const X = await exceljs();
    const wb = new X.Workbook();
    wb.addWorksheet('Altgeräte').addRow(['Funk.', 'Name, Vorname', 'x', 'Typ', 'Seriennummer']);
    const ws = wb.addWorksheet(BLATT_AKTUELL);
    ws.getCell('A1').value = 'Technisches Hilfswerk   /   OV Test   /   Technischer Zug';
    ws.getCell('A2').value = 'Übersicht DME';
    ws.getCell('A3').value = 'Stand: 07.2021';
    AKTUELL_KOPF.slice(0, 8).forEach((t, i) => (ws.getCell(4, i + 1).value = t));
    for (let c = 1; c <= 8; c++) ws.mergeCells(4, c, 6, c);
    ws.getCell('B7').value = 'Zugtrupp';
    ws.getRow(8).values = ['ZFü', 'Muster, Anna', 'Hersteller - Modell 1', 'TYP-A', 'SN-1', 'LS-1', 'OK'];
    ws.getRow(9).values = ['He', { formula: '[1]Alarmplan!B20', result: 'Beispiel, Bernd' } as never, 'Hersteller - Modell 1', 'TYP-A', 'SN-2', null, false, 'B', 'Melder bei X'];
    ws.getRow(10).values = ['ReHe'];
    ws.getCell('B11').value = '1Bergungsgruppe';
    ws.getRow(12).values = ['GrFü', 'Probe, Carla', 'Daten Fehlen'];
    ws.getCell('C14').value = 'Anzahl Melder im TZ =';
    ws.getCell('D14').value = { formula: 'COUNTA(D8:D12)', result: 2 } as never;
    ws.getCell('E16').value = 'Im THWin verzeichnete im Zug nicht vergebene DME:';
    ws.getRow(17).values = [null, null, null, null, 'SN-8', 'Modell 2', null, 'B', 'M. Lager'];
    ws.getRow(18).values = [null, null, null, null, 'SN-9', 'Modell 2', 'Defekt!!!'];
    const r = await excelLesen((await wb.xlsx.writeBuffer()) as ArrayBuffer, 'Datei');
    expect(r.bestand.name).toBe('Technisches Hilfswerk / OV Test / Technischer Zug');
    expect(felder(r.bestand)).toEqual([
      [true, 'Zugtrupp', 'ZFü', 'Muster, Anna', '', 'Hersteller - Modell 1', 'TYP-A', 'SN-1', 'LS-1', 'OK', '', '', [], '', ''],
      [true, 'Zugtrupp', 'He', 'Beispiel, Bernd', '', 'Hersteller - Modell 1', 'TYP-A', 'SN-2', '', 'Nein', 'B', 'Melder bei X', [], '', ''],
      [true, 'Zugtrupp', 'ReHe', '', '', '', '', '', '', '', '', '', [], '', ''],
      [true, '1Bergungsgruppe', 'GrFü', 'Probe, Carla', '', 'Daten Fehlen', '', '', '', '', '', '', [], '', ''],
      [false, '', '', '', 'M. Lager', 'Modell 2', '', 'SN-8', '', '', 'B', '', [], '', ''],
      [false, '', '', '', '', 'Modell 2', '', 'SN-9', '', '', '', 'Defekt!!!', [], '', ''],
    ]);
    expect(r.bestand.einstellungen.gruppen).toEqual(['Zugtrupp', '1Bergungsgruppe']);
  });

  it('lehnt fremde Dateien ab', async () => {
    await expect(excelLesen(new TextEncoder().encode('kein excel').buffer as ArrayBuffer, 'x')).rejects.toThrow();
  });
});

describe('PDF', () => {
  it('enthält die Daten zum Wiedereinlesen', async () => {
    const b = beispiel();
    umsetzen(b.zeilen[0]!, { vergeben: false, gruppe: '', funktion: '', name: '', bei: 'Lager' }, '2026-12-01', 'A', '');
    const pdf = await pdfErzeugen(b, new Date('2026-12-14T10:00:00'));
    const json = await datenAuslesen(pdf, PDF_DATEN_DME);
    expect(dateiLesen(json ?? '')[0]).toEqual(b);
  });
});
