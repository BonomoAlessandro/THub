// Umschalter zwischen dem eigenen und den entfernten Rechnern (Ticket 65, Spezifikation „Oberfläche“ → Umschalter,
// Kürzel, Unterbrochen), als reine Funktionen ohne DOM: Einträge des Menüs, der Punkt am Knopf, was `Ctrl+Shift+R`
// tut, die Einträge der Palette, was die Fläche eines entfernten Rechners zeigt, und welche Befehle an den eigenen
// Rechner zu ihm zurückschalten.

import {
  NO_COUNTS,
  type HostKeepAwake,
  type RemoteComputerEntry,
  type RemoteComputersView,
  type TabCounts,
} from '../../shared/remoteComputers';
import type { HostState } from '../../shared/remoteMachines';
import type { WorkspaceCommand } from '../../shared/types';
import { limitText } from './usageText';

/** Kennung und Name des eigenen Rechners, wie ihn der Umschalter zeigt. */
export interface OwnEntry {
  id: string;
  name: string;
  counts: TabCounts;
}

/** Ein Eintrag im Menü des Umschalters. */
export interface SwitcherEntry {
  id: string;
  name: string;
  /** Der eigene Rechner; er hat keinen Zustand, er ist immer da. */
  own: boolean;
  /** Wählbar ist der eigene und jeder erreichbare; die anderen stehen gedämpft da. */
  selectable: boolean;
  /** Gerade angezeigt. */
  current: boolean;
  /** Was hinter dem Namen steht: „2 fertig“, „1 wartet“, „erreichbar“, „nicht erreichbar“ … */
  detail: string | null;
  /** Ticket 70: sein Wachhalten für den Eintrag „Wach halten“, nur bei einem erreichbaren mit aktuellem Stand. */
  awake?: HostKeepAwake;
}

