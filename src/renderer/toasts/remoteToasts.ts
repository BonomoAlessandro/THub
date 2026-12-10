// Hinweise von allen Rechnern im selben Stapel (Ticket 69), ohne DOM, damit es sich prüfen lässt: Wie die eigenen und
// die Hinweise entfernter Rechner zusammenkommen, wie ein entfernter Hinweis heisst und was THub sagt, wenn ein Rechner
// beim Klick nicht mehr erreichbar ist.

import type { RemoteToast } from '../../shared/remoteComputers';
import type { ToastSnapshot } from '../../shared/types';
import { groupedName } from '../tabs/tabLabel';

/** Woher ein Hinweis im Stapel kommt: vom eigenen Rechner oder von einem entfernten, mit Name und Tab. */
export type StackSource =
  | { kind: 'own' }
  | {
      kind: 'remote';
      computerId: string;
      /** Der Name des Rechners, wie ihn der Umschalter nennt. */
      computerName: string;
      /** Name und Gruppe des Tabs; fehlt bei einem Hinweis ohne Tab. */
      tab?: { name: string; group?: string };
    };

/** Ein Hinweis im Stapel, mit einem Schlüssel, der über alle Rechner eindeutig ist. */
export interface StackToast {
  key: string;
  /** Der Platz seines Tabs (Rechner und Tab), damit ein neuer Hinweis desselben Tabs den alten ohne Animation ersetzt. */
  tabKey: string | undefined;
  toast: ToastSnapshot;
  source: StackSource;
}

/** Die Hinweise eines entfernten Rechners, wie die Liste für den Umschalter sie bringt. */
export interface RemoteToastList {
  computerId: string;
  computerName: string;
  toasts: readonly RemoteToast[];
}

/**
 * Die eigenen Hinweise und die der entfernten Rechner in einer Liste. Die Reihenfolge des Eintreffens hält der Stapel
 * selbst: Was neu ist, kommt oben dazu, egal, von welchem Rechner.
 * @param ownId die Kennung des eigenen Rechners (`ownComputer.id`)
 */
export function stackToasts(
  ownId: string,
  own: readonly ToastSnapshot[],
  remote: readonly RemoteToastList[],
): StackToast[] {
  const items: StackToast[] = own.map((toast) => ({
    key: `${ownId}:${toast.id}`,
    tabKey: toast.tabId === undefined ? undefined : `${ownId}:${toast.tabId}`,
    toast,
    source: { kind: 'own' },
  }));
  for (const { computerId, computerName, toasts } of remote) {
    for (const { toast, tab } of toasts) {
      items.push({
        key: `${computerId}:${toast.id}`,
        tabKey: toast.tabId === undefined ? undefined : `${computerId}:${toast.tabId}`,
        toast,
        source: { kind: 'remote', computerId, computerName, ...(tab ? { tab } : {}) },
      });
    }
  }
  return items;
}

/**
 * Wie ein Hinweis eines entfernten Rechners seinen Tab nennt: „Zuhause · projekt“, in einer Gruppe
 * „Zuhause · Kunde › web“.
 */
export function remoteTabName(computerName: string, tab: { name: string; group?: string }): string {
  return `${computerName} · ${groupedName(tab.group, tab.name)}`;
}

/** Der Titel eines Hinweises ohne Tab von einem entfernten Rechner: „Zuhause · Rechner wach halten ausgeschaltet“. */
export function remoteTitle(computerName: string, title: string): string {
  return `${computerName} · ${title}`;
}

/** Was THub sagt, wenn ein Rechner beim Klick auf seinen Hinweis nicht mehr erreichbar ist. */
export function unreachableText(computerName: string): { title: string; message: string } {
  return {
    title: `${computerName} ist nicht erreichbar`,
    message: 'Seine Hinweise kommen wieder, sobald die Verbindung steht.',
  };
}
