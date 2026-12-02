import { describe, expect, it } from 'vitest';
import { startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import type { McpClient, ToolCallResult } from '../support/mcpClient';

// Die Aufgaben-Werkzeuge (Ticket 42) über echte MCP-Aufrufe an /mcp, mit steuerbarer Uhr. Die Zeiten stehen in der Zeit
// des Rechners, auf dem die Tests laufen; deshalb entstehen sie aus lokalen Kalenderangaben. Die Woche geht von Montag
// 30.11. bis Sonntag 06.12.2026.

/** Dienstag, 1. Dezember 2026, 10:15 Uhr (lokale Zeit). */
const NOW = new Date(2026, 11, 1, 10, 15).getTime();
const JETZT = 'Jetzt: Di 01.12.2026 10:15';

async function setup(options: TestWorkspaceOptions = {}): Promise<{ h: TestWorkspace; mcp: McpClient }> {
  const h = await startWorkspaceWithApi({ now: NOW, ...options });
  return { h, mcp: h.mcp(h.activeTab()!.id) };
}

/** Text eines Ergebnisses, das kein Fehler sein darf. */
function ok(result: ToolCallResult): string {
  expect(result.isError, result.text).toBe(false);
  return result.text;
}

function lines(...rows: string[]): string {
  return rows.join('\n');
}

describe('Aufgaben-Werkzeuge (Ticket 42): erfassen', () => {
  it('ohne Termin und Frist: Kennung, Liste „Allgemein“ mit dem Aufgaben-Ordner, beim ersten Mal neu', async () => {
    const { h, mcp } = await setup();

    const first = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Installer testen' }));
    const second = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Doku lesen' }));

    expect(first).toBe(
      lines(JETZT, 'Erfasst: Installer testen', 'Kennung: t1', 'Liste: Allgemein (neue Liste)', 'Termin: keiner', 'Frist: keine'),
    );
    expect(second).toContain('Kennung: t2\nListe: Allgemein\n');
    expect(h.storedTasks()).toEqual({
      // Seit Ticket 51 Version 2 mit mehreren Terminen.
      version: 2,
      // Die höchsten je vergebenen Nummern (Ticket 46).
      lastIds: { task: 2, list: 1 },
      lists: [{ id: 'l1', name: 'Allgemein', folder: h.tasksFolder, color: 'blue', createdAt: NOW }],
      tasks: [
        {
          id: 't1',
          listId: 'l1',
          title: 'Installer testen',
          note: '',
          termine: [],
          frist: null,
          createdAt: NOW,
          doneAt: null,
          acknowledged: { termine: [], frist: null },
        },
        expect.objectContaining({ id: 't2', listId: 'l1', title: 'Doku lesen' }),
      ],
    });
  });

  it('mit Termin mit Uhrzeit, Frist ohne Uhrzeit und Notiz; Texte mit Wochentag', async () => {
    const { h, mcp } = await setup();

    const text = ok(
      await mcp.callTool('aufgabe_erfassen', {
        titel: '  Formular abgeben ',
        termine: ['2026-12-03T09:00'],
        frist: '2026-12-04',
        notiz: 'Frist laut Mail vom Kunden',
      }),
    );

    expect(text).toBe(
      lines(
        JETZT,
        'Erfasst: Formular abgeben',
        'Kennung: t1',
        'Liste: Allgemein (neue Liste)',
        'Termin: Do 03.12.2026 09:00',
        'Frist: Fr 04.12.2026',
        'Notiz: Frist laut Mail vom Kunden',
      ),
    );
    expect(h.storedTasks().tasks[0]).toMatchObject({
      title: 'Formular abgeben',
      termine: ['2026-12-03T09:00'],
      frist: '2026-12-04',
      note: 'Frist laut Mail vom Kunden',
    });
  });

  it('mit Termin ohne Uhrzeit und Frist mit Uhrzeit', async () => {
    const { h, mcp } = await setup();

    const text = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Zertifikat', termine: ['2026-12-07'], frist: '2026-12-08T14:00' }));

    expect(text).toContain('Termin: Mo 07.12.2026\nFrist: Di 08.12.2026 14:00');
    expect(h.storedTasks().tasks[0]).toMatchObject({ termine: ['2026-12-07'], frist: '2026-12-08T14:00' });
  });
});

describe('Aufgaben-Werkzeuge (Ticket 42): Listen', () => {
  it('eine genannte neue Liste entsteht als freie Liste ohne Ordner, mit dem Namen, wie er geschrieben ist', async () => {
    const { h, mcp } = await setup();

    const text = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Formular ausfüllen', liste: ' Post ' }));

    expect(text).toContain('Liste: Post (neue Liste)');
    expect(h.storedTasks().lists).toEqual([{ id: 'l1', name: 'Post', color: 'blue', createdAt: NOW }]);
  });

  it('eine genannte bestehende Liste in anderer Schreibweise ist dieselbe Liste', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Formular ausfüllen', liste: 'Post' }));

    const text = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Briefmarken kaufen', liste: '  POST' }));

    expect(text).toContain('Liste: Post\n');
    expect(h.storedTasks().lists.map((l) => l.name)).toEqual(['Post']);
    expect(h.storedTasks().tasks.map((t) => t.listId)).toEqual(['l1', 'l1']);
  });

  it('eine freie Liste „Allgemein“ bekommt den Aufgaben-Ordner, und es bleibt eine Liste „Allgemein“', async () => {
    const { h, mcp } = await setup();
    expect(ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Eins', liste: 'Allgemein' }))).toContain(
      'Liste: Allgemein (neue Liste)',
    );
    expect(h.storedTasks().lists).toEqual([{ id: 'l1', name: 'Allgemein', color: 'blue', createdAt: NOW }]);

    const text = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Zwei' }));

    expect(text).toContain('Liste: Allgemein\n');
    expect(h.storedTasks().lists).toEqual([{ id: 'l1', name: 'Allgemein', folder: h.tasksFolder, color: 'blue', createdAt: NOW }]);
    expect(h.storedTasks().tasks.map((t) => t.listId)).toEqual(['l1', 'l1']);
  });

  it('nach „Allgemein“ führt auch ihr Name, in jeder Schreibweise', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Eins' }));

    expect(ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Zwei', liste: 'allgemein' }))).toContain('Liste: Allgemein\n');
    expect(h.storedTasks().lists).toHaveLength(1);
  });

  it('Farben: Eine neue Liste bekommt die am wenigsten benutzte Farbe, bei Gleichstand die erste', async () => {
    const { h, mcp } = await setup();

    // Namen, die einander nicht ähneln (Ticket 43); sonst lehnte das Werkzeug ab.
    for (const name of ['Post', 'Admin', 'Garten', 'Steuern', 'Velo', 'Ferien', 'Kunde', 'Auto', 'Haus', 'Musik']) {
      ok(await mcp.callTool('aufgabe_erfassen', { titel: `Für ${name}`, liste: name }));
    }

    expect(h.storedTasks().lists.map((l) => l.color)).toEqual([
      'blue',
      'green',
      'amber',
      'red',
      'violet',
      'teal',
      'pink',
      'slate',
      'blue',
      'green',
    ]);
  });

  it('Farben: auch mit Listen, deren Farbe von Hand geändert ist', async () => {
    const list = (id: string, color: string) => ({ id, name: `Liste ${id}`, color, createdAt: 0 });
    const { h, mcp } = await setup({
      tasks: { version: 1, lists: [list('l1', 'blue'), list('l2', 'green'), list('l3', 'blue')], tasks: [] },
    });

    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Neu', liste: 'Neu' }));
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Allgemein' }));

    expect(h.storedTasks().lists.slice(3).map((l) => [l.name, l.color])).toEqual([
      ['Neu', 'amber'],
      ['Allgemein', 'red'],
    ]);
  });
});

