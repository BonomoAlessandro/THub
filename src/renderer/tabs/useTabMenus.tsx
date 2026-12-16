import { useEffect, useState, type ReactNode } from 'react';
import type { Computer, GroupSnapshot, RecentDir, ShellOption, TabSnapshot } from '../../shared/types';
import { Menu, type MenuPoint } from '../popup/Menu';
import { focusTerminal } from '../terminal/terminalViews';
import { groupMenuEntries } from './groupMenu';
import { newTabMenuEntries } from './newTabMenu';
import { choosesProjectColor, projectColorEntries } from './projectColor';
import { tabMenuEntries } from './tabMenu';

/** Das offene Pfeil-Menü: woran es hängt, die beim Öffnen abgefragten Ordner, und ob es per Tastatur geöffnet wurde. */
interface NewTabMenuState {
  anchor: HTMLElement;
  recentDirs: RecentDir[];
  viaKeyboard: boolean;
}

/** Das offene Rechtsklick-Menü eines Tabs; `colors`: an seiner Stelle das Menü „Farbe des Projekts“ (Ticket 75). */
interface TabMenuState {
  tabId: string;
  at: MenuPoint;
  colors?: boolean;
}

/** Das offene Rechtsklick-Menü einer Gruppe: für welche Gruppe und wo im Fenster. */
interface GroupMenuState {
  groupId: string;
  at: MenuPoint;
}

interface TabMenusOptions {
  /** Der Rechner, dessen Tabs gezeigt werden (Ticket 60): Befehle aus den Menüs gehen an ihn. */
  computer: Computer;
  tabs: readonly TabSnapshot[];
  groups: readonly GroupSnapshot[];
  activeTabId: string | null;
  /** Die erkannten Shells für das Pfeil-Menü und die Standard-Shell mit dem Etikett „Standard“. */
  shells: ShellOption[];
  defaultShellId: string;
  /** Nur ansehen (Tickets 65 und 67): Das Menü eines Tabs hat nur „Pfad kopieren“. */
  viewOnly: boolean;
  /** „Umbenennen“ im Menü eines Tabs bzw. „Gruppe umbenennen“ im Menü einer Gruppe. */
  onRenameTab(tabId: string): void;
  onRenameGroup(groupId: string): void;
  /** Gerade wird gezogen: Ein Rechtsklick öffnet dann kein Menü. */
  dragging: boolean;
  /** Ein Menü geht auf: Der Tooltip schliesst. */
  hideTooltip(): void;
  /** Das Menü eines Tabs oder einer Gruppe geht auf, etwa um die Liste einer Gruppe zu schliessen. */
  onOpenMenu?(): void;
}

/**
 * Die Menüs, die Tab-Leiste und Seitenleiste gleich zeigen (seit Ticket 80 an einem Ort): das Pfeil-Menü „Shell oder
 * Ordner wählen“ am `+`, das Rechtsklick-Menü eines Tabs, an dessen Stelle „Farbe des Projekts ▸“ das Menü der Farben
 * setzt (Ticket 75), und das Rechtsklick-Menü einer Gruppe (Ticket 36). Die Ordner werden bei jedem Öffnen frisch
 * abgefragt; ein zweiter Klick auf den Pfeil schliesst sein Menü wieder. Nach einem Menü gehört der Fokus wieder dem
 * Terminal; ein neuer Tab holt ihn sich beim Anzeigen selbst. Ein inzwischen geschlossener Tab hat kein Menü mehr, eine
 * verschwundene Gruppe keines, und verliert ein Tab sein Projekt (etwa nach `cd`), schliesst auch das Menü der Farben.
 *
 * `menus` sind die offenen Menüs zum Zeichnen; der Aufrufer stellt sie in seine Oberfläche.
 */
