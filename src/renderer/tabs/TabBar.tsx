import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ClaudeAccountSettings } from '../../shared/accounts';
import { barEntries } from '../../shared/barEntries';
import type {
  Computer,
  GroupSnapshot,
  KeepAwakeMode,
  KeepAwakeState,
  ShellOption,
  TabSnapshot,
} from '../../shared/types';
import type { TasksDue } from '../tasks/tasksOverview';
import { Menu } from '../popup/Menu';
import { ComputerSwitcher, type SwitcherProps } from '../remote/ComputerSwitcher';
import { notifyDenied } from '../remote/controlText';
import type { SharingIndicator } from '../remote/SharingButton';
import { shortcutHint } from '../shortcuts';
import { focusTerminal } from '../terminal/terminalViews';
import { groupListEntries } from './groupMenu';
import { GroupTab, type GroupRenaming } from './GroupTab';
import { GroupTipContent } from './GroupTip';
import { keepTerminalFocus } from './keepTerminalFocus';
import { NewTabButtons } from './NewTabButtons';
import type { RenameTarget } from './RenameInput';
import { Tab } from './Tab';
import { TabTipContent } from './TabTip';
import { TitleButtons } from './TitleButtons';
import { Tooltip } from './Tooltip';
import { useTabDrag } from './useTabDrag';
import { useTabMenus } from './useTabMenus';
import { useTooltip } from './useTooltip';

/** Breite der weichen Kanten der Leiste bei Überlauf; ein angesteuerter Tab rückt ganz heraus. */
const FADE_PX = 28;

interface TabBarProps {
  /**
   * Der Rechner, dessen Tabs die Leiste zeigt (Ticket 60): Befehle zu Tabs und Gruppen gehen an ihn. Wachhalten, Aufgaben
   * und Zahnrad gehören immer zum eigenen Rechner.
   */
  computer: Computer;
  /** Alle Tabs in der Reihenfolge der Leiste; die Tabs einer Gruppe stehen zusammen. */
  tabs: TabSnapshot[];
  /** Die Gruppen (Ticket 36); eine Gruppe ist ein einziger Eintrag der Leiste. */
  groups: GroupSnapshot[];
  activeTabId: string | null;
  /** Die erkannten Shells für das Pfeil-Menü. */
  shells: ShellOption[];
  /** Die Standard-Shell; sie trägt im Pfeil-Menü das Etikett „Standard“. */
  defaultShellId: string;
  /** Was gerade umbenannt wird. */
  renaming: RenameTarget | null;
  onStartRename(target: RenameTarget): void;
  /** Ende des Umbenennens: der eingegebene Name, oder `null` bei Abbruch. */
  onFinishRename(target: RenameTarget, name: string | null): void;
  /** Das Zahnrad öffnet die Einstellungen. */
  onOpenSettings(): void;
  /** Rechner wach halten an/aus und die gewählte Stufe (Ticket 28), für den Schalter neben dem Zahnrad. */
  keepAwake: boolean;
  keepAwakeMode: KeepAwakeMode;
  /**
   * Ticket 70: Wachhalten durch die Freigabe und Aussetzen durch einen Gast; der Schalter zeigt weiter nur die eigene
   * Wahl, sein Tooltip nennt das dazu. Ohne Angabe nichts.
   */
  keepAwakeState?: KeepAwakeState;
  /** Der Aufgaben-Tab wird angezeigt (Ticket 44); der Knopf „Aufgaben“ ist dann hervorgehoben. */
  tasksActive: boolean;
  /** Überfällige und heute fällige Aufgaben für die Zahl am Knopf „Aufgaben“ und seinen Tooltip (Ticket 45). */
  tasksDue: TasksDue;
  /** Der Knopf „Aufgaben“ öffnet den Aufgaben-Tab oder springt zu ihm. */
  onOpenTasks(): void;
  /** Die Claude-Konten (Ticket 53): Ab zwei Konten nennt der Tooltip eines Claude-Tabs sein Konto. */
  accounts: ClaudeAccountSettings;
  /**
   * Symbol der Freigabe (Ticket 64) links neben dem Wachhalten, nur bei eingeschalteter Freigabe; ohne Angabe oder `null`
   * gibt es keines. Gehört wie Wachhalten, Aufgaben und Zahnrad immer zum eigenen Rechner.
   */
  sharing?: SharingIndicator | null;
  onTurnOffSharing?(): void;
  onOpenRemoteSettings?(): void;
  /**
   * Umschalter ganz links (Ticket 65), nur wenn dieser Rechner einen anderen steuern kann; ohne Angabe oder `null` gibt
   * es keinen.
   */
  switcher?: Omit<SwitcherProps, 'onHover'> | null;
  /**
   * Die Tabs lassen sich nur ansehen (Ticket 65; seit Ticket 67 beim Zuschauen): nicht wählen, verschieben, umbenennen
   * oder schliessen, kein neuer Tab; das Rechtsklick-Menü hat nur „Pfad kopieren“. Ein Versuch lässt den Balken
   * aufleuchten.
   */
  viewOnly?: boolean;
  /**
   * Beim Zuschauen am eigenen Rechner (Ticket 67): welche Tabs sich trotzdem wählen lassen, nämlich der Aufgaben-Tab und,
   * während er angezeigt ist, jeder andere (zurück zum gemeinsamen Tab).
   */
  canActivate?(tabId: string): boolean;
  /** Der Stand ist nicht aktuell (Verbindung unterbrochen, Ticket 65): Die Tabs stehen blass da. */
  faded?: boolean;
}

