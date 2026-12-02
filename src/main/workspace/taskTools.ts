// Die Aufgaben-Werkzeuge für Claude (Ticket 42, Spezifikation „Aufgaben“, „Claude-Werkzeuge über die lokale
// Schnittstelle“): ihre Beschreibung für `tools/list` und ihr Aufruf. Hier werden die Argumente geprüft und die Antworten
// als Text gebaut; was eine Aufgabe ist und in welche Liste sie kommt, entscheidet der Aufgaben-Kern (`tasks.ts`).
// Jede Antwort beginnt mit der aktuellen Zeit („Jetzt: Di 01.12.2026 10:15“). Fehler sind Ergebnisse mit `isError` und
// einem deutschen Satz, der sagt, was zu tun ist; so sieht das Modell sie. Ein Werkzeug zum Löschen gibt es nicht.
// Ticket 43: Ohne genannte Liste zählt das Projekt des aufrufenden Tabs, und eine genannte Liste, deren Name einer
// bestehenden ähnelt, lehnt das Werkzeug ab, bis Claude nachgefragt hat (`neueListe`).
// Ticket 50: Eine neu erfasste Aufgabe gibt der Aufruf zusätzlich zurück; der Workspace-Kern meldet sie der Oberfläche
// für die Kurzmeldung „Aufgabe erfasst“.
// Ticket 51: Eine Aufgabe hat beliebig viele Termine (`termine`, höchstens `MAX_TERMINE` beim Erfassen und Ändern);
// `aufgabe_aendern` nimmt die ganze neue Liste. Das alte Feld `termin` steht nicht mehr im Schema, wird aber weiter
// angenommen, für Sessions, die noch die alte Beschreibung kennen.

import { addDays, formatMoment, formatTaskDate, parseTaskDate, taskDateDay } from '../../shared/taskDates';
import { isOpen, MAX_TERMINE, normalizeTermine, tooManyTermine, type Task, type TaskList } from '../../shared/tasks';
import { timeline } from '../../shared/timeline';
import { findListByFolder, findListByName, similarLists, type ListTarget } from './taskLists';
import type { PlacedTask, TaskChange, TaskCore } from './tasks';

/** Ein Werkzeug, wie `tools/list` es beschreibt. */
export interface ToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, object>; required?: string[] };
}

/** Ergebnis eines Werkzeugs: Text für das Modell, bei einem Fehler mit `isError`. */
export interface ToolResult {
  text: string;
  isError: boolean;
}

/** Ergebnis eines Aufrufs; dazu die Aufgabe, die `aufgabe_erfassen` neu angelegt hat (Ticket 50), sonst nichts. */
export interface TaskToolResult extends ToolResult {
  captured?: PlacedTask;
}

/** Was ein Aufruf ausser dem Aufgaben-Kern braucht. */
export interface ToolContext {
  now: number;
  /** Uhrzeit für Termine und Fristen ohne Uhrzeit, `HH:MM`. */
  reminderTime: string;
  /**
   * Projektordner des Tabs, aus dem der Aufruf kommt (Ticket 43, `projectFolder`); `null` ausserhalb eines Projekts.
   * Ohne genannte Liste kommt eine Aufgabe in die Liste des Projekts, sonst nach „Allgemein“, und das Auflisten zeigt im
   * Projekt zuerst dessen Liste.
   */
  project: string | null;
}

export const TASK_TOOL_NAMES = [
  'aufgabe_erfassen',
  'aufgaben_auflisten',
  'aufgabe_aendern',
  'aufgabe_erledigen',
  'listen_auflisten',
] as const;

type ToolName = (typeof TASK_TOOL_NAMES)[number];

const DATE_FORM = 'JJJJ-MM-TT oder JJJJ-MM-TTTHH:MM in lokaler Zeit';
const LIST_DESCRIPTION =
  'Name der Liste, nur wenn der Nutzer eine nennt, ohne Artikel und Präposition („Post“, nicht „die Post“). Gibt es sie noch nicht, entsteht sie; ähnelt der Name einer bestehenden Liste, lehnt das Werkzeug ab.';
const NEW_LIST_DESCRIPTION =
  'Nur nach Rückfrage beim Nutzer: true legt die genannte liste neu an, auch wenn ihr Name einer bestehenden Liste ähnelt.';

