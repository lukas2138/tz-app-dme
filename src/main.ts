import './style.css';
import {
  STATUS,
  aktive,
  datumDe,
  doppelteSn,
  gruppieren,
  hatDme,
  heute,
  nachRic,
  nachThwinEinheit,
  ricBezeichnung,
  ricsGeordnet,
  sortiert,
  status,
  zaehlen,
  zeileKurz,
  zuordnungText,
  type Gruppe,
  type Status,
} from './auswertung';
import {
  aufPosition,
  bisherigeBehalten,
  freiePositionen,
  gleich,
  gleicheZuordnung,
  naechstePos,
  neuerBestand as leererBestand,
  neueZeile,
  programmieren,
  umsetzen,
  zuordnungBereinigt,
  zuordnungVon,
  zusammenfuehren,
} from './bestand';
import { PDF_DATEN_DME, TeileSammler, dateiInhalt, dateiLesen, linkFuer, lesen, qrInhalte, type Teilstueck } from './codec';
import { excelErzeugen, excelLesen } from './excel';
import { empfangen, scannerAdresse, scannerKennungAusAdresse, verbinden, type Empfaenger, type Sender } from './fernscanner';
import * as ordner from './ordner';
import { dateiName, pdfErzeugen, vermerkText } from './pdf';
import { datenAuslesen } from './pdfdaten';
import { herunterladen, qrPdf, qrPngSpeichern, qrSvg } from './qr';
import { KameraLeser, codeAusDatei, kameraVerfuegbar } from './qrleser';
import { ricListeAusText } from './ricliste';
import * as speicher from './speicher';
import './thema';
import type { Bestand, Ric, Zeile, Zuordnung } from './typen';
import { THWIN_HELFER } from './vorgaben';

// ---------- Hilfen ----------

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element #${id} fehlt`);
  return el as T;
}

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (z) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z] ?? z);

let toastZeit = 0;
function melden(text: string, dauer = 3500): void {
  const m = $('toast');
  m.textContent = text;
  m.classList.add('sichtbar');
  clearTimeout(toastZeit);
  toastZeit = window.setTimeout(() => m.classList.remove('sichtbar'), dauer);
}

function fehler(e: unknown): void {
  melden(e instanceof Error ? e.message : String(e), 6000);
}

/** Führt eine Aktion aus, sperrt dabei den Knopf und meldet Fehler. */
async function mitKnopf(knopf: HTMLButtonElement, f: () => Promise<void>): Promise<void> {
  if (knopf.disabled) return;
  knopf.disabled = true;
  try {
    await f();
  } catch (e) {
    fehler(e);
  } finally {
    knopf.disabled = false;
  }
}

/** Zweistufiges Bestätigen ohne Browser-Dialog: erster Klick fragt nach, zweiter führt aus. */
function bestaetigen(knopf: HTMLButtonElement, frage: string): boolean {
  if (knopf.dataset.frage === '1') {
    delete knopf.dataset.frage;
    knopf.textContent = knopf.dataset.text ?? knopf.textContent;
    return true;
  }
  knopf.dataset.text = knopf.textContent ?? '';
  knopf.dataset.frage = '1';
  knopf.textContent = frage;
  setTimeout(() => {
    if (knopf.dataset.frage === '1') {
      delete knopf.dataset.frage;
      knopf.textContent = knopf.dataset.text ?? '';
    }
  }, 4000);
  return false;
}

function optionen(sel: HTMLSelectElement, werte: [string, string][], wert: string): void {
  sel.innerHTML = werte.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  sel.value = werte.some(([v]) => v === wert) ? wert : (werte[0]?.[0] ?? '');
}

/** Auswahlliste mit den Werten der Einstellungen; ein abweichender aktueller Wert bleibt wählbar. */
function auswahl(werte: string[], aktuell: string, leer = '–'): [string, string][] {
  const l: [string, string][] = [['', leer], ...werte.map((w): [string, string] => [w, w])];
  if (aktuell && !werte.includes(aktuell)) l.push([aktuell, `${aktuell} (nicht in der Liste)`]);
  return l;
}

const chip = (text: string, klasse: string): string => (text ? `<span class="st ${klasse}">${esc(text)}</span>` : '');

// ---------- Zustand ----------

const AKTIV_SCHLUESSEL = 'tz-dme-aktiv';
const REITER_SCHLUESSEL = 'tz-dme-reiter';
const NAME_SCHLUESSEL = 'tz-dme-bearbeiter';

let aktiv: Bestand = leererBestand();
type Reiter = 'uebersicht' | 'dme' | 'ric' | 'einstellungen';
let reiter: Reiter = 'uebersicht';
const filter = { gruppe: '', funktion: '', status: '', thwin: '', einheit: '', ric: '', sortierung: 'vorlage', suche: '' };
const gewaehlt = new Set<string>();
let stand = heute();

function bezeichnung(b: Bestand): string {
  return b.name.trim() || 'Übersicht ohne Bezeichnung';
}

const bearbeiter = (): string => {
  try {
    return localStorage.getItem(NAME_SCHLUESSEL) ?? '';
  } catch {
    return '';
  }
};
const bearbeiterMerken = (n: string): void => {
  try {
    localStorage.setItem(NAME_SCHLUESSEL, n.trim());
  } catch {
    /* egal */
  }
};

function speichern(): void {
  try {
    speicher.speichere(aktiv);
  } catch (e) {
    fehler(e);
  }
  listeRendern();
  ordnerPlanen();
  teilenVorbereiten();
}

const ricChips = (rics: string[]): string =>
  rics.length
    ? `<span class="ric-chips">${ricsGeordnet(aktiv, rics)
        .map((r) => `<span class="ric-chip" title="${esc(ricBezeichnung(aktiv, r) || 'nicht in der RIC-Liste')}">${esc(r)}</span>`)
        .join('')}</span>`
    : '';

// ---------- Liste der Übersichten ----------

function listeRendern(): void {
  const ul = $('bestaende');
  ul.innerHTML = '';
  const liste = speicher.alle().sort((a, b) => bezeichnung(a).localeCompare(bezeichnung(b), 'de'));
  for (const b of liste) {
    const z = zaehlen(aktive(b));
    const li = document.createElement('li');
    li.innerHTML = `<button class="eintrag-liste${b.id === aktiv.id ? ' aktiv' : ''}">
      <span class="liste-symbol">${z.dme}</span>
      <span class="liste-text"><strong>${esc(bezeichnung(b))}</strong>
      <small>${z.vergeben} vergeben · ${z.nichtVergeben} nicht vergeben${z.ohneRic ? ` · ${z.ohneRic} ohne RIC` : ''}</small></span></button>`;
    li.querySelector('button')?.addEventListener('click', () => {
      laden(b.id);
      document.body.classList.remove('liste-offen');
    });
    ul.appendChild(li);
  }
}

function laden(id: string): void {
  const b = speicher.hole(id);
  if (!b) return;
  aktiv = b;
  gewaehlt.clear();
  filter.gruppe = filter.funktion = filter.status = filter.thwin = filter.einheit = filter.ric = filter.suche = '';
  $<HTMLInputElement>('flt-suche').value = '';
  try {
    localStorage.setItem(AKTIV_SCHLUESSEL, id);
  } catch {
    /* egal */
  }
  $<HTMLInputElement>('f-name').value = b.name;
  listeRendern();
  render();
  teilenVorbereiten();
}

// ---------- Darstellung ----------

function render(): void {
  stand = heute();
  $('f-stand').textContent = datumDe(stand);
  $('reiter-zahl').textContent = `(${zaehlen(aktive(aktiv)).dme})`;
  document.querySelectorAll<HTMLButtonElement>('.reiter-knopf').forEach((k) => k.classList.toggle('aktiv', k.dataset.reiter === reiter));
  for (const r of ['uebersicht', 'dme', 'ric', 'einstellungen'] as Reiter[]) $('ansicht-' + r).hidden = reiter !== r;
  if (reiter === 'uebersicht') uebersichtRendern();
  if (reiter === 'dme') dmeRendern();
  if (reiter === 'ric') ricRendern();
  if (reiter === 'einstellungen') einstellungenRendern();
}

function reiterWechseln(r: Reiter): void {
  reiter = r;
  try {
    localStorage.setItem(REITER_SCHLUESSEL, r);
  } catch {
    /* egal */
  }
  render();
  window.scrollTo({ top: 0 });
}

/** DME-Liste gefiltert öffnen (aus der Übersicht) */
function dmeZeigen(f: Partial<typeof filter>): void {
  filter.gruppe = f.gruppe ?? '';
  filter.funktion = f.funktion ?? '';
  filter.status = f.status ?? '';
  filter.thwin = f.thwin ?? '';
  filter.einheit = f.einheit ?? '';
  filter.ric = f.ric ?? '';
  filter.suche = f.suche ?? '';
  $<HTMLInputElement>('flt-suche').value = filter.suche;
  gewaehlt.clear();
  reiterWechseln('dme');
}

// ---------- Übersicht ----------

function gruppenTabelle(ziel: HTMLElement, titel: string, feld: 'gruppe' | 'thwin', gruppen: Gruppe[]): void {
  const mitPos = feld === 'gruppe';
  const zahl = (n: number, klasse: string): string => `<td class="${n ? klasse : ''}">${n}</td>`;
  const zeile = (g: Gruppe): string =>
    `<tr><td><button class="link-knopf" data-${feld}="${esc(g.name)}">${esc(g.name || '(ohne)')}</button>${g.bekannt ? '' : ' <span class="st st-ueber" title="nicht in der Liste der Einstellungen">!</span>'}</td>` +
    (mitPos ? `<td>${g.z.positionen}</td>` : '') +
    `<td>${g.z.dme}</td>` +
    (mitPos ? zahl(g.z.ohneDme, 'zahl-fehlt') : '') +
    zahl(g.z.thwinOffen, 'zahl-bald') +
    zahl(g.z.ohneRic, 'zahl-bald') +
    '</tr>';
  const spalten = mitPos ? 6 : 4;
  ziel.innerHTML =
    `<thead><tr><th>${esc(titel)}</th>${mitPos ? '<th>Positionen</th>' : ''}<th>DME</th>${mitPos ? '<th>ohne DME</th>' : ''}<th>Helfer THWin nicht OK</th><th>ohne RIC</th></tr></thead><tbody>` +
    (gruppen.length ? gruppen.map(zeile).join('') : `<tr><td colspan="${spalten}" class="hinweis">Keine Zeilen.</td></tr>`) +
    '</tbody>';
}

