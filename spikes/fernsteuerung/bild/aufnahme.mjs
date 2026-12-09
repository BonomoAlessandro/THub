// Aufnahme zu Ticket 59 (Bild, Anfragen, Grösse): ein Programm läuft in node-pty über die mitgelieferte ConPTY
// (`useConptyDll: true`, wie src/main/ptyManager.ts), ein Spiegel ohne Anzeige (@xterm/headless, 1000 Zeilen
// Scrollback, `windowsPty: { backend: 'conpty' }`) bekommt die Ausgabe und beantwortet die Anfragen über onData.
// Jedes Stück Ausgabe, jede Antwort, jede Eingabe und jede Grösse landet mit Zeitstempel in
// SPIKE_DIR\aufnahmen\<name>\events.jsonl (Rohdaten, nicht eingecheckt).
//
// Aufruf: node aufnahme.mjs <szenario> [--antworten=spiegel|keine|spiegel+farben] [--inbox]
//   Szenarien: cmd, powershell, pwsh, gitbash-less, claude-vollbild, claude-normal
//   --antworten=keine   niemand antwortet (Anfragen werden nur protokolliert)
//   --antworten=spiegel+farben   der Spiegel beantwortet zusätzlich OSC 4/10/11/12 mit den Farben des dunklen Designs
//   --inbox             die ConPTY von Windows statt der mitgelieferten (nur zum Vergleich)
//
// Spielregeln: ohne geerbte THUB_*, TERMHUB_*, CLAUDE*, ANTHROPIC*; PowerShell nur mit -NoProfile und eigenem
// APPDATA/USERPROFILE; Claude nur gegen den nachgemachten API-Server mit eigenem CLAUDE_CONFIG_DIR, HOME und
// USERPROFILE und Platzhalter-Schlüssel; harte Zeitgrenze pro Lauf, danach taskkill /T /F auf die eigene PID.

import fs from 'node:fs';
import path from 'node:path';
import {
  Session, PROGRAMS, cleanEnv, workDirs, sleep, startApiServer, prepareClaudeConfig, claudeEnv, claudeVersion,
} from './lib.mjs';

const scenario = process.argv[2];
const answer = (process.argv.find((a) => a.startsWith('--antworten=')) ?? '--antworten=spiegel').split('=')[1];
const inbox = process.argv.includes('--inbox');
const SCENARIOS = ['cmd', 'powershell', 'pwsh', 'gitbash-less', 'claude-vollbild', 'claude-normal'];
if (!SCENARIOS.includes(scenario)) {
  console.error(`Szenario fehlt oder unbekannt. Möglich: ${SCENARIOS.join(', ')}`);
  process.exit(1);
}
const name = `${scenario}${answer === 'spiegel' ? '' : `-${answer.replace('+', '-')}`}${inbox ? '-inbox' : ''}`;
const LIMIT_MS = Number(process.env.SPIKE_LIMIT_MS || (scenario.startsWith('claude') ? 150_000 : 90_000));
const s = new Session(name, { cols: 200, rows: 50, answer });
const dirs = workDirs(name);
const steps = [];
const step = (msg) => {
  const e = s.record({ k: 'step', msg });
  steps.push(e);
  console.log(`[${(e.t / 1000).toFixed(1)}s] ${msg}`);
};
let api = null;

const watchdog = setTimeout(async () => {
  step(`ZEITGRENZE ${LIMIT_MS} ms: eigenen Prozessbaum beenden`);
  await finish(2);
}, LIMIT_MS);

async function finish(code = 0) {
  clearTimeout(watchdog);
  s.killTree();
  await sleep(300);
  if (api) await api.close();
  fs.writeFileSync(path.join(s.dir, 'screen.txt'), s.screen());
  console.log(`Aufnahme: ${s.file}`);
  process.exit(code);
}

const psEnv = () => cleanEnv({ APPDATA: dirs.appdata, LOCALAPPDATA: dirs.localappdata, USERPROFILE: dirs.home, HOME: dirs.home });
const PS_ARGS = ['-NoLogo', '-NoProfile', '-NoExit', '-Command', 'Set-PSReadLineOption -HistorySaveStyle SaveNothing'];
const PROMPT_PS = /PS [^\n>]*> ?$/m;