describe('Aufgaben-Werkzeuge (Ticket 42): ändern und erledigen', () => {
  it('ändert Titel, Notiz, Termin und Frist; die Antwort zeigt alles wie beim Erfassen', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Installer testen', termine: ['2026-12-03'] }));

    const text = ok(
      await mcp.callTool('aufgabe_aendern', {
        id: 't1',
        titel: 'Installer prüfen',
        notiz: 'auf dem Testrechner',
        termine: ['2026-12-04T08:00'],
        frist: '2026-12-05',
      }),
    );

    expect(text).toBe(
      lines(
        JETZT,
        'Geändert: Installer prüfen',
        'Kennung: t1',
        'Liste: Allgemein',
        'Termin: Fr 04.12.2026 08:00',
        'Frist: Sa 05.12.2026',
        'Notiz: auf dem Testrechner',
      ),
    );
    expect(h.storedTasks().tasks[0]).toMatchObject({
      title: 'Installer prüfen',
      note: 'auf dem Testrechner',
      termine: ['2026-12-04T08:00'],
      frist: '2026-12-05',
    });
  });

  it('null entfernt Termine und Frist; was nicht genannt ist, bleibt', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'X', termine: ['2026-12-03'], frist: '2026-12-04', notiz: 'bleibt' }));

    expect(ok(await mcp.callTool('aufgabe_aendern', { id: 't1', termine: null }))).toContain(
      'Termin: keiner\nFrist: Fr 04.12.2026\nNotiz: bleibt',
    );
    expect(ok(await mcp.callTool('aufgabe_aendern', { id: 't1', frist: null }))).toContain('Termin: keiner\nFrist: keine');
    expect(h.storedTasks().tasks[0]).toMatchObject({ title: 'X', note: 'bleibt', termine: [], frist: null });
  });

  it('verschiebt in eine andere Liste, auch in eine neue', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Formular' }));

    expect(ok(await mcp.callTool('aufgabe_aendern', { id: 't1', liste: 'Post' }))).toContain('Liste: Post (neue Liste)');
    expect(h.storedTasks().tasks[0].listId).toBe('l2');
  });

  it('erledigt und öffnet mit erledigt: false wieder; ein zweites Erledigen behält den Zeitpunkt', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Installer testen' }));

    expect(ok(await mcp.callTool('aufgabe_erledigen', { id: 't1' }))).toBe(
      lines(JETZT, 'Erledigt: Installer testen (Kennung t1, Liste Allgemein, erledigt Di 01.12.2026 10:15).'),
    );
    expect(h.storedTasks().tasks[0].doneAt).toBe(NOW);

    h.clock.advance(60 * 60_000);
    expect(ok(await mcp.callTool('aufgabe_erledigen', { id: 't1', erledigt: true }))).toContain('erledigt Di 01.12.2026 10:15');
    expect(h.storedTasks().tasks[0].doneAt).toBe(NOW);

    expect(ok(await mcp.callTool('aufgabe_erledigen', { id: 't1', erledigt: false }))).toBe(
      lines('Jetzt: Di 01.12.2026 11:15', 'Wieder offen: Installer testen (Kennung t1, Liste Allgemein).'),
    );
    expect(h.storedTasks().tasks[0].doneAt).toBeNull();
  });
});

