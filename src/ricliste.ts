// RIC-Liste aus einer Text- oder CSV-Datei: je Zeile „RIC; Bezeichnung“ (Trennzeichen Semikolon, Tabulator oder Komma).
// Zeilen ohne Ziffern im ersten Feld (z. B. Überschriften) werden übersprungen.

import type { Ric } from './typen';

export function ricListeAusText(text: string): Ric[] {
  const aus: Ric[] = [];
  for (const roh of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const zeile = roh.trim();
    if (!zeile) continue;
    const trenner = zeile.includes(';') ? ';' : zeile.includes('\t') ? '\t' : ',';
    const [erstes, ...rest] = zeile.split(trenner).map((f) => f.trim().replace(/^"(.*)"$/, '$1').trim());
    const ric = (erstes ?? '').replace(/\s+/g, '');
    if (!/\d/.test(ric)) continue;
    if (aus.some((r) => r.ric === ric)) continue;
    aus.push({ ric, bezeichnung: rest.join(trenner === '\t' ? ' ' : trenner + ' ').trim() });
  }
  return aus;
}

/** RIC-Liste als CSV (Semikolon, mit Kopfzeile) */
export const ricListeAlsText = (rics: Ric[]): string => ['RIC;Bezeichnung', ...rics.map((r) => `${r.ric};${r.bezeichnung}`)].join('\r\n') + '\r\n';
