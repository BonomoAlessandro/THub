// Bündelt Main-, Preload- und Renderer-Code mit esbuild nach dist/, dazu das Programm des Vermittlers (Ticket 62).
// `--relay` baut nur den Vermittler und lässt den Rest von dist/ stehen (Teststelle 3 und `relay:dev`).
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';

const dev = process.argv.includes('--dev');
const relayOnly = process.argv.includes('--relay');

/**
 * Programm des Vermittlers für Cloudflare (Ticket 62): eine Datei als ES-Modul, die THub mitliefert, Teststelle 3 und
 * `relay:dev` in `miniflare` starten und Ticket 63 hochlädt. `cloudflare:workers` stellt die Laufzeit. Nicht verkleinert,
 * damit sich das hochgeladene Programm lesen lässt.
 */
function buildRelay() {
  rmSync('dist/relay', { recursive: true, force: true });
  return build({
    bundle: true,
    entryPoints: ['src/relay/worker.ts'],
    outfile: 'dist/relay/worker.js',
    platform: 'neutral',
    format: 'esm',
    target: 'es2022',
    external: ['cloudflare:workers'],
    sourcemap: false,
    minify: false,
    logLevel: 'info',
  });
}

if (relayOnly) {
  await buildRelay();
  process.exit(0);
}

rmSync('dist', { recursive: true, force: true });

/**
 * Woraus gebaut wird (Ticket 30): kurze Kennung des Commits und ob der Arbeitsstand Änderungen hat, die nicht committet
 * sind. Nur als Meldung beim Bauen: Vor einem Installer für den Nutzer muss sie ohne „+ Änderungen“ sein. Ohne Git fehlt
 * der Commit; der Build scheitert nicht.
 */
function buildInfo() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return { commit: git('rev-parse', '--short', 'HEAD'), dirty: git('status', '--porcelain') !== '' };
  } catch {
    return { commit: null, dirty: false };
  }
}
const build_info = buildInfo();
console.log(`Baue aus ${build_info.commit ?? 'unbekanntem Commit'}${build_info.dirty ? ' + Änderungen' : ''}`);

const common = {
  bundle: true,
  sourcemap: dev ? 'inline' : false,
  minify: !dev,
  logLevel: 'info',
};

await Promise.all([
  build({
    ...common,
    entryPoints: ['src/main/main.ts'],
    outfile: 'dist/main/main.js',
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    // node-pty und koffi sind native Module und werden zur Laufzeit aus node_modules geladen (koffi lässt sich
    // nicht bündeln; seine Binärdatei liegt im optionalen Paket @koromix/koffi-win32-*). xterm.js ohne Anzeige und sein
    // Serialisierer für die Spiegel (Ticket 66) kommen ebenso aus node_modules, erst mit dem ersten Spiegel.
    external: ['electron', 'node-pty', 'koffi', '@xterm/headless', '@xterm/addon-serialize'],
    // Das spät geladene koffi (`await import('koffi')`) wird zu require: so lädt es wie node-pty über den
    // CommonJS-Lader von Electron, der Module im Paket aus app.asar.unpacked holt.
    supported: { 'dynamic-import': false },
  }),
  build({
    ...common,
    entryPoints: ['src/preload/preload.ts'],
    outfile: 'dist/preload/preload.js',
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
  }),
  build({
    ...common,
    // React-Oberfläche; JSX wird mit der automatischen Laufzeit von React übersetzt.
    entryPoints: ['src/renderer/main.tsx'],
    outfile: 'dist/renderer/renderer.js',
    platform: 'browser',
    format: 'iife',
    target: 'chrome130',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': JSON.stringify(dev ? 'development' : 'production') },
  }),
  build({
    ...common,
    // Die Seite des kleinen Anzeigefensters der Sprachaufnahme (Ticket 83), ohne React und ohne Preload.
    entryPoints: ['src/renderer/voice/voice.ts'],
    outfile: 'dist/renderer/voice.js',
    platform: 'browser',
    format: 'iife',
    target: 'chrome130',
  }),
  buildRelay(),
]);

mkdirSync('dist/renderer', { recursive: true });
copyFileSync('src/renderer/index.html', 'dist/renderer/index.html');
copyFileSync('src/renderer/voice/voice.html', 'dist/renderer/voice.html');
// App-Symbol für das Fenster (Ticket 29); THub.exe und der Installer bekommen es über electron-builder.
copyFileSync('resources/icon/icon.ico', 'dist/icon.ico');
