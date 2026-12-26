// THub App, Prototyp: nachgemachte Terminals. Jede Funktion zeichnet ihren Inhalt für eine Spaltenzahl neu,
// so wie eine Shell es täte, wenn das Handy die Grösse bestimmt. Kein Teil der App.
'use strict';

const Term = (() => {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const s = (cls, text) => `<span class="${cls}">${esc(text)}</span>`;
  /** Ein Zeichen, das nicht jede Schrift kennt, auf genau einer Zelle. */
  const g = (ch, cls = '') => `<span class="g${cls ? ' ' + cls : ''}">${ch}</span>`;
  const ln = (html = '', cls = '') => `<div class="ln${cls ? ' ' + cls : ''}">${html}</div>`;
  const CURSOR = '<span class="cur"> </span>';

  /** Bricht Text an Wortgrenzen auf `width` Zeichen um; zu lange Wörter werden geteilt. */
  function wrap(text, width) {
    width = Math.max(8, width);
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (let word of para.split(' ')) {
        while (word.length > width) {
          if (line) {
            out.push(line);
            line = '';
          }
          out.push(word.slice(0, width));
          word = word.slice(width);
        }
        if (!line) line = word;
        else if (line.length + 1 + word.length <= width) line += ' ' + word;
        else {
          out.push(line);
          line = word;
        }
      }
      out.push(line);
    }
    return out;
  }
  /** Bricht hart um, wie ein Terminal eine zu lange Zeile. */
  function hard(text, width) {
    width = Math.max(8, width);
    const out = [];
    for (let i = 0; i < text.length || i === 0; i += width) out.push(text.slice(i, i + width));
    return out;
  }
  /** Absatz mit Vorsatz: Folgezeilen sind so weit eingerückt, wie der Vorsatz breit ist. */
  function para(prefixHtml, prefixW, text, cls, cols) {
    return wrap(text, cols - prefixW).map((l, i) => ln((i ? ' '.repeat(prefixW) : prefixHtml) + s(cls, l)));
  }
  const plain = (text, cols, cls = 'fg') => hard(text, cols).map((l) => ln(s(cls, l)));

  // ---------- Claude ----------
  const user = (text, cols) => wrap(text, cols - 2).map((l, i) => ln(s('dim', i ? '  ' : '> ') + s('fg', l), 'user'));
  const say = (text, cols) => para(g('●', 'fg') + ' ', 2, text, 'fg', cols);
  const tool = (name, arg, cols) => {
    const lines = wrap(`${name}(${arg})`, cols - 2);
    return lines.map((l, i) => {
      if (i) return ln('  ' + s('fg', l));
      const cut = Math.min(name.length, l.length);
      return ln(g('●', 'green') + ' ' + s('fg b', l.slice(0, cut)) + s('fg', l.slice(cut)));
    });
  };
  const result = (text, cols) => para('  ' + g('⎿', 'dim') + '  ', 5, text, 'dim', cols);
  const rule = (cls = '') => `<div class="ln rule${cls ? ' ' + cls : ''}"></div>`;

  /** Zeilen eines Diffs: Nummer, Vorzeichen, Code. Zu lange Zeilen brechen hart um und bleiben eingefärbt. */
  function diff(rows, cols, indent = 1) {
    const out = [];
    const pad = ' '.repeat(indent);
    for (const [n, sign, code] of rows) {
      const cls = sign === '+' ? 'add' : sign === '-' ? 'del' : '';
      const parts = hard(code, cols - indent - 6);
      parts.forEach((p, i) => {
        const head = i ? '      ' : String(n).padStart(3) + ' ' + (sign === ' ' ? ' ' : sign) + ' ';
        out.push(ln(pad + s(cls ? cls + '-n' : 'dim', head) + s(cls ? 'fg' : 'fg', p), cls));
      });
    }
    return out;
  }

  const DIFF_LEGENDE = [
    [11, ' ', ''],
    [12, ' ', 'export function Legende({ stufen }: Props) {'],
    [13, '-', "  const [offen, setOffen] = useState(true);"],
    [13, '+', "  const schmal = useMedia('(max-width: 480px)');"],
    [14, '+', '  const [offen, setOffen] = useState(!schmal);'],
    [15, ' ', '  return ('],
    [16, ' ', '    <aside className="legende" data-offen={offen}>'],
  ];

  const MODES = [
    () => s('dim', '  ? for shortcuts'),
    () => '  ' + s('magenta', '⏵⏵ accept edits on') + s('dim', ' (shift+tab to cycle)'),
    () => '  ' + s('cyan', '⏸ plan mode on') + s('dim', ' (shift+tab to cycle)'),
  ];

  /** Claudes Eingabefeld: zwei Linien, dazwischen der Prompt mit dem, was schon eingefügt ist. */
  function promptBox(sim, cols) {
    const text = sim.pending || '';
    const lines = text ? wrap(text, cols - 3) : [''];
    const body = lines.map((l, i) => ln(s('dim', i ? '  ' : '> ') + s('fg', l) + (i === lines.length - 1 ? CURSOR : '')));
    return [rule(), ...body, rule(), ln(MODES[sim.mode || 0]())];
  }
  const spinner = (label, secs) => [
    ln(''),
    ln(`<span class="g claude spin">✻</span> ` + s('claude', label + '…') + s('dim', ` (${secs}s · esc to interrupt)`)),
  ];

  /** Was nach dem Grundinhalt dazukam: gesendete Aufträge und Antworten. */
  function logLines(sim, cols) {
    const out = [];
    for (const item of sim.log) {
      out.push(ln(''));
      if (item.t === 'user') out.push(...user(item.text, cols));
      else if (item.t === 'say') out.push(...say(item.text, cols));
      else if (item.t === 'note') out.push(...result(item.text, cols));
      else if (item.t === 'raw') out.push(...item.lines(cols));
    }
    return out;
  }
  function claudeTail(sim, cols) {
    if (sim.busy) return [...spinner(sim.busyLabel || 'Überlege', sim.busySecs || 4), ln(''), ...promptBox({ ...sim, pending: '' }, cols)];
    return [ln(''), ...promptBox(sim, cols)];
  }

  const WETTER_HISTORY = (cols) => [
    ...user('Die Stationen im Tessin fehlen auf der Karte. Schau, woran das liegt.', cols),
    ln(''),
    ...say('Ich suche zuerst, wo die Stationen geladen werden.', cols),
    ln(''),
    ...tool('Search', 'pattern: "ladeStationen", path: "src"', cols),
    ...result('Found 3 files', cols),
    ln(''),
    ...tool('Read', 'src/daten/stationen.ts', cols),
    ...result('Read 141 lines', cols),
    ln(''),
    ...say('Der Filter vergleicht das Kantonskürzel mit „TI “ samt Leerzeichen am Ende. Die Quelle liefert es seit dem letzten Abgleich ohne. Ich kürze beim Einlesen und ergänze einen Test.', cols),
    ln(''),
    ...tool('Update', 'src/daten/stationen.ts', cols),
    ...result('Updated src/daten/stationen.ts with 1 addition and 1 removal', cols),
    ...diff([[58, '-', "    kanton: zeile.kanton,"], [58, '+', "    kanton: zeile.kanton.trim(),"]], cols, 5),
    ln(''),
    ...tool('Bash', 'npm test -- stationen', cols),
    ...result('✓ test/stationen.test.ts (9 tests) 31ms', cols),
    ln(''),
    ...say('Die 14 Stationen im Tessin sind wieder da. Alle 9 Tests laufen durch.', cols),
    ln(''),
  ];

  function claudeAsk(sim, cols) {
    const out = [
      ...WETTER_HISTORY(cols),
      ...user('Die Legende überdeckt auf schmalen Bildschirmen die Karte. Klapp sie unter 480 px ein.', cols),
      ln(''),
      ...say('Ich schaue mir an, wie die Legende eingebunden ist.', cols),
      ln(''),
      ...tool('Read', 'src/karte/Legende.tsx', cols),
      ...result('Read 84 lines', cols),
      ln(''),
      ...say('Die Legende ist fest positioniert und kennt die Breite nicht. Ich ergänze einen Zustand „eingeklappt“ und setze ihn unter 480 px als Vorgabe.', cols),
      ln(''),
    ];
    if (sim.phase === 'ask') {
      const opts = ['Yes', 'Yes, allow all edits during this session (shift+tab)', 'No'];
      out.push(...tool('Update', 'src/karte/Legende.tsx', cols), ln(''), rule());
      out.push(ln(' ' + s('fg b', 'Edit file')), ln(' ' + s('fg', 'src/karte/Legende.tsx')), rule('dash'));
      out.push(...diff(DIFF_LEGENDE, cols));
      out.push(rule('dash'));
      out.push(...para(' ', 1, 'Do you want to make this edit to Legende.tsx?', 'fg', cols));
      opts.forEach((o, i) => {
        const on = sim.sel === i;
        wrap(o, cols - 6).forEach((l, j) => {
          const head = j ? '      ' : ' ' + (on ? g('❯', 'blue') : ' ') + ' ' + s(on ? 'blue' : 'dim', `${i + 1}.`) + ' ';
          out.push(ln(head + s(on ? 'blue' : 'fg', l)));
        });
      });
      out.push(ln(''), ln(' ' + s('dim', 'Esc to cancel · Tab to amend')));
      return out;
    }
    if (sim.phase === 'cancelled') {
      out.push(...tool('Update', 'src/karte/Legende.tsx', cols));
      out.push(...result('Interrupted · What should Claude do instead?', cols));
    } else {
      out.push(...tool('Update', 'src/karte/Legende.tsx', cols));
      out.push(...result('Updated src/karte/Legende.tsx with 2 additions and 1 removal', cols));
      out.push(...diff(DIFF_LEGENDE.slice(2, 5), cols, 5));
      if (sim.phase === 'done') {
        out.push(ln(''), ...tool('Bash', 'npm test -- legende', cols), ...result('✓ test/legende.test.tsx (6 tests) 44ms', cols));
        out.push(ln(''), ...say('Die Legende startet unter 480 px eingeklappt, ein Tippen auf ihren Kopf klappt sie auf. Der Test dazu läuft durch.', cols));
      }
    }
    out.push(...logLines(sim, cols), ...claudeTail(sim, cols));
    return out;
  }

  function claudeWork(sim, cols) {
    const out = [
      ...user('Der Warenkorb rundet den Versand falsch, sobald ein Gutschein drin ist. Finde den Fehler und schreib einen Test dazu.', cols),
      ln(''),
      ...say('Ich stelle den Fall zuerst mit einem Test nach.', cols),
      ln(''),
      ...tool('Read', 'src/warenkorb/Summe.ts', cols),
      ...result('Read 96 lines', cols),
      ln(''),
      ...tool('Write', 'test/warenkorb.gutschein.test.ts', cols),
      ...result('Wrote 38 lines to test/warenkorb.gutschein.test.ts', cols),
      ln(''),
      ...tool('Bash', 'npm test -- warenkorb', cols),
      ...result('✗ rundet den Versand nach dem Gutschein: expected 7.9 to be 7.95', cols),
      ln(''),
      ...say('Der Test schlägt fehl wie beschrieben: Der Gutschein wird vor dem Runden abgezogen, der Versand danach noch einmal gerundet. Ich korrigiere die Reihenfolge.', cols),
      ...logLines(sim, cols),
    ];
    out.push(...claudeTail(sim, cols));
    return out;
  }

  function claudeDone(sim, cols) {
    return [
      ...user('Fass die Notizen von gestern zu einer Liste mit offenen Punkten zusammen.', cols),
      ln(''),
      ...tool('Read', 'notizen/2026-12-24.md', cols),
      ...result('Read 52 lines', cols),
      ln(''),
      ...say('Drei Punkte sind offen:', cols),
      ...para('  1. ', 5, 'Farben der Legende mit der Druckerei abstimmen.', 'fg', cols),
      ...para('  2. ', 5, 'Messwerte vom November nachladen, zwei Stationen fehlen.', 'fg', cols),
      ...para('  3. ', 5, 'Anleitung für die Karte gegenlesen.', 'fg', cols),
      ln(''),
      ...para('  ', 2, 'Die Anleitung liegt hier:', 'fg', cols),
      ln('  ' + `<span class="lnk" data-a="link" data-url="https://doku.beispiel.example/karte/anleitung">${esc('https://doku.beispiel.example/karte/anleitung')}</span>`),
      ...logLines(sim, cols),
      ...claudeTail(sim, cols),
    ];
  }

  function claudeError(sim, cols) {
    const out = [
      ...user('Lies die Messwerte aus messwerte-2026-11.csv ein und prüfe sie auf Lücken.', cols),
      ln(''),
      ...tool('Read', 'daten/messwerte-2026-11.csv', cols),
      ...result('Read 2000 lines', cols),
      ln(''),
      ...say('Die Datei hat 41 280 Zeilen. Ich lese sie in Abschnitten und', cols),
    ];
    if (!sim.log.length) out.push(...result('API Error: Connection lost mid-response', cols).map((l) => l.replace(/class="dim"/g, 'class="red"')));
    out.push(...logLines(sim, cols), ...claudeTail(sim, cols));
    return out;
  }

  function claudeNew(sim, cols) {
    const w = Math.min(cols - 2, 46);
    return [
      `<div class="ln box" style="width:${w + 2}ch">${g('✻', 'claude')} ${s('fg', 'Welcome to ')}${s('fg b', 'Claude Code')}</div>`,
      ln(''),
      ...para('  ', 2, 'cwd: ' + (sim.cwd || 'C:\\Projekte'), 'dim', cols),
      ...logLines(sim, cols),
      ...claudeTail(sim, cols),
    ];
  }

  // ---------- Shells ----------
  const prompt = (cwd) => s('fg', `PS ${cwd}> `);
  function shellTail(sim, cols, cwd) {
    const text = `PS ${cwd}> ${sim.pending || ''}`;
    const parts = hard(text, cols);
    return parts.map((p, i) => ln(s('fg', p) + (i === parts.length - 1 ? CURSOR : '')));
  }
  function shellLog(sim, cols) {
    const out = [];
    for (const item of sim.log) out.push(...item.lines(cols));
    return out;
  }

  const TEST_OUT = (cols) => [
    ln(''),
    ...plain('> laden@1.8.0 test', cols),
    ...plain('> vitest run', cols),
    ln(''),
    ln(' ' + s('green', '✓') + s('fg', ' test/warenkorb.test.ts ') + s('dim', '(12 tests) 48ms')),
    ln(' ' + s('green', '✓') + s('fg', ' test/versand.test.ts ') + s('dim', '(7 tests) 21ms')),
    ln(' ' + s('green', '✓') + s('fg', ' test/gutschein.test.ts ') + s('dim', '(9 tests) 33ms')),
    ln(''),
    ln(s('dim', ' Test Files  ') + s('green b', '3 passed') + s('dim', ' (3)')),
    ln(s('dim', '      Tests  ') + s('green b', '28 passed') + s('dim', ' (28)')),
    ln(s('dim', '   Duration  ') + s('fg', '1.42s')),
    ln(''),
  ];
  const GIT_STATUS = (cols) => [
    ...plain('On branch main', cols),
    ...plain("Your branch is ahead of 'origin/main' by 2 commits.", cols),
    ...plain('  (use "git push" to publish your local commits)', cols),
    ln(''),
    ...plain('Changes not staged for commit:', cols),
    ln(s('red', '        modified:   src/warenkorb/Summe.ts')),
    ln(s('red', '        modified:   test/warenkorb.test.ts')),
    ln(''),
    ...plain('no changes added to commit (use "git add" and/or "git commit -a")', cols),
  ];

  function ps(sim, cols, tab) {
    const cwd = tab.cwd;
    const out = [];
    if (!sim.cleared) {
      out.push(...plain('PowerShell 7.5.2', cols), ln(prompt(cwd) + s('yellow', 'git') + s('fg', ' status')), ...GIT_STATUS(cols));
      out.push(ln(prompt(cwd) + s('yellow', 'npm') + s('fg', ' test')), ...TEST_OUT(cols));
    }
    out.push(...shellLog(sim, cols), ...(sim.running ? [ln(CURSOR)] : shellTail(sim, cols, cwd)));
    return out;
  }
  function psHome(sim, cols, tab) {
    const out = [];
    if (!sim.cleared) out.push(...plain('PowerShell 7.5.2', cols));
    out.push(...shellLog(sim, cols), ...(sim.running ? [ln(CURSOR)] : shellTail(sim, cols, tab.cwd)));
    return out;
  }

  const VITE = (cols) => [
    ln(''),
    ...plain('> laden-web@1.8.0 dev', cols),
    ...plain('> vite', cols),
    ln(''),
    ln('  ' + s('green b', 'VITE') + s('green', ' v7.1.4') + s('dim', '  ready in ') + s('fg b', '412') + s('fg', ' ms')),
    ln(''),
    ln('  ' + s('green', '➜') + s('fg b', '  Local:   ') + `<span class="lnk cyan" data-a="link" data-url="http://localhost:5173/">http://localhost:5173/</span>`),
    ln('  ' + s('green', '➜') + s('dim', '  Network: use --host to expose')),
    ln('  ' + s('green', '➜') + s('dim', '  press h + enter to show help')),
    ln(''),
  ];
  const hmr = (time, files) => (cols) => {
    const parts = hard(`${time} [vite] (client) hmr update ${files}`, cols);
    return parts.map((p, i) => {
      if (i) return ln(s('fg', p));
      const m = /^(\S+) (\[vite\]) (\(client\)) (hmr update) ?(.*)$/.exec(p);
      if (!m) return ln(s('fg', p));
      return ln(s('dim', m[1] + ' ') + s('cyan b', m[2]) + s('dim', ' ' + m[3] + ' ') + s('green', m[4]) + s('fg', ' ' + m[5]));
    });
  };

  function dev(sim, cols, tab) {
    const out = [];
    if (!sim.cleared) {
      out.push(ln(prompt(tab.cwd) + s('yellow', 'npm') + s('fg', ' run dev')), ...VITE(cols));
      out.push(...hmr('09:12:44', '/src/warenkorb/Summe.tsx')(cols));
      out.push(...hmr('09:13:02', '/src/warenkorb/Summe.tsx, /src/styles/warenkorb.css')(cols));
      out.push(...hmr('09:27:18', '/src/versand/Auswahl.tsx')(cols));
    }
    out.push(...shellLog(sim, cols));
    if (!sim.running) out.push(...shellTail(sim, cols, tab.cwd));
    else out.push(ln(CURSOR));
    return out;
  }

  const CONTENT = { claudeAsk, claudeWork, claudeDone, claudeError, claudeNew, ps, psHome, dev };

  /** Neuer Zustand der Simulation eines Tabs. */
  function newSim(tab) {
    return {
      phase: tab.content === 'claudeAsk' ? 'ask' : tab.content === 'claudeWork' ? 'working' : 'idle',
      sel: 0, log: [], pending: '', mode: 0, cleared: false, last: '', cwd: tab.cwd,
      busy: tab.content === 'claudeWork', busyLabel: 'Passe die Summe an', busySecs: 42,
      running: tab.content === 'dev',
    };
  }

  /** Antwort einer Shell auf einen Befehl, als Zeilen für `cols`. */
  function shellRun(cmd, tab) {
    const c = cmd.trim();
    const echo = (cols) => hard(`PS ${tab.cwd}> ${c}`, cols).map((p) => ln(s('fg', p)));
    if (!c) return { lines: echo };
    if (/^git status\b/.test(c)) return { lines: (cols) => [...echo(cols), ...GIT_STATUS(cols)] };
    if (/^npm (run )?test\b/.test(c)) return { lines: (cols) => [...echo(cols), ...TEST_OUT(cols)] };
    if (/^(ls|dir|gci|Get-ChildItem)\b/i.test(c))
      return {
        lines: (cols) => [
          ...echo(cols), ln(''),
          ...plain('Mode         LastWriteTime   Length Name', cols, 'dim'),
          ...plain('d----   24.12.2026 17:02          src', cols), ...plain('d----   24.12.2026 16:40          test', cols),
          ...plain('-a---   23.12.2026 09:15     1482 package.json', cols), ...plain('-a---   19.12.2026 11:31      612 README.md', cols), ln(''),
        ],
      };
    if (/^(cls|clear)$/i.test(c)) return { clear: true };
    if (/^claude\b/i.test(c)) return { claude: true, lines: echo };
    if (/^npm run dev\b/.test(c)) return { dev: true, lines: (cols) => [...echo(cols), ...VITE(cols)] };
    const word = c.split(/\s+/)[0];
    return {
      lines: (cols) => [
        ...echo(cols),
        ...plain(`${word}: The term '${word}' is not recognized as a name of a cmdlet, function, script file, or executable program.`, cols, 'red'),
      ],
    };
  }

  /** Zeichnet den Inhalt eines Tabs für `cols` Spalten als HTML. */
  function render(tab, sim, cols) {
    const fn = CONTENT[tab.content];
    return fn ? fn(sim, cols, tab).join('') : '';
  }

  return { render, newSim, shellRun, hmr, ln, s, esc };
})();
