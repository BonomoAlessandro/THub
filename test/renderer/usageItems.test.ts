import { describe, expect, it } from 'vitest';
import {
  LIMITS_NOTE,
  NO_DATA_TEXT,
  SEGMENTS,
  filledSegments,
  fitLevel,
  formatCost,
  formatRemaining,
  formatTime,
  usageBarItems,
  usageLimits,
  usageTooltip,
  type UsageBarItem,
  type UsageLimitItem,
} from '../../src/renderer/usage/usageItems';
import type { AccountLimits, TabUsage } from '../../src/shared/types';

// Verbrauch in Claude-Tabs (Ticket 38): Limits mit Mini-Balken und Reset, Uhrzeiten, Kosten und der Tooltip, wie
// Verbrauchsbalken und Fuss der Seitenleiste (Ticket 77) sie zeigen, dazu die Zeile des Balkens mit ihren Stufen. Die
// Zeiten stehen in der Zeit des Rechners, auf dem die Tests laufen; deshalb entstehen sie hier aus lokalen
// Kalenderangaben.

/** Freitag, 27. November 2026, 13:30 Uhr (lokale Zeit). */
const NOW = new Date(2026, 10, 27, 13, 30).getTime();
const at = (day: number, hours: number, minutes = 0) => new Date(2026, 10, day, hours, minutes).getTime();
/** Das geschützte Leerzeichen zwischen Zahl und Prozent. */
const NBSP = String.fromCharCode(0xa0);

const OPUS: TabUsage = { modelId: 'claude-opus-5-5', modelName: 'Opus 5.5', costUsd: 4.1234 };
const LIMITS: AccountLimits = {
  session: { usedPercent: 38, resetsAt: at(27, 15, 40) },
  week: { usedPercent: 21.4, resetsAt: at(30, 9, 0) },
  extra: [],
  reportedAt: at(27, 13, 12),
  tabId: 'tab-1',
  tabName: 'api',
};

/** Die Limits als Text, wie man sie im Fuss liest; Mini-Balken als ▰▱. */
function line(items: UsageLimitItem[]): string {
  return items
    .map((item) => {
      const bar = `${'▰'.repeat(item.segments)}${'▱'.repeat(SEGMENTS - item.segments)}`;
      const flags = `${item.warn ? ' [Warnung]' : ''}${item.expired ? ' [gedämpft]' : ''}`;
      return `${item.label} ${bar} ${item.percent}${item.resetTime ? `  ${item.resetTime}` : ''}${flags}`;
    })
    .join(' │ ')
    .replaceAll(NBSP, ' ');
}

