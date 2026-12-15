// xterm.js ohne Anzeige für die Spiegel (Ticket 66): `@xterm/headless` und der Serialisierer von xterm.js für den
// Verlauf. Beides lädt erst der erste Spiegel; ohne Freigabe kommt THub ohne aus. build.mjs bündelt die Pakete nicht in
// main.js, sie kommen zur Laufzeit aus node_modules (im Paket aus app.asar).

import type { SerializeAddon } from '@xterm/addon-serialize';
import type { Terminal } from '@xterm/headless';

/** Was ein Spiegel von xterm.js braucht. */
export interface HeadlessKit {
  Terminal: typeof Terminal;
  SerializeAddon: typeof SerializeAddon;
}

let kit: HeadlessKit | null = null;

/** Lädt `@xterm/headless` und den Serialisierer beim ersten Aufruf. */
export function loadHeadless(): HeadlessKit {
  if (!kit) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const headless = require('@xterm/headless') as { Terminal: typeof Terminal };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const serialize = require('@xterm/addon-serialize') as { SerializeAddon: typeof SerializeAddon };
    kit = { Terminal: headless.Terminal, SerializeAddon: serialize.SerializeAddon };
  }
  return kit;
}