export function useTabMenus({
  computer,
  tabs,
  groups,
  activeTabId,
  shells,
  defaultShellId,
  viewOnly,
  onRenameTab,
  onRenameGroup,
  dragging,
  hideTooltip,
  onOpenMenu,
}: TabMenusOptions): {
  /** Das Pfeil-Menü ist offen. */
  newTabOpen: boolean;
  /** Klick auf den Pfeil: Menü öffnen bzw. schliessen; `viaKeyboard`, wenn per Enter oder Leertaste ausgelöst. */
  toggleNewTab(anchor: HTMLElement, viaKeyboard: boolean): void;
  /** Rechtsklick auf einen Tab: sein Menü an der Stelle des Klicks. Der Tab wird dabei nicht aktiv. */
  openTabMenu(tabId: string, at: MenuPoint): void;
  /** Rechtsklick auf einen Gruppen-Tab bzw. eine Kopfzeile: das Menü der Gruppe an der Stelle des Klicks. */
  openGroupMenu(groupId: string, at: MenuPoint): void;
  /** Das Menü eines Tabs oder einer Gruppe ist offen; solange erscheint kein Tooltip an den Tabs. */
  tabOrGroupMenuOpen: boolean;
  /** Schliesst alle drei, ohne den Fokus zu verschieben (etwa wenn die Liste einer Gruppe aufgeht). */
  closeAll(): void;
  menus: ReactNode;
} {
  const [menu, setMenu] = useState<NewTabMenuState | null>(null);
  const [tabMenu, setTabMenu] = useState<TabMenuState | null>(null);
  const [groupMenu, setGroupMenu] = useState<GroupMenuState | null>(null);

  const toggleNewTab = (anchor: HTMLElement, viaKeyboard: boolean) => {
    hideTooltip();
    if (menu) {
      closeMenu();
      return;
    }
    void computer.loadRecentDirs().then((recentDirs) => setMenu({ anchor, recentDirs, viaKeyboard }));
  };
  const closeMenu = () => {
    setMenu(null);
    focusTerminal(computer, activeTabId);
  };
  const openTabMenu = (tabId: string, at: MenuPoint) => {
    if (dragging) return;
    hideTooltip();
    onOpenMenu?.();
    setMenu(null);
    setGroupMenu(null);
    setTabMenu({ tabId, at });
  };
  const closeTabMenu = () => {
    setTabMenu(null);
    focusTerminal(computer, activeTabId);
  };
  const openGroupMenu = (groupId: string, at: MenuPoint) => {
    if (dragging) return;
    hideTooltip();
    onOpenMenu?.();
    setMenu(null);
    setTabMenu(null);
    setGroupMenu({ groupId, at });
  };
  const closeGroupMenu = () => {
    setGroupMenu(null);
    focusTerminal(computer, activeTabId);
  };
  const closeAll = () => {
    setMenu(null);
    setTabMenu(null);
    setGroupMenu(null);
  };

  const menuTab = tabMenu ? tabs.find((t) => t.id === tabMenu.tabId) : undefined;
  useEffect(() => {
    if (tabMenu && (!menuTab || (tabMenu.colors && !choosesProjectColor(menuTab)))) setTabMenu(null);
  }, [tabMenu, menuTab]);
  const menuGroup = groupMenu ? groups.find((g) => g.id === groupMenu.groupId) : undefined;
  useEffect(() => {
    if (groupMenu && !menuGroup) setGroupMenu(null);
  }, [groupMenu, menuGroup]);

  const menus = (
    <>
      {menu && menu.anchor.isConnected && (
        <Menu
          label="Shell oder Ordner wählen"
          entries={newTabMenuEntries(computer, shells, defaultShellId, menu.recentDirs)}
          anchor={menu.anchor}
          highlightFirst={menu.viaKeyboard}
          onClose={closeMenu}
        />
      )}
      {tabMenu && menuTab && !tabMenu.colors && (
        <Menu
          label={`Tab „${menuTab.name}“`}
          entries={tabMenuEntries(computer, menuTab, groups, () => onRenameTab(menuTab.id), {
            viewOnly,
            // Ticket 75: „Farbe des Projekts ▸“ ersetzt das Menü an derselben Stelle durch die Farben.
            onProjectColor: () => setTabMenu({ ...tabMenu, colors: true }),
          })}
          anchor={tabMenu.at}
          onClose={closeTabMenu}
        />
      )}
      {tabMenu && menuTab && tabMenu.colors && (
        <Menu
          label="Farbe des Projekts"
          entries={projectColorEntries(computer, menuTab)}
          anchor={tabMenu.at}
          onClose={closeTabMenu}
        />
      )}
      {groupMenu && menuGroup && (
        <Menu
          label={`Gruppe „${menuGroup.name}“`}
          entries={groupMenuEntries(computer, menuGroup, () => onRenameGroup(menuGroup.id))}
          anchor={groupMenu.at}
          onClose={closeGroupMenu}
        />
      )}
    </>
  );

  return {
    newTabOpen: menu !== null,
    toggleNewTab,
    openTabMenu,
    openGroupMenu,
    tabOrGroupMenuOpen: tabMenu !== null || groupMenu !== null,
    closeAll,
    menus,
  };
}
