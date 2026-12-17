// Breite der Seitenleiste (Ticket 77) und was von ihrem Zustand in einen Export gehört (Ticket 82). Gemeinsam für die
// Oberfläche, die den Zustand im `localStorage` führt (`renderer/tabs/sidebar/sidebarPrefs.ts`), und den Hauptprozess, der
// ihn beim Export mitschreibt und beim Import prüft. Ohne DOM und ohne Electron.

/** Schmalste und breiteste Seitenleiste in px, und die Vorgabe. */
export const SIDEBAR_WIDTH = { min: 160, max: 400, default: 240 } as const;

/** Eine Breite im erlaubten Bereich, auf ganze px gerundet; Unbrauchbares ergibt die Vorgabe. */
export function clampWidth(width: unknown): number {
  if (typeof width !== 'number' || !Number.isFinite(width)) return SIDEBAR_WIDTH.default;
  return Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, width)));
}

/**
 * Der Zustand der Seitenleiste des eigenen Rechners, wie er in einen Export kommt (Ticket 82): Breite, auf Symbolbreite
 * zugeklappt und die zugeklappten Gruppen. Die Gruppen anderer Rechner gehören zur Fernsteuerung und bleiben draussen.
 */
export interface SidebarTransfer {
  width: number;
  collapsed: boolean;
  /** Kennungen der zugeklappten Gruppen des eigenen Rechners. */
  closedGroups: string[];
}

/** Liest einen Zustand der Seitenleiste von aussen tolerant; ohne brauchbares Objekt `null`. */
export function readSidebarTransfer(raw: unknown): SidebarTransfer | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  return {
    width: clampWidth(value.width),
    collapsed: value.collapsed === true,
    closedGroups: Array.isArray(value.closedGroups)
      ? [...new Set(value.closedGroups.filter((id): id is string => typeof id === 'string' && id !== ''))]
      : [],
  };
}
