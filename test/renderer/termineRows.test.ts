import { describe, expect, it } from 'vitest';
import { changedTermine, termineRows } from '../../src/renderer/tasks/termineRows';

// Die Termine der aufgeklappten Aufgabe (Ticket 51) als reine Funktionen: welche Zeilen das Feld zeigt, wie sie heissen,
// ob „+ Termin“ dasteht, und welche Liste eine Änderung an den Kern schickt. Das Markup dazu prüft `tasksEdit.test.ts`,
// den Fokus nach Enter die Test-App.

const MO = '2026-12-07';
const MI = '2026-12-09T09:00';
const FR = '2026-12-11';

/** Die Zeilen kurz: Beschriftung und Wert, gedämpft mit „(vorbei)“. */
function rows(termine: string[], adding = false, past: string[] = []): string[] {
  return termineRows(termine, past, adding).rows.map((r) => `${r.label}: ${r.value ?? 'leer'}${r.past ? ' (vorbei)' : ''}`);
}

describe('Zeilen', () => {
  it('ohne Termin eine leere Zeile „Termin“, ohne „+ Termin“', () => {
    expect(rows([])).toEqual(['Termin: leer']);
    expect(termineRows([], [], false).canAdd).toBe(false);
    // „+ Termin“ öffnet hier nichts Zusätzliches: Die leere Zeile steht schon da.
    expect(rows([], true)).toEqual(['Termin: leer']);
  });

  it('ein Termin heisst „Termin“, darunter „+ Termin“', () => {
    expect(rows([MO])).toEqual([`Termin: ${MO}`]);
    expect(termineRows([MO], [], false).canAdd).toBe(true);
  });

  it('mehrere heissen „Termin 1“, „Termin 2“ usw.', () => {
    expect(rows([MO, MI, FR])).toEqual([`Termin 1: ${MO}`, `Termin 2: ${MI}`, `Termin 3: ${FR}`]);
  });

  it('„+ Termin“ öffnet eine leere Zeile dahinter; die Zeilen werden dann gezählt, und der Knopf fehlt', () => {
    expect(rows([MO], true)).toEqual([`Termin 1: ${MO}`, 'Termin 2: leer']);
    expect(termineRows([MO], [], true).canAdd).toBe(false);
  });

  it('Schlüssel: der Termin selbst, die leere Zeile „neu“', () => {
    expect(termineRows([MO, MI], [], true).rows.map((r) => r.key)).toEqual([MO, MI, 'neu']);
  });

  it('quittierte vergangene Termine sind gedämpft', () => {
    expect(rows([MO, MI], false, [MO])).toEqual([`Termin 1: ${MO} (vorbei)`, `Termin 2: ${MI}`]);
  });

  it('ab zehn Terminen fehlt „+ Termin“', () => {
    const ten = Array.from({ length: 10 }, (_, i) => `2026-12-${String(i + 10).padStart(2, '0')}`);

    expect(termineRows(ten, [], false).canAdd).toBe(false);
    expect(termineRows(ten.slice(1), [], false).canAdd).toBe(true);
  });
});

describe('Liste nach einer Änderung', () => {
  it('Ändern ersetzt den Termin der Zeile; die Liste ist sortiert', () => {
    expect(changedTermine([MO, MI], MO, '2026-12-10')).toEqual([MI, '2026-12-10']);
    expect(changedTermine([MO, MI], MI, '2026-12-09T10:00')).toEqual([MO, '2026-12-09T10:00']);
  });

  it('Entfernen (ein geleertes Datum) nimmt ihn heraus, auch den letzten', () => {
    expect(changedTermine([MO, MI], MO, null)).toEqual([MI]);
    expect(changedTermine([MO], MO, null)).toEqual([]);
  });

  it('die leere Zeile fügt einen an, an seiner Stelle', () => {
    expect(changedTermine([MO, FR], null, MI)).toEqual([MO, MI, FR]);
    expect(changedTermine([], null, MO)).toEqual([MO]);
  });

  it('ein Wert, den es schon gibt, steht einmal da', () => {
    expect(changedTermine([MO, MI], null, MO)).toBeNull();
    expect(changedTermine([MO, MI], MI, MO)).toEqual([MO]);
  });

  it('ohne Änderung nichts (`null`): gleicher Wert, leere Zeile ohne Datum', () => {
    expect(changedTermine([MO, MI], MO, MO)).toBeNull();
    expect(changedTermine([MO], null, null)).toBeNull();
  });
});