/** Die offene Liste einer Gruppe (Ticket 36): unter ihrem Gruppen-Tab, und ob per Tastatur geöffnet. */
interface GroupListState {
  groupId: string;
  anchor: HTMLElement;
  viaKeyboard: boolean;
}

/** Was der Tooltip zeigt; die Knöpfe rechts haben seit Ticket 77 ihren eigenen (`TitleButtons`). */
type TooltipContent = { kind: 'tab'; tabId: string } | { kind: 'group'; groupId: string } | { kind: 'text'; text: string };

/**
 * Titelleiste mit der Tab-Leiste, gestaltet wie im Prototyp: Tabs, `+` mit Pfeil-Menü, freie Fläche zum
 * Verschieben des Fensters, bei eingeschalteter Freigabe ihr Symbol (Ticket 64), Schalter „Rechner wach halten“ mit
 * Pfeil-Menü, Zahnrad; rechts daneben liegen die nativen
 * Fensterknöpfe. Bei vielen Tabs
 * werden die Tabs schmaler und die Leiste scrollbar. Rechtsklick auf einen Tab öffnet sein Menü, Ziehen
 * sortiert die Tabs um. Eine Gruppe ist ein einziger Gruppen-Tab mit einer Liste ihrer Tabs (Ticket 36). Die Leiste
 * zeigt nur an und schickt Befehle; die Tab-Logik liegt im Kern.
 *
 * Seit Ticket 80 ist sie eine von zwei Darstellungen (die andere ist die Seitenleiste, `sidebar/Sidebar.tsx`); mit ihr
 * teilt sie die Menüs (`useTabMenus`), `+` mit Pfeil (`NewTabButtons`), die Knöpfe rechts (`TitleButtons`), Tooltips,
 * Umbenennen und Symbole.
 */