describe('Aufgaben-Werkzeuge (Ticket 42): auflisten', () => {
  /** Aufgaben in allen Gruppen der Zeitleiste, zwei davon erledigt (um 10:15 und 10:16). */
  async function withTasks() {
    const { h, mcp } = await setup();
    const add = async (args: Record<string, unknown>) => ok(await mcp.callTool('aufgabe_erfassen', args));
    await add({ titel: 'Zertifikat erneuern', frist: '2026-11-30', liste: 'Admin' });
    await add({ titel: 'Installer testen', termin: '2026-12-01T09:00', frist: '2026-12-04' });
    await add({ titel: 'Formular ausfüllen', termin: '2026-12-02', liste: 'Post' });
    await add({ titel: 'Bericht schreiben', termin: '2026-12-02T23:59' });
    await add({ titel: 'Steuern', termin: '2026-12-03T00:00' });
    await add({ titel: 'Urlaub planen', termin: '2026-12-10' });
    await add({ titel: 'Irgendwann aufräumen', notiz: 'Keller\nund Estrich' });
    await add({ titel: 'Altpapier', termin: '2026-12-01' });
    await add({ titel: 'Velo pumpen' });
    ok(await mcp.callTool('aufgabe_erledigen', { id: 't8' }));
    h.clock.advance(60_000);
    ok(await mcp.callTool('aufgabe_erledigen', { id: 't9' }));
    return { h, mcp };
  }

  const OPEN_GROUPS = [
    'Überfällig',
    '- t1 · Zertifikat erneuern · Liste Admin · Frist Mo 30.11.2026',
    '',
    'Heute',
    '- t2 · Installer testen · Liste Allgemein · Termin Di 01.12.2026 09:00 · Frist Fr 04.12.2026',
    '',
    'Morgen',
    '- t3 · Formular ausfüllen · Liste Post · Termin Mi 02.12.2026',
    '- t4 · Bericht schreiben · Liste Allgemein · Termin Mi 02.12.2026 23:59',
    '',
    'Diese Woche',
    '- t5 · Steuern · Liste Allgemein · Termin Do 03.12.2026 00:00',
    '',
    'Später',
    '- t6 · Urlaub planen · Liste Allgemein · Termin Do 10.12.2026',
    '',
    'Ohne Termin',
    '- t7 · Irgendwann aufräumen · Liste Allgemein',
    '  Notiz: Keller / und Estrich',
  ];
  const DONE_GROUP = [
    'Erledigt',
    '- t9 · Velo pumpen · Liste Allgemein · erledigt Di 01.12.2026 10:16',
    '- t8 · Altpapier · Liste Allgemein · erledigt Di 01.12.2026 10:15',
  ];

  it('ohne Angaben: alle offenen Aufgaben aller Listen, gruppiert wie die Zeitleiste, mit Kennungen', async () => {
    const { mcp } = await withTasks();

    expect(ok(await mcp.callTool('aufgaben_auflisten'))).toBe(
      lines('Jetzt: Di 01.12.2026 10:16', 'Offene Aufgaben in allen Listen:', '', ...OPEN_GROUPS),
    );
    expect(ok(await mcp.callTool('aufgaben_auflisten', { alle: true, stand: 'offen' }))).toBe(
      lines('Jetzt: Di 01.12.2026 10:16', 'Offene Aufgaben in allen Listen:', '', ...OPEN_GROUPS),
    );
  });

  it('stand erledigt: nur die Erledigten, die neuesten zuerst; stand alle: beides', async () => {
    const { mcp } = await withTasks();

    expect(ok(await mcp.callTool('aufgaben_auflisten', { stand: 'erledigt' }))).toBe(
      lines('Jetzt: Di 01.12.2026 10:16', 'Erledigte Aufgaben in allen Listen:', '', ...DONE_GROUP),
    );
    expect(ok(await mcp.callTool('aufgaben_auflisten', { stand: 'alle' }))).toBe(
      lines('Jetzt: Di 01.12.2026 10:16', 'Offene und erledigte Aufgaben in allen Listen:', '', ...OPEN_GROUPS, '', ...DONE_GROUP),
    );
  });

  it('bis: der Tag gehört dazu, Überfälliges immer, „Ohne Termin“ nie', async () => {
    const { mcp } = await withTasks();

    expect(ok(await mcp.callTool('aufgaben_auflisten', { bis: '2026-12-02' }))).toBe(
      lines('Jetzt: Di 01.12.2026 10:16', 'Offene Aufgaben in allen Listen bis Mi 02.12.2026:', '', ...OPEN_GROUPS.slice(0, 9)),
    );
    expect(ok(await mcp.callTool('aufgaben_auflisten', { bis: '2026-11-01' }))).toBe(
      lines('Jetzt: Di 01.12.2026 10:16', 'Offene Aufgaben in allen Listen bis So 01.11.2026:', '', ...OPEN_GROUPS.slice(0, 2)),
    );
  });

  it('liste: nur diese Liste, in jeder Schreibweise; eine unbekannte ist ein Fehler mit den vorhandenen Listen', async () => {
    const { mcp } = await withTasks();

    expect(ok(await mcp.callTool('aufgaben_auflisten', { liste: 'post' }))).toBe(
      lines(
        'Jetzt: Di 01.12.2026 10:16',
        'Offene Aufgaben in der Liste Post:',
        '',
        'Morgen',
        '- t3 · Formular ausfüllen · Liste Post · Termin Mi 02.12.2026',
      ),
    );
    const unknown = await mcp.callTool('aufgaben_auflisten', { liste: 'Privat' });
    expect(unknown.isError).toBe(true);
    expect(unknown.text).toContain('Eine Liste „Privat“ gibt es nicht. Vorhandene Listen: Admin, Allgemein, Post.');
  });

  it('ohne Aufgaben: „keine“', async () => {
    const { mcp } = await setup();

    expect(ok(await mcp.callTool('aufgaben_auflisten'))).toBe(lines(JETZT, 'Offene Aufgaben in allen Listen: keine.'));
  });

  it('listen_auflisten: Namen, Ordner falls vorhanden, Zahl der offenen Aufgaben', async () => {
    const { h, mcp } = await withTasks();

    expect(ok(await mcp.callTool('listen_auflisten'))).toBe(
      lines(
        'Jetzt: Di 01.12.2026 10:16',
        'Listen:',
        '- Admin · 1 offen',
        `- Allgemein · 5 offen · Ordner ${h.tasksFolder}`,
        '- Post · 1 offen',
      ),
    );
  });

  it('listen_auflisten ohne Listen', async () => {
    const { mcp } = await setup();

    expect(ok(await mcp.callTool('listen_auflisten'))).toBe(
      lines(JETZT, 'Noch keine Listen. Eine Liste entsteht mit der ersten Aufgabe darin.'),
    );
  });
});

