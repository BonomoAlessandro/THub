// Bereiche des Einstellungsdialogs (Ticket 56): Kennung, Name und Reihenfolge der Seitenleiste und welcher Bereich nach
// einer Taste darin gilt, als reine Regeln ohne DOM. Seit Ticket 62 kommt „Fernsteuerung“ dazu, aber nur, wenn es die
// Fernsteuerung gibt.

/** Die Kennung eines Bereichs der Einstellungen. */
export type SettingsSectionId = 'general' | 'appearance' | 'notices' | 'tasks' | 'accounts' | 'remote' | 'shortcuts';

/** Ein Bereich der Einstellungen, wie die Seitenleiste ihn nennt. */
export interface SettingsSection {
  id: SettingsSectionId;
  name: string;
}

/**
 * Die Bereiche in der Reihenfolge der Seitenleiste, ohne Fernsteuerung (so seit Ticket 72 nur mit `THUB_TEST_REMOTE=0` im
 * Testmodus oder Entwicklungsstart); der Dialog öffnet ohne Angabe beim ersten.
 */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'general', name: 'Allgemein' },
  { id: 'appearance', name: 'Darstellung' },
  { id: 'notices', name: 'Hinweise' },
  { id: 'tasks', name: 'Aufgaben' },
  { id: 'accounts', name: 'Claude-Konten' },
  { id: 'shortcuts', name: 'Tastenkürzel' },
];

/** Der Bereich „Fernsteuerung“ (Ticket 62), zwischen „Claude-Konten“ und „Tastenkürzel“. */
export const REMOTE_SECTION: SettingsSection = { id: 'remote', name: 'Fernsteuerung' };

/** Die Bereiche der Seitenleiste; „Fernsteuerung“ nur, wenn es die Fernsteuerung gibt. */
export function settingsSections(withRemote: boolean): readonly SettingsSection[] {
  if (!withRemote) return SETTINGS_SECTIONS;
  const at = SETTINGS_SECTIONS.findIndex((s) => s.id === 'accounts') + 1;
  return [...SETTINGS_SECTIONS.slice(0, at), REMOTE_SECTION, ...SETTINGS_SECTIONS.slice(at)];
}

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
 * @param sections die Bereiche der Seitenleiste, mit oder ohne „Fernsteuerung“
 */
export function sectionAfterKey(
  current: SettingsSectionId,
  input: SectionKey,
  sections: readonly SettingsSection[] = SETTINGS_SECTIONS,
): SettingsSectionId | null {
  if (input.ctrlKey || input.shiftKey || input.altKey || input.metaKey) return null;
  const index = sections.findIndex((s) => s.id === current);
  const last = sections.length - 1;
  switch (input.key) {
    case 'ArrowDown':
      return sections[Math.min(index + 1, last)].id;
    case 'ArrowUp':
      return sections[Math.max(index - 1, 0)].id;
    case 'Home':
      return sections[0].id;
    case 'End':
      return sections[last].id;
    default:
      return null;
  }
}
