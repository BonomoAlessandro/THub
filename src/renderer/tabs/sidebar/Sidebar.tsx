import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type { ClaudeAccountSettings } from '../../../shared/accounts';
import type { Computer, GroupSnapshot, RecentDir, ShellOption, TabSnapshot } from '../../../shared/types';
import { ChevronIcon, PlusIcon } from '../../icons';
import { Menu, type MenuPoint } from '../../popup/Menu';
import { notifyDenied } from '../../remote/controlText';
import { focusTerminal } from '../../terminal/terminalViews';
import { groupTipRows } from '../groupLabels';
import { groupMenuEntries } from '../groupMenu';
import { newTabMenuEntries } from '../newTabMenu';
import { choosesProjectColor, projectColorEntries } from '../projectColor';
import { RenameInput } from '../Tab';
import type { RenameTarget } from '../TabBar';
import { tabMenuEntries } from '../tabMenu';
import { TabTipContent } from '../TabTip';
import { Tooltip } from '../Tooltip';
import { useTooltip } from '../useTooltip';
import type { SideDragged } from './sideDrag';
import { clampWidth, SIDEBAR_ICON_WIDTH, SIDEBAR_WIDTH } from './sidebarPrefs';
import { headClick, shownRow, sideItems, type SideItem } from './sidebarRows';
import { SideGroupHead, SideTabRow, type HeadRenaming, type MemberPlace } from './SideRows';
import { useSideDrag } from './useSideDrag';

/** Höhe der weichen Kanten der Liste bei Überlauf; der angezeigte Tab rückt ganz heraus. */
const FADE_PX = 20;
/** So weit verschieben die Pfeiltasten am rechten Rand die Breite, in px. */
const KEY_STEP_PX = 16;

interface SidebarProps {
  /** Der Rechner, dessen Tabs die Seitenleiste zeigt (wie die Tab-Leiste, Ticket 60): Befehle gehen an ihn. */
  computer: Computer;
  /** Alle Tabs in der Reihenfolge der Leiste; die Tabs einer Gruppe stehen zusammen. */
  tabs: TabSnapshot[];
  groups: GroupSnapshot[];
  activeTabId: string | null;
  /** Die erkannten Shells für das Pfeil-Menü und die Standard-Shell mit dem Etikett „Standard“. */
  shells: ShellOption[];
  defaultShellId: string;
  renaming: RenameTarget | null;
  onStartRename(target: RenameTarget): void;
  onFinishRename(target: RenameTarget, name: string | null): void;
  /** Die Claude-Konten (Ticket 53) für den Tooltip eines Claude-Tabs. */
  accounts: ClaudeAccountSettings;
  /** Nur ansehen (Tickets 65 und 67): nichts ändern, kein neuer Tab; das Menü eines Tabs hat nur „Pfad kopieren“. */
  viewOnly?: boolean;
  /** Beim Zuschauen am eigenen Rechner: welche Tabs sich trotzdem wählen lassen (Ticket 67). */
  canActivate?(tabId: string): boolean;
  /** Der Stand ist nicht aktuell (Verbindung unterbrochen, Ticket 65): Die Zeilen stehen blass da. */
  faded?: boolean;
  /** Breite der aufgeklappten Seitenleiste in px. */
  width: number;
  /** Auf Symbolbreite zugeklappt: nur Symbol und Farbe, der Name im Tooltip. */
  collapsed: boolean;
  /** Der rechte Rand wurde gezogen: die neue Breite, zum Speichern. */
  onResize(width: number): void;
  /** Die zugeklappten Gruppen dieses Rechners. */
  closedGroups: ReadonlySet<string>;
  onToggleGroup(groupId: string): void;
  /**
   * Der Fuss unten in der Seitenleiste (`SideFooter`): Er bleibt stehen, die Liste scrollt darüber. Ohne Angabe (oder
   * ohne Inhalt, etwa in einem normalen Terminal) reicht die Liste bis unten.
   */
  footer?: ReactNode;
}

/** Das offene Pfeil-Menü: die beim Öffnen abgefragten Ordner, und ob es per Tastatur geöffnet wurde. */
interface NewTabMenuState {
  recentDirs: RecentDir[];
  viaKeyboard: boolean;
}