async function shellRun() {
  const t = Date.now();
  if (scenario === 'cmd') {
    s.spawn(PROGRAMS.cmd(), [], { cwd: dirs.ws, env: cleanEnv({ USERPROFILE: dirs.home }), useConptyDll: !inbox });
    step(`Prompt nach ${await s.waitScreen(/[A-Z]:\\[^\n>]*>$/m, 20000)} ms`);
    await s.type('echo hallo & ver');
    await s.settle();
    await s.close('exit\r');
    return;
  }
  if (scenario === 'powershell' || scenario === 'pwsh') {
    const exe = scenario === 'pwsh' ? PROGRAMS.pwsh() : PROGRAMS.powershell();
    s.spawn(exe, PS_ARGS, { cwd: dirs.ws, env: psEnv(), useConptyDll: !inbox });
    step(`Prompt nach ${await s.waitScreen(PROMPT_PS, 30000)} ms`);
    await s.settle(600);
    await s.type("'Red','Green','Yellow','Cyan','Magenta' | % { Write-Host \"Farbe $_ \" -ForegroundColor $_ -NoNewline }; Write-Host; Write-Host 'Hinterlegt' -BackgroundColor DarkBlue -ForegroundColor White");
    await s.settle();
    await s.type("Write-Host ('Wort ' * 110) -ForegroundColor Magenta; 'B' * 450");
    await s.settle();
    if (scenario === 'pwsh') {
      await s.type('$PSStyle.OutputRendering = "Ansi"; Get-ChildItem $env:SystemRoot -Directory | Select-Object -First 15 | Format-Table Name, LastWriteTime');
      await s.settle();
      step('Ausgabe läuft, dann Grösse 120x30 und zurück auf 200x50');
      await s.type("1..260 | % { Write-Host ('{0:D3} ' -f $_) -NoNewline -ForegroundColor (@('Red','Green','Yellow','Cyan')[$_ % 4]); Write-Host ('x' * ($_ % 230)); Start-Sleep -Milliseconds 25 }");
      await sleep(2500);
      s.resize(120, 30);
      step('Grösse 120x30');
      await sleep(2500);
      s.resize(200, 50);
      step('Grösse 200x50');
      await s.settle(1500, 30000);
      step('Ausgabe fertig');
    }
    await s.close('exit\r');
    return;
  }
  if (scenario === 'gitbash-less') {
    fs.writeFileSync(path.join(dirs.home, '.bashrc'), 'HISTFILE=/dev/null\nPS1="\\w \\$ "\n');
    fs.writeFileSync(path.join(dirs.home, '.bash_profile'), 'test -f ~/.bashrc && . ~/.bashrc\n');
    const lines = Array.from({ length: 300 }, (_, i) => `\x1b[${31 + (i % 6)}mZeile ${String(i + 1).padStart(3, '0')}\x1b[0m ${'Inhalt '.repeat(i % 40)}${i % 50 === 0 ? 'ÄÖÜ 日本 🎉' : ''}`);
    fs.writeFileSync(path.join(dirs.ws, 'datei.txt'), lines.join('\n') + '\n');
    s.spawn(PROGRAMS.bash(), ['--login', '-i'], { cwd: dirs.ws, env: cleanEnv({ HOME: dirs.home, USERPROFILE: dirs.home, APPDATA: dirs.appdata, LANG: 'de_CH.UTF-8' }), useConptyDll: !inbox });
    step(`Prompt nach ${await s.waitScreen(/\$ ?$/m, 30000)} ms`);
    await s.type('ls --color=always /c/Windows | head -20');
    await s.settle();
    await s.type('less -R datei.txt');
    step(`less offen nach ${await s.waitScreen(/Zeile 001/, 10000)} ms`);
    await s.settle(500);
    for (const k of [' ', ' ', '/Zeile 150\r', 'G']) {
      s.input(k, `less ${JSON.stringify(k)}`);
      await s.settle(500);
    }
    s.resize(120, 30);
    await s.settle(600);
    s.resize(200, 50);
    await s.settle(600);
    s.input('q', 'less beenden');
    await s.settle(600);
    await s.close('exit\r');
    return;
  }
  return t;
}

async function claudeRun() {
  const version = claudeVersion();
  step(`Claude Code ${version}`);
  prepareClaudeConfig(dirs, version.split(' ')[0]);
  api = await startApiServer({ delayMs: 25, log: (e) => s.record({ k: 'api', ...e }) });
  const extra = scenario === 'claude-normal' ? { CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN: '1' } : {};
  s.spawn(PROGRAMS.claude(), ['--model', 'haiku'], { cwd: dirs.ws, env: claudeEnv(dirs, api.base, extra), useConptyDll: !inbox });
  const end = Date.now() + 40000;
  let ready = null;
  while (Date.now() < end && !s.exited) {
    const scr = s.screen();
    if (/trust this folder/i.test(scr)) {
      step('Vertrauensdialog');
      for (let i = 0; i < 3 && !/❯\s*1?\.?\s*Yes, I trust/.test(s.screen()); i++) {
        s.input('\x1b[B', 'Pfeil runter');
        await sleep(400);
      }
      if (!/❯\s*1?\.?\s*Yes, I trust/.test(s.screen())) throw new Error('„Yes, I trust this folder“ nicht auswählbar');
      s.input('\r', 'Enter (Yes)');
      await sleep(1500);
      continue;
    }
    if (/Do you want to use this API key/i.test(scr)) {
      step('Schlüsseldialog');
      s.input('\x1b[A', 'Pfeil hoch');
      await sleep(400);
      s.input('\r', 'Enter (Yes, Platzhalter)');
      await sleep(1500);
      continue;
    }
    if (/for shortcuts|shift\+tab|\? for/i.test(scr)) {
      ready = s.now();
      break;
    }
    await sleep(200);
  }
  step(`Eingabe bereit nach ${ready} ms`);
  if (ready === null) {
    fs.writeFileSync(path.join(s.dir, 'screen-start.txt'), s.screen());
    return;
  }
  await sleep(1500);
  await s.type('MARKER-MAIN Bitte eine lange Antwort.');
  const started = await s.waitScreen(/Überschrift der Antwort|lange Antwort des/, 30000);
  step(`Antwort beginnt nach ${started} ms`);
  await sleep(3000);
  s.resize(120, 30);
  step('Grösse 120x30');
  await sleep(4000);
  s.resize(200, 50);
  step('Grösse 200x50');
  const done = await s.waitScreen(/ENDE-DER-ANTWORT/, 60000);
  step(`Antwort fertig nach ${done} ms`);
  await s.settle(1500, 10000);
  await s.type('/exit');
  const end2 = Date.now() + 15000;
  while (!s.exited && Date.now() < end2) await sleep(200);
  step(s.exited ? `beendet, Code ${s.exited.exitCode}` : 'läuft nach /exit noch');
}

try {
  if (scenario.startsWith('claude')) await claudeRun();
  else await shellRun();
  await finish(0);
} catch (err) {
  step(`Fehler: ${err?.stack || err}`);
  await finish(1);
}