function uebersichtRendern(): void {
  const alle = aktive(aktiv);
  const z = zaehlen(alle);
  const k = $('kacheln');
  if (!alle.length) {
    k.innerHTML = `<p class="hinweis" style="grid-column:1/-1">Noch keine Zeilen. Unter „DME“ mit <strong>„+ Zeile“</strong> anlegen oder links mit <strong>„⤒ Excel einlesen“</strong> die bisherige Excel-Vorlage übernehmen.</p>`;
  } else {
    const kacheln: [string, number, string, string][] = [
      ['DME vergeben (Anzahl Melder im TZ)', z.vergeben, '', 'status:Vergeben'],
      ['DME nicht vergeben', z.nichtVergeben, '', 'status:Nicht vergeben'],
      ['Positionen ohne DME', z.ohneDme, 'st-fehlt', 'status:Ohne DME'],
      ['Zuordnung Helfer THWin nicht OK', z.thwinOffen, 'st-bald', 'thwin:nicht'],
      ['DME ohne RIC', z.ohneRic, 'st-bald', 'ric:ohne'],
    ];
    k.innerHTML = kacheln
      .map(([t, n, kl, f]) => `<button class="kachel ${kl}${n ? '' : ' leer'}" data-filter="${esc(f)}"><strong>${n}</strong><span>${esc(t)}</span></button>`)
      .join('');
  }
  const typen = Object.keys(z.typen).sort();
  $('kacheln-hinweis').textContent =
    (alle.length ? `${z.dme} DME gesamt${typen.length ? ` (${typen.map((t) => `${z.typen[t]}× ${t}`).join(', ')})` : ''}, ${z.positionen} Positionen in den Gruppen. ` : '') +
    'Als DME zählt eine Zeile mit Typ oder Seriennummer. „Helfer THWin nicht OK“ = vergebener DME, bei dem „Zuordnung Helfer THWin“ nicht „OK“ ist. Kachel, Gruppe oder Einheit antippen öffnet die passend gefilterte Liste.';
  const warn: string[] = [];
  const ohneGruppe = alle.filter((x) => x.vergeben && !aktiv.einstellungen.gruppen.includes(x.gruppe)).length;
  if (ohneGruppe) warn.push(`⚠ ${ohneGruppe} Zeile(n) ohne gültige Gruppe – bitte unter „DME“ ergänzen.`);
  const doppelt = doppelteSn(aktiv);
  if (doppelt.size) warn.push(`⚠ Seriennummer mehrfach eingetragen: ${[...doppelt].join(', ')}.`);
  const w = $('warnungen');
  w.hidden = !warn.length;
  w.innerHTML = warn.map((t) => esc(t)).join('<br>');
  if (doppelt.size) w.innerHTML = w.innerHTML.replace(/: (.*)\.$/, (_m, l: string) => ': ' + l.split(', ').map((s) => `<button class="link-knopf" data-suche="${s}">${s}</button>`).join(', ') + '.');

  gruppenTabelle($('tab-gruppe'), 'Gruppe', 'gruppe', gruppieren(aktiv));
  gruppenTabelle($('tab-thwin'), 'Einheit THWin', 'thwin', nachThwinEinheit(aktiv));

  // Verteilung: je Gruppe und Funktion die Namen
  const zeilen: string[] = [];
  for (const g of gruppieren(aktiv)) {
    const funktionen = [...new Set(g.liste.map((x) => x.funktion))];
    funktionen.forEach((fu, i) => {
      const liste = g.liste.filter((x) => x.funktion === fu);
      const namen = liste
        .map((x) => `<button class="link-knopf${hatDme(x) ? '' : ' ohne'}" data-id="${x.id}" title="${hatDme(x) ? esc([x.typ, x.sn].filter(Boolean).join(' · ')) : 'Position ohne DME'}">${esc(x.name || (hatDme(x) ? x.sn : '(frei)'))}</button>`)
        .join('');
      zeilen.push(`<tr${i === 0 && zeilen.length ? ' class="gruppe-trenner"' : ''}><td>${i === 0 ? `<strong>${esc(g.name || '(ohne)')}</strong>` : ''}</td><td>${esc(fu || '(ohne)')}</td><td class="rechts">${liste.filter(hatDme).length}</td><td><div class="namen">${namen}</div></td></tr>`);
    });
  }
  const nv = sortiert(aktiv).filter((x) => !x.vergeben);
  if (nv.length) {
    zeilen.push(
      `<tr class="gruppe-trenner"><td><strong>nicht vergeben</strong></td><td></td><td class="rechts">${nv.length}</td><td><div class="namen">${nv
        .map((x) => `<button class="link-knopf" data-id="${x.id}">${esc([x.sn || x.typ || '(ohne SN)', x.bei ? `bei ${x.bei}` : ''].filter(Boolean).join(' · '))}</button>`)
        .join('')}</div></td></tr>`
    );
  }
  $('tab-verteilung').innerHTML =
    '<thead><tr><th>Gruppe</th><th>Funk.</th><th class="rechts">DME</th><th>Helfer</th></tr></thead><tbody>' + (zeilen.join('') || '<tr><td colspan="4" class="hinweis">Keine Zeilen.</td></tr>') + '</tbody>';

  // DME je RIC
  const proRic = nachRic(aktiv);
  $('tab-ric-uebersicht').innerHTML =
    '<thead><tr><th>RIC</th><th>Bezeichnung</th><th class="rechts">DME</th><th>Helfer</th></tr></thead><tbody>' +
    (proRic.length
      ? proRic
          .map(
            (r) =>
              `<tr><td class="mono"><button class="link-knopf" data-ric="${esc(r.ric)}">${esc(r.ric)}</button></td><td>${r.bekannt ? esc(r.bezeichnung) : '<span class="st st-ueber">nicht in der RIC-Liste</span>'}</td><td class="rechts">${r.liste.length}</td><td><div class="namen">${r.liste
                .map((x) => `<button class="link-knopf" data-id="${x.id}">${esc(x.vergeben ? x.name || x.sn : `${x.sn} (nicht vergeben)`)}</button>`)
                .join('')}</div></td></tr>`
          )
          .join('')
      : '<tr><td colspan="4" class="hinweis">Noch keine RICs – unter „RIC“ die RIC-Liste anlegen.</td></tr>') +
    '</tbody>';
}

$('kacheln').addEventListener('click', (ev) => {
  const k = (ev.target as HTMLElement).closest<HTMLElement>('.kachel');
  if (!k) return;
  const [art, wert] = (k.dataset.filter ?? '').split(':');
  dmeZeigen(art === 'status' ? { status: wert ?? '' } : art === 'thwin' ? { thwin: wert ?? '' } : art === 'ric' ? { ric: '∅' } : {});
});
$('warnungen').addEventListener('click', (ev) => {
  const k = (ev.target as HTMLElement).closest<HTMLElement>('[data-suche]');
  if (k) dmeZeigen({ suche: k.dataset.suche ?? '' });
});
$('tab-gruppe').addEventListener('click', (ev) => {
  const k = (ev.target as HTMLElement).closest<HTMLElement>('[data-gruppe]');
  if (k) dmeZeigen({ gruppe: k.dataset.gruppe || '∅' });
});
$('tab-thwin').addEventListener('click', (ev) => {
  const k = (ev.target as HTMLElement).closest<HTMLElement>('[data-thwin]');
  if (k) dmeZeigen({ einheit: k.dataset.thwin || '∅' });
});
for (const id of ['tab-verteilung', 'tab-ric-uebersicht', 'tab-matrix']) {
  $(id).addEventListener('click', (ev) => {
    const ric = (ev.target as HTMLElement).closest<HTMLElement>('[data-ric]');
    if (ric) return dmeZeigen({ ric: ric.dataset.ric ?? '' });
    const z = (ev.target as HTMLElement).closest<HTMLElement>('[data-id]');
    const x = aktiv.zeilen.find((y) => y.id === z?.dataset.id);
    if (x) zeileOeffnen(x, false);
  });
}

// ---------- DME-Liste ----------

function gefiltert(): Zeile[] {
  let liste = aktive(aktiv);
  const { gruppen } = aktiv.einstellungen;
  if (filter.gruppe === '∅') liste = liste.filter((x) => x.vergeben && !gruppen.includes(x.gruppe));
  else if (filter.gruppe) liste = liste.filter((x) => x.vergeben && x.gruppe === filter.gruppe);
  if (filter.funktion) liste = liste.filter((x) => x.vergeben && x.funktion === filter.funktion);
  if (filter.status) liste = liste.filter((x) => status(x) === filter.status);
  if (filter.thwin === 'nicht') liste = liste.filter((x) => status(x) === 'Vergeben' && x.thwinHelfer !== 'OK');
  else if (filter.thwin === 'OK') liste = liste.filter((x) => x.thwinHelfer === 'OK');
  if (filter.einheit === '∅') liste = liste.filter((x) => !x.thwinEinheit);
  else if (filter.einheit) liste = liste.filter((x) => x.thwinEinheit === filter.einheit);
  if (filter.ric === '∅') liste = liste.filter((x) => (hatDme(x) || !x.vergeben) && !x.rics.length);
  else if (filter.ric) liste = liste.filter((x) => x.rics.includes(filter.ric));
  const s = filter.suche.trim().toLowerCase();
  if (s) {
    liste = liste.filter((x) =>
      [x.name, x.bei, x.gruppe, x.funktion, x.hersteller, x.typ, x.sn, x.ladestation, x.thwinEinheit, x.bemerkung, x.ricVon, ...x.rics, ...x.rics.map((r) => ricBezeichnung(aktiv, r))].some((t) =>
        t.toLowerCase().includes(s)
      )
    );
  }
  if (filter.sortierung === 'name') return liste.sort((a, b) => (a.vergeben ? a.name : a.bei).localeCompare(b.vergeben ? b.name : b.bei, 'de') || a.sn.localeCompare(b.sn));
  if (filter.sortierung === 'sn') return liste.sort((a, b) => (a.sn || '~').localeCompare(b.sn || '~', 'de', { numeric: true }));
  return sortiert(aktiv, liste);
}

const STATUS_KLASSE: Record<Status, string> = { Vergeben: 'st-ok', 'Ohne DME': 'st-fehlt', 'Nicht vergeben': 'st-bald' };

