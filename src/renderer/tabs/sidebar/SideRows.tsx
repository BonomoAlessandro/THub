import { useRef, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { projectColorVar } from '../../../shared/projectColors';
import type { GroupSnapshot, TabProject, TabSnapshot } from '../../../shared/types';
import { ChevronIcon, CloseIcon, GroupTypeIcon } from '../../icons';
import { RenameInput } from '../Tab';
import { GroupIcon, TabIcon } from '../TabIcon';
import type { HeadClick } from './sidebarRows';

/** Ein Tab in einer aufgeklappten Gruppe: seine Gruppe, seine Stelle darin und ob er ihr letzter ist. */
export interface MemberPlace {
  groupId: string;
  index: number;
  last: boolean;
}

/**
 * Der Streifen am linken Rand einer Zeile in der Farbe des Projekts (Ticket 75), wie die Linie am Tab ein Kennzeichen und
 * keine Hervorhebung; ohne Projekt keiner.
 */
export function SideStripe({ project }: { project: TabProject | undefined }) {
  if (!project) return null;
  return (
    <span
      className="side-stripe"
      data-color={project.color}
      style={{ '--project': projectColorVar(project.color) } as CSSProperties}
      aria-hidden="true"
    />
  );
}

interface SideTabRowProps {
  tab: TabSnapshot;
  /** Position des Eintrags in der Leiste (bei einem Tab in einer Gruppe die der Gruppe). */
  entry: number;
  /** Der Tab steht in einer aufgeklappten Gruppe; sonst einzeln. */
  member?: MemberPlace;
  active: boolean;
  /** Der Name wird hier zum Eingabefeld (nicht in der auf Symbolbreite zugeklappten Seitenleiste). */
  renaming: boolean;
  dragging: boolean;
  /** Ein gezogener Tab bildete beim Loslassen mit diesem eine Gruppe: hervorgehoben. */
  dropTarget: boolean;
  /** Der Tab lässt sich schliessen (×, mittlere Maustaste); beim Zuschauen nicht. */
  closable: boolean;
  onActivate(): void;
  onClose(): void;
  onStartRename(): void;
  onFinishRename(name: string | null): void;
  onHover(el: HTMLElement | null): void;
  onPointerDown(e: PointerEvent<HTMLDivElement>): void;
  onContextMenu(x: number, y: number): void;
}

/**
 * Eine Zeile der Seitenleiste für einen Tab (Ticket 77): Symbol (Status bzw. Typ wie am Tab) und Name in einer
 * Zeile; Status als Text und Ordner stehen im Tooltip, eine zweite Zeile gibt es nicht. Links der
 * Streifen in der Farbe des Projekts, `×` beim Überfahren. Doppelklick benennt um, die mittlere Maustaste schliesst,
 * Rechtsklick öffnet das Menü des Tabs, wie am Tab der Leiste.
 */
export function SideTabRow({
  tab,
  entry,
  member,
  active,
  renaming,
  dragging,
  dropTarget,
  closable,
  onActivate,
  onClose,
  onStartRename,
  onFinishRename,
  onHover,
  onPointerDown,
  onContextMenu,
}: SideTabRowProps) {
  const className = [
    'side-row',
    'side-tab',
    member && 'member',
    active && 'active',
    renaming && 'renaming',
    dragging && 'dragging',
    dropTarget && 'drop-into',
    tab.project && 'has-project',
  ]
    .filter(Boolean)
    .join(' ');

  const onMouseDown = (e: MouseEvent) => {
    onHover(null);
    // Mittlere Maustaste schliesst den Tab, wie in der Leiste.
    if (e.button === 1) {
      e.preventDefault();
      if (closable) onClose();
    }
  };

  // Der Aufgaben-Tab heisst fest „Aufgaben“ (Ticket 44).
  const onDoubleClick = (e: MouseEvent) => {
    if (!renaming && !tab.special && !(e.target as Element).closest('.side-close')) onStartRename();
  };

  return (
    <div
      className={className}
      role="tab"
      aria-selected={active}
      aria-label={tab.name}
      data-row={member ? 'member' : 'tab'}
      data-tab-id={tab.id}
      data-group-id={member?.groupId}
      data-entry={entry}
      data-index={member?.index}
      data-last={member?.last || undefined}
      data-special={tab.special}
      onPointerDown={renaming ? undefined : onPointerDown}
      onMouseDown={onMouseDown}
      onClick={renaming ? undefined : onActivate}
      onDoubleClick={onDoubleClick}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!renaming) onContextMenu(e.clientX, e.clientY);
      }}
      onMouseEnter={(e) => onHover(e.currentTarget)}
      onMouseLeave={() => onHover(null)}
    >
      <SideStripe project={tab.project} />
      <div className="side-line">
        <TabIcon kind={tab.kind} status={tab.status} special={tab.special} />
        {renaming ? (
          <RenameInput initial={tab.name} onFinish={onFinishRename} />
        ) : (
          <>
            <span className="side-name">{tab.name}</span>
            {closable && (
              <button
                className="side-close"
                aria-label="Tab schliessen"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
              >
                <CloseIcon />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Was an der Kopfzeile umbenannt wird: die Gruppe oder, in einer zugeklappten Gruppe, ihr gewählter Tab (`F2`). */
export type HeadRenaming = { kind: 'group' } | { kind: 'tab'; tab: TabSnapshot };

interface SideGroupHeadProps {
  group: GroupSnapshot;
  /** Der gewählte Tab der Gruppe. */
  selected: TabSnapshot;
  entry: number;
  /** Die Gruppe ist aufgeklappt; ihre Tabs stehen darunter. */
  open: boolean;
  /** Zugeklappt und ihr gewählter Tab ist der angezeigte: hervorgehoben wie ein angezeigter Tab. */
  active: boolean;
  renaming: HeadRenaming | null;
  /** Ein gezogener Tab käme beim Loslassen ans Ende dieser Gruppe: hervorgehoben. */
  dropTarget: boolean;
  /** Ein Klick auf die Kopfzeile (nicht auf den Pfeil); liefert, was er getan hat (`headClick`). */
  onClick(): HeadClick;
  onToggle(): void;
  onStartRename(): void;
  onFinishRename(name: string | null): void;
  onHover(el: HTMLElement | null): void;
  onPointerDown(e: PointerEvent<HTMLDivElement>): void;
  onContextMenu(x: number, y: number): void;
}

/**
 * Die Kopfzeile einer Gruppe in der Seitenleiste (Ticket 77): Pfeil zum Auf- und Zuklappen, Ordner-Symbol,
 * Name und gedämpft die Zahl der Tabs. Zugeklappt zeigt sie wie der Gruppen-Tab der Leiste (Ticket 40) den Status ihres
 * gewählten Tabs, dessen Namen, den Punkt für die anderen und den Streifen in der Farbe seines Projekts.
 */
export function SideGroupHead({
  group,
  selected,
  entry,
  open,
  active,
  renaming,
  dropTarget,
  onClick,
  onToggle,
  onStartRename,
  onFinishRename,
  onHover,
  onPointerDown,
  onContextMenu,
}: SideGroupHeadProps) {
  /** Was der letzte einfache Klick getan hat; ein Doppelklick nimmt ein Auf- bzw. Zuklappen zurück. */
  const firstClick = useRef<HeadClick | null>(null);
  const className = [
    'side-row',
    'side-head',
    open ? 'open' : 'closed',
    active && 'active',
    renaming && 'renaming',
    dropTarget && 'drop-into',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={className}
      role="tab"
      aria-selected={active}
      aria-expanded={open}
      aria-label={`Gruppe „${group.name}“, ${group.tabIds.length} Tabs, gewählt: ${selected.name}`}
      data-row="head"
      data-group-id={group.id}
      data-entry={entry}
      data-open={open || undefined}
      onPointerDown={renaming ? undefined : onPointerDown}
      onMouseDown={() => onHover(null)}
      // Der zweite Klick eines Doppelklicks gehört zum Umbenennen.
      onClick={
        renaming
          ? undefined
          : (e) => {
              if (e.detail <= 1) firstClick.current = onClick();
            }
      }
      onDoubleClick={(e) => {
        if (renaming || (e.target as Element).closest('.side-fold')) return;
        // Hat der erste Klick die Gruppe auf- bzw. zugeklappt, nimmt der Doppelklick das zurück: Er benennt nur um.
        if (firstClick.current === 'toggle') onToggle();
        firstClick.current = null;
        onStartRename();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!renaming) onContextMenu(e.clientX, e.clientY);
      }}
      onMouseEnter={(e) => onHover(e.currentTarget)}
      onMouseLeave={() => onHover(null)}
    >
      {!open && <SideStripe project={selected.project} />}
      <div className="side-line">
        <button
          className="side-fold"
          aria-label={open ? 'Gruppe zuklappen' : 'Gruppe aufklappen'}
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <ChevronIcon />
        </button>
        {open ? (
          <span className="st" data-s="idle" aria-hidden="true">
            <GroupTypeIcon />
          </span>
        ) : (
          <GroupIcon status={group.status} />
        )}
        {renaming?.kind === 'group' && (
          <RenameInput initial={group.name} label="Name der Gruppe" onFinish={onFinishRename} />
        )}
        {renaming?.kind === 'tab' && (
          <>
            <span className="grp-prefix">{group.name} ·</span>
            <RenameInput initial={renaming.tab.name} onFinish={onFinishRename} />
          </>
        )}
        {!renaming && (
          <>
            <span className="side-name">
              {group.name}
              {!open && (
                <>
                  <span className="grp-sep"> · </span>
                  {selected.name}
                </>
              )}
            </span>
            {!open && group.dot !== 'none' && <span className="side-dot" data-s={group.dot} aria-hidden="true" />}
            <span className="grp-count" aria-hidden="true">
              {group.tabIds.length}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