export const TASK_TOOLS: ToolDefinition[] = [
  {
    name: 'aufgabe_erfassen',
    title: 'Aufgabe erfassen',
    description:
      'Legt eine Aufgabe für den Nutzer an, nur wenn er etwas als künftige Aufgabe für sich formuliert. Will er an dieselbe Sache zu mehreren Zeitpunkten denken („Erinnere mich am Montag und am Mittwoch an …“), ist das eine Aufgabe mit mehreren termine. Ohne liste kommt sie in die Liste des Projekts, in dem dieser Tab arbeitet (Git-Repository, sonst Ordner), ausserhalb eines Projekts nach „Allgemein“. Antwort: Kennung, Liste (und ob sie neu ist), Termine und Frist mit Wochentag.',
    inputSchema: {
      type: 'object',
      properties: {
        titel: { type: 'string', description: 'Kurzer Titel, etwa „Installer testen“' },
        liste: { type: 'string', description: LIST_DESCRIPTION },
        neueListe: { type: 'boolean', description: NEW_LIST_DESCRIPTION },
        notiz: { type: 'string', description: 'Notiz zur Aufgabe, reiner Text' },
        termine: {
          type: 'array',
          items: { type: 'string' },
          description: `Wann der Nutzer daran denken will, ein oder mehrere Zeitpunkte (höchstens ${MAX_TERMINE}), je ${DATE_FORM}`,
        },
        frist: { type: 'string', description: `Bis wann sie erledigt sein muss: ${DATE_FORM}` },
      },
      required: ['titel'],
    },
  },
  {
    name: 'aufgaben_auflisten',
    title: 'Aufgaben auflisten',
    description:
      'Listet Aufgaben mit ihren Kennungen, gruppiert wie die Zeitleiste in THub: Überfällig, Heute, Morgen, Diese Woche, Später, Ohne Termin, dazu auf Wunsch Erledigt. Ohne liste und alle: in einem Projekt die Liste des Projekts, sonst alle Listen. Die erste Zeile nennt die aktuelle Zeit.',
    inputSchema: {
      type: 'object',
      properties: {
        liste: { type: 'string', description: 'Nur die Aufgaben dieser Liste' },
        alle: { type: 'boolean', description: 'true: die Aufgaben aller Listen, auch in einem Projekt' },
        stand: {
          type: 'string',
          enum: ['offen', 'erledigt', 'alle'],
          description: 'offen (Standard), erledigt oder alle',
        },
        bis: {
          type: 'string',
          description:
            'Nur offene Aufgaben bis einschliesslich zu diesem Tag (JJJJ-MM-TT): Überfälliges immer, Aufgaben ohne Termin und Frist nie',
        },
      },
    },
  },
  {
    name: 'aufgabe_aendern',
    title: 'Aufgabe ändern',
    description:
      'Ändert eine Aufgabe: Titel, Notiz, Termine, Frist oder Liste (verschieben). Nur die genannten Felder ändern sich. termine ersetzt die ganze Liste der Termine: Zum Hinzufügen oder Entfernen eines einzelnen Termins gib die ganze neue Liste an, die bisherigen Termine stehen in aufgaben_auflisten; [] oder null entfernt alle. null bei frist entfernt sie. Antwort wie beim Erfassen.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Kennung aus aufgaben_auflisten, etwa „t3“' },
        titel: { type: 'string', description: 'Neuer Titel' },
        notiz: { type: 'string', description: 'Neue Notiz; ein leerer Text entfernt sie' },
        termine: {
          type: ['array', 'null'],
          items: { type: 'string' },
          description: `Alle Termine der Aufgabe nach der Änderung (höchstens ${MAX_TERMINE}), je ${DATE_FORM}; ersetzt die bisherigen, [] oder null entfernt alle`,
        },
        frist: { type: ['string', 'null'], description: `Neue Frist: ${DATE_FORM}; null entfernt sie` },
        liste: { type: 'string', description: `In diese Liste verschieben. ${LIST_DESCRIPTION}` },
        neueListe: { type: 'boolean', description: NEW_LIST_DESCRIPTION },
      },
      required: ['id'],
    },
  },
  {
    name: 'aufgabe_erledigen',
    title: 'Aufgabe erledigen',
    description: 'Hakt eine Aufgabe ab oder öffnet sie mit erledigt: false wieder. Antwort mit Titel und Stand.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Kennung aus aufgaben_auflisten, etwa „t3“' },
        erledigt: { type: 'boolean', description: 'true (Standard): erledigt; false: wieder offen' },
      },
      required: ['id'],
    },
  },
  {
    name: 'listen_auflisten',
    title: 'Listen auflisten',
    description: 'Listet die Listen mit ihrem Ordner (falls sie einen haben) und der Zahl ihrer offenen Aufgaben.',
    inputSchema: { type: 'object', properties: {} },
  },
];