describe('Aufgaben-Werkzeuge (Ticket 42): Zeit und Texte', () => {
  it('jede Antwort beginnt mit der Zeile „Jetzt:“, auch ein Fehler', async () => {
    const { mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'X' }));

    const results = [
      await mcp.callTool('aufgabe_erfassen', { titel: 'Y' }),
      await mcp.callTool('aufgaben_auflisten'),
      await mcp.callTool('aufgabe_aendern', { id: 't1', titel: 'Z' }),
      await mcp.callTool('aufgabe_erledigen', { id: 't1' }),
      await mcp.callTool('listen_auflisten'),
      await mcp.callTool('aufgabe_erledigen', { id: 't99' }),
    ];

    for (const result of results) expect(result.text.split('\n')[0]).toBe(JETZT);
  });

  it('Texte mit Wochentag, auch über einen Jahreswechsel', async () => {
    const { mcp } = await setup({ now: new Date(2026, 11, 30, 22, 5).getTime() });

    const text = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Neujahr', termin: '2027-01-02T10:00', frist: '2027-01-04' }));

    expect(text).toContain('Jetzt: Mi 30.12.2026 22:05\n');
    expect(text).toContain('Termin: Sa 02.01.2027 10:00\nFrist: Mo 04.01.2027');
    expect(ok(await mcp.callTool('aufgaben_auflisten'))).toContain(
      'Diese Woche\n- t1 · Neujahr · Liste Allgemein · Termin Sa 02.01.2027 10:00 · Frist Mo 04.01.2027',
    );
  });
});

