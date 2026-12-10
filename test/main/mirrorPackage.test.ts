import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// xterm.js ohne Anzeige für die Spiegel (Ticket 66) im Paket: `@xterm/headless` ist eine Abhängigkeit auf genau einer
// Version, build.mjs bündelt es nicht in main.js (es kommt mit electron-builder aus node_modules ins Paket), und geladen
// wird es nur an einer Stelle, erst mit dem ersten Spiegel.

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const buildScript = readFileSync(new URL('../../build.mjs', import.meta.url), 'utf8');

/** Alle Quelldateien unter src/, mit Pfad. */
function sources(dir = new URL('../../src/', import.meta.url), prefix = ''): { path: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return sources(new URL(`${entry.name}/`, dir), `${prefix}${entry.name}/`);
    if (!/\.tsx?$/.test(entry.name)) return [];
    return [{ path: `${prefix}${entry.name}`, text: readFileSync(new URL(entry.name, dir), 'utf8') }];
  });
}

describe('xterm.js ohne Anzeige im Paket', () => {
  it('ist eine Abhängigkeit auf genau der Version des Browser-Pakets', () => {
    expect(pkg.dependencies['@xterm/headless']).toBe(pkg.dependencies['@xterm/xterm']);
    expect(pkg.dependencies['@xterm/headless']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.dependencies['@xterm/addon-serialize']).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('kommt nicht in main.js, sondern zur Laufzeit aus node_modules', () => {
    expect(buildScript).toContain("external: ['electron', 'node-pty', 'koffi', '@xterm/headless', '@xterm/addon-serialize']");
  });

  // Liest alle Quelldateien; unter Last (parallele Agenten, ganze Testreihe) dauert das länger als die üblichen 5 s.
  it('wird nur in mirror/headless.ts geladen, dort erst beim Aufruf', { timeout: 30_000 }, () => {
    const loaders = sources().filter(({ text }) => /require\('@xterm\/headless'\)|from '@xterm\/headless'/.test(text.replace(/import type[^;]*;/g, '')));
    expect(loaders.map((s) => s.path)).toEqual(['main/mirror/headless.ts']);
    const headless = loaders[0].text;
    // Kein Laden auf Modulebene: nur in der Funktion.
    expect(headless).toMatch(/export function loadHeadless\(\)[^]*require\('@xterm\/headless'\)/);
    expect(headless.split('export function loadHeadless')[0]).not.toContain("require('@xterm/headless')");
  });
});