/** Das offene Rechtsklick-Menü eines Tabs; `colors`: an seiner Stelle das Menü „Farbe des Projekts“ (Ticket 75). */
interface TabMenuState {
  tabId: string;
  at: MenuPoint;
  colors?: boolean;
}

/** Was der Tooltip zeigt: ein Tab oder eine Gruppe rechts neben der Zeile, ein Text unter einem Knopf. */
type SideTip = { kind: 'tab'; tabId: string } | { kind: 'group'; groupId: string } | { kind: 'text'; text: string };

/**
 * Klicks in Titel- und Seitenleiste lassen den Fokus im Terminal. Nur ein offenes Umbenennen verliert ihn und übernimmt
 * damit den Namen (wie in der Tab-Leiste).
 */
export function keepTerminalFocus(e: MouseEvent): void {
  if (!(document.activeElement instanceof HTMLInputElement)) e.preventDefault();
}

/**
 * Die Seitenleiste (Ticket 77): die Tabs links unter der Titelleiste, bis zum unteren Rand. Oben `+` und der Pfeil
 * „Shell oder Ordner wählen“, darunter die Einträge in der Reihenfolge der früheren Tab-Leiste: einzelne Tabs als
 * Zeilen, Gruppen als Abschnitt mit Kopfzeile und ihren Tabs eingerückt darunter.
 * Ziehen sortiert um, bildet Gruppen, schiebt in Gruppen und aus ihnen heraus (`useSideDrag`, mit den Befehlen aus
 * Ticket 76). Der rechte Rand lässt sich ziehen; auf Symbolbreite zugeklappt bleiben Symbol und Farbe, der Name steht
 * im Tooltip. Bei vielen Tabs scrollt die Liste, und der angezeigte Tab bleibt sichtbar.
 *
 * Wie die Tab-Leiste zeigt sie nur an und schickt Befehle an ihren Rechner; Menüs, Tooltip, Umbenennen und Symbole sind
 * dieselben. Breite und zugeklappte Gruppen kommen von aussen (`useSidebarPrefs`), ebenso der Fuss unten (`footer`).
 */