describe('Aufgaben-Werkzeuge (Ticket 42): Fehler als Ergebnis mit einem deutschen Satz', () => {
  it.each([
    ['termin', '2026-02-30'],
    ['termin', 'morgen'],
    ['termin', '2026-12-01T25:00'],
    ['frist', '2026-02-30'],
    ['frist', 'morgen'],
    ['frist', '2026-12-01T25:00'],
  ])('ungültiges Datum: %s „%s“; es entsteht nichts', async (field, value) => {
    const { h, mcp } = await setup();

    const result = await mcp.callTool('aufgabe_erfassen', { titel: 'X', [field]: value });

    expect(result.isError).toBe(true);
    expect(result.text.split('\n')[0]).toBe(JETZT);
    expect(result.text).toContain(`${field === 'termin' ? 'Der Termin' : 'Die Frist'} „${value}“ ist kein gültiges Datum.`);
    expect(result.text).toContain('JJJJ-MM-TT oder JJJJ-MM-TTTHH:MM');
    expect(h.storedTasks()).toBeNull();
  });

  it('ungültiges Datum beim Ändern: die Aufgabe bleibt, wie sie ist', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'X', termine: ['2026-12-03'] }));

    const result = await mcp.callTool('aufgabe_aendern', { id: 't1', titel: 'Y', termin: 'nächsten Freitag' });
    const inList = await mcp.callTool('aufgabe_aendern', { id: 't1', titel: 'Y', termine: ['2026-12-04', 'nächsten Freitag'] });

    expect(result.isError).toBe(true);
    expect(inList.isError).toBe(true);
    expect(inList.text).toContain('Der Termin „nächsten Freitag“ ist kein gültiges Datum.');
    expect(h.storedTasks().tasks[0]).toMatchObject({ title: 'X', termine: ['2026-12-03'] });
  });

  it.each([[''], ['   '], [undefined]])('leerer Titel (%o)', async (titel) => {
    const { h, mcp } = await setup();

    const result = await mcp.callTool('aufgabe_erfassen', titel === undefined ? {} : { titel });

    expect(result.isError).toBe(true);
    expect(result.text).toBe(lines(JETZT, 'Der Titel fehlt. Gib einen kurzen Titel an, etwa „Installer testen“.'));
    expect(h.storedTasks()).toBeNull();
  });

  it.each(['aufgabe_aendern', 'aufgabe_erledigen'])('unbekannte Kennung bei %s', async (tool) => {
    const { mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'X' }));

    const result = await mcp.callTool(tool, { id: 't99', titel: 'Y' });

    expect(result.isError).toBe(true);
    expect(result.text).toContain('Eine Aufgabe mit der Kennung „t99“ gibt es nicht.');
    expect(result.text).toContain('aufgaben_auflisten');
  });

  it('aufgabe_aendern ohne Änderung, ungültiger Stand und ungültiger Tag für bis', async () => {
    const { mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'X' }));

    const results = [
      await mcp.callTool('aufgabe_aendern', { id: 't1' }),
      await mcp.callTool('aufgaben_auflisten', { stand: 'fertig' }),
      await mcp.callTool('aufgaben_auflisten', { bis: 'Sonntag' }),
    ];

    expect(results.map((r) => r.isError)).toEqual([true, true, true]);
    expect(results[0].text).toContain('Es ist nichts zu ändern.');
    expect(results[1].text).toContain('„fertig“ ist kein gültiger Stand. Erlaubt sind offen, erledigt und alle.');
    expect(results[2].text).toContain('„Sonntag“ ist kein gültiger Tag für bis.');
  });
});