describe('Verbrauch (Ticket 38): Limits', () => {
  it('Session und Woche mit Mini-Balken, Prozent und dem Zeitpunkt des Resets', () => {
    expect(line(usageLimits(LIMITS, NOW))).toBe('Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 %  15:40 │ Woche ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %  Mo 09:00');
  });

  describe('Reset als Uhrzeit', () => {
    it.each([
      ['am selben Tag', at(27, 15, 40), '15:40'],
      ['am selben Tag kurz vor Mitternacht', at(27, 23, 59), '23:59'],
      ['über Mitternacht am nächsten Tag', at(28, 0, 40), 'Sa 00:40'],
      ['an einem anderen Tag', at(30, 9, 0), 'Mo 09:00'],
      ['in sechs Tagen', at(3 + 30, 8, 5), 'Do 08:05'],
      ['ab einer Woche mit Datum', at(4 + 30, 9, 0), '4.12. 09:00'],
    ])('%s', (_label, time, text) => {
      expect(formatTime(time, NOW)).toBe(text);
    });

    it('über Mitternacht gesehen: kurz vor Mitternacht steht der Wochentag, danach nur noch die Uhrzeit', () => {
      const reset = at(28, 0, 40);

      expect(formatTime(reset, at(27, 23, 50))).toBe('Sa 00:40');
      expect(formatTime(reset, at(28, 0, 1))).toBe('00:40');
    });
  });

  describe('Mini-Balken mit 12 Segmenten', () => {
    it.each([
      [0, 0],
      [0.4, 1],
      [21, 3],
      [38, 5],
      [50, 6],
      [90, 11],
      [99.6, 11],
      [100, 12],
    ])('%s %% füllt %s Segmente', (percent, filled) => {
      expect(filledSegments(percent)).toBe(filled);
    });

    it('ab 90 % ist das Limit hervorgehoben', () => {
      const items = usageLimits({ ...LIMITS, session: { usedPercent: 90, resetsAt: at(27, 15, 40) } }, NOW);

      expect(line(items)).toContain('Session ▰▰▰▰▰▰▰▰▰▰▰▱ 90 %  15:40 [Warnung]');
      expect(line(usageLimits({ ...LIMITS, week: { usedPercent: 100 } }, NOW))).toContain('Woche ▰▰▰▰▰▰▰▰▰▰▰▰ 100 % [Warnung]');
      expect(line(usageLimits({ ...LIMITS, session: { usedPercent: 89.4 } }, NOW))).not.toContain('[Warnung]');
    });

    it('nach dem Reset 0 %, gedämpft und ohne Reset, nicht hervorgehoben', () => {
      const expired = { ...LIMITS, session: { usedPercent: 97, resetsAt: at(27, 13, 0) } };

      expect(line(usageLimits(expired, NOW))).toContain('Session ▱▱▱▱▱▱▱▱▱▱▱▱ 0 % [gedämpft]');
    });
  });

  it('Kosten mit zwei Nachkommastellen', () => {
    expect(formatCost(4.1234)).toBe('$4.12');
    expect(formatCost(0)).toBe('$0.00');
    expect(formatCost(0.015)).toBe('$0.01');
    expect(formatCost(12.5)).toBe('$12.50');
    expect(formatCost(1234.567)).toBe('$1234.57');
  });

  it('ohne Stand (etwa ohne Abo) keine Limits; gemeldet ist nur, was Claude nennt', () => {
    expect(usageLimits(null, NOW)).toEqual([]);
    expect(line(usageLimits({ ...LIMITS, session: undefined }, NOW))).toBe('Woche ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %  Mo 09:00');
  });

  it('Effort-Level (Ticket 57) im Tooltip gleich nach dem Modell, mit dem Befehl zum Ändern; ohne Level keine Zeile', () => {
    const rows = usageTooltip({ ...OPUS, effort: 'high' }, null, NOW).rows;

    expect(rows.map((r) => `${r.label}: ${r.value}`)).toEqual([
      'Modell: claude-opus-5-5',
      'Effort: high · ändern mit /effort',
      'API: $4.12 für diese Session',
    ]);
    expect(usageTooltip(OPUS, null, NOW).rows.map((r) => r.label)).toEqual(['Modell', 'API']);
    expect(usageTooltip({ effort: 'high' }, null, NOW).rows).toEqual([]);
  });
});

/** Die Zeile des Verbrauchsbalkens als Text, wie man sie liest; Mini-Balken als ▰▱. */
function barLine(items: UsageBarItem[]): string {
  return items
    .map((item) => {
      switch (item.kind) {
        case 'model':
          return `✱${item.name ? ` ${item.name}` : ''}${item.effort ? ` · ${item.effort}` : ''}`;
        case 'limit': {
          const bar = item.segments === undefined ? '' : ` ${'▰'.repeat(item.segments)}${'▱'.repeat(SEGMENTS - item.segments)}`;
          const flags = `${item.warn ? ' [Warnung]' : ''}${item.expired ? ' [gedämpft]' : ''}`;
          return `${item.label}${bar} ${item.percent}${item.reset ? `  ${item.reset}` : ''}${flags}`;
        }
        case 'cost':
          return `API ${item.value}`;
        case 'note':
          return item.text;
      }
    })
    .join(' │ ')
    .replaceAll(NBSP, ' ');
}

