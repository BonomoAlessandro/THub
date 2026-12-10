import { useRef } from 'react';
import type { HostKeepAwake } from '../../shared/remoteComputers';
import { ChevronIcon, CoffeeIcon } from '../icons';
import { Menu, type MenuEntry } from '../popup/Menu';
import { keepAwakeEntryText } from './keepAwakeText';
import type { SwitcherEntry } from './switcher';

/** Was der Umschalter zeigt und wohin er meldet; das offene Menü hält das Fenster, damit `Ctrl+Shift+R` es öffnen kann. */
export interface SwitcherProps {
  /** Der angezeigte Rechner: sein Name steht auf dem Knopf. */
  shownName: string;
  /** Eigener Rechner zuerst, dann die anderen nach Name (`switcherEntries`). */
  entries: SwitcherEntry[];
  /** Punkt am Knopf: ein anderer Rechner hat etwas Wartendes bzw. Fertiges (`switcherDot`). */
  dot: 'waiting' | 'finished' | null;
  /** Das Menü ist offen; `viaKeyboard`, wenn per Tastatur geöffnet (der erste Eintrag ist dann hervorgehoben). */
  menu: { viaKeyboard: boolean } | null;
  onToggleMenu(viaKeyboard: boolean): void;
  onCloseMenu(): void;
  /** Ein wählbarer Rechner wurde gewählt. */
  onChoose(id: string): void;
  /**
   * Ticket 70: „Wach halten“ eines entfernten Rechners ein- (`true`) bzw. ausgeschaltet; ausschalten fragt das Fenster
   * erst nach. Ohne Angabe gibt es den Eintrag nicht.
   */
  onKeepAwake?(id: string, keep: boolean): void;
  /** Maus über dem Knopf (Element) bzw. nicht mehr (`null`), für den Tooltip. */
  onHover(el: HTMLElement | null): void;
  /**
   * Ticket 71: eine Meldung über allen Rechnern im Menü, etwa „Tageslimit bei Cloudflare erreicht, weiter ab 01:00“; der
   * Knopf trägt sie dann als Hinweis (`data-notice`).
   */
  notice?: string | null;
}

/** Der Zustandspunkt vor einem Rechner im Menü: gefüllt, wenn er erreichbar ist. */
function StateDot({ on }: { on: boolean }) {
  return <span className={on ? 'switch-state on' : 'switch-state'} aria-hidden="true" />;
}

/** Ein Eintrag als Zeile „Zuhause · 1 wartet“. */
function entryLabel(entry: SwitcherEntry): string {
  return entry.detail ? `${entry.name} · ${entry.detail}` : entry.name;
}

/**
 * Die Einträge des Menüs: wählbare mit Häkchen beim angezeigten Rechner, die anderen gedämpft mit ihrem Grund. Der eigene
 * Rechner hat keinen Zustandspunkt. Seit Ticket 70 steht unter jedem erreichbaren entfernten Rechner mit aktuellem Stand
 * „Wach halten“ (mit `onKeepAwake`).
 */
export function switcherMenuEntries(
  entries: SwitcherEntry[],
  onChoose: (id: string) => void,
  onKeepAwake?: (id: string, keep: boolean) => void,
  notice?: string | null,
): MenuEntry[] {
  // Ticket 71: eine Meldung wie das Tageslimit gedämpft über allen Rechnern.
  const head: MenuEntry[] = notice ? [{ kind: 'muted', label: notice }] : [];
  return [
    ...head,
    ...entries.flatMap((entry): MenuEntry[] => {
      const icon = entry.own ? undefined : <StateDot on={entry.selectable} />;
      if (!entry.selectable) return [{ kind: 'muted', label: entryLabel(entry), icon }];
      const item: MenuEntry = { kind: 'item', label: entryLabel(entry), icon, checked: entry.current, run: () => onChoose(entry.id) };
      return entry.awake && onKeepAwake ? [item, keepAwakeEntry(entry.id, entry.awake, onKeepAwake)] : [item];
    }),
  ];
}

/** „Wach halten“ eines entfernten Rechners (Ticket 70): Häkchen nach der wirksamen Stufe, gedämpft mit Grund. */
function keepAwakeEntry(id: string, awake: HostKeepAwake, onKeepAwake: (id: string, keep: boolean) => void): MenuEntry {
  const text = keepAwakeEntryText(awake);
  const icon = <CoffeeIcon />;
  if (!text.enabled) return { kind: 'muted', label: text.label, icon };
  return { kind: 'item', label: text.label, icon, checked: text.checked, run: () => onKeepAwake(id, !text.checked) };
}

/**
 * Umschalter ganz links in der Titelleiste (Ticket 65): der Name des angezeigten Rechners mit Pfeil, ein Punkt, wenn ein
 * anderer Rechner etwas Fertiges oder Wartendes hat, und das Menü aller Rechner. Ausserhalb der Zieh-Fläche wie die Tabs;
 * schrumpft nie.
 */
export function ComputerSwitcher({
  shownName,
  entries,
  dot,
  menu,
  onToggleMenu,
  onCloseMenu,
  onChoose,
  onKeepAwake,
  onHover,
  notice = null,
}: SwitcherProps) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={ref}
        className={menu ? 'switcher open' : 'switcher'}
        aria-label={notice ? `Rechner wählen, angezeigt: ${shownName}. ${notice}` : `Rechner wählen, angezeigt: ${shownName}`}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        data-dot={dot ?? undefined}
        data-notice={notice ?? undefined}
        // Per Tastatur ausgelöst (Enter, Leertaste) ist `detail` 0: dann gleich den ersten Eintrag hervorheben.
        onClick={(e) => {
          onHover(null);
          onToggleMenu(e.detail === 0);
        }}
        onMouseEnter={(e) => !menu && onHover(e.currentTarget)}
        onMouseLeave={() => onHover(null)}
        onMouseDown={() => onHover(null)}
      >
        <span className="switcher-name">{shownName}</span>
        <ChevronIcon />
        {dot && <span className="switcher-dot" aria-hidden="true" />}
      </button>
      {menu && ref.current && (
        <Menu
          label="Rechner"
          entries={switcherMenuEntries(entries, onChoose, onKeepAwake, notice)}
          anchor={ref.current}
          highlightFirst={menu.viaKeyboard}
          onClose={onCloseMenu}
        />
      )}
    </>
  );
}