describe('Aufgaben-Werkzeuge (Ticket 51): mehrere Termine', () => {
  /** Elf verschiedene Tage ab dem 10.12.2026. */
  const ELEVEN = Array.from({ length: 11 }, (_, i) => `2026-12-${i + 10}`);

  it('erfassen ohne, mit einem und mit drei Terminen; die Antwort nennt alle mit Wochentag', async () => {
    const { h, mcp } = await setup();

    const none = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Ohne', termine: [] }));
    const one = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Einer', termine: ['2026-12-07'] }));
    const three = ok(
      await mcp.callTool('aufgabe_erfassen', {
        titel: 'Bericht abgeben',
        termine: ['2026-12-09T09:00', '2026-12-07', '2026-12-11'],
        frist: '2026-12-11T17:00',
      }),
    );

    expect(none).toContain('Termin: keiner\n');
    expect(one).toContain('Termin: Mo 07.12.2026\n');
    expect(three).toContain('Termine: Mo 07.12.2026, Mi 09.12.2026 09:00, Fr 11.12.2026\nFrist: Fr 11.12.2026 17:00');
    expect(h.storedTasks().tasks.map((t: { termine: string[] }) => t.termine)).toEqual([
      [],
      ['2026-12-07'],
      ['2026-12-07', '2026-12-09T09:00', '2026-12-11'],
    ]);
  });

  it('Doppelte werden ohne Fehler zusammengefasst; zehn gehen', async () => {
    const { h, mcp } = await setup();

    const text = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'X', termine: ['2026-12-07', '2026-12-07', '2026-12-03'] }));
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Zehn', termine: [...ELEVEN.slice(0, 10), ELEVEN[0]] }));

    expect(text).toContain('Termine: Do 03.12.2026, Mo 07.12.2026\n');
    expect(h.storedTasks().tasks[0].termine).toEqual(['2026-12-03', '2026-12-07']);
    expect(h.storedTasks().tasks[1].termine).toHaveLength(10);
  });

  it('mehr als zehn lehnt das Werkzeug mit einer klaren Meldung ab, ohne etwas zu speichern', async () => {
    const { h, mcp } = await setup();

    const result = await mcp.callTool('aufgabe_erfassen', { titel: 'Zu viele', termine: ELEVEN });

    expect(result.isError).toBe(true);
    expect(result.text).toBe(
      lines(
        JETZT,
        'Eine Aufgabe hat höchstens 10 Termine; angegeben sind 11. Noch ist nichts gespeichert. Gib höchstens 10 Termine an.',
      ),
    );
    expect(h.storedTasks()).toBeNull();
    expect(h.eventsOfType('taskCaptured')).toEqual([]);
  });

  it('das alte Feld `termin` gilt weiter, beim Erfassen vereinigt mit `termine`', async () => {
    const { h, mcp } = await setup();

    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Alt', termin: '2026-12-03T09:00' }));
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Beide', termin: '2026-12-09', termine: ['2026-12-07', '2026-12-09'] }));

    expect(h.storedTasks().tasks.map((t: { termine: string[] }) => t.termine)).toEqual([
      ['2026-12-03T09:00'],
      ['2026-12-07', '2026-12-09'],
    ]);
  });

  it('ändern mit der vollständigen Liste; `[]` und `null` entfernen alle', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Bericht abgeben', termine: ['2026-12-07', '2026-12-09'] }));

    const added = ok(await mcp.callTool('aufgabe_aendern', { id: 't1', termine: ['2026-12-07', '2026-12-09', '2026-12-11'] }));
    expect(added).toContain('Termine: Mo 07.12.2026, Mi 09.12.2026, Fr 11.12.2026\n');
    const removed = ok(await mcp.callTool('aufgabe_aendern', { id: 't1', termine: ['2026-12-11', '2026-12-07'] }));
    expect(removed).toContain('Termine: Mo 07.12.2026, Fr 11.12.2026\n');
    ok(await mcp.callTool('aufgabe_aendern', { id: 't1', termine: [] }));
    expect(h.storedTasks().tasks[0].termine).toEqual([]);
    ok(await mcp.callTool('aufgabe_aendern', { id: 't1', termine: ['2026-12-07'] }));
    expect(ok(await mcp.callTool('aufgabe_aendern', { id: 't1', termine: null }))).toContain('Termin: keiner\n');
    expect(h.storedTasks().tasks[0].termine).toEqual([]);
  });

  it('beim Ändern ersetzt das alte `termin` die Liste durch diesen Wert, `null` entfernt alle', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Bericht abgeben', termine: ['2026-12-07', '2026-12-09'] }));

    ok(await mcp.callTool('aufgabe_aendern', { id: 't1', termin: '2026-12-10' }));
    expect(h.storedTasks().tasks[0].termine).toEqual(['2026-12-10']);
    ok(await mcp.callTool('aufgabe_aendern', { id: 't1', termin: null }));
    expect(h.storedTasks().tasks[0].termine).toEqual([]);
  });

  it('beim Ändern mehr als zehn: abgelehnt, ausser es werden nicht mehr als bisher', async () => {
    const { h, mcp } = await setup({
      tasks: {
        version: 2,
        lists: [{ id: 'l1', name: 'Post', color: 'blue', createdAt: 1 }],
        tasks: [
          { id: 't1', listId: 'l1', title: 'Zehn', termine: ELEVEN.slice(0, 10), createdAt: 1 },
          { id: 't2', listId: 'l1', title: 'Elf aus „Später“', termine: ELEVEN, createdAt: 2 },
        ],
      },
    });

    const more = await mcp.callTool('aufgabe_aendern', { id: 't1', termine: ELEVEN });
    expect(more.isError).toBe(true);
    expect(more.text).toContain('Eine Aufgabe hat höchstens 10 Termine; angegeben sind 11.');
    expect(h.snapshot().tasks.tasks[0].termine).toHaveLength(10);
    ok(await mcp.callTool('aufgabe_aendern', { id: 't2', termine: [...ELEVEN.slice(1), '2026-12-31'] }));
    expect(h.snapshot().tasks.tasks[1].termine).toContain('2026-12-31');
  });

  it('ein einzelner Text gilt als Liste mit einem Termin, ein Text mit einer JSON-Liste als diese Liste', async () => {
    const { h, mcp } = await setup();

    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Text', termine: '2026-12-07' }));
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'JSON', termine: '["2026-12-09", "2026-12-07"]' }));
    const wrong = await mcp.callTool('aufgabe_erfassen', { titel: 'Zahl', termine: 7 });

    expect(h.storedTasks().tasks.map((t: { termine: string[] }) => t.termine)).toEqual([['2026-12-07'], ['2026-12-07', '2026-12-09']]);
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toContain('termine muss eine Liste von Daten sein');
  });

  it('aufgaben_auflisten nennt alle Termine samt Wochentag', async () => {
    const { mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Bericht abgeben', termine: ['2026-12-07', '2026-12-09T09:00'], frist: '2026-12-11' }));
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Einer', termine: ['2026-12-03'] }));

    const text = ok(await mcp.callTool('aufgaben_auflisten'));

    expect(text).toContain('- t2 · Einer · Liste Allgemein · Termin Do 03.12.2026\n');
    expect(text).toContain('- t1 · Bericht abgeben · Liste Allgemein · Termine Mo 07.12.2026, Mi 09.12.2026 09:00 · Frist Fr 11.12.2026');
  });

  it('`bis` filtert nach dem massgeblichen Termin', async () => {
    const { h, mcp } = await setup();
    ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Bericht abgeben', termine: ['2026-12-03', '2026-12-09'] }));

    expect(ok(await mcp.callTool('aufgaben_auflisten', { bis: '2026-12-06' }))).toContain('Bericht abgeben');
    // Ist die Erinnerung zum ersten Termin quittiert, zählt der zweite: dann liegt sie nach dem Sonntag.
    h.clock.advance(new Date(2026, 11, 3, 9, 0).getTime() - NOW);
    const [reminder] = h.snapshot().toasts;
    h.workspace.reminderAction(reminder.id, 'dismiss');
    expect(ok(await mcp.callTool('aufgaben_auflisten', { bis: '2026-12-06' }))).not.toContain('Bericht abgeben');
    expect(ok(await mcp.callTool('aufgaben_auflisten', { bis: '2026-12-09' }))).toContain('Bericht abgeben');
  });
});
