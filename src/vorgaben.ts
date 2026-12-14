// Vorgaben für einen neuen Bestand: Auswahllisten nach dem Tabellenblatt „Aktuell“ der Excel-Vorlage
// „Melder-TZ-Lehrte - 03.2023.xlsx“ (Gruppen, Spalte „Funk.“, Spalte „Zuordnung Einheit THWin“).
// Die Werte lassen sich unter „Einstellungen“ anpassen.
// Namen, Seriennummern und RICs stehen bewusst nicht im Quellcode – sie kommen über „Excel einlesen“, eine App-Datei
// oder werden in der App erfasst.

import type { Einstellungen } from './typen';

export const GRUPPEN_VORGABE = ['Zugtrupp', 'Bergungsgruppe', 'FGr. Schwere Bergung', 'FGr. Notversorgung'];
/** Frühere Gruppennamen → aktueller Name (Issue #1: „1. Bergungsgruppe“ bzw. „1Bergungsgruppe“ der Vorlage → „Bergungsgruppe“) */
export const GRUPPEN_UMBENANNT: Readonly<Record<string, string>> = { '1. Bergungsgruppe': 'Bergungsgruppe', '1Bergungsgruppe': 'Bergungsgruppe' };
export const gruppeName = (n: string): string => GRUPPEN_UMBENANNT[n.trim()] ?? n;
export const FUNKTIONEN_VORGABE = ['ZFü', 'ZtrFü', 'GrFü', 'TrFü', 'He', 'ReHe', 'Kf/Spr.', 'Kf/Gw'];
export const THWIN_EINHEITEN_VORGABE = ['ZTr', 'B', 'SB', 'N'];
/** Auswahl „Zuordnung Helfer THWin“ */
export const THWIN_HELFER = ['OK', 'Nein'];

export function einstellungenVorgabe(): Einstellungen {
  return {
    gruppen: [...GRUPPEN_VORGABE],
    funktionen: [...FUNKTIONEN_VORGABE],
    thwinEinheiten: [...THWIN_EINHEITEN_VORGABE],
    rics: [],
    geaendert: new Date(0).toISOString(),
  };
}