function dmeRendern(): void {
  const { gruppen, funktionen } = aktiv.einstellungen;
  const alle = aktive(aktiv);
  const ohneG = alle.some((x) => x.vergeben && !gruppen.includes(x.gruppe));
  optionen($<HTMLSelectElement>('flt-gruppe'), [['', 'alle'], ...gruppen.map((e): [string, string] => [e, e]), ...(ohneG ? [['∅', 'ohne gültige Gruppe'] as [string, string]] : [])], filter.gruppe);
  const fu = [...funktionen, ...[...new Set(alle.map((x) => x.funktion))].filter((f) => f && !funktionen.includes(f))];
  optionen($<HTMLSelectElement>('flt-funktion'), [['', 'alle'], ...fu.map((e): [string, string] => [e, e])], filter.funktion);
  optionen($<HTMLSelectElement>('flt-status'), [['', 'alle'], ...STATUS.map((s): [string, string] => [s, s])], filter.status);
  optionen($<HTMLSelectElement>('flt-thwin'), [['', 'alle'], ['OK', 'OK'], ['nicht', 'nicht OK (vergebene DME)']], filter.thwin);
  const einheiten = [...aktiv.einstellungen.thwinEinheiten, ...[...new Set(alle.map((x) => x.thwinEinheit))].filter((e) => e && !aktiv.einstellungen.thwinEinheiten.includes(e))];
  optionen($<HTMLSelectElement>('flt-einheit'), [['', 'alle'], ...einheiten.map((e): [string, string] => [e, e]), ['∅', 'ohne Angabe']], filter.einheit);
  const rics = nachRic(aktiv);
  optionen($<HTMLSelectElement>('flt-ric'), [['', 'alle'], ['∅', 'ohne RIC'], ...rics.map((r): [string, string] => [r.ric, `${r.ric}${r.bezeichnung ? ' – ' + r.bezeichnung : ''}`])], filter.ric);
  $<HTMLSelectElement>('flt-sortierung').value = filter.sortierung;

  const liste = gefiltert();
  const sichtbar = new Set(liste.map((x) => x.id));
  for (const id of [...gewaehlt]) if (!sichtbar.has(id)) gewaehlt.delete(id);
  const z = zaehlen(liste);
  $('dme-info').textContent =
    (liste.length === alle.length ? `${alle.length} Zeilen` : `${liste.length} von ${alle.length} Zeilen angezeigt`) +
    ` · ${z.dme} DME, davon ${z.vergeben} vergeben, ${z.nichtVergeben} nicht vergeben · ${z.ohneDme} Position(en) ohne DME · Zeile antippen öffnet sie, Kästchen wählen für „Umsetzen“ oder „RIC-Programmierung eintragen“.`;
  const gruppiert = filter.sortierung === 'vorlage';
  const doppelt = doppelteSn(aktiv);
  let letzteGruppe: string | null = null;
  const html: string[] = [];
  for (const x of liste) {
    const kopf = x.vergeben ? x.gruppe || '(ohne Gruppe)' : 'Im THWin verzeichnete, im Zug nicht vergebene DME';
    if (gruppiert && kopf !== letzteGruppe) {
      html.push(`<tr class="gruppe-zeile"><td></td><td colspan="9">${esc(kopf)}${x.vergeben && x.gruppe && !gruppen.includes(x.gruppe) ? ' <span class="st st-ueber" title="nicht in der Liste der Gruppen">!</span>' : ''}</td></tr>`);
      letzteGruppe = kopf;
    }
    const w = gewaehlt.has(x.id);
    const st = status(x);
    const sn = (t: string): string => (t ? `<span class="mono">${esc(t)}</span>${doppelt.has(t) ? ' <span class="st st-ueber" title="Seriennummer mehrfach eingetragen">2×</span>' : ''}` : '');
    html.push(`<tr class="klickbar${w ? ' gewaehlt' : ''}${st === 'Ohne DME' ? ' ohne-dme' : ''}" data-id="${x.id}">
      <td class="sp-wahl"><input type="checkbox" data-wahl${w ? ' checked' : ''} aria-label="auswählen"></td>
      <td>${esc(x.vergeben ? x.funktion : '')}</td>
      <td>${x.vergeben ? esc(x.name) || '<span class="klein-grau">–</span>' : x.bei ? `bei ${esc(x.bei)}` : '<span class="klein-grau">–</span>'}${!gruppiert && x.vergeben && x.gruppe ? `<span class="klein-grau">${esc(x.gruppe)}</span>` : ''}${x.bemerkung ? `<span class="klein-grau">${esc(x.bemerkung)}</span>` : ''}</td>
      <td>${esc(x.hersteller)}${x.typ ? `<span class="klein-grau">${esc(x.typ)}</span>` : ''}</td>
      <td>${sn(x.sn)}</td>
      <td class="nur-breit-zelle">${sn(x.ladestation)}</td>
      <td>${x.thwinHelfer === 'OK' ? chip('OK', 'st-ok') : x.thwinHelfer === 'Nein' ? chip('Nein', 'st-ueber') : ''}</td>
      <td>${esc(x.thwinEinheit)}</td>
      <td>${ricChips(x.rics)}${hatDme(x) && !x.rics.length ? '<span class="klein-grau">–</span>' : ''}</td>
      <td>${chip(st, STATUS_KLASSE[st])}</td></tr>`);
  }
  $('zeilen').innerHTML = html.length
    ? html.join('')
    : `<tr><td colspan="10" class="hinweis">${alle.length ? 'Keine Zeile passt zum Filter.' : 'Noch keine Zeilen – „+ Zeile“ tippen oder links „⤒ Excel einlesen“.'}</td></tr>`;
  const alleBox = $<HTMLInputElement>('alle-waehlen');
  alleBox.checked = liste.length > 0 && liste.every((x) => gewaehlt.has(x.id));
  alleBox.indeterminate = !alleBox.checked && liste.some((x) => gewaehlt.has(x.id));
  const n = gewaehlt.size;
  const bU = $<HTMLButtonElement>('btn-umsetzen');
  const bP = $<HTMLButtonElement>('btn-programmieren');
  bU.disabled = bP.disabled = !n;
  bU.textContent = n ? `⇄ Umsetzen (${n})` : '⇄ Umsetzen';
  bP.textContent = n ? `⚙ RIC-Programmierung eintragen (${n})` : '⚙ RIC-Programmierung eintragen';
}

(['gruppe', 'funktion', 'status', 'thwin', 'einheit', 'ric', 'sortierung'] as const).forEach((f) =>
  $<HTMLSelectElement>('flt-' + f).addEventListener('change', (ev) => {
    filter[f] = (ev.target as HTMLSelectElement).value;
    dmeRendern();
  })
);
$<HTMLInputElement>('flt-suche').addEventListener('input', (ev) => {
  filter.suche = (ev.target as HTMLInputElement).value;
  dmeRendern();
});
$('zeilen').addEventListener('click', (ev) => {
  const ziel = ev.target as HTMLElement;
  const id = ziel.closest<HTMLElement>('tr[data-id]')?.dataset.id;
  if (!id) return;
  if (ziel.matches('[data-wahl]') || ziel.closest('.sp-wahl')) {
    if (gewaehlt.has(id)) gewaehlt.delete(id);
    else gewaehlt.add(id);
    dmeRendern();
    return;
  }
  const x = aktiv.zeilen.find((y) => y.id === id);
  if (x) zeileOeffnen(x, false);
});
$<HTMLInputElement>('alle-waehlen').addEventListener('change', (ev) => {
  const an = (ev.target as HTMLInputElement).checked;
  for (const x of gefiltert()) {
    if (an) gewaehlt.add(x.id);
    else gewaehlt.delete(x.id);
  }
  dmeRendern();
});

// ---------- Zeile bearbeiten ----------

const dlgZeile = $<HTMLDialogElement>('dlg-zeile');
const zf = {
  vergeben: $<HTMLSelectElement>('z-vergeben'),
  gruppe: $<HTMLSelectElement>('z-gruppe'),
  funktion: $<HTMLSelectElement>('z-funktion'),
  name: $<HTMLInputElement>('z-name'),
  bei: $<HTMLInputElement>('z-bei'),
  hersteller: $<HTMLInputElement>('z-hersteller'),
  typ: $<HTMLInputElement>('z-typ'),
  sn: $<HTMLInputElement>('z-sn'),
  ladestation: $<HTMLInputElement>('z-ladestation'),
  thwinHelfer: $<HTMLSelectElement>('z-thwin-helfer'),
  thwinEinheit: $<HTMLSelectElement>('z-thwin-einheit'),
  bemerkung: $<HTMLInputElement>('z-bemerkung'),
};
let bearbeitet: Zeile | null = null;
let istNeu = false;

/** Werte aus dem Formular als (ungespeicherte) Zeile */
function formularZeile(): Zeile {
  const x = structuredClone(bearbeitet ?? neueZeile());
  Object.assign(
    x,
    zuordnungBereinigt({ vergeben: zf.vergeben.value === 'ja', gruppe: zf.gruppe.value, funktion: zf.funktion.value, name: zf.name.value, bei: zf.bei.value })
  );
  x.hersteller = zf.hersteller.value.trim();
  x.typ = zf.typ.value.trim();
  x.sn = zf.sn.value.trim();
  x.ladestation = zf.ladestation.value.trim();
  x.thwinHelfer = zf.thwinHelfer.value;
  x.thwinEinheit = zf.thwinEinheit.value;
  x.bemerkung = zf.bemerkung.value.trim();
  return x;
}

function formularAktualisieren(): void {
  const ja = zf.vergeben.value === 'ja';
  dlgZeile.querySelectorAll<HTMLElement>('[data-vergeben]').forEach((el) => (el.hidden = !ja));
  dlgZeile.querySelectorAll<HTMLElement>('[data-nicht-vergeben]').forEach((el) => (el.hidden = ja));
  const x = formularZeile();
  const umgesetzt = !istNeu && bearbeitet && !gleicheZuordnung(bearbeitet, x);
  $('z-umsetz-hinweis').textContent = umgesetzt
    ? `Zuordnung geändert: wird beim Speichern als Umsetzung am ${datumDe(heute())}${bearbeiter() ? ` durch ${bearbeiter()}` : ''} im Verlauf vermerkt. Für ein anderes Datum, eine Bemerkung oder eine freie Position „⇄ Umsetzen“ verwenden.`
    : istNeu
      ? 'Eine Position ohne DME (z. B. ein Helfer ohne Melder) einfach ohne Typ und Seriennummer speichern.'
      : 'Eine geänderte Zuordnung wird beim Speichern als Umsetzung im Verlauf vermerkt.';
  const st = status(x);
  const ric = hatDme(x) || !x.vergeben
    ? `<div class="gesamt"><small>RIC-Programmierung${x.ricVon ? ` · von ${esc(x.ricVon)}` : ''}${x.ricDatum ? ` · ${datumDe(x.ricDatum)}` : ''}</small>${
        x.rics.length
          ? `<div class="ric-chips">${ricsGeordnet(aktiv, x.rics)
              .map((r) => `<span class="ric-chip">${esc(r)}${ricBezeichnung(aktiv, r) ? ' · ' + esc(ricBezeichnung(aktiv, r)) : ''}</span>`)
              .join('')}</div>`
          : '<strong>–</strong><small>noch keine RICs eingetragen</small>'
      }</div>`
    : '<div><small>RIC-Programmierung</small><strong>–</strong><small>Position ohne DME</small></div>';
  $('z-berechnet').innerHTML = `<div><small>Status</small>${chip(st, STATUS_KLASSE[st])}</div>` + ric;
  $<HTMLButtonElement>('zeile-programmieren').hidden = istNeu || (!hatDme(x) && x.vergeben);
}

Object.values(zf).forEach((el) => {
  el.addEventListener('input', formularAktualisieren);
  el.addEventListener('change', formularAktualisieren);
});

function verlaufHtml(x: Zeile): string {
  return [...x.verlauf]
    .reverse()
    .map(
      (v) =>
        `<li><strong>${datumDe(v.datum)}</strong> ${esc(vermerkText(v, (r) => ricsGeordnet(aktiv, r)))}${v.von ? ` – ${esc(v.von)}` : ''}${v.bemerkung ? ` · ${esc(v.bemerkung)}` : ''}<span class="klein-grau">erfasst ${v.erfasst ? new Date(v.erfasst).toLocaleString('de-DE') : '–'}</span></li>`
    )
    .join('');
}

