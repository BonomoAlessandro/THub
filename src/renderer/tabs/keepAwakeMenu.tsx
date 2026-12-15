import type { KeepAwakeMode, KeepAwakeState } from '../../shared/types';
import { keepAwake } from '../commands';
import { CoffeeIcon, MonitorIcon } from '../icons';
import type { MenuEntry } from '../popup/Menu';

/** Die beiden Stufen beim Wachhalten (Ticket 28), in der Reihenfolge des Pfeil-Menüs und der Befehlspalette. */
export const KEEP_AWAKE_MODES: readonly { mode: KeepAwakeMode; label: string }[] = [
  { mode: 'system', label: 'Nur Rechner wach halten' },
  { mode: 'display', label: 'Rechner und Bildschirm wach halten' },
];

/** Symbol einer Stufe: Kaffeetasse für „nur Rechner“, Bildschirm für „Rechner und Bildschirm“. */
export function KeepAwakeModeIcon({ mode }: { mode: KeepAwakeMode }) {
  return mode === 'display' ? <MonitorIcon /> : <CoffeeIcon />;
}

/**
 * Einträge des Pfeil-Menüs neben dem Schalter: die beiden Stufen, je mit Symbol; die gewählte hat ein Häkchen, auch
 * ausgeschaltet. Eine Wahl setzt die Stufe und schaltet ein; die schon laufende noch einmal zu wählen, ändert nichts.
 */
export function keepAwakeMenuEntries(mode: KeepAwakeMode): MenuEntry[] {
  return KEEP_AWAKE_MODES.map(
    (entry): MenuEntry => ({
      kind: 'item',
      label: entry.label,
      icon: <KeepAwakeModeIcon mode={entry.mode} />,
      checked: entry.mode === mode,
      run: () => keepAwake(entry.mode),
    }),
  );
}

/**
 * Tooltip des Schalters: ob er an ist und mit welcher Stufe. Der Schalter zeigt nur die eigene Wahl; seit Ticket 70 nennt
 * der Tooltip dahinter, was die Freigabe dazu beiträgt bzw. wer das Wachhalten ausgesetzt hat.
 */
export function keepAwakeTooltip(on: boolean, mode: KeepAwakeMode, state?: KeepAwakeState): string {
  const own = !on
    ? 'Rechner wach halten: aus'
    : mode === 'display'
      ? 'Rechner und Bildschirm wach halten: an'
      : 'Rechner wach halten: an';
  const note = state ? keepAwakeNote(state) : null;
  return note ? `${own} · ${note}` : own;
}

/** Was der Tooltip zur Fernsteuerung dazu sagt (Ticket 70); ohne Freigabe nichts. */
export function keepAwakeNote(state: KeepAwakeState): string | null {
  if (state.pausedBy !== null) return `von ${state.pausedBy} ausgesetzt`;
  switch (state.sharing) {
    case 'awake':
      return 'durch die Freigabe wach gehalten';
    case 'battery':
      return 'auf Akku nicht durch die Freigabe wach gehalten';
    case 'failed':
      return 'durch die Freigabe nicht wach gehalten (Fehler)';
    case 'off':
      return null;
  }
}