describe('Verbrauchsbalken (Ticket 38): Zeile', () => {
  it('zeigt Modell, Session mit Reset, Kosten und Woche mit Reset, wie im Ticket', () => {
    expect(barLine(usageBarItems(OPUS, LIMITS, NOW))).toBe(
      '✱ Opus 5.5 │ Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 %  Reset 15:40 │ API $4.12 │ Woche ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %  Reset Mo 09:00',
    );
  });

  it('die Limits kommen aus `usageLimits`: ab 90 % hervorgehoben, nach dem Reset 0 %, gedämpft und ohne Reset', () => {
    const limits = { ...LIMITS, session: { usedPercent: 97, resetsAt: at(27, 13, 0) }, week: { usedPercent: 90, resetsAt: at(30, 9, 0) } };
    expect(barLine(usageBarItems(OPUS, limits, NOW))).toBe(
      '✱ Opus 5.5 │ Session ▱▱▱▱▱▱▱▱▱▱▱▱ 0 % [gedämpft] │ API $4.12 │ Woche ▰▰▰▰▰▰▰▰▰▰▰▱ 90 %  Reset Mo 09:00 [Warnung]',
    );
  });

  describe('schmales Fenster', () => {
    it('zuerst entfallen die Resets, dann die Mini-Balken, zuletzt die Kosten; Modell und Prozente bleiben', () => {
      expect([1, 2, 3].map((level) => barLine(usageBarItems(OPUS, LIMITS, NOW, level as 1 | 2 | 3)))).toEqual([
        '✱ Opus 5.5 │ Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 % │ API $4.12 │ Woche ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %',
        '✱ Opus 5.5 │ Session 38 % │ API $4.12 │ Woche 21 %',
        '✱ Opus 5.5 │ Session 38 % │ Woche 21 %',
      ]);
    });

    it('nimmt die erste Stufe, die passt; passt keine, die knappste', () => {
      const widths = [620, 520, 430, 360];

      expect(fitLevel(widths, 900)).toBe(0);
      expect(fitLevel(widths, 620)).toBe(0);
      expect(fitLevel(widths, 619)).toBe(1);
      expect(fitLevel(widths, 450)).toBe(2);
      expect(fitLevel(widths, 400)).toBe(3);
      expect(fitLevel(widths, 100)).toBe(3);
    });
  });

  describe('Effort-Level (Ticket 57)', () => {
    const HIGH: TabUsage = { ...OPUS, effort: 'high' };

    it('steht hinter dem Modell und bleibt auf jeder Stufe für ein schmales Fenster', () => {
      expect([0, 1, 2, 3].map((level) => barLine(usageBarItems(HIGH, LIMITS, NOW, level as 0 | 1 | 2 | 3)))).toEqual([
        '✱ Opus 5.5 · high │ Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 %  Reset 15:40 │ API $4.12 │ Woche ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %  Reset Mo 09:00',
        '✱ Opus 5.5 · high │ Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 % │ API $4.12 │ Woche ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %',
        '✱ Opus 5.5 · high │ Session 38 % │ API $4.12 │ Woche 21 %',
        '✱ Opus 5.5 · high │ Session 38 % │ Woche 21 %',
      ]);
    });

    it('nie ohne Modell; allein zählt es nicht als Angabe', () => {
      expect(barLine(usageBarItems({ effort: 'high' }, null, NOW))).toBe('✱ │ Noch keine Angaben von Claude');
      expect(barLine(usageBarItems({ effort: 'high', costUsd: 1 }, null, NOW))).toBe('✱ │ API $1.00');
    });
  });

  describe('ohne Daten', () => {
    it('ganz ohne Angaben: gedämpft „Noch keine Angaben von Claude“', () => {
      expect(usageBarItems(undefined, null, NOW)).toEqual([{ kind: 'model' }, { kind: 'note', text: NO_DATA_TEXT }]);
      expect(barLine(usageBarItems(undefined, null, NOW))).toBe('✱ │ Noch keine Angaben von Claude');
    });

    it('ohne Abo (keine Limits): nur Modell und Kosten', () => {
      expect(barLine(usageBarItems(OPUS, null, NOW))).toBe('✱ Opus 5.5 │ API $4.12');
    });

    it('ein Claude-Tab ohne eigene Meldung (frisch gestartet, pausiert): die Limits, aber weder Modell noch Kosten', () => {
      expect(barLine(usageBarItems(undefined, LIMITS, NOW))).toBe(
        '✱ │ Session ▰▰▰▰▰▱▱▱▱▱▱▱ 38 %  Reset 15:40 │ Woche ▰▰▰▱▱▱▱▱▱▱▱▱ 21 %  Reset Mo 09:00',
      );
    });
  });
});