export function Sidebar({
  computer,
  tabs,
  groups,
  activeTabId,
  shells,
  defaultShellId,
  renaming,
  onStartRename,
  onFinishRename,
  accounts,
  viewOnly = false,
  canActivate,
  faded = false,
  width,
  collapsed,
  onResize,
  closedGroups,
  onToggleGroup,
  footer,
}: SidebarProps) {
  const asideRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const chevronRef = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<NewTabMenuState | null>(null);
  const [tabMenu, setTabMenu] = useState<TabMenuState | null>(null);
  const [groupMenu, setGroupMenu] = useState<{ groupId: string; at: MenuPoint } | null>(null);
  const [fade, setFade] = useState({ top: false, bottom: false });
  /** Die Breite, solange der rechte Rand gezogen wird; danach gilt die gespeicherte. */
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const tooltip = useTooltip<SideTip>();
  const hideTooltip = tooltip.hide;
  const drag = useSideDrag(listRef, { onCommand: (command) => computer.send(command), onStart: hideTooltip });
  const draggingId = drag.state.draggingId;
  const items = useMemo(() => sideItems(tabs, groups, closedGroups), [tabs, groups, closedGroups]);
  const shownWidth = collapsed ? SIDEBAR_ICON_WIDTH : (dragWidth ?? width);

  // Die Hinweise unten und die Spalte oben rechts bleiben rechts der Seitenleiste (sidebar.css).
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--side-w', `${shownWidth}px`);
    return () => {
      root.removeProperty('--side-w');
    };
  }, [shownWidth]);

  // ---------- Menüs, wie in der Tab-Leiste ----------

  // Die Ordner werden bei jedem Öffnen frisch abgefragt; ein zweiter Klick auf den Pfeil schliesst das Menü wieder.
  const toggleMenu = (viaKeyboard: boolean) => {
    hideTooltip();
    if (menu) {
      closeMenu();
      return;
    }
    void computer.loadRecentDirs().then((recentDirs) => setMenu({ recentDirs, viaKeyboard }));
  };
  const closeMenu = () => {
    setMenu(null);
    focusTerminal(computer, activeTabId);
  };
  const openTabMenu = (tabId: string, at: MenuPoint) => {
    if (draggingId) return;
    hideTooltip();
    setMenu(null);
    setGroupMenu(null);
    setTabMenu({ tabId, at });
  };
  const closeTabMenu = () => {
    setTabMenu(null);
    focusTerminal(computer, activeTabId);
  };
  const openGroupMenu = (groupId: string, at: MenuPoint) => {
    if (draggingId) return;
    hideTooltip();
    setMenu(null);
    setTabMenu(null);
    setGroupMenu({ groupId, at });
  };
  const closeGroupMenu = () => {
    setGroupMenu(null);
    focusTerminal(computer, activeTabId);
  };

  // Ein inzwischen geschlossener Tab hat kein Menü mehr, eine verschwundene Gruppe keines.
  const menuTab = tabMenu ? tabs.find((t) => t.id === tabMenu.tabId) : undefined;
  useEffect(() => {
    if (tabMenu && (!menuTab || (tabMenu.colors && !choosesProjectColor(menuTab)))) setTabMenu(null);
  }, [tabMenu, menuTab]);
  const menuGroup = groupMenu ? groups.find((g) => g.id === groupMenu.groupId) : undefined;
  useEffect(() => {
    if (groupMenu && !menuGroup) setGroupMenu(null);
  }, [groupMenu, menuGroup]);

  // Beim Umbenennen stört der Tooltip.
  useEffect(() => {
    if (renaming) hideTooltip();
  }, [renaming, hideTooltip]);

  // ---------- Scrollen: weiche Kanten, angezeigter Tab sichtbar ----------

  const updateFades = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const top = list.scrollTop > 2;
    const bottom = list.scrollTop + list.clientHeight < list.scrollHeight - 2;
    setFade((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  }, []);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(updateFades);
    observer.observe(list);
    return () => observer.disconnect();
  }, [updateFades]);

  // Der angezeigte Tab bleibt sichtbar (neuer Tab, Wechsel per Tastatur), in einer zugeklappten Gruppe ihre Kopfzeile;
  // danach, wie auch nach dem Auf- und Zuklappen einer Gruppe, die weichen Kanten nachführen.
  const shown = shownRow(items, activeTabId);
  const shownKey = shown ? `${shown.kind}:${shown.kind === 'tab' ? shown.tabId : shown.groupId}` : '';
  useLayoutEffect(() => {
    const list = listRef.current;
    const el = list && shown ? rowElement(list, shown) : null;
    if (list && el) {
      const box = list.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      const top = rect.top - box.top + list.scrollTop - FADE_PX;
      const bottom = rect.bottom - box.top + list.scrollTop + FADE_PX;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
    updateFades();
    // `shown` steckt in `shownKey`.
  }, [shownKey, items.length, tabs.length, closedGroups, collapsed, updateFades]);

  // ---------- Umbenennen auf Symbolbreite: ein Feld rechts neben der Zeile ----------

  const renameHost = collapsed && renaming ? renameRow(items, renaming) : null;
  const [floatTop, setFloatTop] = useState<number | null>(null);
  const renameHostKey = renameHost ? `${renameHost.kind}:${renameHost.id}` : '';
  useLayoutEffect(() => {
    const aside = asideRef.current;
    const list = listRef.current;
    const el = aside && list && renameHost ? rowElement(list, renameHost.row) : null;
    setFloatTop(el && aside ? el.getBoundingClientRect().top - aside.getBoundingClientRect().top : null);
    // `renameHost` steckt in `renameHostKey`.
  }, [renameHostKey]);

  // ---------- Breite: rechten Rand ziehen ----------

  const onResizeStart = (e: PointerEvent<HTMLDivElement>) => {
    const aside = asideRef.current;
    if (!aside || e.button !== 0 || !e.isPrimary) return;
    // Kein Markieren und kein Fokuswechsel: Das Terminal behält den Fokus.
    e.preventDefault();
    const el = e.currentTarget;
    const { pointerId } = e;
    try {
      el.setPointerCapture(pointerId);
    } catch {
      return;
    }
    hideTooltip();
    // Der Rand folgt der Maus mit dem Abstand, an dem sie ihn gegriffen hat.
    const left = aside.getBoundingClientRect().left + (e.clientX - aside.getBoundingClientRect().right);
    const at = (x: number) => clampWidth(x - left);
    let finished = false;
    const onMove = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId === pointerId) setDragWidth(at(ev.clientX));
    };
    const finish = (next: number | null) => {
      if (finished) return;
      finished = true;
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('lostpointercapture', onCancel);
      if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
      document.documentElement.classList.remove('col-resize');
      setDragWidth(null);
      if (next !== null) onResize(next);
    };
    const onUp = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId === pointerId) finish(at(ev.clientX));
    };
    const onCancel = () => finish(null);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('lostpointercapture', onCancel);
    document.documentElement.classList.add('col-resize');
    setDragWidth(width);
  };
  const onResizeKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? KEY_STEP_PX : e.key === 'ArrowLeft' ? -KEY_STEP_PX : 0;
    if (step === 0) return;
    e.preventDefault();
    onResize(clampWidth(width + step));
  };

  // ---------- Zeilen ----------

  const denied = () => notifyDenied();
  const activates = (tabId: string) => !viewOnly || canActivate?.(tabId) === true;
  const anyMenu = tabMenu !== null || groupMenu !== null;
  const hover = (el: HTMLElement | null, content: SideTip) =>
    el && !renaming && !anyMenu && !draggingId ? tooltip.schedule(el, content) : hideTooltip();

  const renderTab = (tab: TabSnapshot, entry: number, member?: MemberPlace & { size: number }) => {
    const dragged: SideDragged = member
      ? { kind: 'member', tabId: tab.id, groupId: member.groupId, entry, index: member.index, size: member.size }
      : { kind: 'tab', tabId: tab.id, entry, special: tab.special !== undefined };
    return (
      <SideTabRow
        key={tab.id}
        tab={tab}
        entry={entry}
        member={member}
        active={tab.id === activeTabId}
        renaming={!collapsed && renaming?.kind === 'tab' && renaming.id === tab.id}
        dragging={tab.id === draggingId}
        dropTarget={tab.id === drag.state.intoTabId}
        closable={!viewOnly}
        onActivate={() => {
          if (!activates(tab.id)) return denied();
          if (tab.id === activeTabId) focusTerminal(computer, tab.id);
          else computer.send({ type: 'activateTab', tabId: tab.id });
        }}
        onClose={() => (viewOnly ? denied() : computer.send({ type: 'requestClose', tabIds: [tab.id] }))}
        onStartRename={() => (viewOnly ? denied() : onStartRename({ kind: 'tab', id: tab.id }))}
        onFinishRename={(name) => onFinishRename({ kind: 'tab', id: tab.id }, name)}
        onHover={(el) => hover(el, { kind: 'tab', tabId: tab.id })}
        onPointerDown={(e) => (viewOnly ? undefined : drag.startDrag(e, dragged))}
        onContextMenu={(x, y) => openTabMenu(tab.id, { x, y })}
      />
    );
  };

  const renderGroup = (item: Extract<SideItem, { kind: 'group' }>) => {
    const { group, members, entry, open } = item;
    const selected = members.find((t) => t.id === group.selectedTabId) ?? members[0];
    // Wird in einer zugeklappten Gruppe ein Tab umbenannt (F2), zeigt die Kopfzeile seinen Namen als Eingabefeld.
    const renamingTab =
      !open && renaming?.kind === 'tab' ? members.find((t) => t.id === renaming.id) : undefined;
    let headRenaming: HeadRenaming | null = null;
    if (!collapsed && renaming?.kind === 'group' && renaming.id === group.id) headRenaming = { kind: 'group' };
    else if (!collapsed && renamingTab) headRenaming = { kind: 'tab', tab: renamingTab };
    const target: RenameTarget = renamingTab ? { kind: 'tab', id: renamingTab.id } : { kind: 'group', id: group.id };
    const sectionClass = ['side-group', open && 'open', group.id === draggingId && 'dragging'].filter(Boolean).join(' ');
    return (
      <div key={group.id} className={sectionClass} role="group" aria-label={`Gruppe „${group.name}“`}>
        <SideGroupHead
          group={group}
          selected={selected}
          entry={entry}
          open={open}
          active={!open && group.selectedTabId === activeTabId}
          renaming={headRenaming}
          dropTarget={group.id === drag.state.intoGroupId}
          // Ein Klick zeigt den gewählten Tab an; zeigt sie ihn schon, klappt er die Gruppe auf bzw. zu.
          onClick={() => {
            const action = headClick(group.selectedTabId, activeTabId, activates(selected.id));
            if (action === 'toggle') onToggleGroup(group.id);
            else if (action === 'denied') denied();
            else computer.send({ type: 'activateTab', tabId: selected.id });
            return action;
          }}
          onToggle={() => {
            hideTooltip();
            onToggleGroup(group.id);
          }}
          onStartRename={() => (viewOnly ? denied() : onStartRename({ kind: 'group', id: group.id }))}
          onFinishRename={(name) => onFinishRename(target, name)}
          onHover={(el) => hover(el, { kind: 'group', groupId: group.id })}
          onPointerDown={(e) => (viewOnly ? undefined : drag.startDrag(e, { kind: 'group', groupId: group.id, entry }))}
          onContextMenu={(x, y) => (viewOnly ? denied() : openGroupMenu(group.id, { x, y }))}
        />
        {open &&
          members.map((tab, index) =>
            renderTab(tab, entry, {
              groupId: group.id,
              index,
              last: index === members.length - 1,
              size: members.length,
            }),
          )}
      </div>
    );
  };

  const tip = tooltip.state;
  const tipTab = tip?.kind === 'tab' ? tabs.find((t) => t.id === tip.tabId) : undefined;
  const tipGroup = tip?.kind === 'group' ? groups.find((g) => g.id === tip.groupId) : undefined;
  const tipSelected = tipGroup && tabs.find((t) => t.id === tipGroup.selectedTabId);
  const asideClass = ['sidebar', collapsed && 'collapsed', computer.remote && 'remote'].filter(Boolean).join(' ');
  const listClass = ['side-list', fade.top && 'fade-t', fade.bottom && 'fade-b', faded && 'faded']
    .filter(Boolean)
    .join(' ');
  const mark = drag.state.mark;

  return (
    <aside
      ref={asideRef}
      className={asideClass}
      style={{ '--side-w': `${shownWidth}px` } as CSSProperties}
      aria-label="Tabs"
      onMouseDown={keepTerminalFocus}
    >
      <div className="side-top">
        <div className="newtab">
          <button
            className="icon-btn"
            aria-label="Neues Terminal"
            disabled={viewOnly}
            onClick={() => computer.send({ type: 'createTab' })}
            onMouseEnter={(e) => tooltip.schedule(e.currentTarget, { kind: 'text', text: 'Neues Terminal (Ctrl+Shift+T)' })}
            onMouseLeave={hideTooltip}
            onMouseDown={hideTooltip}
          >
            <PlusIcon />
          </button>
          <button
            ref={chevronRef}
            className={menu ? 'icon-btn chevron open' : 'icon-btn chevron'}
            aria-label="Shell oder Ordner wählen"
            aria-haspopup="menu"
            aria-expanded={menu !== null}
            disabled={viewOnly}
            // Per Tastatur ausgelöst (Enter, Leertaste) ist `detail` 0: dann gleich den ersten Eintrag hervorheben.
            onClick={(e) => toggleMenu(e.detail === 0)}
            onMouseEnter={(e) =>
              !menu && tooltip.schedule(e.currentTarget, { kind: 'text', text: 'Shell oder Ordner wählen' })
            }
            onMouseLeave={hideTooltip}
            onMouseDown={hideTooltip}
          >
            <ChevronIcon />
          </button>
        </div>
      </div>
      <div
        ref={listRef}
        className={listClass}
        role="tablist"
        aria-orientation="vertical"
        aria-label="Terminals"
        onScroll={() => {
          updateFades();
          hideTooltip();
        }}
      >
        {items.map((item) => (item.kind === 'tab' ? renderTab(item.tab, item.entry) : renderGroup(item)))}
        {/* Einfügemarke beim Ziehen: Hier landet der Eintrag beim Loslassen. */}
        {mark && <div className={mark.inGroup ? 'side-drop-mark in-group' : 'side-drop-mark'} style={{ top: mark.top }} />}
      </div>
      {footer}
      {!collapsed && (
        <div
          className={dragWidth !== null ? 'side-resize dragging' : 'side-resize'}
          role="separator"
          aria-orientation="vertical"
          aria-label="Breite der Seitenleiste"
          aria-valuemin={SIDEBAR_WIDTH.min}
          aria-valuemax={SIDEBAR_WIDTH.max}
          aria-valuenow={shownWidth}
          tabIndex={0}
          onPointerDown={onResizeStart}
          onKeyDown={onResizeKey}
        />
      )}
      {renameHost && floatTop !== null && (
        <div className="side-rename-float" style={{ top: floatTop }}>
          <RenameInput
            key={renameHostKey}
            initial={renameHost.initial}
            label={renameHost.kind === 'group' ? 'Name der Gruppe' : 'Name des Tabs'}
            onFinish={(name) => renaming && onFinishRename(renaming, name)}
          />
        </div>
      )}

      {menu && chevronRef.current && (
        <Menu
          label="Shell oder Ordner wählen"
          entries={newTabMenuEntries(computer, shells, defaultShellId, menu.recentDirs)}
          anchor={chevronRef.current}
          highlightFirst={menu.viaKeyboard}
          onClose={closeMenu}
        />
      )}
      {tabMenu && menuTab && !tabMenu.colors && (
        <Menu
          label={`Tab „${menuTab.name}“`}
          entries={tabMenuEntries(computer, menuTab, groups, () => onStartRename({ kind: 'tab', id: menuTab.id }), {
            viewOnly,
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
          entries={groupMenuEntries(computer, menuGroup, () => onStartRename({ kind: 'group', id: menuGroup.id }))}
          anchor={groupMenu.at}
          onClose={closeGroupMenu}
        />
      )}

      {tip?.kind === 'text' && <Tooltip anchor={tip.anchor}>{tip.text}</Tooltip>}
      {tip && tipTab && (
        <Tooltip anchor={tip.anchor} placement="right">
          <TabTipContent tab={tipTab} accounts={accounts} />
        </Tooltip>
      )}
      {tip && tipGroup && tipSelected && (
        <Tooltip anchor={tip.anchor} placement="right">
          <b>{tipGroup.name}</b>
          <dl>
            {groupTipRows(tipGroup, tipSelected, tabs, accounts).map((row, i) => (
              <Fragment key={i}>
                <dt>{row.label}</dt>
                <dd className={row.mono ? 'mono' : undefined}>{row.value}</dd>
              </Fragment>
            ))}
          </dl>
        </Tooltip>
      )}
    </aside>
  );
}

/** Eine Zeile der Liste: die eines Tabs bzw. die Kopfzeile einer Gruppe. */
type RowRef = { kind: 'tab'; tabId: string } | { kind: 'head'; groupId: string };

function rowElement(list: HTMLElement, row: RowRef): HTMLElement | null {
  const selector =
    row.kind === 'tab'
      ? `[data-row][data-tab-id="${CSS.escape(row.tabId)}"]`
      : `[data-row="head"][data-group-id="${CSS.escape(row.groupId)}"]`;
  return list.querySelector<HTMLElement>(selector);
}

/**
 * Wo auf Symbolbreite umbenannt wird: die Zeile des Tabs bzw., in einer zugeklappten Gruppe, ihre Kopfzeile; dazu der
 * bisherige Name. `null`, wenn es das Ziel nicht mehr gibt.
 */
function renameRow(
  items: readonly SideItem[],
  target: RenameTarget,
): { kind: 'tab' | 'group'; id: string; initial: string; row: RowRef } | null {
  for (const item of items) {
    if (item.kind === 'tab' && target.kind === 'tab' && item.tab.id === target.id) {
      return { kind: 'tab', id: target.id, initial: item.tab.name, row: { kind: 'tab', tabId: target.id } };
    }
    if (item.kind !== 'group') continue;
    if (target.kind === 'group' && item.group.id === target.id) {
      return { kind: 'group', id: target.id, initial: item.group.name, row: { kind: 'head', groupId: target.id } };
    }
    const member = target.kind === 'tab' ? item.members.find((t) => t.id === target.id) : undefined;
    if (member) {
      const row: RowRef = item.open ? { kind: 'tab', tabId: member.id } : { kind: 'head', groupId: item.group.id };
      return { kind: 'tab', id: member.id, initial: member.name, row };
    }
  }
  return null;
}
