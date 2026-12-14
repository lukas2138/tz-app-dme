import { describe, expect, it } from 'vitest';
import { gruppieren, hatDme, nachRic, nachThwinEinheit, sortiert, status, zaehlen, aktive, doppelteSn } from '../src/auswertung';
import { aufPosition, freiePositionen, programmieren, umsetzen, zusammenfuehren } from '../src/bestand';
import { dateiInhalt, dateiLesen, lesen, linkFuer, qrInhalte, TeileSammler } from '../src/codec';
import { ricListeAusText, ricListeAlsText } from '../src/ricliste';
import { beispiel } from './beispiel';

describe('Auswertung', () => {
  it('Status und Zählung wie „Anzahl Melder im TZ“', () => {
    const b = beispiel();
    expect(b.zeilen.map(status)).toEqual(['Vergeben', 'Vergeben', 'Ohne DME', 'Vergeben', 'Ohne DME', 'Nicht vergeben']);
    const z = zaehlen(aktive(b));
    expect([z.positionen, z.dme, z.vergeben, z.nichtVergeben, z.ohneDme, z.thwinOffen, z.ohneRic]).toEqual([5, 4, 3, 1, 2, 1, 2]);
    expect(z.typen).toEqual({ 'TYP-A': 3, '(ohne Typ)': 1 });
  });
  it('Gruppen, Einheit THWin und RIC', () => {
    const b = beispiel();
    expect(gruppieren(b).map((g) => [g.name, g.liste.length])).toEqual([
      ['Zugtrupp', 3],
      ['Bergungsgruppe', 2],
      ['FGr. Schwere Bergung', 0],
      ['FGr. Notversorgung', 0],
    ]);
    expect(nachThwinEinheit(b).map((g) => [g.name, g.z.dme])).toEqual([['ZTr', 2], ['B', 1], ['SB', 0], ['N', 1]]);
    expect(nachRic(b).map((r) => [r.ric, r.liste.length])).toEqual([['100001', 1], ['100002', 2], ['100003', 1]]);
  });
  it('Reihenfolge wie Vorlage: Gruppe, Funktion, Zeilenfolge; nicht vergeben am Ende', () => {
    const b = beispiel();
    b.zeilen.reverse();
    expect(sortiert(b).map((x) => x.sn || x.name || x.funktion)).toEqual(['SN-001', 'SN-002', 'He', 'SN-003', 'Test, Dieter', 'SN-009']);
  });
  it('doppelte Seriennummer', () => {
    const b = beispiel();
    b.zeilen[5]!.sn = 'SN-002';
    expect([...doppelteSn(b)]).toEqual(['SN-002']);
  });
});

describe('Umsetzen und Programmieren', () => {
  it('vermerkt vorher/nachher und schreibt nur jüngere Daten fort', () => {
    const x = beispiel().zeilen[1]!;
    expect(umsetzen(x, { vergeben: false, gruppe: 'x', funktion: 'y', name: 'z', bei: 'Lager' }, '2026-12-10', 'A', '')).toBe(true);
    expect([x.vergeben, x.gruppe, x.name, x.bei]).toEqual([false, '', '', 'Lager']);
    expect(umsetzen(x, { vergeben: true, gruppe: 'Zugtrupp', funktion: 'He', name: 'Neu', bei: '' }, '2026-12-01', 'A', 'nachgetragen')).toBe(false);
    expect(x.vergeben).toBe(false);
    expect(x.verlauf.map((v) => [v.vorher.name, v.nachher.bei])).toEqual([['Beispiel, Bernd', 'Lager'], ['', '']]);
  });
  it('auf freie Position: DME übernimmt die Position, bisherige bleibt als Zeile ohne DME', () => {
    const b = beispiel();
    const dme = b.zeilen[5]!;
    const frei = freiePositionen(b).find((x) => x.name === 'Test, Dieter')!;
    expect(aufPosition(b, dme, frei, true, '2026-12-10', 'A', '')).toBeNull();
    expect([dme.vergeben, dme.gruppe, dme.funktion, dme.name, dme.pos]).toEqual([true, 'Bergungsgruppe', 'He', 'Test, Dieter', frei.pos]);
    expect(frei.geloescht).toBeTruthy();
    const c = beispiel();
    const von = c.zeilen[1]!;
    const ziel = c.zeilen[4]!;
    const neu = aufPosition(c, von, ziel, true, '2026-12-10', 'A', '');
    expect([neu?.gruppe, neu?.funktion, neu?.name, neu && hatDme(neu)]).toEqual(['Zugtrupp', 'He', 'Beispiel, Bernd', false]);
  });
  it('RIC-Programmierung', () => {
    const x = beispiel().zeilen[1]!;
    expect(programmieren(x, ['100002', '100003'], '2026-12-01', 'B', '')).toBe(true);
    expect([x.rics, x.ricDatum, x.ricVon]).toEqual([['100002', '100003'], '2026-12-01', 'B']);
    expect(programmieren(x, ['100001'], '2026-11-01', 'B', '')).toBe(false);
    expect(x.rics).toEqual(['100002', '100003']);
    expect(x.verlauf).toHaveLength(2);
  });
});