function zeileOeffnen(x: Zeile, neu: boolean): void {
  bearbeitet = structuredClone(x);
  istNeu = neu;
  const { gruppen, funktionen, thwinEinheiten } = aktiv.einstellungen;
  zf.vergeben.value = x.vergeben ? 'ja' : 'nein';
  optionen(zf.gruppe, auswahl(gruppen, x.gruppe), x.gruppe);
  optionen(zf.funktion, auswahl(funktionen, x.funktion), x.funktion);
  optionen(zf.thwinEinheit, auswahl(thwinEinheiten, x.thwinEinheit), x.thwinEinheit);
  optionen(zf.thwinHelfer, auswahl(THWIN_HELFER, x.thwinHelfer), x.thwinHelfer);
  zf.name.value = x.name;
  zf.bei.value = x.bei;
  zf.hersteller.value = x.hersteller;
  zf.typ.value = x.typ;
  zf.sn.value = x.sn;
  zf.ladestation.value = x.ladestation;
  zf.bemerkung.value = x.bemerkung;
  const vorschlaege = (f: 'hersteller' | 'typ'): string =>
    [...new Set(aktive(aktiv).map((y) => y[f]).filter(Boolean))]
      .sort()
      .map((t) => `<option value="${esc(t)}">`)
      .join('');
  $('hersteller-liste').innerHTML = vorschlaege('hersteller');
  $('typ-liste').innerHTML = vorschlaege('typ');
  $('zeile-titel').textContent = neu ? 'Neue Zeile' : zeileKurz(x);
  $('zeile-loeschen').hidden = neu;
  $('zeile-umsetzen').hidden = neu;
  const box = $<HTMLDetailsElement>('z-verlauf-box');
  box.hidden = !x.verlauf.length;
  $('z-verlauf-zahl').textContent = `(${x.verlauf.length})`;
  $('z-verlauf').innerHTML = verlaufHtml(x);
  formularAktualisieren();
  dlgZeile.showModal();
  if (neu) (x.vergeben ? zf.name : zf.sn).focus();
}

/** Übernimmt das Formular in den Bestand. Liefert die gespeicherte Zeile oder null. */
function zeileSpeichern(): Zeile | null {
  const x = formularZeile();
  if (x.vergeben && !x.funktion && !x.name && !hatDme(x)) {
    fehler(new Error('Bitte mindestens Funktion, Name, Typ oder Seriennummer eintragen.'));
    zf.name.focus();
    return null;
  }
  if (!x.vergeben && !hatDme(x)) {
    fehler(new Error('Ein nicht vergebener DME braucht mindestens Typ oder Seriennummer.'));
    zf.sn.focus();
    return null;
  }
  if (!x.pos) x.pos = naechstePos(aktiv);
  const alt = aktiv.zeilen.find((y) => y.id === x.id);
  // Geänderte Zuordnung als Umsetzung vermerken (Datum heute)
  if (alt && !gleicheZuordnung(alt, x)) {
    const ziel = zuordnungVon(x);
    Object.assign(x, zuordnungVon(alt));
    umsetzen(x, ziel, heute(), bearbeiter(), 'in der Zeile geändert');
    Object.assign(x, zuordnungBereinigt(ziel));
  }
  if (!alt || JSON.stringify({ ...alt, geaendert: '' }) !== JSON.stringify({ ...x, geaendert: '' })) {
    x.geaendert = new Date().toISOString();
    if (alt) Object.assign(alt, x);
    else aktiv.zeilen.push(x);
    speichern();
    render();
  }
  const doppelt = x.sn && aktive(aktiv).find((y) => y.id !== x.id && (y.sn === x.sn || y.ladestation === x.sn));
  if (doppelt) melden(`Hinweis: Die Seriennummer ${x.sn} steht auch bei „${zeileKurz(doppelt)}“.`, 6000);
  return alt ?? x;
}

$('zeile-ok').addEventListener('click', () => {
  const x = zeileSpeichern();
  if (!x) return;
  dlgZeile.close();
  if (!document.getElementById('toast')?.classList.contains('sichtbar')) melden(istNeu ? `Zeile „${zeileKurz(x)}“ angelegt.` : 'Gespeichert.');
});
$('zeile-abbrechen').addEventListener('click', () => dlgZeile.close());
$('zeile-loeschen').addEventListener('click', (ev) => {
  const knopf = ev.currentTarget as HTMLButtonElement;
  if (!bearbeitet || !bestaetigen(knopf, 'Wirklich löschen?')) return;
  const x = aktiv.zeilen.find((y) => y.id === bearbeitet?.id);
  if (x) {
    const jetzt = new Date().toISOString();
    x.geloescht = jetzt;
    x.geaendert = jetzt;
    gewaehlt.delete(x.id);
    speichern();
    render();
  }
  dlgZeile.close();
  melden('Zeile gelöscht.');
});
$('zeile-umsetzen').addEventListener('click', () => {
  const x = zeileSpeichern();
  if (!x) return;
  dlgZeile.close();
  umsetzenOeffnen([x.id]);
});
$('zeile-programmieren').addEventListener('click', () => {
  const x = zeileSpeichern();
  if (!x) return;
  dlgZeile.close();
  programmierenOeffnen([x.id]);
});
$('btn-zeile-neu').addEventListener('click', () => {
  const vorlage: Partial<Zeile> = { pos: naechstePos(aktiv) };
  if (filter.gruppe && filter.gruppe !== '∅') vorlage.gruppe = filter.gruppe;
  if (filter.funktion) vorlage.funktion = filter.funktion;
  if (filter.status === 'Nicht vergeben') vorlage.vergeben = false;
  zeileOeffnen(neueZeile(vorlage), true);
});

// ---------- Umsetzen ----------

const dlgU = $<HTMLDialogElement>('dlg-umsetzen');
let umsetzZiel: string[] = [];
const UNVERAENDERT = '__unveraendert__';
const uf = {
  vergeben: $<HTMLSelectElement>('u-vergeben'),
  frei: $<HTMLSelectElement>('u-frei'),
  gruppe: $<HTMLSelectElement>('u-gruppe'),
  funktion: $<HTMLSelectElement>('u-funktion'),
  name: $<HTMLInputElement>('u-name'),
  bei: $<HTMLInputElement>('u-bei'),
  behalten: $<HTMLInputElement>('u-behalten'),
};

function umfangText(ids: string[]): string {
  const ls = aktiv.zeilen.filter((x) => ids.includes(x.id));
  return ls.length === 1
    ? `${ls[0]?.sn ? `DME ${ls[0].sn}` : zeileKurz(ls[0] as Zeile)} – bisher ${zuordnungText(ls[0] as Zeile)}`
    : `${ls.length} Zeilen: ${ls.map((x) => (x.vergeben ? x.name : '') || x.sn).slice(0, 10).join(', ')}${ls.length > 10 ? ' …' : ''}`;
}

function umsetzFormular(): void {
  const ja = uf.vergeben.value === 'ja';
  const frei = !!uf.frei.value;
  dlgU.querySelectorAll<HTMLElement>('[data-u-vergeben]').forEach((el) => (el.hidden = !ja || frei));
  dlgU.querySelectorAll<HTMLElement>('[data-u-nicht]').forEach((el) => (el.hidden = ja));
  $('u-frei-feld').hidden = !ja || umsetzZiel.length !== 1 || uf.frei.options.length < 2;
  const mitPosition = aktiv.zeilen.some((x) => umsetzZiel.includes(x.id) && x.vergeben && (x.gruppe || x.funktion || x.name));
  $('u-behalten-feld').hidden = !mitPosition;
}

function umsetzenOeffnen(ids: string[]): void {
  umsetzZiel = ids;
  const ls = aktiv.zeilen.filter((x) => ids.includes(x.id));
  const eine = ls.length === 1 ? ls[0] : undefined;
  const { gruppen, funktionen } = aktiv.einstellungen;
  const mehr: [string, string][] = eine ? [] : [[UNVERAENDERT, '– unverändert –']];
  optionen(uf.gruppe, [...mehr, ...auswahl(gruppen, eine?.gruppe ?? '', '(keine)')], eine ? eine.gruppe : UNVERAENDERT);
  optionen(uf.funktion, [...mehr, ...auswahl(funktionen, eine?.funktion ?? '', '(keine)')], eine ? eine.funktion : UNVERAENDERT);
  uf.name.value = eine?.vergeben ? eine.name : '';
  uf.name.placeholder = eine ? '' : 'leer = unverändert';
  uf.bei.value = eine && !eine.vergeben ? eine.bei : '';
  uf.vergeben.value = eine && !eine.vergeben ? 'nein' : 'ja';
  const freie = freiePositionen(aktiv).filter((x) => !ids.includes(x.id));
  optionen(
    uf.frei,
    [['', '– keine (Gruppe, Funk., Name unten eintragen) –'], ...sortiert(aktiv, freie).map((x): [string, string] => [x.id, [x.gruppe || '(ohne Gruppe)', x.funktion || '–', x.name || '(ohne Name)'].join(' · ')])],
    ''
  );
  uf.behalten.checked = true;
  $('u-umfang').textContent = umfangText(ids);
  $<HTMLInputElement>('u-datum').value = heute();
  $<HTMLInputElement>('u-von').value = bearbeiter();
  $<HTMLInputElement>('u-bemerkung').value = '';
  umsetzFormular();
  dlgU.showModal();
}

[uf.vergeben, uf.frei].forEach((el) => el.addEventListener('change', umsetzFormular));
$('u-abbrechen').addEventListener('click', () => dlgU.close());
$('u-ok').addEventListener('click', () => {
  const datum = $<HTMLInputElement>('u-datum').value;
  const von = $<HTMLInputElement>('u-von').value;
  const bemerkung = $<HTMLInputElement>('u-bemerkung').value;
  if (!datum) return fehler(new Error('Bitte ein Datum eintragen.'));
  if (datum > heute()) return fehler(new Error('Das Datum der Umsetzung liegt in der Zukunft.'));
  const ja = uf.vergeben.value === 'ja';
  const behalten = !$('u-behalten-feld').hidden && uf.behalten.checked;
  const jetzt = new Date();
  let n = 0;
  let aelter = 0;
  const frei = ja && umsetzZiel.length === 1 ? aktiv.zeilen.find((x) => x.id === uf.frei.value && !x.geloescht) : undefined;
  for (const x of aktiv.zeilen) {
    if (!umsetzZiel.includes(x.id) || x.geloescht) continue;
    if (frei) {
      if (!aufPosition(aktiv, x, frei, behalten, datum, von, bemerkung, jetzt) && !gleicheZuordnung(x, frei)) aelter++;
      n++;
      continue;
    }
    const ziel: Zuordnung = ja
      ? {
          vergeben: true,
          gruppe: uf.gruppe.value === UNVERAENDERT ? x.gruppe : uf.gruppe.value,
          funktion: uf.funktion.value === UNVERAENDERT ? x.funktion : uf.funktion.value,
          name: umsetzZiel.length > 1 && !uf.name.value.trim() ? x.name : uf.name.value,
          bei: '',
        }
      : { vergeben: false, gruppe: '', funktion: '', name: '', bei: uf.bei.value };
    if (gleicheZuordnung(x, ziel)) continue;
    const alt = zuordnungVon(x);
    const altPos = x.pos;
    if (umsetzen(x, ziel, datum, von, bemerkung, jetzt)) {
      if (behalten && (alt.gruppe !== x.gruppe || alt.funktion !== x.funktion || !x.vergeben)) bisherigeBehalten(aktiv, alt, altPos, jetzt);
      if (x.vergeben && (alt.gruppe !== x.gruppe || alt.funktion !== x.funktion)) x.pos = naechstePos(aktiv);
    } else aelter++;
    n++;
  }
  bearbeiterMerken(von);
  gewaehlt.clear();
  speichern();
  render();
  dlgU.close();
  melden(
    n
      ? `${n} Zeile${n === 1 ? '' : 'n'} umgesetzt (${datumDe(datum)}).` + (aelter ? ` Bei ${aelter} war bereits eine jüngere Umsetzung vermerkt – nur im Verlauf nachgetragen.` : '')
      : 'Keine Änderung – die Zuordnung ist bereits so.',
    6000
  );
});
$('btn-umsetzen').addEventListener('click', () => umsetzenOeffnen([...gewaehlt]));