/** „2 fertig“, „1 wartet“, beides „1 wartet · 2 fertig“; ohne beides `null`. */
export function countsText(counts: TabCounts): string | null {
  const parts: string[] = [];
  if (counts.waiting > 0) parts.push(`${counts.waiting} wartet`);
  if (counts.finished > 0) parts.push(`${counts.finished} fertig`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Der Zustand eines nicht wählbaren Rechners als Grund; „Update nötig“ nennt den Rechner, der es braucht. */
export function stateText(state: HostState, name: string): string {
  switch (state.kind) {
    case 'reachable':
      return 'erreichbar';
    case 'unreachable':
      return 'nicht erreichbar';
    case 'notShared':
      return 'nicht freigegeben';
    case 'notPaired':
      return 'nicht mehr gekoppelt';
    case 'updateRequired':
      return state.who === 'self' ? 'Update nötig auf diesem Rechner' : `Update nötig auf ${name}`;
  }
}

/** Ob es den Umschalter gibt: nur, wenn „Diese Rechner kann ich steuern“ nicht leer ist. */
export function showsSwitcher(computers: RemoteComputersView | null): computers is RemoteComputersView {
  return computers !== null && computers.computers.length > 0;
}

/** Die entfernten Rechner nach Name. */
function byName(computers: RemoteComputersView): RemoteComputerEntry[] {
  return [...computers.computers].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

function reachable(entry: RemoteComputerEntry): boolean {
  return entry.state.kind === 'reachable';
}

/** Das Menü: der eigene Rechner, dann die anderen nach Name, jeder mit Zustand bzw. Zählung. */
export function switcherEntries(own: OwnEntry, computers: RemoteComputersView, shownId: string): SwitcherEntry[] {
  return [
    { id: own.id, name: own.name, own: true, selectable: true, current: shownId === own.id, detail: countsText(own.counts) },
    ...byName(computers).map((entry) => ({
      id: entry.id,
      name: entry.name,
      own: false,
      selectable: reachable(entry),
      current: shownId === entry.id,
      detail: reachable(entry) ? (countsText(entry.counts) ?? 'erreichbar') : stateText(entry.state, entry.name),
      ...(reachable(entry) && entry.awake ? { awake: entry.awake } : {}),
    })),
  ];
}

/**
 * Der Punkt am Knopf: wenn ein anderer als der angezeigte Rechner etwas Fertiges oder Wartendes hat; orange, sobald
 * etwas wartet, sonst grün. `null` ohne Punkt.
 */
export function switcherDot(own: OwnEntry, computers: RemoteComputersView, shownId: string): 'waiting' | 'finished' | null {
  const others = [own, ...computers.computers].filter((c) => c.id !== shownId).map((c) => c.counts);
  if (others.some((c) => c.waiting > 0)) return 'waiting';
  if (others.some((c) => c.finished > 0)) return 'finished';
  return null;
}

/** Was `Ctrl+Shift+R` tut. */
export type SwitchKeyAction = { kind: 'switch'; to: string } | { kind: 'menu' };

/**
 * `Ctrl+Shift+R` (Ticket 65): Bei genau einem steuerbaren, erreichbaren Rechner hin und her zwischen ihm und dem eigenen,
 * sonst das Menü. Ohne steuerbaren Rechner `null`: Die Taste geht ans Terminal (`switchKeyEnabled`).
 */
export function switchKeyAction(ownId: string, computers: RemoteComputersView | null, shownId: string): SwitchKeyAction | null {
  if (!showsSwitcher(computers)) return null;
  const candidates = computers.computers.filter(reachable);
  if (candidates.length !== 1) return { kind: 'menu' };
  return { kind: 'switch', to: shownId === ownId ? candidates[0].id : ownId };
}

/** Ob `Ctrl+Shift+R` ein Kürzel ist: nur mit einem steuerbaren Rechner, sonst geht die Taste ans Terminal. */
export function switchKeyEnabled(computers: RemoteComputersView | null): boolean {
  return showsSwitcher(computers);
}

/** Ein Eintrag „Zu Zuhause wechseln“ der Palette. */
export interface SwitchTarget {
  id: string;
  label: string;
}

/** Die Palette bietet jeden anderen wählbaren Rechner an: zurück zum eigenen und jeden erreichbaren entfernten. */
export function switchTargets(ownId: string, computers: RemoteComputersView | null, shownId: string): SwitchTarget[] {
  if (!showsSwitcher(computers)) return [];
  const back: SwitchTarget[] = shownId === ownId ? [] : [{ id: ownId, label: 'Zu diesem Rechner wechseln' }];
  return [
    ...back,
    ...byName(computers)
      .filter((entry) => reachable(entry) && entry.id !== shownId)
      .map((entry) => ({ id: entry.id, label: `Zu ${entry.name} wechseln` })),
  ];
}

/** Was die Fläche eines entfernten Rechners zeigt. */
export type RemoteShown =
  /** Sein Stand ist aktuell. */
  | { kind: 'live' }
  /** Die Verbindung ist weg oder kommt gerade erst: Der letzte Stand steht blass und gesperrt da. */
  | { kind: 'interrupted'; text: string }
  /** Er ist nicht mehr freigegeben oder gekoppelt (oder braucht ein Update): Es geht nicht von selbst weiter. */
  | { kind: 'ended'; text: string };

export const INTERRUPTED_TEXT = 'Verbindung unterbrochen, wird neu aufgebaut';
export const BACK_LABEL = 'Zu diesem Rechner zurück';

/**
 * Wie es um den angezeigten entfernten Rechner steht. Fehlt er in der Liste (die Kopplung ist hier entfernt), gilt er
 * als nicht mehr gekoppelt.
 * @param name sein Name, wie ihn das Fenster zuletzt kannte
 * @param limit Ticket 71: Das Tageslimit bei Cloudflare ist erreicht (`RemoteComputersView.limit`); statt „Verbindung
 *   unterbrochen“ steht dann, ab wann es weitergeht.
 * @param timeZone für Tests; ohne Angabe die des Rechners
 */
export function remoteShown(
  entry: RemoteComputerEntry | undefined,
  name: string,
  limit?: { resumeAt: number } | null,
  timeZone?: string,
): RemoteShown {
  if (!entry) return { kind: 'ended', text: `${name} ist nicht mehr gekoppelt.` };
  if (entry.live) return { kind: 'live' };
  switch (entry.state.kind) {
    case 'notShared':
      return { kind: 'ended', text: `${entry.name} ist nicht mehr freigegeben.` };
    case 'notPaired':
      return { kind: 'ended', text: `${entry.name} ist nicht mehr gekoppelt.` };
    case 'updateRequired':
      return {
        kind: 'ended',
        text:
          entry.state.who === 'self'
            ? `Für ${entry.name} braucht dieser Rechner ein Update.`
            : `${entry.name} braucht ein Update.`,
      };
    case 'reachable':
    case 'unreachable':
      return { kind: 'interrupted', text: limit ? limitText(limit.resumeAt, timeZone) : INTERRUPTED_TEXT };
  }
}

/** Die Zählung des eigenen Rechners für Menü und Punkt; ohne Tabs keine. */
export function ownEntry(id: string, name: string, counts: TabCounts | null): OwnEntry {
  return { id, name, counts: counts ?? NO_COUNTS };
}

/**
 * Ob ein Befehl an den eigenen Rechner einen eigenen Tab zeigt und das Fenster deshalb zu ihm zurückschaltet (Ticket
 * 65): ein Klick auf einen eigenen Hinweis, „Öffnen“ an einer Erinnerung, eine Kurzmeldung „Aufgabe erfasst“ und
 * „Aufgaben öffnen“.
 */
export function showsOwnTab(command: WorkspaceCommand): boolean {
  switch (command.type) {
    case 'openToast':
    case 'showTask':
    case 'openTasks':
      return true;
    case 'reminderAction':
      return command.action === 'open';
    default:
      return false;
  }
}
