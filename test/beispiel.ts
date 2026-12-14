// Erfundene Beispieldaten für die Tests (keine echten Namen, Seriennummern oder RICs).
import { neuerBestand, neueZeile } from '../src/bestand';
import type { Bestand } from '../src/typen';

export function beispiel(): Bestand {
  const b = neuerBestand('OV Test – Technischer Zug');
  b.einstellungen.rics = [
    { ric: '100001', bezeichnung: 'Test Standortleitung' },
    { ric: '100002', bezeichnung: 'Test Technischer Zug' },
    { ric: '100003', bezeichnung: 'Test Zugführung' },
  ];
  let pos = 0;
  const z = (gruppe: string, funktion: string, name: string, sn: string, extra: Partial<Parameters<typeof neueZeile>[0]> = {}) =>
    neueZeile({ pos: ++pos, gruppe, funktion, name, sn, typ: sn ? 'TYP-A' : '', hersteller: sn ? 'Hersteller - Modell 1' : '', ...extra });
  b.zeilen = [
    z('Zugtrupp', 'ZFü', 'Muster, Anna', 'SN-001', { ladestation: 'LS-001', thwinHelfer: 'OK', thwinEinheit: 'ZTr', rics: ['100001', '100002', '100003'], ricDatum: '2026-11-01', ricVon: 'Wart' }),
    z('Zugtrupp', 'He', 'Beispiel, Bernd', 'SN-002', { thwinHelfer: 'Nein', thwinEinheit: 'ZTr' }),
    z('Zugtrupp', 'He', '', ''),
    z('1. Bergungsgruppe', 'GrFü', 'Probe, Carla', 'SN-003', { thwinHelfer: 'OK', thwinEinheit: 'B', bemerkung: 'Display zerkratzt', rics: ['100002'] }),
    z('1. Bergungsgruppe', 'He', 'Test, Dieter', ''),
    neueZeile({ pos: ++pos, vergeben: false, bei: 'Lager', sn: 'SN-009', hersteller: 'Modell 2', thwinEinheit: 'N', bemerkung: 'Defekt' }),
  ];
  return b;
}