// ---------- RIC-Programmierung eintragen ----------

const dlgPr = $<HTMLDialogElement>('dlg-programmieren');
let progZiel: string[] = [];

function programmierenOeffnen(ids: string[]): void {
  const ls = aktiv.zeilen.filter((x) => ids.includes(x.id) && (hatDme(x) || !x.vergeben));
  if (!ls.length) return fehler(new Error('Keine der gewählten Zeilen hat einen DME (Typ oder Seriennummer).'));
  const liste = aktiv.einstellungen.rics;
  const weitere = ricsGeordnet(aktiv, [...new Set(ls.flatMap((x) => x.rics))].filter((r) => !liste.some((k) => k.ric === r)));
  if (!liste.length && !weitere.length) return fehler(new Error('Die RIC-Liste ist leer – bitte zuerst unter „RIC“ die RICs eintragen oder einlesen.'));
  progZiel = ls.map((x) => x.id);
  const gemeinsam = (r: string): boolean => ls.every((x) => x.rics.includes(r));
  $('pr-rics').innerHTML = [...liste, ...weitere.map((ric) => ({ ric, bezeichnung: '(nicht in der RIC-Liste)' }))]
    .map((r) => `<label><input type="checkbox" value="${esc(r.ric)}"${gemeinsam(r.ric) ? ' checked' : ''}><span class="mono">${esc(r.ric)}</span><span>${esc(r.bezeichnung)}</span></label>`)
    .join('');
  const ohne = ids.length - ls.length;
  $('pr-umfang').textContent =
    (ls.length === 1 ? `${ls[0]?.sn ? `DME ${ls[0].sn} – ` : ''}${zuordnungText(ls[0] as Zeile)}` : `${ls.length} DME – angehakt sind die RICs, die alle gewählten DME schon haben.`) +
    (ohne ? ` ${ohne} gewählte Zeile(n) ohne DME werden übersprungen.` : '');
  $<HTMLInputElement>('pr-datum').value = heute();
  $<HTMLInputElement>('pr-von').value = bearbeiter();
  $<HTMLInputElement>('pr-bemerkung').value = '';
  dlgPr.showModal();
}

$('pr-abbrechen').addEventListener('click', () => dlgPr.close());
$('pr-ok').addEventListener('click', () => {
  const rics = [...$('pr-rics').querySelectorAll<HTMLInputElement>('input:checked')].map((i) => i.value);
  const datum = $<HTMLInputElement>('pr-datum').value;
  const von = $<HTMLInputElement>('pr-von').value;
  if (!datum) return fehler(new Error('Bitte ein Datum eintragen.'));
  if (datum > heute()) return fehler(new Error('Das Datum der Programmierung liegt in der Zukunft.'));
  let n = 0;
  let aelter = 0;
  const jetzt = new Date();
  for (const x of aktiv.zeilen) {
    if (!progZiel.includes(x.id) || x.geloescht) continue;
    if (!programmieren(x, rics, datum, von, $<HTMLInputElement>('pr-bemerkung').value, jetzt)) aelter++;
    n++;
  }
  bearbeiterMerken(von);
  gewaehlt.clear();
  speichern();
  render();
  dlgPr.close();
  melden(
    `RIC-Programmierung (${rics.length} RIC${rics.length === 1 ? '' : 's'}) am ${datumDe(datum)} für ${n} DME eingetragen.` +
      (aelter ? ` Bei ${aelter} war bereits eine jüngere Programmierung eingetragen – nur im Verlauf vermerkt.` : ''),
    6000
  );
});
$('btn-programmieren').addEventListener('click', () => programmierenOeffnen([...gewaehlt]));

// ---------- RIC-Liste und Matrix ----------

function einstellungenGeaendert(): void {
  aktiv.einstellungen.geaendert = new Date().toISOString();
  speichern();
}

function ricRendern(): void {
  const alle = aktive(aktiv);
  const liste = aktiv.einstellungen.rics;
  $('ric-liste').innerHTML = liste.length
    ? liste
        .map((r, i) => {
          const n = alle.filter((x) => x.rics.includes(r.ric)).length;
          return `<tr data-i="${i}"><td><input data-feld="ric" value="${esc(r.ric)}" aria-label="RIC" class="mono"></td>
          <td><input data-feld="bezeichnung" value="${esc(r.bezeichnung)}" aria-label="Bezeichnung"></td>
          <td>${n ? `<button class="link-knopf" data-ric="${esc(r.ric)}">${n}</button>` : '0'}</td>
          <td><button class="knopf-flach" data-hoch title="nach oben"${i ? '' : ' disabled'}>▲</button><button class="knopf-flach gefahr" data-weg title="${n ? 'Wird noch verwendet' : 'Entfernen'}"${n ? ' disabled' : ''}>✕</button></td></tr>`;
        })
        .join('')
    : '<tr><td colspan="4" class="hinweis">Noch keine RICs. Unten eintragen oder oben „⤒ RIC-Liste einlesen“.</td></tr>';

  const rics = ricsGeordnet(aktiv, [...new Set([...liste.map((r) => r.ric), ...alle.flatMap((x) => x.rics)])]);
  const dme = sortiert(aktiv).filter((x) => hatDme(x) || !x.vergeben);
  $('matrix-hinweis').textContent = `${dme.length} DME × ${rics.length} RICs. Zeile antippen öffnet den DME, RIC antippen zeigt die DME mit diesem RIC.`;
  $('tab-matrix').innerHTML = rics.length && dme.length
    ? `<thead><tr><th>Funk.</th><th>Name / bei</th><th>Seriennummer</th>${rics
        .map((r) => `<th class="ric-sp" title="${esc(ricBezeichnung(aktiv, r) || 'nicht in der RIC-Liste')}"><button class="link-knopf" data-ric="${esc(r)}">${esc(r)}</button></th>`)
        .join('')}<th>Programmiert am</th><th>von</th></tr></thead><tbody>` +
      dme
        .map(
          (x) => `<tr class="klickbar" data-id="${x.id}"><td>${esc(x.vergeben ? x.funktion : 'n. v.')}</td><td>${esc(x.vergeben ? x.name : x.bei)}</td><td class="mono">${esc(x.sn)}</td>${rics
            .map((r) => `<td class="ric-sp${x.rics.includes(r) ? ' an' : ''}">${x.rics.includes(r) ? '✓' : ''}</td>`)
            .join('')}<td class="mono">${datumDe(x.ricDatum)}</td><td>${esc(x.ricVon)}</td></tr>`
        )
        .join('') +
      '</tbody>'
    : `<tbody><tr><td class="hinweis">${rics.length ? 'Noch keine DME.' : 'Noch keine RICs.'}</td></tr></tbody>`;
}

$('ric-liste').addEventListener('change', (ev) => {
  const el = ev.target as HTMLInputElement;
  const i = Number(el.closest<HTMLElement>('tr')?.dataset.i);
  const r = aktiv.einstellungen.rics[i];
  if (!r) return;
  if (el.dataset.feld === 'bezeichnung') r.bezeichnung = el.value.trim();
  else if (el.dataset.feld === 'ric') {
    const neu = el.value.trim();
    if (!neu || aktiv.einstellungen.rics.some((x, j) => j !== i && x.ric === neu)) {
      fehler(new Error('Der RIC fehlt oder ist schon vorhanden.'));
      el.value = r.ric;
      return;
    }
    const alt = r.ric;
    r.ric = neu;
    const jetzt = new Date().toISOString();
    let n = 0;
    for (const x of aktive(aktiv)) {
      if (!x.rics.includes(alt)) continue;
      x.rics = x.rics.map((y) => (y === alt ? neu : y));
      x.geaendert = jetzt;
      n++;
    }
    if (n) melden(`RIC geändert – bei ${n} DME angepasst (ohne Eintrag im Verlauf).`);
  } else return;
  einstellungenGeaendert();
  ricRendern();
});
$('ric-liste').addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.dataset.ric) return dmeZeigen({ ric: b.dataset.ric });
  const i = Number(b.closest<HTMLElement>('tr')?.dataset.i);
  const liste = aktiv.einstellungen.rics;
  if (Number.isNaN(i)) return;
  if (b.hasAttribute('data-hoch') && i > 0) [liste[i - 1], liste[i]] = [liste[i] as Ric, liste[i - 1] as Ric];
  else if (b.hasAttribute('data-weg')) {
    if (!bestaetigen(b, 'Entfernen?')) return;
    liste.splice(i, 1);
  } else return;
  einstellungenGeaendert();
  ricRendern();
});
function ricHinzu(): void {
  const ric = $<HTMLInputElement>('ric-neu').value.trim();
  const bez = $<HTMLInputElement>('ric-neu-bez').value.trim();
  if (!ric) return;
  if (aktiv.einstellungen.rics.some((r) => r.ric === ric)) return fehler(new Error('Diesen RIC gibt es schon.'));
  aktiv.einstellungen.rics.push({ ric, bezeichnung: bez });
  $<HTMLInputElement>('ric-neu').value = '';
  $<HTMLInputElement>('ric-neu-bez').value = '';
  einstellungenGeaendert();
  ricRendern();
  $<HTMLInputElement>('ric-neu').focus();
}
$('btn-ric-neu').addEventListener('click', ricHinzu);
for (const id of ['ric-neu', 'ric-neu-bez']) $(id).addEventListener('keydown', (ev) => (ev as KeyboardEvent).key === 'Enter' && ricHinzu());
$<HTMLInputElement>('ric-import').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const datei = input.files?.[0];
  input.value = '';
  if (!datei) return;
  void datei
    .text()
    .then((t) => {
      const neu = ricListeAusText(t);
      if (!neu.length) throw new Error('In der Datei wurden keine RICs gefunden (je Zeile: RIC; Bezeichnung).');
      let hinzu = 0;
      let geaendert = 0;
      for (const r of neu) {
        const da = aktiv.einstellungen.rics.find((x) => x.ric === r.ric);
        if (!da) {
          aktiv.einstellungen.rics.push(r);
          hinzu++;
        } else if (r.bezeichnung && da.bezeichnung !== r.bezeichnung) {
          da.bezeichnung = r.bezeichnung;
          geaendert++;
        }
      }
      einstellungenGeaendert();
      ricRendern();
      melden(`RIC-Liste eingelesen: ${hinzu} neu, ${geaendert} Bezeichnung(en) aktualisiert, ${neu.length - hinzu - geaendert} unverändert.`, 6000);
    })
    .catch(fehler);
});

// ---------- Einstellungen ----------

type ListenFeld = 'gruppen' | 'funktionen' | 'thwinEinheiten';
const LISTEN: ListenFeld[] = ['gruppen', 'funktionen', 'thwinEinheiten'];
const FELD: Record<ListenFeld, 'gruppe' | 'funktion' | 'thwinEinheit'> = { gruppen: 'gruppe', funktionen: 'funktion', thwinEinheiten: 'thwinEinheit' };

