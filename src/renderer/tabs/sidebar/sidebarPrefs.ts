// Breite und Zustand der Seitenleiste (Ticket 77): Breite, auf Symbolbreite zugeklappt und welche Gruppen
// zugeklappt sind. Sie gehören zur Oberfläche, nicht zum Kern: gespeichert im `localStorage` der Seite, also im
// Datenordner der App (`userData`, im Testmodus unter `THUB_TEST_DATA_DIR`), und so über einen Neustart. Der Zustand
// des Kerns (`state.json`) bleibt unverändert; eine ältere THub merkt davon nichts.

import { useCallback, useEffect, useState } from 'react';
import { clampWidth, SIDEBAR_WIDTH, type SidebarTransfer } from '../../../shared/sidebar';

// Breite und ihre Grenzen gelten auch im Hauptprozess (Export und Import, Ticket 82).
export { clampWidth, SIDEBAR_WIDTH };
/** Breite der auf Symbolbreite zugeklappten Seitenleiste in px. */
export const SIDEBAR_ICON_WIDTH = 56;
/** Unter diesem Schlüssel liegt der Zustand im `localStorage`. */
export const SIDEBAR_STORAGE_KEY = 'thub.sidebar';

/** Der gespeicherte Zustand der Seitenleiste. */
export interface SidebarPrefs {
  /** Breite der aufgeklappten Seitenleiste in px. */
  width: number;
  /** Auf Symbolbreite zugeklappt: nur Symbol und Farbe, der Name im Tooltip. */
  collapsed: boolean;
  /** Zugeklappte Gruppen pro Rechner (Kennung des Rechners → Kennungen der Gruppen). */
  closedGroups: Record<string, string[]>;
}

export const DEFAULT_SIDEBAR_PREFS: SidebarPrefs = { width: SIDEBAR_WIDTH.default, collapsed: false, closedGroups: {} };

/** Liest den gespeicherten Zustand tolerant: Was fehlt oder unbrauchbar ist, gilt wie die Vorgabe. */
export function readSidebarPrefs(raw: string | null): SidebarPrefs {
  let data: unknown;
  try {
    data = raw === null ? null : JSON.parse(raw);
  } catch {
    data = null;
  }
  if (typeof data !== 'object' || data === null) return DEFAULT_SIDEBAR_PREFS;
  const value = data as Record<string, unknown>;
  const closedGroups: Record<string, string[]> = {};
  if (typeof value.closedGroups === 'object' && value.closedGroups !== null) {
    for (const [computerId, ids] of Object.entries(value.closedGroups as Record<string, unknown>)) {
      const valid = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
      if (valid.length > 0) closedGroups[computerId] = valid;
    }
  }
  return {
    width: clampWidth(value.width),
    collapsed: value.collapsed === true,
    closedGroups,
  };
}

/**
 * Klappt die Gruppe `groupId` des Rechners `computerId` zu bzw. auf. Gemerkt bleiben dabei nur Gruppen, die es bei
 * diesem Rechner noch gibt (`existing`), damit die Liste nicht wächst.
 */
export function toggleGroup(
  prefs: SidebarPrefs,
  computerId: string,
  groupId: string,
  existing: readonly string[],
): SidebarPrefs {
  const before = prefs.closedGroups[computerId] ?? [];
  const kept = before.filter((id) => id !== groupId && existing.includes(id));
  const next = before.includes(groupId) ? kept : [...kept, groupId];
  const closedGroups = { ...prefs.closedGroups };
  if (next.length > 0) closedGroups[computerId] = next;
  else delete closedGroups[computerId];
  return { ...prefs, closedGroups };
}

/** Die zugeklappten Gruppen eines Rechners. */
export function closedGroupsOf(prefs: SidebarPrefs, computerId: string): ReadonlySet<string> {
  return new Set(prefs.closedGroups[computerId] ?? []);
}

/**
 * Was vom Zustand in einen Export gehört (Ticket 82): Breite, Symbolbreite und die zugeklappten Gruppen des eigenen
 * Rechners (`computerId`); die anderer Rechner gehören zur Fernsteuerung.
 */
export function sidebarTransfer(prefs: SidebarPrefs, computerId: string): SidebarTransfer {
  return { width: prefs.width, collapsed: prefs.collapsed, closedGroups: [...(prefs.closedGroups[computerId] ?? [])] };
}

/**
 * Nach einem Import (Ticket 82): Breite und Symbolbreite aus den Einstellungen, die zugeklappten Gruppen des eigenen
 * Rechners aus den Tabs und Gruppen, je nachdem, was übernommen wurde. Was fehlt, und die Gruppen anderer Rechner bleiben.
 */
export function withImportedSidebar(
  prefs: SidebarPrefs,
  computerId: string,
  imported: Partial<SidebarTransfer>,
): SidebarPrefs {
  const next: SidebarPrefs = { ...prefs, closedGroups: { ...prefs.closedGroups } };
  if (imported.width !== undefined) next.width = clampWidth(imported.width);
  if (imported.collapsed !== undefined) next.collapsed = imported.collapsed === true;
  if (imported.closedGroups !== undefined) {
    const ids = imported.closedGroups.filter((id) => typeof id === 'string');
    if (ids.length > 0) next.closedGroups[computerId] = ids;
    else delete next.closedGroups[computerId];
  }
  return next;
}

/** Der gespeicherte Zustand, tolerant gelesen; ohne Speicher die Vorgabe. */
export function loadSidebarPrefs(): SidebarPrefs {
  return readSidebarPrefs(load());
}

/** Schreibt den Zustand in den `localStorage`, etwa nach einem Import vor dem ersten Zeichnen (Ticket 82). */
export function saveSidebarPrefs(prefs: SidebarPrefs): void {
  save(JSON.stringify(prefs));
}

/** Breite und Zustand der Seitenleiste, aus dem `localStorage` gelesen und bei jeder Änderung dorthin geschrieben. */
export function useSidebarPrefs(): {
  prefs: SidebarPrefs;
  setWidth(width: number): void;
  toggleCollapsed(): void;
  toggleGroup(computerId: string, groupId: string, existing: readonly string[]): void;
} {
  const [prefs, setPrefs] = useState(() => readSidebarPrefs(load()));
  useEffect(() => save(JSON.stringify(prefs)), [prefs]);
  const setWidth = useCallback((width: number) => setPrefs((p) => ({ ...p, width: clampWidth(width) })), []);
  const toggleCollapsed = useCallback(() => setPrefs((p) => ({ ...p, collapsed: !p.collapsed })), []);
  const toggle = useCallback(
    (computerId: string, groupId: string, existing: readonly string[]) =>
      setPrefs((p) => toggleGroup(p, computerId, groupId, existing)),
    [],
  );
  return { prefs, setWidth, toggleCollapsed, toggleGroup: toggle };
}

function load(): string | null {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
  } catch {
    return null;
  }
}

function save(value: string): void {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, value);
  } catch {
    // Ohne Speicher gilt der Zustand nur bis zum Beenden.
  }
}
