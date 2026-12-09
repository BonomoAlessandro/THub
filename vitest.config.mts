import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Teststelle 1: Workspace-Kern in Node, ohne Electron und ohne Fenster.
// Dazu die reine Zuordnung der Tastenkürzel aus dem Renderer (ohne DOM) und Teile des Hauptprozesses,
// die Electron nur über schmale Schnittstellen oder gar nicht sehen (Design hell/dunkel, Datenordner,
// Umgebung der Shells). Dazu die Fernsteuerung ohne Netz (Ticket 62); den echten Vermittler in `miniflare` prüft ein eigener
// Testlauf (`npm run test:relay`, test/relay/).
export default defineConfig({
  resolve: {
    // Lädt getesteter Code doch Electron, schlägt der Test laut fehl, statt still weiterzulaufen.
    alias: { electron: fileURLToPath(new URL('./test/support/noElectron.ts', import.meta.url)) },
  },
  test: {
    include: [
      'test/workspace/**/*.test.ts',
      'test/renderer/**/*.test.ts',
      'test/main/**/*.test.ts',
      // Fernsteuerung (Ticket 62): Regeln des Vermittlers, Fernsteuerung, ihre Ports und der Speicher, alle ohne Netz.
      'test/remote/**/*.test.ts',
    ],
    setupFiles: ['test/support/setup.ts'],
    environment: 'node',
  },
});