/** Anzahl der Verwendungen eines Listenwerts */
const verwendet = (feld: ListenFeld, wert: string): number => aktive(aktiv).filter((x) => x[FELD[feld]] === wert).length;

function einstellungenRendern(): void {
  for (const feld of LISTEN) {
    $('liste-' + feld).innerHTML = aktiv.einstellungen[feld]
      .map((e, i) => {
        const n = verwendet(feld, e);
        return `<li data-i="${i}"><input value="${esc(e)}" aria-label="${esc(e)}"><small>${n} Zeile${n === 1 ? '' : 'n'}</small>
        <button class="knopf-flach" data-hoch title="nach oben"${i ? '' : ' disabled'}>▲</button>
        <button class="knopf-flach gefahr" data-weg title="${n ? 'Wird noch verwendet' : 'Entfernen'}"${n ? ' disabled' : ''}>✕</button></li>`;
      })
      .join('');
  }
}

for (const feld of LISTEN) {
  const ul = $('liste-' + feld);
  ul.addEventListener('change', (ev) => {
    const el = ev.target as HTMLInputElement;
    const i = Number(el.closest<HTMLElement>('li')?.dataset.i);
    const liste = aktiv.einstellungen[feld];
    const alt = liste[i];
    const neu = el.value.trim();
    if (alt === undefined || alt === neu) return;
    if (!neu || liste.some((e, j) => j !== i && e === neu)) {
      fehler(new Error('Der Name fehlt oder ist schon vergeben.'));
      el.value = alt;
      return;
    }
    liste[i] = neu;
    const jetzt = new Date().toISOString();
    let n = 0;
    for (const x of aktive(aktiv)) {
      if (x[FELD[feld]] !== alt) continue;
      x[FELD[feld]] = neu;
      x.geaendert = jetzt;
      n++;
    }
    einstellungenGeaendert();
    einstellungenRendern();
    if (n) melden(`Umbenannt – ${n} Zeile${n === 1 ? '' : 'n'} angepasst.`);
  });
  ul.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('button');
    const i = Number(b?.closest<HTMLElement>('li')?.dataset.i);
    const liste = aktiv.einstellungen[feld];
    if (!b || Number.isNaN(i)) return;
    if (b.hasAttribute('data-hoch') && i > 0) [liste[i - 1], liste[i]] = [liste[i] as string, liste[i - 1] as string];
    else if (b.hasAttribute('data-weg')) {
      if (!bestaetigen(b, 'Entfernen?')) return;
      liste.splice(i, 1);
    } else return;
    einstellungenGeaendert();
    einstellungenRendern();
  });
}
document.querySelectorAll<HTMLButtonElement>('[data-hinzu]').forEach((b) => {
  const feld = b.dataset.hinzu as ListenFeld;
  const eingabe = document.querySelector<HTMLInputElement>(`[data-neu="${feld}"]`);
  const hinzu = (): void => {
    const name = eingabe?.value.trim() ?? '';
    if (!name || !eingabe) return;
    if (aktiv.einstellungen[feld].includes(name)) return fehler(new Error('Diesen Eintrag gibt es schon.'));
    aktiv.einstellungen[feld].push(name);
    eingabe.value = '';
    einstellungenGeaendert();
    einstellungenRendern();
  };
  b.addEventListener('click', hinzu);
  eingabe?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') hinzu();
  });
});

// ---------- Kopf ----------

$<HTMLInputElement>('f-name').addEventListener('input', (ev) => {
  aktiv.name = (ev.target as HTMLInputElement).value;
  speichern();
});
document.querySelectorAll<HTMLButtonElement>('.reiter-knopf').forEach((k) => k.addEventListener('click', () => reiterWechseln(k.dataset.reiter as Reiter)));

$('btn-neu').addEventListener('click', () => {
  if (istLeer(aktiv)) {
    $<HTMLInputElement>('f-name').focus();
    return;
  }
  const b = leererBestand();
  speicher.speichere(b);
  laden(b.id);
  reiterWechseln('uebersicht');
  $<HTMLInputElement>('f-name').focus();
});
$('btn-liste').addEventListener('click', () => document.body.classList.toggle('liste-offen'));

// ---------- Einlesen (Link, QR-Code, App-Datei, PDF, Excel) ----------


function istLeer(b: Bestand): boolean {
  return !b.name.trim() && !b.zeilen.length && !b.einstellungen.rics.length;
}

/** Ein noch leerer, unbenannter Bestand (z. B. beim ersten Start angelegt) wird beim Einlesen nicht gebraucht. */
function leerenEntfernen(ausser: string): void {
  if (aktiv.id !== ausser && istLeer(aktiv)) speicher.loesche(aktiv.id);
}

/** Übernimmt einen eingelesenen Bestand: neu anlegen oder mit der vorhandenen Fassung zusammenführen. */
function uebernehmen(ein: Bestand, zeigen = true): string {
  const hier = speicher.hole(ein.id);
  let text: string;
  if (!hier) {
    speicher.speichere(ein, false);
    text = `„${bezeichnung(ein)}“ übernommen (${zaehlen(aktive(ein)).dme} DME).`;
  } else {
    const r = zusammenfuehren(hier, ein);
    if (gleich(r.bestand, hier)) text = `„${bezeichnung(hier)}“ ist bereits auf dem neuesten Stand.`;
    else {
      speicher.speichere(r.bestand, false);
      text = `„${bezeichnung(r.bestand)}“ zusammengeführt: ${r.neu} neu, ${r.aktualisiert} aktualisiert.`;
    }
  }
  if (zeigen) {
    leerenEntfernen(ein.id);
    laden(ein.id);
    ordnerPlanen();
  } else if (ein.id === aktiv.id) {
    const b = speicher.hole(ein.id);
    if (b) aktiv = b;
  }
  return text;
}

async function dateiEinlesen(datei: File): Promise<void> {
  const bytes = new Uint8Array(await datei.arrayBuffer());
  const istPdf = datei.type === 'application/pdf' || /\.pdf$/i.test(datei.name) || new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-';
  let text: string | null;
  if (istPdf) {
    text = await datenAuslesen(bytes, PDF_DATEN_DME);
    if (!text) throw new Error('Diese PDF enthält keine Daten der App DME (nur PDFs aus dieser App lassen sich einlesen).');
  } else if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    throw new Error('Das ist eine Excel-Datei – bitte über „⤒ Excel einlesen“ übernehmen.');
  } else text = new TextDecoder().decode(bytes);
  const liste = dateiLesen(text);
  const texte = liste.map((b, i) => uebernehmen(b, i === liste.length - 1));
  melden(texte.join(' '), 8000);
}

async function excelEinlesen(datei: File): Promise<void> {
  melden('Excel-Datei wird gelesen …');
  const name = datei.name.replace(/\.xlsx$/i, '').replace(/[_]+/g, ' ').trim();
  const r = await excelLesen(await datei.arrayBuffer(), name);
  speicher.speichere(r.bestand);
  leerenEntfernen(r.bestand.id);
  laden(r.bestand.id);
  ordnerPlanen();
  reiterWechseln('uebersicht');
  melden(
    `Excel übernommen: ${zaehlen(aktive(r.bestand)).dme} DME in ${aktive(r.bestand).length} Zeilen` +
      (r.bestand.einstellungen.rics.length ? `, ${r.bestand.einstellungen.rics.length} RICs` : '') +
      (r.verlauf ? `, ${r.verlauf} Verlaufseinträge` : '') +
      ` als neue Übersicht „${bezeichnung(r.bestand)}“. Bezeichnung oben bei Bedarf anpassen.`,
    9000
  );
}

$<HTMLInputElement>('datei-import').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const datei = input.files?.[0];
  input.value = '';
  if (datei) dateiEinlesen(datei).catch(fehler);
});
$<HTMLInputElement>('excel-import').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const datei = input.files?.[0];
  input.value = '';
  if (datei) excelEinlesen(datei).catch(fehler);
});

// ---------- Ausgabe: PDF, Excel, App-Datei ----------

async function pdfBlob(b = aktiv): Promise<Blob> {
  const bytes = await pdfErzeugen(b);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}