describe('Verbrauch (Ticket 38): Tooltip', () => {
  it('nennt Modell-Kennung, Restzeit bis zu jedem Reset, den Stand und woher die Limits kommen', () => {
    const tooltip = usageTooltip(OPUS, LIMITS, NOW, 'api neu');

    expect(tooltip.rows.map((r) => `${r.label}: ${r.value}`.replaceAll(NBSP, ' '))).toEqual([
      'Modell: claude-opus-5-5',
      'API: $4.12 für diese Session',
      'Session: 38 % · Reset 15:40, noch 2 h 10 min',
      'Woche: 21 % · Reset Mo 09:00, noch 2 Tage 19 h',
      'Stand: 13:12 aus Tab „api neu“',
    ]);
    expect(tooltip.note).toBe(LIMITS_NOTE);
  });

  it('weitere Limits und ein Ausgabenlimit, ein abgelaufener Reset, der gespeicherte Name des Tabs', () => {
    const limits: AccountLimits = {
      ...LIMITS,
      session: { usedPercent: 97, resetsAt: at(27, 13, 0) },
      extra: [
        { key: 'seven_day_opus', usedPercent: 12, resetsAt: at(30, 9, 0) },
        { key: 'spend_limit', usedPercent: 42, usedUsd: 21, limitUsd: 50 },
        { key: 'neu_unbekannt', usedPercent: 5 },
      ],
    };

    const rows = usageTooltip(undefined, limits, NOW).rows.map((r) => `${r.label}: ${r.value}`.replaceAll(NBSP, ' '));

    expect(rows).toEqual([
      'Session: 0 % · zurückgesetzt, neuer Stand mit der nächsten Antwort',
      'Woche: 21 % · Reset Mo 09:00, noch 2 Tage 19 h',
      'Woche Opus: 12 % · Reset Mo 09:00, noch 2 Tage 19 h',
      'Ausgabenlimit: 42 % ($21.00 von $50.00)',
      'neu_unbekannt: 5 %',
      'Stand: 13:12 aus Tab „api“',
    ]);
  });

  it('ohne Angaben bzw. ohne Abo erklärt er, was fehlt', () => {
    expect(usageTooltip(undefined, null, NOW)).toEqual({ rows: [], note: 'Noch keine Angaben von Claude.' });
    expect(usageTooltip(OPUS, null, NOW).note).toBe('Ohne Abo meldet Claude keine Limits.');
  });

  it.each([
    [at(27, 13, 30) + 30_000, 'noch 1 min'],
    [at(27, 14, 15), 'noch 45 min'],
    [at(27, 15, 30), 'noch 2 h'],
    [at(28, 14, 0), 'noch 1 Tag'],
    [at(27, 13, 30), 'vorbei'],
  ])('Restzeit bis %s: %s', (time, text) => {
    expect(formatRemaining(time, NOW)).toBe(text);
  });
});
