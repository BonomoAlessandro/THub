// Klicks, Links und Einfügen bei einem entfernten Tab (Ticket 68, Spezifikation „Oberfläche“ → Klicks, die sonst dem
// Programm gehören, und Links; „Zwischenablage“), als reine Regeln ohne DOM, damit sie sich mit einem echten xterm.js in
// Node prüfen lassen. Die Ansicht (`RemoteTerminal.tsx`) hängt sie an Maus und Tasten.
//
// - Schaltet ein Programm die Maus ein (Claude im Vollbild), gehören ihm lokal auch Rechtsklick und `Ctrl` + Klick;
//   Claude fügte dann selbst aus der Zwischenablage ein und öffnete Links selbst, auf dem falschen Rechner. Bei einem
//   entfernten Tab nimmt THub beide deshalb immer selbst: Rechtsklick kopiert eine Markierung oder fügt den Text des Gasts
//   ein, `Ctrl` + Linksklick öffnet einen Link beim Gast und bewirkt ohne Link nichts (Claude öffnet auch Links mit
//   anderen Protokollen wie `file:`). Alle anderen Klicks, Ziehen und das Mausrad bekommt das Programm.
// - `Ctrl+V` fügt ein wie lokal: in PowerShell ohne Bracketed Paste über die Zwischenablage des Gastgebers (er legt den
//   Text dort ab und schickt `^V`, PSReadLine fügt ihn als Ganzes ein), überall sonst als Eingabe, mit Bracketed Paste,
//   wenn das Programm es verlangt.
// - Links: `http` und `https` öffnen im eigenen Browser; zeigt die Adresse auf den Rechner selbst (`localhost` und
//   Ähnliches), liefe die Seite auf dem Gastgeber, und statt des Browsers kommt ein Hinweis.

import type { Terminal } from '@xterm/xterm';
import { isLocalAddress, webLink } from '../../shared/links';
import { clipboardKeyAction } from '../terminal/clipboardKeys';
import { clickBelongsToProgram, type MouseButtons } from '../terminal/mouse';

/**
 * Was mit einem Mausklick in die Ansicht eines entfernten Tabs geschieht:
 * - `own`: xterm.js behandelt ihn selbst (Markieren, Links), das Programm hat die Maus nicht eingeschaltet oder Shift;
 * - `program`: er geht als Mausmeldung ans Programm;
 * - `menu`: Rechtsklick, den THub nimmt (kopieren oder einfügen), nie fürs Programm;
 * - `link`: `Ctrl` + Linksklick; nur die Erkennung der Links von xterm.js sieht ihn, nie das Programm;
 * - `denied`: beim Zuschauen ein Klick, der dem Programm gehörte; er bewirkt nichts und lässt den Balken aufleuchten.
 */
export type RemoteClick = 'own' | 'program' | 'menu' | 'link' | 'denied';

/** Was ein Mausklick in die Ansicht eines entfernten Tabs tut (siehe `RemoteClick`). */
export function remoteClick(term: Pick<Terminal, 'modes'>, event: MouseButtons, controlling: boolean): RemoteClick {
  if (!clickBelongsToProgram(term, event)) return 'own';
  if (event.button === 2) return 'menu';
  if (event.button === 0 && event.ctrlKey) return 'link';
  return controlling ? 'program' : 'denied';
}

/** Wie `Ctrl+V` bei einem entfernten Tab einfügt: als Eingabe oder über die Zwischenablage des Gastgebers. */
export type PasteRoute = 'input' | 'hostClipboard';

/**
 * Wie `Ctrl+V` einfügt: Wo THub die Taste lokal dem Programm liesse (PowerShell ohne Bracketed Paste, `clipboardKeyAction`),
 * über die Zwischenablage des Gastgebers; sonst als Eingabe. Ein Rechtsklick fügt immer als Eingabe ein, wie lokal.
 * @param shellId die Shell, mit der der Tab beim Gastgeber läuft
 */
export function pasteRoute(term: Pick<Terminal, 'modes'>, shellId: string | undefined): PasteRoute {
  const action = clipboardKeyAction('paste', { modes: term.modes, hasSelection: () => false }, shellId);
  return action === 'program' ? 'hostClipboard' : 'input';
}

/** Was ein Klick auf einen Link bei einem entfernten Tab tut: im eigenen Browser öffnen oder den Hinweis zeigen. */
export type RemoteLink = { kind: 'open'; url: string } | { kind: 'onHost'; url: string };

/**
 * Was ein Klick auf einen Link (OSC 8 oder Adresse im Klartext) bei einem entfernten Tab tut: nur `Ctrl` mit der linken
 * Taste, nur `http` und `https`, auch wenn das Programm die Maus eingeschaltet hat (dann nimmt THub `Ctrl` + Klick immer
 * selbst). Eine Adresse auf den Rechner selbst öffnet nicht, sondern ergibt den Hinweis.
 * @returns `null`, wenn der Klick nichts öffnet
 */
export function remoteLink(event: Pick<MouseButtons, 'button' | 'ctrlKey'>, uri: string): RemoteLink | null {
  if (event.button !== 0 || !event.ctrlKey) return null;
  const url = webLink(uri);
  if (!url) return null;
  return isLocalAddress(url) ? { kind: 'onHost', url } : { kind: 'open', url };
}

/** Der Hinweis zu einer Adresse auf den Gastgeber selbst. */
export function onHostLinkText(hostName: string): string {
  return `Diese Seite läuft auf ${hostName} und ist von hier aus nicht erreichbar.`;
}

export const COPY_ADDRESS_LABEL = 'Adresse kopieren';
