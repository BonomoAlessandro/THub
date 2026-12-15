// Breite und Zustand der Seitenleiste (Ticket 77, Versuch): Breite, auf Symbolbreite zugeklappt und welche Gruppen
// zugeklappt sind. Sie gehören zur Oberfläche, nicht zum Kern: gespeichert im `localStorage` der Seite, also im
// Datenordner der App (`userData`, im Testmodus unter `THUB_TEST_DATA_DIR`), und so über einen Neustart. Der Zustand
// des Kerns (`state.json`) bleibt unverändert; eine ältere THub merkt davon nichts.

import { useCallback, useEffect, useState } from 'react';

/** Schmalste und breiteste Seitenleiste in px, und die Vorgabe. */
export const SIDEBAR_WIDTH = { min: 160, max: 400, default: 240 } as const;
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

/** Eine Breite im erlaubten Bereich, auf ganze px gerundet; Unbrauchbares ergibt die Vorgabe. */
export function clampWidth(width: unknown): number {
  if (typeof width !== 'number' || !Number.isFinite(width)) return SIDEBAR_WIDTH.default;
  return Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, width)));
}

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
