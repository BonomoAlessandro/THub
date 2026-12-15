import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Das Programm des Vermittlers im Paket (Ticket 62): build.mjs bündelt es nach dist/relay/worker.js, und `build.files`
// nimmt dist/ ins Paket; `miniflare` ist nur ein Entwicklungspaket und kommt nie hinein (electron-builder nimmt nur
// `dependencies` mit). Das Programm selbst hängt nur an sich und der Laufzeit von Cloudflare, nie an Node oder Electron.

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const buildScript = readFileSync(new URL('../../build.mjs', import.meta.url), 'utf8');
const relayDir = new URL('../../src/relay/', import.meta.url);

describe('Vermittler im Paket', () => {
  it('miniflare ist nur ein Entwicklungspaket, in der Version des Spikes', () => {
    expect(pkg.dependencies.miniflare).toBeUndefined();
    expect(pkg.devDependencies.miniflare).toBe('4.20260730.0');
  });

  it('der Build legt das Programm nach dist/relay, und dist/ kommt ins Paket', () => {
    expect(buildScript).toContain("entryPoints: ['src/relay/worker.ts']");
    expect(buildScript).toContain("outfile: 'dist/relay/worker.js'");
    expect(buildScript).toContain("external: ['cloudflare:workers']");
    expect(pkg.build.files).toContain('dist/**/*');
    expect(pkg.build.files.some((f: string) => f.startsWith('scripts') || f.startsWith('test'))).toBe(false);
  });

  it('Teststelle 3 und relay:dev bauen zuerst das Programm', () => {
    expect(pkg.scripts['test:relay']).toBe('node build.mjs --relay && vitest run --config test/relay/vitest.config.mts');
    expect(pkg.scripts['relay:dev']).toMatch(/^node build\.mjs --relay && node .*scripts\/relay-dev\.mjs$/);
  });

  it('das Programm hängt nur an sich und der Laufzeit von Cloudflare', () => {
    const files = readdirSync(relayDir).filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts'));
    // rooms.ts seit Ticket 64 (Räume zum Koppeln).
    expect(files.sort()).toEqual(['login.ts', 'protocol.ts', 'rooms.ts', 'rules.ts', 'worker.ts']);
    const foreign = files.flatMap((file) => {
      const source = readFileSync(new URL(file, relayDir), 'utf8');
      const imports = [...source.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
      return imports.filter((from) => !from.startsWith('./') && from !== 'cloudflare:workers').map((from) => `${file}: ${from}`);
    });
    expect(foreign).toEqual([]);
  });
});