/** Ein Fehler, den das Modell als Satz zu sehen bekommt. */
class ToolError extends Error {}

type Args = Record<string, unknown>;

/** Was ein Werkzeug liefert: den Text, beim Erfassen dazu die neue Aufgabe. */
type ToolOutput = string | { text: string; captured: PlacedTask };

const TOOLS: Record<ToolName, (tasks: TaskCore, args: Args, ctx: ToolContext) => ToolOutput> = {
  aufgabe_erfassen: addTask,
  aufgaben_auflisten: listTasks,
  aufgabe_aendern: changeTask,
  aufgabe_erledigen: completeTask,
  listen_auflisten: listLists,
};

/**
 * Ruft das Werkzeug `name` mit den Argumenten aus `tools/call` auf. Ändert es etwas, speichert der Aufrufer danach. Hat
 * `aufgabe_erfassen` eine Aufgabe angelegt, steht sie in `captured`; ein abgelehnter Aufruf legt nie etwas an.
 */
export function callTaskTool(tasks: TaskCore, name: string, args: unknown, ctx: ToolContext): TaskToolResult {
  const header = `Jetzt: ${formatMoment(ctx.now)}`;
  try {
    const tool = TOOLS[name as ToolName];
    if (!Object.hasOwn(TOOLS, name) || !tool) {
      throw new ToolError(`Das Werkzeug „${name}“ gibt es nicht. Es gibt: ${TASK_TOOL_NAMES.join(', ')}.`);
    }
    const output = tool(tasks, isRecord(args) ? args : {}, ctx);
    if (typeof output === 'string') return { text: `${header}\n${output}`, isError: false };
    return { text: `${header}\n${output.text}`, isError: false, captured: output.captured };
  } catch (err) {
    if (!(err instanceof ToolError)) throw err;
    return { text: `${header}\n${err.message}`, isError: true };
  }
}

// ---------- Werkzeuge ----------

function addTask(tasks: TaskCore, args: Args, ctx: ToolContext): ToolOutput {
  const title = readTitle(args.titel);
  const note = readNote(args.notiz) ?? '';
  const termine = readTermine(args) ?? [];
  const frist = readDate(args.frist, 'Die Frist') ?? null;
  const listName = readListName(args.liste);
  const newList = readFlag(args.neueListe, 'neueListe', 'neue Liste');
  const list = listName === undefined ? defaultTarget(ctx) : namedTarget(tasks, listName, newList);
  const placed = tasks.add({ title, note, termine, frist, list });
  return { text: describePlaced('Erfasst', placed), captured: placed };
}

function changeTask(tasks: TaskCore, args: Args): string {
  const id = readId(tasks, args.id);
  const change: TaskChange = {};
  if (args.titel !== undefined) change.title = readTitle(args.titel);
  const note = readNote(args.notiz);
  if (note !== undefined) change.note = note;
  const termine = readTermine(args, tasks.task(id)?.termine);
  if (termine !== undefined) change.termine = termine;
  const frist = readDate(args.frist, 'Die Frist');
  if (frist !== undefined) change.frist = frist;
  const listName = readListName(args.liste);
  const newList = readFlag(args.neueListe, 'neueListe', 'neue Liste');
  if (listName !== undefined) change.list = namedTarget(tasks, listName, newList);
  if (Object.keys(change).length === 0) {
    throw new ToolError('Es ist nichts zu ändern. Gib mindestens eines der Felder titel, notiz, termine, frist oder liste an.');
  }
  return describePlaced('Geändert', tasks.update(id, change)!);
}

function completeTask(tasks: TaskCore, args: Args): string {
  const id = readId(tasks, args.id);
  if (args.erledigt !== undefined && typeof args.erledigt !== 'boolean') {
    throw new ToolError('erledigt muss true (erledigt) oder false (wieder offen) sein.');
  }
  const task = tasks.setDone(id, args.erledigt !== false)!;
  const list = tasks.list(task.listId);
  const where = `Kennung ${task.id}, Liste ${list?.name ?? '?'}`;
  return task.doneAt === null
    ? `Wieder offen: ${task.title} (${where}).`
    : `Erledigt: ${task.title} (${where}, erledigt ${formatMoment(task.doneAt)}).`;
}

