// Der Balken über dem Terminal beim Zuschauen (Ticket 67, Spezifikation „Oberfläche“ → Zuschauen), als reine Funktionen:
// Wortlaut in beiden Richtungen und wann es ihn gibt. Ein Versuch, beim Zuschauen etwas zu ändern (tippen, einfügen,
// klicken, Tabs ändern), lässt ihn kurz aufleuchten (`notifyDenied`).

import type { Controller } from '../../shared/types';

export const RECLAIM_LABEL = 'Steuerung zurückholen';
export const TAKE_LABEL = 'Steuerung übernehmen';

/** Was der Balken zeigt: der Satz und der Knopf. */
export interface ControlBarContent {
  text: string;
  button: string;
}

/** Am eigenen Rechner, solange ein Gast steuert: „Wird von Notebook gesteuert“ mit „Steuerung zurückholen“. */
export function ownControlBar(controller: Controller): ControlBarContent | null {
  if (controller.side === 'local') return null;
  return { text: `Wird von ${controller.name || 'einem anderen Rechner'} gesteuert`, button: RECLAIM_LABEL };
}

/**
 * Bei einem entfernten Rechner, den dieser nicht steuert: „Zuhause steuert“ (der Rechner selbst) bzw. „Büro steuert“ (ein
 * dritter) mit „Steuerung übernehmen“. Steuert dieser Rechner, gibt es keinen Balken.
 * @param hostName Name des angezeigten Rechners
 * @param controlling dieser Rechner steuert ihn
 */
export function remoteControlBar(controller: Controller, hostName: string, controlling: boolean): ControlBarContent | null {
  if (controlling) return null;
  const name = controller.side === 'local' ? hostName : controller.name || 'Ein anderer Rechner';
  return { text: `${name} steuert`, button: TAKE_LABEL };
}

/**
 * Eine Einfügung, die der Gastgeber abwiese (mehr als 16 Mi Zeichen oder 1024 Teile, `inputFits`), geht nicht hinaus
 * (Ticket 67); das steht kurz über dem Terminal.
 */
export function pasteTooLargeText(hostName: string): string {
  return `Der Text ist zu gross, um ihn auf ${hostName} einzufügen.`;
}

type DeniedListener = () => void;
const deniedListeners = new Set<DeniedListener>();

/** Beim Zuschauen wurde versucht, etwas zu ändern: Der Balken leuchtet kurz auf. */
export function notifyDenied(): void {
  for (const listener of deniedListeners) listener();
}

/** Hört auf Versuche beim Zuschauen; liefert, wie man wieder aufhört. */
export function onDenied(listener: DeniedListener): () => void {
  deniedListeners.add(listener);
  return () => deniedListeners.delete(listener);
}