export function TabBar({
  computer,
  tabs,
  groups,
  activeTabId,
  shells,
  defaultShellId,
  renaming,
  onStartRename,
  onFinishRename,
  onOpenSettings,
  keepAwake,
  keepAwakeMode,
  keepAwakeState,
  tasksActive,
  tasksDue,
  onOpenTasks,
  accounts,
  sharing = null,
  onTurnOffSharing,
  onOpenRemoteSettings,
  switcher = null,
  viewOnly = false,
  canActivate,
  faded = false,
}: TabBarProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ left: false, right: false });
  const [groupList, setGroupList] = useState<GroupListState | null>(null);
  const tooltip = useTooltip<TooltipContent>();
  const hideTooltip = tooltip.hide;
  // Die Reihenfolge ändert der Kern; die Leiste zeigt sie mit dem nächsten Ereignis. Jede Geste ist ein Befehl (Ticket 76).
  const drag = useTabDrag(stripRef, {
    onMove: (entry, index) =>
      entry.kind === 'tab'
        ? computer.send({ type: 'moveTab', tabId: entry.id, index })
        : computer.send({ type: 'moveGroup', groupId: entry.id, index }),
    onDropIntoGroup: (tabId, groupId) => computer.send({ type: 'moveTabToGroup', tabId, groupId }),
    onGroupWith: (targetTabId, tabId) => computer.send({ type: 'groupTabs', targetTabId, tabId }),
    onMoveInGroup: (tabId, groupId, index) => computer.send({ type: 'moveTabToGroup', tabId, groupId, index }),
    onLeaveGroup: (tabId, index) => computer.send({ type: 'removeTabFromGroup', tabId, index }),
    onListLeft: () => closeGroupList(),
    onStart: hideTooltip,
  });
  const draggingId = drag.state.draggingId ?? drag.state.list?.tabId ?? null;

  const startRenameGroup = (groupId: string) => {
    setGroupList(null);
    onStartRename({ kind: 'group', id: groupId });
  };

  // Pfeil-Menü, Rechtsklick-Menü eines Tabs (auch in der Liste einer Gruppe) und eines Gruppen-Tabs, wie in der
  // Seitenleiste; geht eines davon auf, schliesst die Liste einer Gruppe.
  const menus = useTabMenus({
    computer,
    tabs,
    groups,
    activeTabId,
    shells,
    defaultShellId,
    viewOnly,
    onRenameTab: (tabId) => onStartRename({ kind: 'tab', id: tabId }),
    onRenameGroup: startRenameGroup,
    dragging: draggingId !== null,
    hideTooltip,
    onOpenMenu: () => setGroupList(null),
  });

  // Die Liste einer Gruppe unter ihrem Gruppen-Tab; ein zweiter Klick schliesst sie wieder.
  const toggleGroupList = (groupId: string, anchor: HTMLElement, viaKeyboard: boolean) => {
    hideTooltip();
    if (groupList?.groupId === groupId) {
      closeGroupList();
      return;
    }
    menus.closeAll();
    setGroupList({ groupId, anchor, viaKeyboard });
  };

  const closeGroupList = () => {
    setGroupList(null);
    focusTerminal(computer, activeTabId);
  };

  // Eine verschwundene Gruppe hat keine Liste mehr.
  const listGroup = groupList ? groups.find((g) => g.id === groupList.groupId) : undefined;
  useEffect(() => {
    if (groupList && (!listGroup || !groupList.anchor.isConnected)) setGroupList(null);
  }, [groupList, listGroup]);
  // Geht die Liste zu (Klick daneben, Grössenänderung, Gruppe weg), endet ein Ziehen aus ihr ohne Wirkung (Ticket 76).
  const { cancelListDrag } = drag;
  useEffect(() => {
    if (!groupList) cancelListDrag();
  }, [groupList, cancelListDrag]);

  const updateFades = useCallback(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const left = strip.scrollLeft > 2;
    const right = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2;
    setFade((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  // Mausrad scrollt die Leiste waagrecht; bei Grössenänderungen die weichen Kanten nachführen.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      strip.scrollLeft += e.deltaY;
      e.preventDefault();
    };
    strip.addEventListener('wheel', onWheel, { passive: false });
    const observer = new ResizeObserver(updateFades);
    observer.observe(strip);
    return () => {
      strip.removeEventListener('wheel', onWheel);
      observer.disconnect();
    };
  }, [updateFades]);

  // Der aktive Tab bleibt sichtbar, auch bei überlaufender Leiste (neuer Tab, Wechsel per Tastatur); in einer Gruppe
  // ihr Gruppen-Tab.
  const activeEntryId = tabs.find((t) => t.id === activeTabId)?.groupId ?? activeTabId;
  useLayoutEffect(() => {
    const strip = stripRef.current;
    const el = activeEntryId
      ? strip?.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(activeEntryId)}"]`)
      : null;
    if (strip && el) {
      const left = el.offsetLeft - FADE_PX;
      const right = el.offsetLeft + el.offsetWidth + FADE_PX;
      if (left < strip.scrollLeft) strip.scrollLeft = left;
      else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth;
    }
    updateFades();
  }, [activeEntryId, tabs.length, groups.length, updateFades]);

  // Beim Umbenennen stört der Tooltip.
  useEffect(() => {
    if (renaming) hideTooltip();
  }, [renaming, hideTooltip]);

  const stripClass = ['tabstrip', fade.left && 'fade-l', fade.right && 'fade-r', faded && 'faded']
    .filter(Boolean)
    .join(' ');
  /** Nur ansehen: Was einen Tab ändern würde, tut nichts. */
  const ignore = () => undefined;
  /** Nur ansehen: Ein Versuch, etwas zu ändern, lässt den Balken aufleuchten (Ticket 67). */
  const denied = () => notifyDenied();
  const activates = (tabId: string) => !viewOnly || canActivate?.(tabId) === true;
  const tip = tooltip.state;
  const tipTab = tip?.kind === 'tab' ? tabs.find((t) => t.id === tip.tabId) : undefined;
  const tipGroup = tip?.kind === 'group' ? groups.find((g) => g.id === tip.groupId) : undefined;
  const tipSelected = tipGroup && tabs.find((t) => t.id === tipGroup.selectedTabId);
  // Solange ein Menü an einem Tab offen ist, erscheint kein Tooltip.
  const anyTabMenu = menus.tabOrGroupMenuOpen || groupList !== null;

  const renderTab = (tab: TabSnapshot) => (
    <Tab
      key={tab.id}
      tab={tab}
      active={tab.id === activeTabId}
      renaming={renaming?.kind === 'tab' && renaming.id === tab.id}
      dragging={tab.id === drag.state.draggingId}
      dropTarget={tab.id === drag.state.intoTabId}
      onActivate={() => {
        if (!activates(tab.id)) return denied();
        if (tab.id === activeTabId) focusTerminal(computer, tab.id);
        else computer.send({ type: 'activateTab', tabId: tab.id });
      }}
      onClose={() => (viewOnly ? denied() : computer.send({ type: 'requestClose', tabIds: [tab.id] }))}
      closable={!viewOnly}
      onStartRename={() => (viewOnly ? denied() : onStartRename({ kind: 'tab', id: tab.id }))}
      onFinishRename={(name) => onFinishRename({ kind: 'tab', id: tab.id }, name)}
      onHover={(el) =>
        el && !renaming && !anyTabMenu && !draggingId
          ? tooltip.schedule(el, { kind: 'tab', tabId: tab.id })
          : hideTooltip()
      }
      // Der Aufgaben-Tab lässt sich verschieben, aber in keine Gruppe ziehen (Ticket 44).
      onPointerDown={(e) =>
        viewOnly ? ignore() : drag.startDrag(e, { kind: 'tab', id: tab.id, solo: tab.special !== undefined })
      }
      onContextMenu={(x, y) => menus.openTabMenu(tab.id, { x, y })}
    />
  );

  const renderGroup = (group: GroupSnapshot, members: TabSnapshot[]) => {
    const selected = members.find((t) => t.id === group.selectedTabId) ?? members[0];
    // Wird ein Tab der Gruppe umbenannt (F2, Menü des Tabs), zeigt der Gruppen-Tab dessen Namen als Eingabefeld.
    const renamingTab = renaming?.kind === 'tab' ? members.find((t) => t.id === renaming.id) : undefined;
    let groupRenaming: GroupRenaming | null = null;
    if (renaming?.kind === 'group' && renaming.id === group.id) groupRenaming = { kind: 'group' };
    else if (renamingTab) groupRenaming = { kind: 'tab', tab: renamingTab };
    const target: RenameTarget = renamingTab ? { kind: 'tab', id: renamingTab.id } : { kind: 'group', id: group.id };
    const active = group.selectedTabId === activeTabId;
    return (
      <GroupTab
        key={group.id}
        group={group}
        selected={selected}
        members={members}
        active={active}
        renaming={groupRenaming}
        dragging={group.id === drag.state.draggingId}
        dropTarget={group.id === drag.state.intoGroupId}
        listOpen={groupList?.groupId === group.id}
        // Ein Klick zeigt den gewählten Tab an; ist die Gruppe schon aktiv, öffnet er die Liste.
        onClick={(el) => {
          if (viewOnly && (active || !activates(selected.id))) return denied();
          if (active) toggleGroupList(group.id, el, false);
          else computer.send({ type: 'activateTab', tabId: selected.id });
        }}
        onToggleList={(el, viaKeyboard) => (viewOnly ? denied() : toggleGroupList(group.id, el, viaKeyboard))}
        onStartRename={() => (viewOnly ? denied() : startRenameGroup(group.id))}
        onFinishRename={(name) => onFinishRename(target, name)}
        onHover={(el) =>
          el && !renaming && !anyTabMenu && !draggingId
            ? tooltip.schedule(el, { kind: 'group', groupId: group.id })
            : hideTooltip()
        }
        onPointerDown={(e) => (viewOnly ? ignore() : drag.startDrag(e, { kind: 'group', id: group.id }))}
        onContextMenu={(x, y) => (viewOnly ? denied() : menus.openGroupMenu(group.id, { x, y }))}
      />
    );
  };

  return (
    <header className={computer.remote ? 'titlebar remote' : 'titlebar'} onMouseDown={keepTerminalFocus}>
      {switcher && (
        <ComputerSwitcher
          {...switcher}
          onHover={(el) =>
            el
              ? tooltip.schedule(el, { kind: 'text', text: `Rechner wechseln (${shortcutHint('switchComputer')})` })
              : hideTooltip()
          }
        />
      )}
      <div
        ref={stripRef}
        className={stripClass}
        role="tablist"
        aria-label="Terminals"
        onScroll={() => {
          updateFades();
          hideTooltip();
        }}
      >
        {barEntries(tabs).map((entry) => {
          if (entry.kind === 'tab') return renderTab(entry.tab);
          const group = groups.find((g) => g.id === entry.groupId);
          // Kommt eine Gruppe nicht mit (sollte nicht vorkommen), stehen ihre Tabs einzeln da.
          return group ? renderGroup(group, entry.tabs) : entry.tabs.map(renderTab);
        })}
        {/* Einfügemarke beim Ziehen: Hier landet der Eintrag beim Loslassen. */}
        {drag.state.markLeft !== null && <div className="drop-mark" style={{ left: drag.state.markLeft }} />}
      </div>
      <NewTabButtons
        computer={computer}
        disabled={viewOnly}
        menuOpen={menus.newTabOpen}
        onToggleMenu={menus.toggleNewTab}
        onTip={(el, text = '') => (el ? tooltip.schedule(el, { kind: 'text', text }) : hideTooltip())}
      />
      {/* Freie Fläche zum Verschieben des Fensters; Doppelklick maximiert. Sie bleibt mindestens
          56 px breit, auch wenn die Tab-Leiste überläuft. */}
      <div className="titlebar-space" />
      <TitleButtons
        computer={computer}
        activeTabId={activeTabId}
        onOpenSettings={onOpenSettings}
        keepAwake={keepAwake}
        keepAwakeMode={keepAwakeMode}
        keepAwakeState={keepAwakeState}
        tasksActive={tasksActive}
        tasksDue={tasksDue}
        onOpenTasks={onOpenTasks}
        sharing={sharing}
        onTurnOffSharing={onTurnOffSharing}
        onOpenRemoteSettings={onOpenRemoteSettings}
      />

      {menus.menus}
      {groupList && listGroup && (
        <Menu
          label={`Tabs der Gruppe „${listGroup.name}“`}
          entries={groupListEntries(computer, listGroup, tabs, activeTabId, menus.openTabMenu)}
          anchor={groupList.anchor}
          highlightFirst={groupList.viaKeyboard}
          onClose={closeGroupList}
          // Ticket 76: Einträge lassen sich in der Liste umsortieren und in die Leiste ziehen; nur ansehen: nichts davon.
          drag={
            viewOnly
              ? undefined
              : {
                  onPointerDown: (e, tabId, list) => drag.startListDrag(e, { tabId, groupId: listGroup.id, list }),
                  draggingId: drag.state.list?.tabId ?? null,
                  markTop: drag.state.list?.markTop ?? null,
                }
          }
        />
      )}

      {tip?.kind === 'text' && <Tooltip anchor={tip.anchor}>{tip.text}</Tooltip>}
      {tip && tipTab && (
        <Tooltip anchor={tip.anchor}>
          <TabTipContent tab={tipTab} accounts={accounts} />
        </Tooltip>
      )}
      {tip && tipGroup && tipSelected && (
        <Tooltip anchor={tip.anchor}>
          <GroupTipContent group={tipGroup} selected={tipSelected} tabs={tabs} accounts={accounts} />
        </Tooltip>
      )}
    </header>
  );
}
