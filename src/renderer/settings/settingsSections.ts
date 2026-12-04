// Bereiche des Einstellungsdialogs (Ticket 56): Kennung, Name und Reihenfolge der Seitenleiste und welcher Bereich nach
// einer Taste darin gilt, als reine Regeln ohne DOM.

/** Die Kennung eines Bereichs der Einstellungen. */
export type SettingsSectionId = 'general' | 'appearance' | 'notices' | 'tasks' | 'accounts' | 'shortcuts';

/** Ein Bereich der Einstellungen, wie die Seitenleiste ihn nennt. */
export interface SettingsSection {
  id: SettingsSectionId;
  name: string;
}

/** Die Bereiche in der Reihenfolge der Seitenleiste; der Dialog öffnet ohne Angabe beim ersten. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'general', name: 'Allgemein' },
  { id: 'appearance', name: 'Darstellung' },
  { id: 'notices', name: 'Hinweise' },
  { id: 'tasks', name: 'Aufgaben' },
  { id: 'accounts', name: 'Claude-Konten' },
  { id: 'shortcuts', name: 'Tastenkürzel' },
];

/** Der Bereich, bei dem der Dialog ohne Angabe öffnet (Zahnrad, Befehl „Einstellungen“). */
export const FIRST_SETTINGS_SECTION: SettingsSectionId = SETTINGS_SECTIONS[0].id;

/** Was von einem Tastendruck zählt, wie `KeyboardEvent` es liefert. */
export interface SectionKey {
  key: string;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
}

/**
 * Der Bereich nach einer Taste in der Seitenleiste: Pfeil runter und hoch der nächste bzw. vorige, ohne Umlauf an den
 * Enden; Pos1 und Ende der erste bzw. letzte. Für jede andere Taste und mit Ctrl, Shift, Alt oder Win `null`: Sie gehört
 * nicht der Seitenleiste.
 */
export function sectionAfterKey(current: SettingsSectionId, input: SectionKey): SettingsSectionId | null {
  if (input.ctrlKey || input.shiftKey || input.altKey || input.metaKey) return null;
  const index = SETTINGS_SECTIONS.findIndex((s) => s.id === current);
  const last = SETTINGS_SECTIONS.length - 1;
  switch (input.key) {
    case 'ArrowDown':
      return SETTINGS_SECTIONS[Math.min(index + 1, last)].id;
    case 'ArrowUp':
      return SETTINGS_SECTIONS[Math.max(index - 1, 0)].id;
    case 'Home':
      return SETTINGS_SECTIONS[0].id;
    case 'End':
      return SETTINGS_SECTIONS[last].id;
    default:
      return null;
  }
}