const btnPdf = $<HTMLButtonElement>('btn-pdf');
btnPdf.addEventListener('click', () => void mitKnopf(btnPdf, async () => herunterladen(await pdfBlob(), dateiName(aktiv, '.pdf'))));
const btnDrucken = $<HTMLButtonElement>('btn-drucken');
btnDrucken.addEventListener('click', () => {
  // Fenster sofort öffnen (sonst blockiert der Browser das Pop-up), PDF danach hineinladen
  const w = window.open('', '_blank');
  void mitKnopf(btnDrucken, async () => {
    try {
      const blob = await pdfBlob();
      const url = URL.createObjectURL(blob);
      if (w) w.location.href = url;
      else herunterladen(blob, dateiName(aktiv, '.pdf'));
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (e) {
      w?.close();
      throw e;
    }
  });
});

const btnExcel = $<HTMLButtonElement>('btn-excel');
btnExcel.addEventListener('click', () => void mitKnopf(btnExcel, async () => herunterladen(await excelErzeugen(aktiv), dateiName(aktiv, '.xlsx'))));

const appDatei = (b = aktiv): Blob => new Blob([dateiInhalt([b])], { type: 'application/json' });
$('btn-datei').addEventListener('click', () => herunterladen(appDatei(), dateiName(aktiv, ordner.ENDUNG)));

// Teilen über das Teilen-Menü des Geräts (Web Share API): navigator.share() muss unmittelbar aus dem Klick heraus
// aufgerufen werden – deshalb wird die PDF vorab im Hintergrund erzeugt. Chrome & Co. teilen nur bestimmte
// Dateitypen; .json gehört nicht dazu, Text (.txt) schon. Der Inhalt ist in beiden Fällen dieselbe App-Datei.
const teilenMoeglich = typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
function teilbar(f: File): boolean {
  try {
    return teilenMoeglich && navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
}
const pdfTeilbar = teilbar(new File(['%PDF'], 'test.pdf', { type: 'application/pdf' }));
function teilbareAppDatei(blob: Blob, basis: string): File | null {
  for (const f of [new File([blob], basis + ordner.ENDUNG, { type: 'application/json' }), new File([blob], basis + '.dme.txt', { type: 'text/plain' })]) {
    if (teilbar(f)) return f;
  }
  return null;
}
const appDateiTeilbar = !!teilbareAppDatei(new Blob(['{}']), 'test');

const standSchluessel = (b: Bestand): string => `${b.id}:${b.geaendert}:${heute()}`;
let fertigePdf: { schluessel: string; blob: Blob } | null = null;
let teilenZeit = 0;

function teilenVorbereiten(): void {
  if (!pdfTeilbar) return;
  clearTimeout(teilenZeit);
  teilenZeit = window.setTimeout(() => {
    const b = aktiv;
    const schluessel = standSchluessel(b);
    if (fertigePdf?.schluessel === schluessel) return;
    pdfBlob(b)
      .then((blob) => {
        if (standSchluessel(aktiv) === schluessel) fertigePdf = { schluessel, blob };
      })
      .catch(() => undefined);
  }, 800);
}

function teilenAbgelehnt(e: unknown, blob: Blob, name: string, was: string): void {
  if ((e as Error).name === 'AbortError') return;
  herunterladen(blob, name);
  melden(`Teilen wurde vom Browser abgelehnt – ${was} gespeichert.`, 6000);
}

const btnPdfTeilen = $<HTMLButtonElement>('btn-pdf-teilen');
btnPdfTeilen.hidden = !pdfTeilbar;
btnPdfTeilen.addEventListener('click', () => {
  const bereit = fertigePdf?.schluessel === standSchluessel(aktiv) ? fertigePdf.blob : null;
  const name = dateiName(aktiv, '.pdf');
  if (bereit) {
    // ohne vorheriges await – sonst verfällt die Nutzeraktion
    navigator.share({ files: [new File([bereit], name, { type: 'application/pdf' })], title: `DME ${bezeichnung(aktiv)}` }).catch((e: unknown) => teilenAbgelehnt(e, bereit, name, 'PDF'));
    return;
  }
  void mitKnopf(btnPdfTeilen, async () => {
    herunterladen(await pdfBlob(), name);
    melden('Die PDF war noch nicht fertig vorbereitet – sie wurde gespeichert.', 6000);
  });
});

const btnDateiTeilen = $<HTMLButtonElement>('btn-datei-teilen');
btnDateiTeilen.hidden = !appDateiTeilbar;
btnDateiTeilen.addEventListener('click', () => {
  const blob = appDatei();
  const datei = teilbareAppDatei(blob, dateiName(aktiv, ''));
  if (!datei) {
    herunterladen(blob, dateiName(aktiv, ordner.ENDUNG));
    return;
  }
  navigator.share({ files: [datei], title: `DME ${bezeichnung(aktiv)}` }).catch((e: unknown) => teilenAbgelehnt(e, blob, dateiName(aktiv, ordner.ENDUNG), 'App-Datei'));
});

// ---------- Link & QR ----------

let qrCodes: string[] = [];
let qrIndex = 0;

function qrZeigen(): void {
  $('qr').innerHTML = qrSvg(qrCodes[qrIndex] ?? '');
  $('qr-blaettern').hidden = qrCodes.length < 2;
  $('qr-stand').textContent = `Code ${qrIndex + 1} von ${qrCodes.length}`;
}

$('btn-teilen').addEventListener('click', () => {
  try {
    qrCodes = qrInhalte(aktiv);
    qrIndex = 0;
    $<HTMLTextAreaElement>('link').value = linkFuer(aktiv);
    $('teilen-umfang').textContent =
      (qrCodes.length > 1 ? `QR-Code: verteilt auf ${qrCodes.length} Codes – alle nacheinander einlesen.` : 'QR-Code: die ganze Übersicht in einem Code.') +
      ' Der Verlauf ist nur im Link und in App-Datei/PDF enthalten, nicht im QR-Code. Stand jetzt – spätere Änderungen bitte erneut weitergeben.';
    qrZeigen();
    $<HTMLDialogElement>('dlg-teilen').showModal();
  } catch (e) {
    fehler(e);
  }
});
$('qr-zurueck').addEventListener('click', () => {
  qrIndex = (qrIndex - 1 + qrCodes.length) % qrCodes.length;
  qrZeigen();
});
$('qr-weiter').addEventListener('click', () => {
  qrIndex = (qrIndex + 1) % qrCodes.length;
  qrZeigen();
});
$('btn-link-kopieren').addEventListener('click', () => {
  const t = $<HTMLTextAreaElement>('link').value;
  navigator.clipboard.writeText(t).then(
    () => melden('Link kopiert.'),
    () => {
      $<HTMLTextAreaElement>('link').select();
      melden('Bitte den markierten Link kopieren.');
    }
  );
});
const btnLinkTeilen = $<HTMLButtonElement>('btn-link-teilen');
btnLinkTeilen.hidden = !('share' in navigator);
btnLinkTeilen.addEventListener('click', () => {
  navigator.share({ title: `DME ${bezeichnung(aktiv)}`, url: $<HTMLTextAreaElement>('link').value }).catch(() => undefined);
});
const btnQrPng = $<HTMLButtonElement>('btn-qr-png');
btnQrPng.addEventListener('click', () =>
  void mitKnopf(btnQrPng, () => qrPngSpeichern(qrCodes[qrIndex] ?? '', dateiName(aktiv, qrCodes.length > 1 ? ` QR ${qrIndex + 1} von ${qrCodes.length}.png` : ' QR.png')))
);
const btnQrPdf = $<HTMLButtonElement>('btn-qr-pdf');
btnQrPdf.addEventListener('click', () =>
  void mitKnopf(btnQrPdf, async () => {
    const bytes = await qrPdf(qrCodes, `DME ${bezeichnung(aktiv)}`);
    herunterladen(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), dateiName(aktiv, ' QR-Codes.pdf'));
  })
);

// ---------- Löschen und Sicherung ----------

$('btn-loeschen').addEventListener('click', () => {
  $('loeschen-name').textContent = bezeichnung(aktiv);
  void ordner.status().then((s) => ($('loeschen-ordner').hidden = s !== 'verbunden'));
  $<HTMLDialogElement>('dlg-loeschen').showModal();
});
$('loeschen-abbrechen').addEventListener('click', () => $<HTMLDialogElement>('dlg-loeschen').close());
$('loeschen-sichern').addEventListener('click', () => $('btn-datei').click());
$('loeschen-ok').addEventListener('click', () => {
  const weg = aktiv;
  speicher.loesche(weg.id);
  void ordner.loeschen(weg).catch(() => undefined);
  $<HTMLDialogElement>('dlg-loeschen').close();
  let b = speicher.alle()[0];
  if (!b) {
    b = leererBestand();
    speicher.speichere(b);
  }
  laden(b.id);
  melden('Übersicht gelöscht.');
});

$('btn-alle-sichern').addEventListener('click', () => {
  herunterladen(new Blob([dateiInhalt(speicher.alle())], { type: 'application/json' }), `DME Sicherung ${heute()}${ordner.ENDUNG}`);
});

// ---------- Ordner auf dem PC ----------

let ordnerZeit = 0;
let letzterAbgleich = 0;
let zuletztGeschrieben = '';

async function ordnerUi(): Promise<void> {
  if (!ordner.ordnerMoeglich()) {
    $('ordner-status').textContent = 'Ablage in einem Ordner auf dem PC ist nur in Chrome oder Edge am PC möglich. Bitte regelmäßig „Alle als Datei sichern“.';
    ['btn-ordner', 'btn-ordner-erlauben', 'btn-ordner-abgleich', 'btn-ordner-trennen'].forEach((id) => ($(id).hidden = true));
    return;
  }
  const s = await ordner.status();
  const name = ordner.ordnerName() || 'Ordner';
  $('btn-ordner').hidden = s === 'verbunden' || s === 'erneut-erlauben';
  $('btn-ordner-erlauben').hidden = s !== 'erneut-erlauben';
  $('btn-ordner-abgleich').hidden = s !== 'verbunden';
  $('btn-ordner-trennen').hidden = s === 'keiner';
  $('ordner-status').textContent =
    s === 'verbunden'
      ? `📁 Ordner „${name}“ verbunden – jede Änderung wird dort als App-Datei gespeichert.${zuletztGeschrieben ? ` Zuletzt gespeichert ${zuletztGeschrieben}.` : ''}`
      : s === 'erneut-erlauben'
        ? `📁 Ordner „${name}“: Zugriff nach dem Neustart bitte wieder erlauben.`
        : s === 'verweigert'
          ? `📁 Zugriff auf „${name}“ wurde verweigert – Ordner neu wählen.`
          : 'Kein Ordner gewählt. Optional: Ordner auf dem PC wählen, in dem jede Übersicht automatisch als Datei gespeichert wird.';
  $('kopf-hinweis').textContent = s === 'verbunden' ? `Daten lokal und im Ordner „${name}“` : 'Daten bleiben lokal auf diesem Gerät';
}

function ordnerPlanen(): void {
  clearTimeout(ordnerZeit);
  ordnerZeit = window.setTimeout(() => {
    const b = speicher.hole(aktiv.id);
    if (!b || istLeer(b)) return;
    ordner
      .schreiben(b)
      .then((ok) => {
        if (!ok) return;
        zuletztGeschrieben = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        void ordnerUi();
      })
      .catch((e: unknown) => {
        $('ordner-status').textContent = '⚠ Speichern im Ordner fehlgeschlagen: ' + (e instanceof Error ? e.message : String(e));
      });
  }, 800);
}

/** Dateien im Ordner einlesen, mit dem Browser zusammenführen und den Stand zurückschreiben. */
async function ordnerAbgleich(still = false): Promise<void> {
  if ((await ordner.status()) !== 'verbunden') return;
  letzterAbgleich = Date.now();
  const { bestaende, fehler: f } = await ordner.lesen();
  const texte: string[] = [];
  for (const b of bestaende) {
    const vorher = speicher.hole(b.id);
    const t = uebernehmen(b, false);
    if (!vorher || !gleich(vorher, speicher.hole(b.id) ?? vorher)) texte.push(t);
  }
  // Ein leerer, unbenannter Bestand (Start ohne Daten) wird durch die Bestände aus dem Ordner ersetzt
  if (bestaende.length && istLeer(aktiv) && !bestaende.some((b) => b.id === aktiv.id)) {
    speicher.loesche(aktiv.id);
    const erster = speicher.hole(bestaende[0]?.id ?? '');
    if (erster) aktiv = erster;
  }
  const imOrdner = new Map(bestaende.map((b) => [b.id, b]));
  for (const b of speicher.alle()) {
    const datei = imOrdner.get(b.id);
    if (!istLeer(b) && (!datei || !gleich(datei, b))) await ordner.schreiben(b);
  }
  zuletztGeschrieben = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  laden(aktiv.id);
  await ordnerUi();
  if (texte.length || f.length) melden(['Aus dem Ordner: ' + (texte.join(' ') || 'nichts Neues.'), ...f.map((x) => '⚠ ' + x)].join(' '), 9000);
  else if (!still) melden('Ordner abgeglichen – alles auf dem neuesten Stand.');
}

const btnOrdner = $<HTMLButtonElement>('btn-ordner');
btnOrdner.addEventListener('click', () =>
  void mitKnopf(btnOrdner, async () => {
    if (!(await ordner.waehlen())) return;
    await ordnerAbgleich(true);
    melden(`Ordner „${ordner.ordnerName()}“ verbunden – die Übersichten werden dort gespeichert.`, 6000);
  })
);
const btnErlauben = $<HTMLButtonElement>('btn-ordner-erlauben');
btnErlauben.addEventListener('click', () =>
  void mitKnopf(btnErlauben, async () => {
    if (await ordner.erlauben()) await ordnerAbgleich();
    else await ordnerUi();
  })
);
const btnAbgleich = $<HTMLButtonElement>('btn-ordner-abgleich');
btnAbgleich.addEventListener('click', () => void mitKnopf(btnAbgleich, () => ordnerAbgleich()));
$('btn-ordner-trennen').addEventListener('click', (ev) => {
  if (!bestaetigen(ev.currentTarget as HTMLButtonElement, 'Wirklich trennen?')) return;
  void ordner.trennen().then(() => {
    zuletztGeschrieben = '';
    void ordnerUi();
    melden('Ordner getrennt. Die Dateien im Ordner bleiben erhalten.');
  });
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - letzterAbgleich > 30_000) void ordnerAbgleich(true).catch(() => undefined);
});