function listTasks(tasks: TaskCore, args: Args, ctx: ToolContext): string {
  const lists = tasks.lists();
  let scope = 'in allen Listen';
  let all = tasks.tasks();
  /** Satz vor der Überschrift bzw. nach den Aufgaben, je nachdem, ob das Projekt des Tabs eine Liste hat. */
  let before = '';
  let after = '';
  const listName = readListName(args.liste);
  const allLists = readFlag(args.alle, 'alle', 'alle Listen');
  if (listName !== undefined) {
    const list = findListByName(lists, listName);
    if (!list) {
      const known = lists.length > 0 ? ` Vorhandene Listen: ${lists.map((l) => l.name).join(', ')}.` : ' Es gibt noch keine Listen.';
      throw new ToolError(`Eine Liste „${listName}“ gibt es nicht.${known} Ohne liste siehst du die Aufgaben aller Listen.`);
    }
    scope = `in der Liste ${list.name}`;
    all = all.filter((t) => t.listId === list.id);
  } else if (!allLists && ctx.project !== null) {
    // Im Projekt zuerst seine Liste; hat es noch keine, alle (Ticket 43).
    const list = findListByFolder(lists, ctx.project);
    if (list) {
      scope = `in der Liste ${list.name} (Projekt dieses Tabs)`;
      all = all.filter((t) => t.listId === list.id);
      after = 'Die Aufgaben aller Listen zeigt aufgaben_auflisten mit alle: true.';
    } else {
      before = `Das Projekt dieses Tabs (${ctx.project}) hat noch keine Liste; deshalb folgen die Aufgaben aller Listen.\n`;
    }
  }
  const stand = args.stand ?? 'offen';
  if (stand !== 'offen' && stand !== 'erledigt' && stand !== 'alle') {
    throw new ToolError(`„${String(stand)}“ ist kein gültiger Stand. Erlaubt sind offen, erledigt und alle.`);
  }
  let until: number | undefined;
  let untilText = '';
  if (args.bis !== undefined && args.bis !== null && args.bis !== '') {
    const parts = parseTaskDate(args.bis);
    if (!parts) {
      throw new ToolError(`„${String(args.bis)}“ ist kein gültiger Tag für bis. Gib ihn als JJJJ-MM-TT an, etwa 2026-12-06.`);
    }
    until = addDays(taskDateDay(parts), 1);
    untilText = ` bis ${formatTaskDate({ ...parts, time: undefined })}`;
  }

  const tl = timeline(all, ctx.reminderTime, ctx.now);
  const listNames = new Map(lists.map((l) => [l.id, l.name]));
  const sections: string[] = [];
  if (stand !== 'erledigt') {
    for (const group of tl.groups) {
      const entries = group.entries.filter((e) => {
        if (until === undefined || group.id === 'overdue') return true;
        return e.orderAt !== null && e.orderAt < until;
      });
      if (entries.length > 0) sections.push([group.title, ...entries.map((e) => taskLine(e.task, listNames))].join('\n'));
    }
  }
  if (stand !== 'offen' && tl.done.length > 0) {
    sections.push(['Erledigt', ...tl.done.map((t) => taskLine(t, listNames))].join('\n'));
  }

  const what = { offen: 'Offene Aufgaben', erledigt: 'Erledigte Aufgaben', alle: 'Offene und erledigte Aufgaben' }[stand];
  const heading = `${before}${what} ${scope}${stand === 'erledigt' ? '' : untilText}`;
  if (sections.length === 0) return after ? `${heading}: keine.\n${after}` : `${heading}: keine.`;
  return [`${heading}:`, ...sections, ...(after ? [after] : [])].join('\n\n');
}

function listLists(tasks: TaskCore): string {
  const lists = tasks.lists();
  if (lists.length === 0) return 'Noch keine Listen. Eine Liste entsteht mit der ersten Aufgabe darin.';
  const open = tasks.tasks().filter(isOpen);
  const lines = lists.map((list) => {
    const count = open.filter((t) => t.listId === list.id).length;
    return `- ${list.name} · ${count} offen${list.folder ? ` · Ordner ${list.folder}` : ''}`;
  });
  return ['Listen:', ...lines].join('\n');
}

// ---------- Antworten ----------