describe('Zusammenführen', () => {
  it('jüngere Fassung je Zeile, Verlauf vereinigt, Löschung bleibt', () => {
    const a = beispiel();
    const b = structuredClone(a);
    umsetzen(a.zeilen[0]!, { vergeben: true, gruppe: 'Zugtrupp', funktion: 'ZFü', name: 'A', bei: '' }, '2026-12-01', 'A', '', new Date('2026-12-01T10:00:00Z'));
    umsetzen(b.zeilen[0]!, { vergeben: true, gruppe: 'Zugtrupp', funktion: 'ZFü', name: 'B', bei: '' }, '2026-12-02', 'B', '', new Date('2026-12-02T10:00:00Z'));
    b.zeilen[3]!.geloescht = b.zeilen[3]!.geaendert = '2030-01-01T00:00:00.000Z';
    const r = zusammenfuehren(a, b);
    expect(r.bestand.zeilen[0]!.name).toBe('B');
    expect(r.bestand.zeilen[0]!.verlauf).toHaveLength(2);
    expect(r.bestand.zeilen[3]!.geloescht).toBeTruthy();
  });
});

describe('Weitergabe', () => {
  it('Link enthält alles inkl. Verlauf', () => {
    const b = beispiel();
    umsetzen(b.zeilen[0]!, { vergeben: false, gruppe: '', funktion: '', name: '', bei: 'Lager' }, '2026-12-01', 'A', 'x');
    programmieren(b.zeilen[1]!, ['100002'], '2026-12-02', 'A', '');
    const g = lesen(linkFuer(b));
    if (g.art !== 'bestand') throw new Error('erwartet: bestand');
    expect(g.bestand).toEqual(JSON.parse(JSON.stringify({ ...b, erstellt: g.bestand.erstellt, geaendert: g.bestand.geaendert, zeilen: b.zeilen.map((z) => ({ ...z, geaendert: g.bestand.zeilen.find((y) => y.id === z.id)?.geaendert, verlauf: z.verlauf.map((v, i) => ({ ...v, erfasst: g.bestand.zeilen.find((y) => y.id === z.id)?.verlauf[i]?.erfasst })) })) })));
    expect(linkFuer(b).startsWith('https://dme.tz-lehrte.de/#b=')).toBe(true);
  });
  it('mehrteilige QR-Codes werden wieder zusammengesetzt', () => {
    const b = beispiel();
    for (let i = 0; i < 12; i++) b.zeilen.push(...structuredClone(beispiel().zeilen));
    const codes = qrInhalte(b);
    expect(codes.length).toBeGreaterThan(1);
    const s = new TeileSammler();
    let fertig;
    for (const c of codes.reverse()) {
      const g = lesen(c);
      if (g.art === 'teil') fertig = s.hinzu(g.teil).bestand ?? fertig;
    }
    expect(fertig?.zeilen).toHaveLength(b.zeilen.length);
  });
  it('App-Datei', () => {
    const b = beispiel();
    expect(dateiLesen(dateiInhalt([b]))[0]).toEqual(b);
    expect(() => dateiLesen('{"format":"tz-funkgeraete"}')).toThrow();
  });
});

describe('RIC-Liste als Text', () => {
  it('liest Semikolon, Tabulator und Komma, überspringt Überschriften', () => {
    expect(ricListeAusText('RIC;Bezeichnung\r\n100001;Test A\n100002\tTest B\n100003, Test C, D\n\n100001;doppelt')).toEqual([
      { ric: '100001', bezeichnung: 'Test A' },
      { ric: '100002', bezeichnung: 'Test B' },
      { ric: '100003', bezeichnung: 'Test C, D' },
    ]);
    const l = beispiel().einstellungen.rics;
    expect(ricListeAusText(ricListeAlsText(l))).toEqual(l);
  });
});

describe('Gruppe „Bergungsgruppe“ (Issue #1)', () => {
  it('ältere Daten mit „1. Bergungsgruppe“ werden umbenannt', async () => {
    const { bestandNormalisieren } = await import('../src/typen');
    const { einstellungenVorgabe, GRUPPEN_VORGABE } = await import('../src/vorgaben');
    expect(GRUPPEN_VORGABE).toContain('Bergungsgruppe');
    const alt = beispiel();
    alt.einstellungen.gruppen = ['Zugtrupp', '1. Bergungsgruppe'];
    alt.zeilen[3]!.gruppe = '1. Bergungsgruppe';
    const b = bestandNormalisieren(JSON.parse(JSON.stringify(alt)), einstellungenVorgabe);
    expect(b?.einstellungen.gruppen).toEqual(['Zugtrupp', 'Bergungsgruppe']);
    expect(b?.zeilen[3]?.gruppe).toBe('Bergungsgruppe');
  });
});