// ---------- QR-Code einlesen ----------

const sammler = new TeileSammler();
const gefunden = new Map<string, Bestand>();
const teilStand = new Map<string, string>();
const leser = new KameraLeser($<HTMLVideoElement>('qrl-video'), (t) => codeVerarbeiten(t));
let letzterCode = '';

function qrlStatus(text: string, istFehler = false): void {
  const s = $('qrl-status');
  s.textContent = text;
  s.classList.toggle('fehler', istFehler);
}

function qrlListe(): void {
  const ul = $('qrl-liste');
  ul.innerHTML = '';
  for (const [, t] of teilStand) ul.insertAdjacentHTML('beforeend', `<li>▦ <span>${esc(t)}</span></li>`);
  for (const b of gefunden.values()) ul.insertAdjacentHTML('beforeend', `<li>✓ <span>${esc(bezeichnung(b))} (${zaehlen(aktive(b)).dme} DME)</span></li>`);
  $<HTMLButtonElement>('qrl-uebernehmen').disabled = !gefunden.size;
}

function teilAufnehmen(t: Teilstueck): void {
  const r = sammler.hinzu(t);
  if (r.bestand) {
    teilStand.delete(t.kennung);
    gefunden.set(r.bestand.id, r.bestand);
    qrlStatus(`Alle ${r.n} Codes gelesen: ${bezeichnung(r.bestand)}.`);
    if (leser.aktiv) leserStoppen();
  } else {
    teilStand.set(t.kennung, `Mehrteiliger Code: ${r.vorhanden} von ${r.n} gelesen`);
    qrlStatus(`Code ${t.i} von ${t.n} gelesen – weiter mit dem nächsten.`);
  }
  qrlListe();
}

function codeVerarbeiten(text: string): void {
  if (text === letzterCode) return;
  letzterCode = text;
  try {
    const g = lesen(text);
    if (g.art === 'bestand') {
      gefunden.set(g.bestand.id, g.bestand);
      qrlStatus(`Gelesen: ${bezeichnung(g.bestand)}.`);
      if (leser.aktiv) leserStoppen();
      qrlListe();
    } else teilAufnehmen(g.teil);
  } catch {
    qrlStatus('Kein Code der App DME.', true);
  }
}

function leserStoppen(): void {
  leser.stoppen();
  $('qrl-kamera').hidden = true;
  $('qrl-kamera-btn').textContent = '📷 Kamera starten';
}

function qrLesenOeffnen(): void {
  gefunden.clear();
  teilStand.clear();
  letzterCode = '';
  qrlStatus('');
  qrlListe();
  $('qrl-kamera-btn').hidden = !kameraVerfuegbar();
  $<HTMLDialogElement>('dlg-qr-lesen').showModal();
}

$('btn-qr-lesen').addEventListener('click', qrLesenOeffnen);
$('qrl-kamera-btn').addEventListener('click', () => {
  if (leser.aktiv) {
    leserStoppen();
    return;
  }
  $('qrl-kamera').hidden = false;
  $('qrl-kamera-btn').textContent = '■ Kamera stoppen';
  leser.starten().catch((e: unknown) => {
    leserStoppen();
    qrlStatus('Kamera nicht verfügbar: ' + (e instanceof Error ? e.message : String(e)), true);
  });
});
$<HTMLInputElement>('qrl-datei').addEventListener('change', (ev) => {
  const input = ev.target as HTMLInputElement;
  const dateien = [...(input.files ?? [])];
  input.value = '';
  void (async () => {
    for (const d of dateien) {
      const t = await codeAusDatei(d).catch(() => null);
      if (t) codeVerarbeiten(t);
      else qrlStatus(`In „${d.name}“ wurde kein QR-Code gefunden.`, true);
    }
  })();
});

// ---------- Handy als Scanner (PC-Seite) ----------

let empfaenger: Empfaenger | null = null;

function handyStatus(text: string, art: 'ok' | 'fehler' | '' = ''): void {
  const s = $('qrl-handy-status');
  s.textContent = text;
  s.className = 'qrl-status' + (art ? ' ' + art : '');
}

function handyBeenden(): void {
  empfaenger?.beenden();
  empfaenger = null;
  $('qrl-handy').hidden = true;
  $('qrl-handy-btn').hidden = false;
}

async function handyKoppeln(): Promise<void> {
  if (leser.aktiv) leserStoppen();
  $('qrl-handy').hidden = false;
  $('qrl-handy-btn').hidden = true;
  $('qrl-handy-qr').innerHTML = '';
  handyStatus('Verbindung wird vorbereitet …');
  try {
    empfaenger = await empfangen({
      verbunden: (g) => handyStatus(`✓ Handy verbunden (${g}) – QR-Codes jetzt mit dem Handy scannen.`, 'ok'),
      getrennt: () => handyStatus('Handy getrennt. Zum erneuten Verbinden den Code noch einmal scannen.'),
      fehler: (t) => handyStatus(t, 'fehler'),
      code: (text) => {
        letzterCode = '';
        codeVerarbeiten(text);
        const st = $('qrl-status');
        return { ok: !st.classList.contains('fehler'), text: st.textContent || 'Übertragen.' };
      },
    });
    $('qrl-handy-qr').innerHTML = qrSvg(scannerAdresse(empfaenger.kennung));
    handyStatus('Warte auf das Handy …');
  } catch (e) {
    handyStatus(e instanceof Error ? e.message : String(e), 'fehler');
  }
}

$('qrl-handy-btn').addEventListener('click', () => void handyKoppeln());
$('qrl-handy-ende').addEventListener('click', handyBeenden);

// ---------- Scanner-Modus (Handy-Seite) ----------

let sender: Sender | null = null;
let fsLeser: KameraLeser | null = null;
let fsLetzter = '';

function fsStatus(text: string, art: 'ok' | 'fehler' | '' = ''): void {
  const s = $('fs-status');
  s.textContent = text;
  s.className = 'qrl-status' + (art ? ' ' + art : '');
}

function fsKameraStarten(): void {
  if (!fsLeser || fsLeser.aktiv) return;
  $('fs-kamera').hidden = false;
  $('fs-kamera-btn').hidden = true;
  fsLeser.starten().catch((e: unknown) => {
    $('fs-kamera').hidden = true;
    $('fs-kamera-btn').hidden = false;
    fsStatus('Kamera nicht verfügbar: ' + (e instanceof Error ? e.message : String(e)), 'fehler');
  });
}

function scannerModus(kennung: string): void {
  $<HTMLDialogElement>('dlg-fernscanner').showModal();
  fsLeser = new KameraLeser($<HTMLVideoElement>('fs-video'), (text) => {
    if (text === fsLetzter || !sender) return;
    fsLetzter = text;
    sender.senden(text);
    fsStatus('Gesendet – warte auf den PC …');
  });
  verbinden(kennung, {
    verbunden: () => {
      fsStatus('✓ Mit dem PC verbunden – QR-Code vor die Kamera halten.', 'ok');
      fsKameraStarten();
    },
    getrennt: () => {
      fsStatus('Verbindung zum PC beendet.', 'fehler');
      fsLeser?.stoppen();
    },
    fehler: (t) => fsStatus(t, 'fehler'),
    antwort: (ok, text) => {
      fsStatus(`${ok ? '✓' : '⚠'} PC: ${text}`, ok ? 'ok' : 'fehler');
      $('fs-liste').insertAdjacentHTML('afterbegin', `<li>${ok ? '✓' : '⚠'} <span>${esc(text)}</span></li>`);
      if (navigator.vibrate) navigator.vibrate(ok ? 80 : [60, 60, 60]);
      if (!ok) setTimeout(() => (fsLetzter = ''), 2500);
    },
  })
    .then((s) => (sender = s))
    .catch((e: unknown) => fsStatus(e instanceof Error ? e.message : String(e), 'fehler'));
}

$('fs-kamera-btn').addEventListener('click', fsKameraStarten);
$('fs-ende').addEventListener('click', () => {
  fsLeser?.stoppen();
  sender?.beenden();
  sender = null;
  history.replaceState(null, '', location.pathname + location.search);
  $<HTMLDialogElement>('dlg-fernscanner').close();
});
$<HTMLDialogElement>('dlg-fernscanner').addEventListener('cancel', (ev) => ev.preventDefault());

const dlgQr = $<HTMLDialogElement>('dlg-qr-lesen');
dlgQr.addEventListener('close', () => {
  leserStoppen();
  handyBeenden();
});
$('qrl-abbrechen').addEventListener('click', () => dlgQr.close());
$('qrl-uebernehmen').addEventListener('click', () => {
  const liste = [...gefunden.values()];
  const texte = liste.map((b, i) => uebernehmen(b, i === liste.length - 1));
  dlgQr.close();
  melden(texte.join(' '), 7000);
});

// ---------- Start ----------

async function speicherHinweis(): Promise<void> {
  const d = await speicher.dauerhaftAnfordern();
  $('speicher-dauerhaft').textContent =
    d === 'ja'
      ? '💾 Browser-Speicher: dauerhaft – der Browser löscht die Daten nicht von sich aus.'
      : d === 'nein'
        ? '💾 Browser-Speicher: nicht dauerhaft zugesagt. Zusätzlich einen Ordner wählen oder regelmäßig als Datei sichern.'
        : '💾 Daten im Browser-Speicher. Zusätzlich einen Ordner wählen oder regelmäßig als Datei sichern.';
}

function start(): void {
  const liste = speicher.alle();
  const gemerkt = localStorage.getItem(AKTIV_SCHLUESSEL);
  const r = localStorage.getItem(REITER_SCHLUESSEL);
  if (r === 'dme' || r === 'ric' || r === 'einstellungen' || r === 'uebersicht') reiter = r;
  let b = liste.find((e) => e.id === gemerkt) ?? liste[0];
  if (!b) {
    b = leererBestand();
    speicher.speichere(b);
  }
  laden(b.id);

  // Handy als Scanner für einen PC: #scanner=…
  const scannerKennung = scannerKennungAusAdresse(location.hash);
  if (scannerKennung) scannerModus(scannerKennung);

  // Weitergabe per Link: #b=… (komplett) oder #q=… (Teil eines mehrteiligen QR-Codes)
  const hash = location.hash;
  if (/#[bq]=/.test(hash)) {
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const g = lesen(hash);
      if (g.art === 'bestand') melden(uebernehmen(g.bestand), 7000);
      else {
        qrLesenOeffnen();
        teilAufnehmen(g.teil);
      }
    } catch (e) {
      fehler(e);
    }
  }

  void speicherHinweis();
  void ordner
    .gemerkterOrdner()
    .then(() => ordnerUi())
    .then(() => ordnerAbgleich(true))
    .catch((e: unknown) => ($('ordner-status').textContent = '⚠ ' + (e instanceof Error ? e.message : String(e))));

  // Tageswechsel: Stand neu anzeigen
  setInterval(() => {
    if (heute() !== stand) {
      listeRendern();
      render();
    }
  }, 60_000);
}

start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => undefined);
}