/** Eine erfasste oder geänderte Aufgabe, Feld für Feld. */
function describePlaced(verb: string, { task, list, listCreated }: PlacedTask): string {
  const lines = [
    `${verb}: ${task.title}`,
    `Kennung: ${task.id}`,
    `Liste: ${list.name}${listCreated ? ' (neue Liste)' : ''}`,
    `${termineLabel(task.termine)}: ${termineText(task.termine) ?? 'keiner'}`,
    `Frist: ${dateText(task.frist) ?? 'keine'}`,
  ];
  if (task.note) lines.push(`Notiz: ${task.note}`);
  if (task.doneAt !== null) lines.push(`Stand: erledigt ${formatMoment(task.doneAt)}`);
  return lines.join('\n');
}

/** Eine Zeile der Liste: Kennung, Titel, Liste, Termin und Frist bzw. wann sie erledigt wurde, darunter die Notiz. */
function taskLine(task: Task, listNames: Map<string, string>): string {
  const parts = [task.id, task.title, `Liste ${listNames.get(task.listId) ?? '?'}`];
  if (task.doneAt !== null) {
    parts.push(`erledigt ${formatMoment(task.doneAt)}`);
  } else {
    const termine = termineText(task.termine);
    const frist = dateText(task.frist);
    if (termine) parts.push(`${termineLabel(task.termine)} ${termine}`);
    if (frist) parts.push(`Frist ${frist}`);
  }
  const line = `- ${parts.join(' · ')}`;
  return task.note ? `${line}\n  Notiz: ${task.note.replace(/\s*\n\s*/g, ' / ')}` : line;
}

/** „Do 03.12.2026 09:00“ bzw. „Fr 04.12.2026“; `null` ohne Wert. */
function dateText(value: string | null): string | null {
  const parts = parseTaskDate(value);
  return parts && formatTaskDate(parts);
}

/** „Termin“ für keinen oder einen, „Termine“ für mehrere (Ticket 51). */
function termineLabel(termine: readonly string[]): string {
  return termine.length > 1 ? 'Termine' : 'Termin';
}

/** Alle Termine mit Wochentag, durch Kommas getrennt („Mo 07.12.2026, Mi 09.12.2026 09:00“); `null` ohne Termin. */
function termineText(termine: readonly string[]): string | null {
  const texts = termine.map(dateText).filter((t) => t !== null);
  return texts.length > 0 ? texts.join(', ') : null;
}

// ---------- Argumente ----------

/** Ohne genannte Liste: die Liste des Projekts, in dem der Tab arbeitet, sonst „Allgemein“ (Ticket 43). */
function defaultTarget(ctx: ToolContext): ListTarget {
  return ctx.project === null ? { kind: 'general' } : { kind: 'project', folder: ctx.project };
}

/**
 * Eine genannte Liste. Gibt es sie noch nicht und ähnelt ihr Name einer bestehenden Liste, lehnt das Werkzeug ab, damit
 * kein Tippfehler eine zweite Liste erzeugt; mit `neueListe: true` entsteht sie trotzdem (Ticket 43).
 */
function namedTarget(tasks: TaskCore, name: string, newList: boolean): ListTarget {
  const lists = tasks.lists();
  if (!newList && !findListByName(lists, name)) {
    const similar = similarLists(lists, name);
    if (similar.length > 0) throw new ToolError(similarListMessage(name, similar));
  }
  return { kind: 'named', name };
}

