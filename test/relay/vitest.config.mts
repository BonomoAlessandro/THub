// Teststelle 3 (Ticket 62): der echte Vermittler lokal. `npm run test:relay` baut zuerst das Programm
// (`node build.mjs --relay`) und startet es dann in `miniflare` auf 127.0.0.1, immer mit `cf: false`. Kein Cloudflare.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: import.meta.dirname,
    include: ['**/*.test.ts'],
    setupFiles: ['../support/setup.ts'],
    testTimeout: 30000,
    hookTimeout: 60000,
    teardownTimeout: 20000,
    pool: 'forks',
    // Tests innerhalb einer Datei teilen sich einen Vermittler und laufen nacheinander.
    sequence: { concurrent: false },
  },
});
