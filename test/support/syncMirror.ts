// xterm.js ohne Anzeige, das jedes Stück sofort verarbeitet (Ticket 71), für Läufe über Stunden mit nachgemachter Zeit.
//
// Der echte Spiegel (src/main/mirror/mirror.ts) schreibt mit `write(data, callback)`. xterm.js verarbeitet das erst im
// nächsten Durchlauf mit `setTimeout`, unter Windows also frühestens nach rund 15 ms echter Zeit: Ein Prüfstück von einer
// Stunde (rund 26'000 Stücke) bräuchte so über sechs Minuten, und die nachgemachte Uhr dürfte dazwischen nicht
// weiterlaufen, sonst kämen die Stücke beim Gastgeber zur falschen Zeit an. Dieses Terminal verarbeitet mit `writeSync`
// des Kerns von xterm.js sofort und ruft den Rückruf als Microtask auf; Spiegel, Bild, Serialisierer und Flusskontrolle
// laufen unverändert. Der Inhalt ist derselbe wie mit `write` (gleicher Parser); verglichen wird er in den Tests mit der
// Ansicht beim Gast, die mit dem echten Browser-Paket läuft.

import { SerializeAddon } from '@xterm/addon-serialize';
import { Terminal } from '@xterm/headless';
import type { HeadlessKit } from '../../src/main/mirror/headless';

type TerminalOptions = ConstructorParameters<typeof Terminal>[0];

class SyncTerminal extends Terminal {
  constructor(options?: TerminalOptions) {
    // `writeSync` meldet sich sonst einmal als Warnung.
    super({ ...options, logLevel: 'off' });
  }

  override write(data: string | Uint8Array, callback?: () => void): void {
    (this as unknown as { _core: { writeSync(data: string | Uint8Array): void } })._core.writeSync(data);
    if (callback) queueMicrotask(callback);
  }
}

/** Für `TestWorkspaceOptions.mirrorLoad`: Spiegel, die jedes Stück sofort verarbeiten. */
export function syncHeadless(): HeadlessKit {
  return { Terminal: SyncTerminal as unknown as typeof Terminal, SerializeAddon };
}