/** „Es gibt schon die Liste „Admin“. Meinst du diese? …“ mit dem Weg zur bestehenden und zur neuen Liste. */
function similarListMessage(name: string, similar: readonly TaskList[]): string {
  const quoted = similar.map((l) => `„${l.name}“`);
  const listed = quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(', ')} und ${quoted.at(-1)}`;
  const known =
    similar.length === 1
      ? `Es gibt schon die Liste ${listed}. Meinst du diese? Noch ist nichts gespeichert. Frag den Nutzer; meint er ${listed}, rufe erneut mit liste ${listed} auf`
      : `Es gibt schon die Listen ${listed}. Meinst du eine davon? Noch ist nichts gespeichert. Frag den Nutzer; meint er eine davon, rufe erneut mit ihrem Namen als liste auf`;
  return `${known}, für eine neue Liste „${name}“ erneut mit neueListe: true.`;
}

/** Ein Schalter wie `neueListe` oder `alle`: fehlt er, `false`. `meaning` sagt im Fehler, wofür `true` steht. */
function readFlag(value: unknown, name: string, meaning: string): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new ToolError(`${name} muss true (${meaning}) oder false sein.`);
  return value;
}

function readTitle(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ToolError('Der Titel fehlt. Gib einen kurzen Titel an, etwa „Installer testen“.');
  }
  return value.trim();
}

/** Die Notiz; `null` entfernt sie (leerer Text), fehlt sie, `undefined`. */
function readNote(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (value === null) return '';
  if (typeof value !== 'string') throw new ToolError('Die Notiz muss ein Text sein.');
  return value.trim();
}

/**
 * Ein Termin oder eine Frist: der Wert, `null` zum Entfernen oder `undefined`, wenn er fehlt (auch als leerer Text).
 * `subject` nennt ihn im Fehler („Der Termin“, „Die Frist“).
 */
function readDate(value: unknown, subject: string): string | null | undefined {
  if (value === undefined || value === '') return undefined;
  if (value === null) return null;
  if (typeof value === 'string' && parseTaskDate(value)) return value;
  throw new ToolError(
    `${subject} „${String(value)}“ ist kein gültiges Datum. Gib ihn als ${DATE_FORM} an, etwa 2026-12-03 oder ` +
      '2026-12-03T09:00. Rechne relative Angaben wie „morgen“ selbst in ein Datum um; die aktuelle Zeit steht in der ' +
      'ersten Zeile dieser Antwort.',
  );
}

/**
 * Die Termine aus `termine` (Ticket 51) und dem alten Feld `termin`, vereinigt: die neue vollständige Liste, `[]` zum
 * Entfernen aller (auch `null` in einem der beiden Felder), oder `undefined`, wenn beide fehlen. Doppelte werden ohne
 * Fehler zusammengefasst. Mehr als `MAX_TERMINE` lehnt das Werkzeug ab, ohne etwas zu speichern; beim Ändern nur, wenn
 * es mehr werden als bisher (`before`), damit eine Aufgabe mit mehr Terminen aus „Später“ änderbar bleibt.
 */
function readTermine(args: Args, before: readonly string[] = []): string[] | undefined {
  const list = readDateList(args.termine);
  const single = readDate(args.termin, 'Der Termin');
  if (list === undefined && single === undefined) return undefined;
  const termine = normalizeTermine([...(list ?? []), ...(typeof single === 'string' ? [single] : [])]);
  if (tooManyTermine(termine, before)) {
    throw new ToolError(
      `Eine Aufgabe hat höchstens ${MAX_TERMINE} Termine; angegeben sind ${termine.length}. Noch ist nichts gespeichert. ` +
        `Gib höchstens ${MAX_TERMINE} Termine an.`,
    );
  }
  return termine;
}

/**
 * Die Liste `termine`: `undefined`, wenn sie fehlt, `null` zum Entfernen, sonst die Daten. Ein einzelner Text gilt als
 * Liste mit diesem Wert, ein Text mit einer JSON-Liste als diese Liste.
 */
function readDateList(value: unknown): string[] | null | undefined {
  if (value === undefined || value === '') return undefined;
  if (value === null) return null;
  let items: unknown = value;
  if (typeof value === 'string') {
    items = [value];
    if (value.trim().startsWith('[')) {
      try {
        items = JSON.parse(value) as unknown;
      } catch {
        // Bleibt ein einzelner Wert und scheitert unten als ungültiges Datum.
      }
    }
  }
  if (!Array.isArray(items)) {
    throw new ToolError(`termine muss eine Liste von Daten sein, je ${DATE_FORM}, etwa ["2026-12-07", "2026-12-09T09:00"].`);
  }
  const dates: string[] = [];
  for (const item of items) {
    if (item === '' || item === null) continue;
    const date = readDate(item, 'Der Termin');
    if (typeof date === 'string') dates.push(date);
  }
  return dates;
}

/** Ein genannter Listenname ohne Leerzeichen am Rand; fehlt er oder ist er leer, `undefined`. */
function readListName(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new ToolError('Der Listenname muss ein Text sein, etwa „Post“.');
  return value.trim() === '' ? undefined : value.trim();
}

/** Die Kennung einer Aufgabe, die es gibt. */
function readId(tasks: TaskCore, value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ToolError('Die Kennung fehlt. Rufe aufgaben_auflisten auf und gib die Kennung der Aufgabe als id an, etwa „t3“.');
  }
  const id = value.trim();
  if (!tasks.task(id)) {
    throw new ToolError(
      `Eine Aufgabe mit der Kennung „${id}“ gibt es nicht. Rufe aufgaben_auflisten mit stand „alle“ auf und nimm die Kennung aus der Antwort.`,
    );
  }
  return id;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

