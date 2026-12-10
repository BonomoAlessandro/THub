import { describe, expect, it } from 'vitest';
import { fitScale, GuestScreen, MIN_GUEST_FONT, scaledFontSize } from '../../src/renderer/remote/guestScreen';
import { makeTerminal, resizeInOrder, stateDiff, terminalState, writeAsync } from '../support/terminalState';

// Die Ansicht eines entfernten Terminals beim Gast (Ticket 66), ohne DOM: Skalierung als reine Rechnung, dazu die Ansicht
// mit dem echten Browser-Paket von xterm.js in Node.

describe('Skalierung beim Zuschauen', () => {
  const area = { width: 800, height: 600 };

  it('passt: nicht verkleinert, nie vergrössert', () => {
    expect(fitScale({ width: 800, height: 600 }, area)).toBe(1);
    expect(fitScale({ width: 400, height: 300 }, area)).toBe(1);
    expect(scaledFontSize(14, 1)).toBe(14);
  });

  it('zu breit: so weit verkleinert, dass die Breite passt', () => {
    expect(fitScale({ width: 1600, height: 300 }, area)).toBe(0.5);
    expect(scaledFontSize(14, 0.5)).toBe(7);
  });

  it('zu hoch: so weit verkleinert, dass die Höhe passt', () => {
    expect(fitScale({ width: 400, height: 900 }, area)).toBeCloseTo(2 / 3);
    expect(scaledFontSize(14, 2 / 3)).toBe(9);
  });

  it('beides: nach der knapperen Richtung', () => {
    expect(fitScale({ width: 1000, height: 1200 }, area)).toBe(0.5);
    expect(fitScale({ width: 1600, height: 750 }, area)).toBe(0.5);
  });

  it('nie unter die kleinste Schrift; ohne Fläche oder Inhalt unverändert', () => {
    expect(scaledFontSize(14, 0.1)).toBe(MIN_GUEST_FONT);
    expect(fitScale({ width: 0, height: 0 }, area)).toBe(1);
    expect(fitScale({ width: 900, height: 700 }, { width: 0, height: 0 })).toBe(1);
  });
});

describe('Ansicht aus dem Bild', () => {
  it('setzt die Grösse des Bilds, verwirft die Fokusmeldung beim Aufbau, meldet echte Eingaben und beantwortet nichts', async () => {
    const term = makeTerminal('browser', 80, 24);
    const inputs: string[] = [];
    const screen = new GuestScreen(term, (d) => inputs.push(d));
    await new Promise<void>((resolve) =>
      screen.show({ cols: 50, rows: 10, seq: 7, data: 'Bild\x1b[?1004h\x1b[?1000h\x1b[?1006h' }, resolve),
    );
    expect([term.cols, term.rows]).toEqual([50, 10]);
    expect(term.modes.sendFocusMode).toBe(true);
    // Das Browser-Paket meldete beim Einschalten von ?1004 den Fokus; das ist keine Eingabe.
    expect(inputs).toEqual([]);
    // Anfragen in der Ausgabe danach beantwortet der Spiegel beim Gastgeber, nie die Ansicht.
    screen.apply([{ seq: 8, data: '\x1b[c\x1b[6n\x1b]11;?\x07' }]);
    await writeAsync(term, '');
    expect(inputs).toEqual([]);
    // Ein Klick geht als SGR-Mausmeldung über onData.
    term._core.coreMouseService.triggerMouseEvent({ col: 2, row: 1, x: 0, y: 0, button: 0, action: 1, ctrl: false, alt: false, shift: false });
    expect(inputs).toEqual(['\x1b[<0;3;2M']);
    screen.dispose();
    term.dispose();
  });

  it('ändert die Grösse an derselben Stelle der Ausgabe wie der Gastgeber', async () => {
    const term = makeTerminal('browser', 80, 24);
    const screen = new GuestScreen(term);
    screen.show({ cols: 100, rows: 10, seq: 1, data: '' });
    const resized: string[] = [];
    screen.apply(
      [
        { seq: 2, data: `${'\x1b[5;90HX'}` },
        { seq: 3, cols: 60, rows: 10 },
        { seq: 4, data: 'Ende' },
      ],
      () => resized.push(`${term.cols}x${term.rows}`),
    );
    await writeAsync(term, '');
    expect(resized).toEqual(['60x10']);
    // Wie ein Terminal, das die neue Grösse erst nach dem X bekam: Das X steht noch, umbrochen, „Ende“ danach.
    const reference = makeTerminal('browser', 100, 10);
    await writeAsync(reference, '\x1b[5;90HX');
    await resizeInOrder(reference, 60, 10);
    await writeAsync(reference, 'Ende');
    expect(stateDiff(terminalState(reference), terminalState(term))).toEqual([]);
    screen.dispose();
    term.dispose();
    reference.dispose();
  });
});
