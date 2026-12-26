// THub App, Prototyp (Ticket 94): klickbares Modell der Android-App mit nachgemachten Rechnern, Tabs und Terminals.
// Kein Teil der App. Dient nur dazu, Aussehen und Bedienung abzustimmen.
'use strict';

const App = (() => {
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  /** Der sichtbare Screen als Wurzel für Abfragen. Während eines Übergangs liegt der alte noch darunter, mit denselben
   *  Kennungen; gemeint ist immer der neue. */
  const vis = {
    querySelector(sel) {
      const el = scrs && scrs.lastElementChild;
      return el ? (el.matches(sel) ? el : el.querySelector(sel)) : null;
    },
    querySelectorAll(sel) {
      const el = scrs && scrs.lastElementChild;
      return el ? el.querySelectorAll(sel) : [];
    },
  };
  const esc = Term.esc;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  let screenEl, appEl, scrs, layer;
  let M = makeMachines();
  const sims = new Map();
  const timers = new Set();
  /**
   * Was über den Wechsel des Zustands hinweg gilt, sind Einstellungen des Prototyps: `widthMode` (Breite beim Steuern),
   * `watchView` (Zuschauen umgebrochen oder in Originalbreite) und `lag` (wie lange der Rechner
   * braucht, bis er Gesendetes bestätigt, in ms).
   */
  const S = { widthMode: 'phone', watchView: 'wrap', lag: 150 };
  // Steuerung und Sperre gelten je Rechner. `S.control` und `S.locked` meinen immer den gezeigten.
  Object.defineProperty(S, 'control', { get: () => machine().control, set: (v) => { machine().control = v; }, enumerable: false });
  Object.defineProperty(S, 'locked', { get: () => machine().locked, set: (v) => { machine().locked = v; }, enumerable: false });
  let nav = [];
  let selection = null;

  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };

  function baseline() {
    timers.forEach(clearTimeout);
    timers.clear();
    M = makeMachines();
    sims.clear();
    Object.assign(S, {
      scr: null, paired: true, noLock: false, keyInvalid: false,
      pair: { addr: '', code: '', name: 'Pixel 9', err: null, busy: false, relayOld: false },
      verify: 'compare', pairing: 'zuhause', firstPair: false,
      machine: 'zuhause', prevMachine: null, tabId: null,
      ctrl: false, mask: false, usageOpen: false, notSent: false, note: null, sending: null, keyNote: null,
      drafts: {}, closed: [], zoom: { phone: null, host: null }, size: null,
      // Im Prototyp sind die Hinweise schon eingeschaltet, ausser auf dem Weg durchs Koppeln und in den Zuständen dazu.
      settings: { bg: true, notifDenied: false, hintDismissed: false, wait: true, done: true, err: true, points: true, away: true, phoneName: 'Pixel 9' },
      pendingTab: null, sheet: false,
    });
    nav = [];
    selection = null;
    if (layer) {
      layer.classList.remove('open');
      layer.innerHTML = '';
    }
    $$('.snack', appEl).forEach((n) => n.remove());
    Sys.reset();
  }
  /** Unterbrochen oder ohne Netz: Der Rechner nimmt nichts an, zu sehen ist der letzte Stand. */
  const cut = (m) => m.conn === 'interrupted' || m.conn === 'offline';
  const reduced = () => screenEl.dataset.motion === 'reduce';

  // ---------- Daten ----------
  const machine = () => M[S.machine];
  const flat = (m) => m.order.flatMap((e) => (e.tabs ? e.tabs : [e]));
  const findTab = (id, m = machine()) => flat(m).find((t) => t.id === id);
  const curTab = () => findTab(S.tabId);
  const groupOf = (id, m = machine()) => m.order.find((e) => e.tabs && e.tabs.some((t) => t.id === id));
  function sim(t) {
    if (!sims.has(t.id)) sims.set(t.id, Term.newSim(t));
    return sims.get(t.id);
  }
  const count = (m, s) => flat(m).filter((t) => t.status === s).length;
  const running = (t) => ['waiting', 'working', 'processes'].includes(t.status) || (sims.get(t.id) && sims.get(t.id).running);
  const isClaude = (t) => t.content.startsWith('claude') || t.content === 'paused';
  /** Status unter dem Namen in der Leiste des Tabs: kurz, weil daneben drei Knöpfe stehen. Der volle Wortlaut steht im Label. */
  const HEAD_TEXT = { idle: 'Ruht', working: 'Arbeitet', waiting: 'Wartet auf dich', processes: 'Prozesse laufen', error: 'API-Fehler', finished: 'Fertig', paused: 'Pausiert' };
  const statusLine = (t) => (t.status === 'error' ? 'API-Fehler: Verbindung während der Antwort verloren' : STATUS_TEXT[t.status]);
  const projectVar = (t) => (t.project ? `var(--project-${t.project})` : 'transparent');
  const mini = (pct) => `<span class="mini" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i${i < Math.round((pct / 100) * 12) ? ' class="on"' : ''}></i>`).join('')}</span>`;
  const warn = (pct) => (pct >= 90 ? ' data-warn' : '');

  // ---------- Screens ----------
  function renderWelcome() {
    return `
      <div class="scroll">
        <div class="page">
          <div class="welcome-head">${appIcon(64)}<div><h1>THub</h1></div></div>
          <p class="lead">Steuere die Tabs auf deinem Rechner vom Handy aus: Status sehen, Claude antworten, tippen. Ausgeführt wird alles auf dem Rechner.</p>
          ${S.noLock
            ? `<div class="notice">${icon('alert')}<div><b>Richte zuerst eine Displaysperre ein.</b><br>Ohne Fingerabdruck, Gesicht oder PIN lässt sich die App nicht koppeln: Der Rechner zeigt dem Handy erst etwas, wenn du dich ausgewiesen hast.</div></div>`
            : `<ol class="steps">
                <li>Öffne am Rechner die Einstellungen von THub, Bereich „Fernsteuerung“.</li>
                <li>Schalte „Dieser Rechner darf gesteuert werden“ ein und wähle „Rechner koppeln“.</li>
                <li>Gib hier die Adresse und den Code ein, die dort stehen.</li>
              </ol>`}
        </div>
      </div>
      <div class="foot">
        ${S.noLock
          ? `<button class="btn block" data-a="android-lock">Displaysperre einrichten</button>`
          : `<button class="btn primary block" data-a="pair-start">Rechner koppeln</button>`}
      </div>`;
  }

  const PAIR_ERR = {
    addrMissing: ['addr', 'Gib die Adresse des Vermittlers ein.'],
    addrBad: ['addr', 'Das ist keine Adresse. Sie endet auf workers.dev.'],
    unreachable: ['addr', 'Adresse nicht erreichbar. Prüfe sie und dein Netz.'],
    relayOld: ['addr', 'Der Vermittler ist zu alt für ein Handy. Wähle am Rechner „Vermittler aktualisieren …“ und kopple dann neu.'],
    codeMissing: ['code', 'Gib den Code vom Rechner ein.'],
    codeWrong: ['code', 'Falscher Code. Vergleiche ihn mit dem am Rechner.'],
    codeExpired: ['code', 'Der Code ist abgelaufen. Wähle am Rechner noch einmal „Rechner koppeln“.'],
    rejected: ['code', 'Am Rechner abgelehnt. Es ist nichts gekoppelt.'],
  };
  const pairHelp = () => ({
    addr: S.pair.prefilled
      ? 'Von deinen anderen Rechnern übernommen. Steht am Rechner im Dialog „Rechner koppeln“ eine andere, ändere sie.'
      : 'Steht am Rechner im Dialog „Rechner koppeln“. Mit oder ohne https://.',
    code: 'Gilt zehn Minuten. Gross- und Kleinschreibung zählen nicht.',
    name: 'So steht es am Rechner in der Liste der Geräte.',
  });
  function renderPair() {
    const p = S.pair;
    const e = p.err ? PAIR_ERR[p.err] : null;
    const help = pairHelp();
    // „Einfügen“ steht im Feld, solange es leer ist: Adresse und Code kommen meist über die Zwischenablage aufs Handy.
    const fld = (key, label, input, paste) => `
      <label class="fld" data-f="${key}"${e && e[0] === key ? ' data-err' : ''}>
        <span>${label}</span>
        <span class="fld-in">${input}${paste ? `<button type="button" class="paste" data-a="paste" data-f="${key}" aria-label="${label}: aus der Zwischenablage einfügen"${p[key] ? ' hidden' : ''}>${icon('clipboard')}Einfügen</button>` : ''}</span>
        <small>${e && e[0] === key ? icon('alert') + '<span>' + e[1] + '</span>' : help[key]}</small>
      </label>`;
    return `
      <header class="bar"><button class="ib" data-a="back" aria-label="Zurück">${icon('back')}</button><div class="bar-title">Rechner koppeln</div></header>
      <div class="scroll">
        <div class="page">
          ${fld('addr', 'Adresse des Vermittlers', `<input class="mono" id="pair-addr" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="thub-….workers.dev" value="${esc(p.addr)}">`, true)}
          ${fld('code', 'Code', `<input class="code" id="pair-code" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="9" placeholder="XXXX-XXXX" value="${esc(p.code)}">`, true)}
          ${fld('name', 'Name dieses Handys', `<input id="pair-name" maxlength="40" autocomplete="off" value="${esc(p.name)}">`, false)}
        </div>
      </div>
      <div class="foot">
        <button class="btn primary block" data-a="pair-submit"${p.busy ? ' disabled' : ''}>${p.busy ? '<span class="spinner"></span>Verbinde …' : 'Koppeln'}</button>
      </div>`;
  }

  const PAIR_NAMES = { zuhause: 'Zuhause', werkstatt: 'Werkstatt' };
  function renderVerify() {
    const name = PAIR_NAMES[S.pairing];
    if (S.verify === 'done')
      return `
        <div class="verify">
          <div class="done-ic">${icon('check')}</div>
          <h1>Gekoppelt mit ${name}</h1>
          <p>Das Handy darf ${name} jetzt steuern. Vorher weist du dich mit Fingerabdruck, Gesicht oder Displaysperre aus, und wieder, wenn du die App länger als fünf Minuten verlassen hast.</p>
        </div>
        <div class="foot"><button class="btn primary block" data-a="paired-continue">Weiter</button></div>`;
    // Nach dem ersten Koppeln: Hinweise sind aus, bis man sie einschaltet. Darum fragt die App einmal danach.
    if (S.verify === 'hints')
      return `
        <div class="verify">
          <div class="done-ic plain">${icon('bell')}</div>
          <h1>Soll sich das Handy melden?</h1>
          <p>THub sagt dir, wenn Claude auf dich wartet oder fertig ist, auch bei ausgeschaltetem Bildschirm. Dafür bleibt die App im Hintergrund mit ${name} verbunden. Android fragt dich gleich nach den Benachrichtigungen und nach einer Ausnahme von der Akku-Optimierung.</p>
          <p class="quiet">Du kannst das jederzeit in den Einstellungen ändern.</p>
        </div>
        <div class="foot"><button class="btn primary block" data-a="hints-yes">Hinweise einschalten</button><button class="btn quiet block" data-a="hints-later">Nicht jetzt</button></div>`;
    return `
      <header class="bar"><button class="ib" data-a="back" aria-label="Zurück">${icon('back')}</button><div class="bar-title">Prüfzahl vergleichen</div></header>
      <div class="verify">
        <div class="label">Prüfzahl</div>
        <div class="number" aria-label="482 913"><span>482</span><span>913</span></div>
        <p>Dieselbe Zahl steht jetzt auf <b>${name}</b>. Stimmt sie, tippe hier „Zahl stimmt überein“ und dort „Erlauben“. Stimmt sie nicht, brich ab: Dann hat sich jemand dazwischengeschaltet.</p>
        <div class="wait"${S.verify === 'waiting' ? ' role="status"' : ' aria-hidden="true" style="visibility:hidden"'}><span class="spinner"></span><span>Warte auf „Erlauben“ auf ${name} …</span></div>
      </div>
      <div class="foot">
        <button class="btn primary block" data-a="verify-ok"${S.verify === 'waiting' ? ' disabled' : ''}>Zahl stimmt überein</button>
        <button class="btn quiet block" data-a="verify-cancel">Abbrechen</button>
      </div>`;
  }

  function renderLock() {
    const m = machine();
    if (S.keyInvalid)
      return `
        <div class="lock">
          ${icon('alert')}
          <h1>Neu koppeln nötig</h1>
          <p>Die Displaysperre des Handys wurde entfernt. Damit ist der Schlüssel zum Freischalten ungültig, und die App hat ihre Kopplung gelöscht. Richte wieder eine Displaysperre ein und kopple dann neu.</p>
        </div>
        <div class="foot"><button class="btn primary block" data-a="pair-start">Rechner koppeln</button></div>`;
    const ok = m.conn === 'connected';
    const n = ok ? count(m, 'waiting') : 0;
    const e = ok ? count(m, 'error') : 0;
    // Mit mehreren Rechnern lässt sich auch gesperrt wechseln: Jeder hat seine eigene Sperre.
    const several = Object.keys(M).length > 1;
    return `
      ${several
        ? `<header class="bar ov-bar"><button class="switcher" data-a="machines" aria-label="Rechner wechseln. ${esc(m.name)}"><span class="sw-top"><span class="sw-name">${esc(m.name)}</span>${icon('down')}</span></button></header>`
        : ''}
      <div class="lock${several ? ' has-bar' : ''}">
        ${icon('lock')}
        <h1>${esc(m.name)} ist gesperrt</h1>
        <p>Weise dich aus. Bis dahin schickt ${esc(m.name)} dem Handy nur Namen und Status der Tabs, nicht, was darin steht, und nimmt keine Eingabe an.</p>
        <div class="lock-state">
          <div class="conn" data-c="${m.conn}">${connMark(m.conn, 'monitor')}<span>${esc(m.name)} · ${CONN_TEXT[m.conn]}</span></div>
          ${n ? `<div>${statusIcon('waiting')}<span>${n === 1 ? 'Claude wartet auf dich' : `Claude wartet in ${n} Tabs auf dich`}</span></div>` : ''}
          ${e ? `<div>${statusIcon('error')}<span>${e === 1 ? 'Ein API-Fehler' : `${e} API-Fehler`}</span></div>` : ''}
        </div>
      </div>
      <div class="foot"><button class="btn primary block" data-a="unlock">${icon('fingerprint')}Entsperren</button></div>`;
  }

  /**
   * Zeichen vor dem Zustand der Verbindung. Farbe trägt nur der Status von Claude; die Verbindung zeigt sich neutral:
   * verbunden ohne Zeichen (bzw. mit `plain`), im Aufbau ein Kreis, der sich dreht, sonst ein kleines Symbol.
   */
  function connMark(conn, plain = '') {
    if (conn === 'connected') return plain ? icon(plain, 'cm') : '';
    if (conn === 'connecting' || conn === 'interrupted') return '<i class="cdot"></i>';
    return icon(conn === 'unreachable' || conn === 'offline' ? 'wifiOff' : 'alert', 'cm');
  }
  const connLine = (m, extra = '', cls = 'conn') => `<span class="${cls}" data-c="${m.conn}">${connMark(m.conn)}<span>${[CONN_TEXT[m.conn], ...(extra ? [extra] : [])].join(' · ')}</span></span>`;

  // ----- Übersicht -----
  /** Ein anderer Rechner hat etwas Wartendes oder Fertiges: steht neben dem Zustand, mit Namen. */
  function otherHint() {
    const others = Object.values(M).filter((m) => m.id !== S.machine && m.conn === 'connected');
    for (const s of ['waiting', 'error', 'finished']) {
      const m = others.find((o) => count(o, s));
      if (m) return `<span class="other"><i class="sw-dot" data-dot="${s}"></i><span>${esc(m.name)}: ${count(m, s)} ${s === 'finished' ? 'fertig' : s === 'error' ? 'API-Fehler' : count(m, s) === 1 ? 'wartet' : 'warten'}</span></span>`;
    }
    return '';
  }
  function tabRow(t, child) {
    const short = STATUS_SHORT[t.status];
    return `<button class="row${child ? ' child' : ''}" data-a="open" data-id="${t.id}" data-s="${t.status}" style="--project:${projectVar(t)}" aria-label="${esc(t.name)}, ${STATUS_TEXT[t.status]}">
      ${t.project ? '<i class="stripe"></i>' : ''}${statusIcon(t.status, t.kind)}<span class="nm">${esc(t.name)}</span>${short ? `<span class="stt">${short}</span>` : ''}</button>`;
  }
  function groupRows(g) {
    if (!g.collapsed)
      return `<button class="row grp" data-a="group" data-id="${g.id}" aria-expanded="true">${icon('down', 'chev')}${statusIcon('idle', 'group')}<span class="nm">${esc(g.name)}</span><span class="cnt num">${g.tabs.length}</span></button>${g.tabs.map((t) => tabRow(t, true)).join('')}`;
    const sel = g.tabs.find((t) => t.id === g.selected) || g.tabs[0];
    const rest = g.tabs.filter((t) => t !== sel);
    const dot = ['waiting', 'error', 'finished'].find((s) => rest.some((t) => t.status === s));
    return `<button class="row grp" data-a="group" data-id="${g.id}" aria-expanded="false" data-s="${sel.status}" style="--project:${projectVar(sel)}" aria-label="Gruppe ${esc(g.name)}, zugeklappt, ${g.tabs.length} Tabs">
      ${sel.project ? '<i class="stripe"></i>' : ''}${icon('down', 'chev')}${statusIcon(sel.status, sel.status === 'idle' ? 'group' : sel.kind)}<span class="nm">${esc(g.name)} <span class="sel">· ${esc(sel.name)}</span></span>${dot ? `<i class="grp-dot" data-s="${dot}"></i>` : ''}<span class="cnt num">${g.tabs.length}</span></button>`;
  }
  function pulse(m) {
    const tabs = flat(m);
    // Oben steht, was dich braucht: Rückfragen von Claude und API-Fehler. Beides bleibt liegen, bis du hinschaust.
    const need = [...tabs.filter((t) => t.status === 'waiting'), ...tabs.filter((t) => t.status === 'error')];
    const n = (s) => count(m, s);
    const led = [];
    if (n('finished')) led.push(`<span>${statusIcon('finished', 'claude', 'sm')}${n('finished')} fertig</span>`);
    if (n('working')) led.push(`<span>${statusIcon('working', 'claude', 'sm')}${n('working')} ${n('working') === 1 ? 'arbeitet' : 'arbeiten'}</span>`);
    if (n('paused')) led.push(`<span>${statusIcon('paused', 'claude', 'sm')}${n('paused')} pausiert</span>`);
    const ledger = led.length ? `<div class="ledger">${led.join(' ')}</div>` : '';
    // Hinweise sind nach dem Koppeln aus. Solange das so ist, sagt es eine ruhige Zeile; sie lässt sich wegnehmen.
    const st = S.settings;
    const nudge = !st.bg && !st.hintDismissed
      ? `<div class="nudge">${icon('bellOff')}<span class="txt">Hinweise sind aus</span><button class="link" data-a="hints-on">Einschalten</button><button class="ib" data-a="hints-dismiss" aria-label="Nicht mehr zeigen">${icon('x')}</button></div>`
      : '';
    if (!need.length) return `<div class="pulse calm"><h1>Nichts wartet auf dich</h1>${ledger}${nudge}</div>`;
    return `<div class="pulse">
      <h1>Wartet auf dich <span class="cnt num">${need.length}</span></h1>
      <div class="wait-list">${need
        .map((t) => {
          const g = groupOf(t.id, m);
          const err = t.status === 'error';
          return `<button class="wait-row" data-a="open" data-id="${t.id}" data-s="${t.status}" aria-label="${esc(t.name)}, ${err ? 'API-Fehler' : 'Claude wartet auf dich'}">${statusIcon(t.status)}<span class="txt"><span class="nm">${esc(t.name)}</span><span class="sub">${err ? 'API-Fehler' : 'Claude wartet'}${g ? ` · Gruppe ${esc(g.name)}` : ''}</span></span>${icon('right')}</button>`;
        })
        .join('')}</div>
      ${ledger}${nudge}
    </div>`;
  }
  const CONN_PAGE = {
    connecting: (m) => ['spin', `Verbinde mit ${m.name} …`, '', ''],
    unreachable: (m) => ['wifiOff', `${m.name} ist nicht erreichbar`, 'Der Rechner ist aus oder schläft, oder THub läuft dort nicht. Die App versucht es weiter und zeigt die Tabs, sobald er wieder da ist.', ''],
    notShared: (m) => ['monitor', `${m.name} ist nicht freigegeben`, 'Schalte dort in den Einstellungen unter „Fernsteuerung“ „Dieser Rechner darf gesteuert werden“ ein. Danach ist das Handy gleich wieder verbunden.', ''],
    notPaired: (m) => ['alert', `${m.name} hat dieses Handy entfernt`, 'Dort ist die Kopplung gelöscht. Koppeln geht nur am Rechner neu.', `<button class="btn primary" data-a="pair-start">Neu koppeln</button><button class="btn" data-a="remove" data-id="${m.id}">Rechner entfernen</button>`],
    updateRequired: (m) => ['refresh', `THub auf ${m.name} braucht ein Update`, 'Die App ist neuer als THub dort. Aktualisiere THub am Rechner, dann geht es weiter.', ''],
    dailyLimit: () => ['alert', 'Tageslimit bei Cloudflare erreicht, weiter ab 01:00', 'Der Vermittler nimmt heute keine Verbindung mehr an. Auf dem Rechner läuft alles weiter.', '<button class="btn" data-a="retry">Erneut versuchen</button>'],
  };
  function renderOverview() {
    const m = machine();
    const live = m.conn === 'connected' || cut(m);
    const tabs = flat(m);
    const stale = m.conn === 'offline'
      ? `<div class="banner" role="status">${icon('wifiOff')}<span>Das Handy hat kein Netz. Das ist der letzte Stand; es geht weiter, sobald es wieder Netz hat.</span></div>`
      : `<div class="banner" role="status"><span class="spinner"></span><span>Das ist der letzte Stand. Die Tabs lassen sich wieder öffnen, sobald die Verbindung steht.</span></div>`;
    let body;
    if (!live) {
      const [ic, title, text, acts] = CONN_PAGE[m.conn](m);
      body = `<div class="empty">${ic === 'spin' ? '<span class="spinner"></span>' : icon(ic)}<h2>${esc(title)}</h2>${text ? `<p>${text}</p>` : ''}${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
    } else if (!tabs.length) {
      body = `<div class="empty">${icon('terminal')}<h2>Kein Tab offen</h2><p>Auf ${esc(m.name)} läuft THub, aber ohne Tab. Öffne von hier aus einen neuen.</p><div class="acts"><button class="btn primary" data-a="newtab">${icon('plus')}Neuer Tab</button></div></div>`;
    } else {
      body = `<div class="scroll${cut(m) ? ' stale' : ''}">
        ${cut(m) ? stale : ''}
        ${pulse(m)}
        <div class="all">
          <div class="sec">Alle Tabs <span class="cnt num">${tabs.length}</span></div>
          <div class="list">${m.order.map((e) => (e.tabs ? groupRows(e) : tabRow(e, false))).join('')}</div>
        </div>
      </div>`;
    }
    const u = live ? m.usage : null;
    const steering = S.control === 'phone' && m.conn === 'connected';
    // Rechner wechseln gibt nichts ab (wie am Desktop). Was du anderswo noch steuerst, steht darum hier, mit „Abgeben“.
    const elsewhere = Object.values(M).filter((o) => o.id !== m.id && o.control === 'phone');
    const ctlRow = (o, still) => `<div class="ctl-row${still ? ' other' : ''}">${icon('phone')}<b>Du steuerst ${still ? 'noch ' : ''}${esc(o.name)}</b><span class="grow"></span><button class="btn release" data-a="release" data-id="${o.id}" aria-label="Steuerung von ${esc(o.name)} abgeben"><span>Abgeben</span></button></div>`;
    return `
      <header class="bar ov-bar">
        <button class="switcher" data-a="machines" aria-label="Rechner wechseln. ${esc(m.name)}, ${CONN_TEXT[m.conn]}">
          <span class="sw-top"><span class="sw-name">${esc(m.name)}</span>${icon('down')}</span>
          <span class="conn" data-c="${m.conn}">${connMark(m.conn)}<span>${CONN_TEXT[m.conn]}</span>${otherHint()}</span>
        </button>
        <span class="grow"></span>
        <button class="ib" data-a="lock" aria-label="Jetzt sperren">${icon('lock')}</button>
        <button class="ib" data-a="settings" aria-label="Einstellungen">${icon('gear')}</button>
      </header>
      ${steering ? ctlRow(m, false) : ''}${elsewhere.map((o) => ctlRow(o, true)).join('')}
      ${body}
      <div class="dock">
        ${u
          ? `<button class="usage" data-a="usage-sheet" aria-label="Verbrauch: Session ${u.session} Prozent, Woche ${u.week} Prozent">
              <span class="um"${warn(u.session)}><span class="um-top">Session <b>${u.session} %</b></span>${mini(u.session)}</span>
              <span class="um"${warn(u.week)}><span class="um-top">Woche <b>${u.week} %</b></span>${mini(u.week)}</span>
            </button>`
          : `<span class="usage usage-none">${live ? 'Noch keine Angaben von Claude' : 'Verbrauch erst mit Verbindung'}</span>`}
        <button class="newtab" data-a="newtab" aria-label="Neuer Tab"${m.conn === 'connected' ? '' : ' disabled'}>${icon('plus')}</button>
      </div>`;
  }

  // ----- Tab -----
  const KEYS = [
    ['esc', 'Esc', 'Escape'], ['tab', 'Tab', 'Tab'], ['stab', `<span class="kl">${icon('shift')}Tab</span>`, 'Shift+Tab'], ['cc', 'Ctrl+C', 'Ctrl+C'], ['ctrl', 'Ctrl', 'Ctrl für die nächste Taste'],
    ['left', icon('arrowLeft'), 'Pfeil links'], ['up', icon('arrowUp'), 'Pfeil hoch'], ['down', icon('arrowDown'), 'Pfeil runter'], ['right', icon('arrowRight'), 'Pfeil rechts'],
    ['enter', icon('enter'), 'Enter'],
  ];
  const CTRL_KEYS = ['C', 'D', 'L', 'R', 'Z', 'O', 'B'];
  function keysHtml() {
    if (S.ctrl)
      return (
        CTRL_KEYS.slice(0, 4).map((c) => `<button class="key" data-a="key" data-k="ctrl-${c.toLowerCase()}" aria-label="Ctrl+${c}">${c}</button>`).join('') +
        `<button class="key" data-a="key" data-k="ctrl" aria-pressed="true" aria-label="Ctrl, gewählt">Ctrl</button>` +
        CTRL_KEYS.slice(4).map((c) => `<button class="key" data-a="key" data-k="ctrl-${c.toLowerCase()}" aria-label="Ctrl+${c}">${c}</button>`).join('') +
        `<button class="key wide" data-a="key" data-k="ctrl-cancel">Abbrechen</button>`
      );
    return KEYS.map(([k, label, aria]) => `<button class="key" data-a="key" data-k="${k}" aria-label="${aria}"${k === 'ctrl' ? ' aria-pressed="false"' : ''}>${label}</button>`).join('');
  }
  function usageHtml(t) {
    const u = machine().usage;
    if (t.kind !== 'claude' || !u) return '';
    const tu = TAB_USAGE[t.id] || TAB_USAGE.default;
    const known = t.status !== 'paused';
    const model = known ? `<span>${tu.model}${tu.effort ? ` <span class="dim effort">· ${tu.effort}</span>` : ''}</span>` : '<span class="dim">Claude</span>';
    const panel = S.usageOpen
      ? `<div class="upanel">
          <div class="urow plain"><span>Konto</span><span>${u.account}</span></div>
          <div class="urow"${warn(u.session)}><span>Session</span>${mini(u.session)}<b>${u.session} %</b><span class="reset">bis ${u.sessionReset}</span></div>
          <div class="urow"${warn(u.week)}><span>Woche</span>${mini(u.week)}<b>${u.week} %</b><span class="reset">bis ${u.weekReset}</span></div>
          ${known ? `<div class="urow plain"><span>API</span><span>${tu.cost}</span></div>` : ''}
          <div class="unote">Stand ${u.stand} aus Tab „${u.standTab}“. Die Limits gelten für das ganze Konto.</div>
        </div>`
      : '';
    return `<div class="uwrap"><button class="ustrip" data-a="usage-toggle" aria-expanded="${S.usageOpen}" aria-label="Verbrauch und Modell">
        <span class="model">${SPARK}${model}</span>
        <span class="lim"${warn(u.session)}>Session <b>${u.session} %</b></span><span class="lim"${warn(u.week)}>Woche <b>${u.week} %</b></span>${icon('down')}
      </button>${panel}</div>`;
  }
  /** Beim Zuschauen: umgebrochen auf die Breite des Handys (Vorgabe) oder so breit wie am Rechner. Der Rechner merkt nichts. */
  function viewHtml() {
    const sz = machine().size;
    const opt = (v, label) => `<button role="radio" aria-checked="${S.watchView === v}" data-a="watch-view" data-v="${v}">${label}</button>`;
    return `<div class="viewbar"><div class="vseg" role="radiogroup" aria-label="Ansicht beim Zuschauen">${opt('wrap', 'Umgebrochen')}${opt('orig', 'Originalbreite')}</div><span class="vhint num">Am Rechner ${sz.cols} × ${sz.rows}</span></div>`;
  }
  function renderTab() {
    return `
      <header class="bar tab-bar">
        <button class="ib" data-a="back" aria-label="Zurück zur Übersicht">${icon('back')}</button>
        <button class="tb-title" data-a="tablist"></button>
        <button class="btn release bar-release" data-a="release" aria-label="Steuerung abgeben"><span>Abgeben</span></button>
        <button class="ib" data-a="tabmenu" aria-label="Mehr">${icon('more')}</button>
        <div class="selbar" hidden><button class="ib" data-a="sel-clear" aria-label="Markierung aufheben">${icon('x')}</button><span class="grow">Zeile markiert</span><button class="btn" data-a="copy-sel">${icon('copy')}Kopieren</button></div>
      </header>
      <div class="usage-host"></div>
      <div class="term" id="term">
        <div class="term-scroll" id="tscroll" tabindex="-1"><div class="term-body" id="tbody"></div></div>
        <div class="term-overlay"></div>
        <div class="pan" aria-hidden="true"><i></i></div>
        <button class="jump" data-a="jump" aria-label="Ans Ende springen">${icon('arrowDown')}</button>
      </div>
      <div class="watchbar"></div>
      <div class="ctl">
        <div class="ctl-row"></div>
        <div class="keys" role="group" aria-label="Sondertasten"></div>
        <div class="inp-wrap">
          <div class="inp-note" hidden></div>
          <div class="inp">
            <button class="btn release inp-release" data-a="release" aria-label="Steuerung abgeben"><span>Abgeben</span></button>
            <div class="field"><textarea id="ta" rows="1" placeholder="Text eingeben" enterkeyhint="enter" aria-label="Eingabezeile"></textarea><button class="mask" data-a="mask" aria-pressed="false"></button></div>
            <button class="noenter" data-a="insert" aria-label="Einfügen, ohne Enter" hidden>Ohne Enter</button>
            <button class="round send" data-a="send" aria-label="Senden: einfügen und Enter">${icon('arrowUp')}</button>
          </div>
        </div>
        <div class="resume-row"><span class="txt">Claude setzt die Session auf dem Rechner fort.</span><button class="btn primary" data-a="resume">Fortsetzen</button></div>
      </div>`;
  }
  /** Bringt die Ansicht eines Tabs auf den Stand, ohne die Eingabezeile neu zu bauen (ihr Text und Fokus bleiben). */
  function syncTab(force) {
    const el = $('.scr-tab', vis);
    const t = curTab();
    if (!el || !t) return;
    const m = machine();
    const steering = S.control === 'phone';
    const paused = t.status === 'paused';
    const off = cut(m);
    // Der Wechsel zwischen Zuschauen und Steuern ist der wichtigste Moment: Was unten neu erscheint, gleitet herein.
    if (el.dataset.control && el.dataset.control !== S.control) {
      const part = $(steering ? '.ctl' : '.watchbar', el);
      part.classList.remove('enter');
      void part.offsetWidth;
      part.classList.add('enter');
    }
    el.dataset.control = S.control;
    el.dataset.conn = off ? 'interrupted' : m.conn;
    el.toggleAttribute('data-paused', paused);
    el.style.setProperty('--project', projectVar(t));
    const title = $('.tb-title', el);
    title.innerHTML = `${statusIcon(t.status, t.kind)}<span class="nm"><span>${esc(t.name)}</span>${icon('down', 'chev')}</span><span class="sub">${HEAD_TEXT[t.status]}</span>`;
    title.setAttribute('aria-label', `${t.name}, ${statusLine(t)}. Tab wechseln`);
    // Unter dem Verbrauch, über dem Terminal: die Ansicht beim Zuschauen, dann Unterbruch oder zurückgeholte Steuerung.
    // Alles steht als Band im Fluss und verdeckt keine Zeile.
    let band = '';
    if (m.conn === 'offline') band = `<div class="term-note" role="status">${icon('wifiOff')}<span>Kein Netz am Handy. Es geht weiter, sobald es wieder Netz hat.</span></div>`;
    else if (off) band = '<div class="term-note" role="status"><span class="spinner"></span><span>Verbindung unterbrochen, wird neu aufgebaut</span></div>';
    else if (S.note) band = `<div class="term-note" role="status">${icon('monitor')}<span>${esc(S.note)}</span></div>`;
    const uh = $('.usage-host', el);
    const uHtml = usageHtml(t) + (!steering && !paused ? viewHtml() : '') + band;
    if (uh.dataset.html !== uHtml) {
      uh.innerHTML = uHtml;
      uh.dataset.html = uHtml;
    }
    // Pausiert setzt vom Handy aus nie von selbst fort: Statt „Steuern“ steht „Fortsetzen“ da, und sagt, was es tut.
    const other = S.watchView === 'wrap' ? ['orig', 'Originalbreite'] : ['wrap', 'Umbrechen'];
    $('.watchbar', el).innerHTML = paused
      ? `${icon('monitor')}<div class="txt"><b>${esc(m.name)} steuert</b><span>Fortsetzen übernimmt die Steuerung.</span></div><button class="btn primary" data-a="resume"${m.conn === 'connected' ? '' : ' disabled'}>Fortsetzen</button>`
      : `${icon('monitor')}<div class="txt"><b>${esc(m.name)} steuert</b><span>Du schaust zu.</span></div><button class="link wb-view" data-a="watch-view" data-v="${other[0]}">${other[1]}</button><button class="btn primary" data-a="steer"${m.conn === 'connected' ? '' : ' disabled'}>Steuern</button>`;
    $('.ctl-row', el).innerHTML = `${icon('phone')}<b>Du steuerst</b><span class="size num"></span><span class="grow"></span><button class="btn release" data-a="release" aria-label="Steuerung abgeben"><span>Abgeben</span></button>`;
    $('.resume-row .btn', el).disabled = m.conn !== 'connected';
    const keys = $('.keys', el);
    keys.classList.toggle('ctrl-on', S.ctrl);
    keys.innerHTML = keysHtml();
    // Während eines Unterbruchs nimmt der Rechner nichts an: Die Tasten sind wirklich aus, nicht nur blass.
    if (off) $$('.key', keys).forEach((k) => (k.disabled = true));
    // Hinweis über der Eingabezeile: immer nur einer, der dringendste.
    const note = $('.inp-note', el);
    let noteHtml = '';
    let noteCls = '';
    if (S.notSent) {
      noteHtml = `${icon('alert')}<span><b>Nicht gesendet.</b> ${m.conn === 'offline' ? 'Das Handy hat kein Netz.' : 'Die Verbindung ist unterbrochen.'} Dein Text bleibt stehen, nachgeschickt wird nichts.</span>`;
      noteCls = ' err';
    } else if (S.sending) {
      noteHtml = `<span class="spinner"></span><span>Unterwegs zum Rechner. Der Text bleibt stehen, bis ${esc(m.name)} ihn bestätigt.</span>`;
      noteCls = ' late';
    } else if (S.ctrl) noteHtml = `<span>Ctrl gilt für die nächste Taste: Wähle oben oder tippe einen Buchstaben.</span>`;
    else if (S.keyNote) noteHtml = `${icon('check')}<span>${esc(S.keyNote)}</span>`;
    else if (S.mask) noteHtml = `${icon('eyeOff')}<span>Verdeckt. Vorschläge und Lernen der Tastatur sind aus.</span>`;
    note.hidden = !noteHtml;
    note.className = 'inp-note' + noteCls;
    if (note.dataset.html !== noteHtml) {
      note.innerHTML = noteHtml;
      note.dataset.html = noteHtml;
    }
    const field = $('.field', el);
    field.classList.toggle('masked', S.mask);
    field.classList.toggle('sending', !!S.sending);
    const ta = $('#ta', el);
    ta.setAttribute('aria-label', `Eingabe für ${t.name}`);
    ta.placeholder = S.mask ? 'Verdeckt eingeben' : 'Text eingeben';
    ta.readOnly = !!S.sending;
    ta.spellcheck = !S.mask;
    ta.autocomplete = S.mask ? 'off' : 'on';
    updateSend();
    // Über dem Terminal: pausiert, mit Erklärung. Der Knopf dazu steht unten, wo sonst „Steuern“ steht.
    const ov = $('.term-overlay', el);
    const ovHtml = paused
      ? `<div class="term-paused">${statusIcon('paused')}<h2>Pausiert</h2><p>Diese Claude-Session ruht seit dem letzten Neustart von THub. Vom Handy aus setzt sie nie von selbst fort, auch nicht beim Steuern oder Blättern.</p></div>`
      : '';
    if (ov.dataset.html !== ovHtml) {
      ov.innerHTML = ovHtml;
      ov.dataset.html = ovHtml;
    }
    drawTerm(force);
  }
  /** Eingabezeile: Worte statt nur Zeichen, solange Platz ist. Leer steht „Verdecken“ im Feld, mit Text „Ohne Enter“ daneben. */
  function updateSend() {
    const ta = $('#ta', vis);
    if (!ta) return;
    const has = !!ta.value;
    const busy = !!S.sending;
    const off = machine().conn !== 'connected' && !has;
    const ins = $('[data-a="insert"]', vis);
    ins.hidden = !has;
    ins.disabled = busy || machine().conn !== 'connected';
    const send = $('[data-a="send"]', vis);
    send.disabled = off || busy;
    const sendHtml = busy ? '<span class="spinner"></span>' : icon('arrowUp');
    if (send.dataset.html !== sendHtml) {
      send.innerHTML = sendHtml;
      send.dataset.html = sendHtml;
    }
    send.setAttribute('aria-label', busy ? 'Unterwegs zum Rechner' : has ? 'Senden: einfügen und Enter' : 'Enter senden');
    const eye = $('[data-a="mask"]', vis);
    const word = S.mask ? 'Zeigen' : 'Verdecken';
    const eyeHtml = icon(S.mask ? 'eyeOff' : 'eye') + (has ? '' : `<span>${word}</span>`);
    if (eye.dataset.html !== eyeHtml) {
      eye.innerHTML = eyeHtml;
      eye.dataset.html = eyeHtml;
    }
    eye.setAttribute('aria-pressed', S.mask);
    eye.setAttribute('aria-label', S.mask ? 'Eingabe zeigen' : 'Eingabe verdecken');
    ta._prev = ta.value;
    ta.style.height = 'auto';
    if (has) ta.style.height = Math.min(ta.scrollHeight, 116) + 'px';
  }

  // ----- Terminal -----
  const MIN_READABLE = 11;
  function chWidth(sc, font) {
    let p = sc._probe;
    if (!p) {
      p = sc._probe = document.createElement('span');
      p.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;left:0;top:0';
      p.textContent = '0'.repeat(50);
      sc.appendChild(p);
    }
    p.style.font = `400 ${font}px/1.42 ${getComputedStyle(sc).fontFamily}`;
    return p.getBoundingClientRect().width / 50 || font * 0.6;
  }
  let lastDraw = '';
  /** Steht die Ansicht am Ende, bleibt sie dort, auch wenn Ausgabe dazukommt oder die Tastatur die Höhe ändert. */
  let stick = true;
  /** Wie breit das Terminal gezeichnet wird: beim Steuern nach der Einstellung, beim Zuschauen nach der Ansicht. */
  const termMode = () => (S.control === 'phone' ? (S.widthMode === 'phone' ? 'phone' : 'host') : S.watchView === 'wrap' ? 'phone' : 'host');
  function drawTerm(force) {
    const sc = $('#tscroll', vis);
    const t = curTab();
    if (!sc || !t || !sc.clientWidth) return;
    const body = $('#tbody', sc);
    const term = $('#term', vis);
    const m = machine();
    // Wer steuert, bestimmt die Grösse der Shell: das Handy mit seiner Breite, sonst (oder wenn so gewählt) der Rechner.
    // Beim Zuschauen bleibt die Shell, wie sie ist; umgebrochen wird nur das Bild auf dem Handy.
    const mode = termMode();
    const cs = getComputedStyle(sc);
    const avail = sc.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    let font, cols;
    if (mode === 'phone') {
      font = S.zoom.phone || 12;
      cols = Math.max(24, Math.floor(avail / chWidth(sc, font) + 0.01));
    } else {
      cols = m.size.cols;
      // Anfangs die ganze Breite, soweit die Schrift lesbar bleibt; sonst die kleinste lesbare, und man verschiebt.
      const fit = Math.floor((avail / (cols * chWidth(sc, 100))) * 100 * 10) / 10;
      font = S.zoom.host || clamp(fit, MIN_READABLE, 13);
    }
    const sm = sim(t);
    const key = [t.id, cols, font, mode, JSON.stringify([sm.phase, sm.sel, sm.pending, sm.busy, sm.mode, sm.log.length, sm.cleared, sm.running, t.status, t.content])].join('|');
    const atEnd = stick;
    const snap = () => {
      // Wie im echten Terminal zeigt die Fläche nur ganze Zeilen: Der Rest der Höhe bleibt unten frei, oben wird keine
      // Zeile angeschnitten.
      sc.style.paddingBottom = 10 + ((sc.clientHeight - 10) % (font * 1.42)) + 'px';
    };
    snap();
    if (key !== lastDraw || force) {
      const first = !lastDraw.startsWith(t.id + '|');
      lastDraw = key;
      sc.style.setProperty('--tf', font + 'px');
      body.style.setProperty('--cols', cols);
      body.innerHTML = t.status === 'paused' ? '' : Term.render(t, sm, cols);
      // Ist das Terminal breiter als das Handy, bekommt der Balken für den Ausschnitt einen eigenen Streifen unter den
      // Zeilen. So liegt er nie auf Text.
      const wide = mode === 'host' && body.offsetWidth > avail + 4 && t.status !== 'paused';
      if (term.classList.contains('wide') !== wide) {
        term.classList.toggle('wide', wide);
        snap();
      }
      if (first) sc.scrollLeft = 0;
      if (atEnd || first || force === 'end') {
        sc.scrollTop = sc.scrollHeight;
        stick = true;
      }
    } else if (atEnd) sc.scrollTop = sc.scrollHeight;
    // Grösse, die die Shell auf dem Rechner jetzt hat. Die Tastatur ändert nur, was sichtbar ist.
    if (S.control === 'phone' && mode === 'phone') {
      if (!Sys.keyboardOn || !S.size) S.size = { cols, rows: Math.max(4, Math.floor((sc.clientHeight - 10) / (font * 1.42))) };
      S.size.cols = cols;
    } else S.size = { ...m.size };
    const sizeEl = $('.ctl-row .size', vis);
    if (sizeEl) sizeEl.textContent = `${S.size.cols} × ${S.size.rows}`;
    onTermScroll();
  }
  function onTermScroll() {
    const sc = $('#tscroll', vis);
    if (!sc) return;
    const rest = sc.scrollHeight - sc.scrollTop - sc.clientHeight;
    $('.jump', vis).classList.toggle('on', rest > 80);
    const pan = $('.pan', vis);
    const wide = $('#term', vis).classList.contains('wide');
    if (wide) {
      const thumb = pan.firstElementChild;
      thumb.style.left = (sc.scrollLeft / sc.scrollWidth) * 100 + '%';
      thumb.style.width = (sc.clientWidth / sc.scrollWidth) * 100 + '%';
    }
    pan.classList.toggle('on', wide);
  }
  function clearSelection() {
    if (!selection) return false;
    const line = selection.line;
    if (line.isConnected) line.innerHTML = selection.html;
    selection = null;
    const el = $('.scr-tab', vis);
    if (el) {
      el.classList.remove('selecting');
      $('.selbar', el).hidden = true;
    }
    return true;
  }
  /**
   * Langes Drücken markiert eine Zeile. „Kopieren“ steht dann in der Leiste oben (wie die Aktionsleiste von Android beim
   * Markieren) und verdeckt keine Zeile des Terminals.
   */
  function selectLine(line) {
    clearSelection();
    if (!line.textContent.trim()) return;
    const html = line.innerHTML;
    line.innerHTML = `<mark>${html}</mark>`;
    const el = $('.scr-tab', vis);
    el.classList.add('selecting');
    $('.selbar', el).hidden = false;
    selection = { line, html, text: line.textContent };
    // Nur nach einer echten Berührung: Sonst lehnt der Browser das Vibrieren ab und meldet es in der Konsole.
    if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(12);
  }

  // ----- Einstellungen -----
  const sw = (key, title, desc, opts = {}) => `
    <button class="set-row${opts.sub ? ' sub' : ''}" role="switch" aria-checked="${!!S.settings[key]}" data-a="toggle" data-k="${key}"${opts.disabled ? ' aria-disabled="true"' : ''}>
      <span class="txt"><span class="t">${title}</span>${desc ? `<span class="d">${desc}</span>` : ''}</span><span class="sw"></span>
    </button>`;
  /** Titel der Dauerbenachrichtigung: ein Rechner mit Namen, mehrere mit ihrer Zahl. */
  function bgTitle() {
    const on = Object.values(M).filter((m) => m.conn === 'connected');
    return on.length === 1 ? `Verbunden mit ${on[0].name}` : on.length ? `Verbunden mit ${on.length} Rechnern` : 'Kein Rechner verbunden';
  }
  function renderSettings() {
    const st = S.settings;
    const off = !st.bg;
    return `
      <header class="bar"><button class="ib" data-a="back" aria-label="Zurück">${icon('back')}</button><div class="bar-title">Einstellungen</div></header>
      <div class="scroll">
        <div class="set-sec">Rechner</div>
        ${Object.values(M)
          .map((m) => `<div class="set-row"><span class="txt"><span class="t">${esc(m.name)}</span>${connLine(m, m.control === 'phone' ? 'du steuerst' : '', 'd conn')}</span><button class="link" data-a="remove" data-id="${m.id}" aria-label="${esc(m.name)} entfernen">Entfernen</button></div>`)
          .join('')}
        <button class="set-row" data-a="pair-start"><span class="txt"><span class="t">Rechner koppeln</span></span>${icon('plus')}</button>

        <div class="set-sec">Hinweise</div>
        ${sw('bg', 'Im Hintergrund verbunden bleiben', st.notifDenied
          ? 'Benachrichtigungen sind in Android ausgeschaltet. Ohne sie kommt kein Hinweis an.'
          : `Das Handy meldet sich auch bei ausgeschaltetem Bildschirm. Solange das an ist, steht in der Liste der Benachrichtigungen „${bgTitle()}“, nicht aber auf dem Sperrbildschirm.`)}
        ${st.notifDenied ? `<button class="set-row sub" data-a="android-notif"><span class="txt"><span class="t">Benachrichtigungen in Android erlauben</span></span>${icon('link')}</button>` : ''}
        ${sw('wait', 'Claude wartet auf dich', 'Mit Ton.', { sub: true, disabled: off })}
        ${sw('done', 'Claude ist fertig', 'Still.', { sub: true, disabled: off })}
        ${sw('err', 'API-Fehler', '', { sub: true, disabled: off })}
        ${sw('points', 'Offene Punkte', '', { sub: true, disabled: off })}
        ${sw('away', 'Nur wenn niemand am Rechner ist', 'Sitzt jemand am Rechner, bleibt das Handy ruhig.', { disabled: off })}

        <div class="set-sec">Sicherheit</div>
        <button class="set-row" data-a="lock"><span class="txt"><span class="t">Jetzt sperren</span><span class="d">Sperrt alle Rechner. Jeder verlangt danach seine eigene Freischaltung.</span></span>${icon('lock')}</button>
        <div class="set-row"><span class="txt"><span class="t">Von selbst</span><span class="d">Verlässt du die App, geht die Steuerung nach einer Minute an den Rechner zurück. Nach fünf Minuten sperrt sich die App, spätestens zwölf Stunden nach dem Entsperren.</span></span></div>

        <div class="set-sec">Dieses Handy</div>
        <button class="set-row" data-a="rename"><span class="txt"><span class="t">Name</span><span class="d">So steht es am Rechner in der Liste der Geräte.</span></span><span class="val">${esc(st.phoneName)}</span></button>
        <div class="set-row"><span class="txt"><span class="t">Vermittler</span><span class="d">${RELAY}</span></span></div>
        <div class="set-foot">THub 0.15.0 für Android<br>Die App lädt ihren Code nur aus der APK, nie aus dem Netz.</div>
      </div>`;
  }

  const SCREENS = { welcome: renderWelcome, pair: renderPair, verify: renderVerify, lock: renderLock, overview: renderOverview, tab: renderTab, settings: renderSettings };

  function mount(el) {
    if (S.scr === 'tab') {
      lastDraw = '';
      const ta = $('#ta', el);
      ta.value = S.drafts[S.tabId] || '';
      syncTab('end');
      observeTerm(el);
    }
    if (S.scr === 'overview') el.classList.toggle('steer', S.control === 'phone' && machine().conn === 'connected');
    // Läuft der Inhalt unter die Leiste oben, trennt sie eine feine Linie von ihm.
    const sc = $('.scroll', el);
    if (sc) {
      const mark = () => el.classList.toggle('scrolled', sc.scrollTop > 2 || [...sc.children].some((c) => c.scrollTop > 2));
      sc.addEventListener('scroll', mark, { passive: true, capture: true });
      mark();
    }
  }
  /**
   * Zeigt einen Screen mit Übergang: 'fwd' hinein, 'back' zurück, 'fade' beim Entsperren und Wechseln. Der alte Screen
   * ist weg, bevor der neue erscheint; nie liegen zwei übereinander. 'cut' nimmt den alten sofort weg (Sperren).
   */
  function show(name, dir = 'fwd') {
    Sys.keyboard(false, true);
    clearSelection();
    [...scrs.children].slice(0, -1).forEach((c) => c.remove());
    const old = scrs.lastElementChild;
    S.scr = name;
    const el = document.createElement('section');
    el.className = `scr scr-${name}`;
    el.innerHTML = SCREENS[name]();
    scrs.appendChild(el);
    mount(el);
    if (!old) return;
    if (dir === 'cut') {
      old.remove();
      dir = 'fade';
    } else {
      old.classList.remove('in-fwd', 'in-back', 'in-fade');
      old.classList.add('out-' + dir);
      old.style.pointerEvents = 'none';
      setTimeout(() => old.remove(), 360);
    }
    el.classList.add('in-' + dir);
    setTimeout(() => el.classList.remove('in-' + dir), 460);
  }
  /** Zeichnet den sichtbaren Screen neu, ohne Übergang; die Stelle in der Liste bleibt. */
  function refresh() {
    if (S.scr === 'tab') return syncTab();
    const el = scrs.lastElementChild;
    if (!el) return;
    const focus = document.activeElement && document.activeElement.id;
    // Die Liste läuft hoch im Ganzen, quer in der rechten Spalte.
    const keep = ['.scroll', '.all'].map((s) => ($(s, el) ? $(s, el).scrollTop : 0));
    el.innerHTML = SCREENS[S.scr]();
    mount(el);
    ['.scroll', '.all'].forEach((s, i) => { if ($(s, el)) $(s, el).scrollTop = keep[i]; });
    if (focus && $('#' + focus, el)) $('#' + focus, el).focus({ preventScroll: true });
  }
  function go(name) {
    nav.push(S.scr);
    show(name, 'fwd');
  }

  let ro;
  function observeTerm(el) {
    if (ro) ro.disconnect();
    ro = new ResizeObserver(() => requestAnimationFrame(() => S.scr === 'tab' && drawTerm()));
    ro.observe($('#term', el));
    const sc = $('#tscroll', el);
    stick = true;
    let lastH = sc.clientHeight;
    sc.addEventListener('scroll', () => {
      // Nur was der Finger verschiebt, löst die Ansicht vom Ende; eine neue Höhe (Tastatur) nicht.
      if (sc.clientHeight === lastH) stick = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 28;
      lastH = sc.clientHeight;
      onTermScroll();
    }, { passive: true });
    // Zwei Finger ändern die Schrift.
    let pinch = null;
    const dist = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    sc.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        pinch = { d: dist(e), font: parseFloat(getComputedStyle(sc).fontSize), mode: termMode() };
        cancelPress();
      }
    }, { passive: true });
    sc.addEventListener('touchmove', (e) => {
      if (!pinch || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      const f = Math.round(clamp((pinch.font * dist(e)) / pinch.d, 7, 24) * 2) / 2;
      if (f !== S.zoom[pinch.mode]) {
        S.zoom[pinch.mode] = f;
        drawTerm();
      }
    }, { passive: false });
    sc.addEventListener('touchend', () => (pinch = null), { passive: true });
    // Langes Drücken markiert.
    let press = null;
    function cancelPress() {
      if (press) clearTimeout(press.t);
      press = null;
    }
    sc.addEventListener('pointerdown', (e) => {
      const line = e.target.closest('.ln');
      if (clearSelection()) return;
      if (!line || e.target.closest('.lnk')) return;
      press = { x: e.clientX, y: e.clientY, t: setTimeout(() => { press = null; selectLine(line); }, 480) };
    });
    sc.addEventListener('pointermove', (e) => {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) cancelPress();
    });
    sc.addEventListener('pointerup', cancelPress);
    sc.addEventListener('pointercancel', cancelPress);
    sc.addEventListener('contextmenu', (e) => e.preventDefault());
    const ta = $('#ta', el);
    ta.addEventListener('input', () => {
      // Ist Ctrl gewählt, gilt es auch für den nächsten Buchstaben der Bildschirmtastatur: Er geht als Ctrl+Buchstabe an
      // den Rechner und nicht ins Feld.
      const before = ta._prev || '';
      if (S.ctrl && S.control === 'phone' && ta.value.length === before.length + 1) {
        const pos = ta.selectionStart - 1;
        const ch = ta.value[pos] || '';
        if (/^[a-z]$/i.test(ch) && ta.value.slice(0, pos) + ta.value.slice(pos + 1) === before) {
          ta.value = before;
          ta.setSelectionRange(pos, pos);
          return pressKey('ctrl-' + ch.toLowerCase());
        }
      }
      S.drafts[S.tabId] = ta.value;
      if (S.notSent) {
        S.notSent = false;
        syncTab();
      }
      updateSend();
    });
    // Pfeile wiederholen beim Halten.
    let rep = null;
    const stop = () => {
      if (rep) {
        clearTimeout(rep.t);
        clearInterval(rep.i);
        rep.btn.classList.remove('down');
      }
      rep = null;
    };
    el.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.key, .round, .noenter, .field .mask');
      if (b) e.preventDefault(); // Fokus bleibt in der Eingabezeile, die Tastatur offen
      const k = e.target.closest('.key');
      if (!k || !['left', 'right', 'up', 'down'].includes(k.dataset.k)) return;
      stop();
      pressKey(k.dataset.k);
      k.classList.add('down');
      rep = { btn: k, t: setTimeout(() => { rep.i = setInterval(() => pressKey(k.dataset.k), 90); }, 420) };
      rep.fired = true;
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => el.addEventListener(ev, stop));
  }

  // ---------- Blätter von unten ----------
  function sheet(html) {
    Sys.keyboard(false, true);
    layer.innerHTML = `<div class="scrim" data-a="sheet-close"></div><div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
    S.sheet = true;
    void layer.offsetWidth;
    layer.classList.add('open');
  }
  function closeSheet() {
    if (!S.sheet) return;
    S.sheet = false;
    layer.classList.remove('open');
    setTimeout(() => {
      if (!S.sheet) layer.innerHTML = '';
    }, 280);
  }
  function snack(text, action, fn) {
    $$('.snack', appEl).forEach((n) => n.remove());
    const el = document.createElement('div');
    el.className = 'snack';
    el.setAttribute('role', 'status');
    el.innerHTML = `<span class="txt">${esc(text)}</span>${action ? `<button data-a="snack">${action}</button>` : ''}`;
    el.style.setProperty('--snack-b', S.scr === 'overview' ? '76px' : '16px');
    el._fn = fn;
    appEl.appendChild(el);
    later(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 200);
    }, 5200);
  }

  function machinesSheet() {
    const onLock = S.scr === 'lock';
    const rows = Object.values(M)
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
      .map((m) => {
        const ok = m.conn === 'connected';
        const parts = [];
        if (ok) {
          // Namen und Status der Tabs schickt ein Rechner auch gesperrt; darum stehen die Zahlen immer da.
          if (count(m, 'waiting')) parts.push(`${count(m, 'waiting')} ${count(m, 'waiting') === 1 ? 'wartet' : 'warten'}`);
          if (count(m, 'error')) parts.push(`${count(m, 'error')} API-Fehler`);
          if (count(m, 'finished')) parts.push(`${count(m, 'finished')} fertig`);
          if (m.control === 'phone') parts.unshift('du steuerst');
        }
        const cur = m.id === S.machine;
        const end = cur ? icon('check', 'tick') : ok && m.locked ? icon('lock', 'lk') : '';
        return `<button class="opt" data-a="machine-pick" data-id="${m.id}" role="radio" aria-checked="${cur}"${ok || cur ? '' : ' aria-disabled="true"'} aria-label="${esc(m.name)}, ${[CONN_TEXT[m.conn], ...parts, ...(ok && m.locked && !cur ? ['gesperrt'] : [])].join(', ')}">
          ${icon('monitor')}<span class="txt"><span class="t">${esc(m.name)}</span>${connLine(m, parts.join(' · '), 'd conn')}</span>
          ${end}</button>`;
      })
      .join('');
    sheet(`<div class="sheet-head"><h2>Rechner</h2></div><div class="sheet-body" role="radiogroup">${rows}
      ${onLock ? '' : `<button class="opt" data-a="pair-start">${icon('plus')}<span class="txt"><span class="t">Rechner koppeln</span></span></button>`}</div><div class="sheet-foot" style="padding-top:0"></div>`);
  }
  /** Liste der Tabs, vom Namen im Kopf eines Tabs aus: antippen wechselt, ohne über die Übersicht zu gehen. */
  function tabListSheet() {
    const m = machine();
    const row = (t, child) => `<button class="opt${child ? ' child' : ''}" data-a="open" data-id="${t.id}" role="radio" aria-checked="${t.id === S.tabId}" aria-label="${esc(t.name)}, ${STATUS_TEXT[t.status]}">
      ${statusIcon(t.status, t.kind)}<span class="txt"><span class="t">${esc(t.name)}</span></span>${STATUS_SHORT[t.status] ? `<span class="stt">${STATUS_SHORT[t.status]}</span>` : ''}${t.id === S.tabId ? icon('check', 'tick') : ''}</button>`;
    const rows = m.order.map((e) => (e.tabs ? `<div class="sheet-label">${esc(e.name)}</div>${e.tabs.map((t) => row(t, true)).join('')}` : row(e, false))).join('');
    sheet(`<div class="sheet-head"><h2>Tabs auf ${esc(m.name)}</h2></div><div class="sheet-body" role="radiogroup" aria-label="Tabs">${rows}</div><div class="sheet-foot" style="padding-top:0"></div>`);
    const cur = $('[aria-checked="true"]', layer);
    if (cur) $('.sheet-body', layer).scrollTop = cur.offsetTop - $('.sheet-body', layer).clientHeight / 2;
  }
  const NT = { shell: 0, folder: 0 };
  function newTabSheet() {
    const m = machine();
    const closed = S.closed.slice(0, 3);
    sheet(`<div class="sheet-head"><h2>Neuer Tab auf ${esc(m.name)}</h2></div>
      <div class="sheet-body">
        <div class="sheet-label">Shell</div>
        <div class="chips" role="radiogroup" aria-label="Shell">${SHELLS.map((s, i) => `<button class="chip" role="radio" aria-checked="${i === NT.shell}" data-a="shell-pick" data-i="${i}">${s}</button>`).join('')}</div>
        <div class="sheet-label">Ordner, zuletzt benutzt</div>
        <div role="radiogroup" aria-label="Ordner">${RECENT_FOLDERS.map((f, i) => `<button class="opt" role="radio" aria-checked="${i === NT.folder}" data-a="folder-pick" data-i="${i}">${icon('folder')}<span class="txt"><span class="t mono">${esc(f)}</span></span>${i === NT.folder ? icon('check', 'tick') : ''}</button>`).join('')}</div>
        ${closed.length ? `<div class="sheet-label">Zuletzt geschlossen</div>${closed.map((c, i) => `<button class="opt" data-a="reopen" data-i="${i}">${icon('history')}<span class="txt"><span class="t">${esc(c.tab.name)}</span><span class="d">${c.tab.kind === 'claude' ? 'Claude setzt die Session fort' : esc(c.tab.cwd)}</span></span></button>`).join('')}` : ''}
      </div>
      <div class="sheet-foot">
        ${S.control === 'phone' ? '' : `<p class="sheet-hint">Damit übernimmst du die Steuerung von ${esc(m.name)}.</p>`}
        <button class="btn primary block" data-a="newtab-open">Öffnen</button>
      </div>`);
  }
  function usageSheet() {
    const u = machine().usage;
    sheet(`<div class="sheet-head"><h2>Verbrauch</h2><p>Konto ${u.account} auf ${esc(machine().name)}. Die Limits gelten für das ganze Konto.</p></div>
      <div class="sheet-body" style="padding:0 calc(var(--g) + 4px) 4px">
        <div class="urow"${warn(u.session)}><span>Session</span>${mini(u.session)}<b>${u.session} %</b><span class="reset">bis ${u.sessionReset}</span></div>
        <div class="urow"${warn(u.week)}><span>Woche</span>${mini(u.week)}<b>${u.week} %</b><span class="reset">bis ${u.weekReset}</span></div>
        <div class="unote">Stand ${u.stand} aus Tab „${u.standTab}“.</div>
      </div><div class="sheet-foot"><button class="btn block" data-a="sheet-close">Schliessen</button></div>`);
  }
  function tabMenuSheet() {
    const t = curTab();
    const steering = S.control === 'phone';
    sheet(`<div class="sheet-head"><h2>${esc(t.name)}</h2><p class="mono">${esc(t.cwd)}</p></div>
      <div class="sheet-body">
        <div class="sheet-label">Breite des Terminals beim Steuern</div>
        <div class="seg" role="radiogroup" aria-label="Breite des Terminals">
          <button role="radio" aria-checked="${S.widthMode === 'phone'}" data-a="width-pick" data-v="phone">Breite des Handys</button>
          <button role="radio" aria-checked="${S.widthMode === 'host'}" data-a="width-pick" data-v="host">Breite des Rechners</button>
        </div>
        <p class="sheet-hint" style="padding:10px calc(var(--g) + 4px) 6px">${S.widthMode === 'phone' ? 'Das Terminal bricht auf die Breite des Handys um. Am Rechner ist es so lange schmal.' : 'Das Terminal bleibt so breit wie am Rechner. Mit einem Finger verschiebst du den Ausschnitt.'}</p>
        <button class="opt danger" data-a="close-tab"${steering ? '' : ' aria-disabled="true"'}>${icon('x')}<span class="txt"><span class="t">Tab schliessen</span>${steering ? '' : '<span class="d">Geht, sobald du steuerst.</span>'}</span></button>
      </div><div class="sheet-foot" style="padding-top:0"></div>`);
  }
  function closeAskSheet(t) {
    const why = t.status === 'waiting' ? 'Claude wartet hier auf dich.' : t.status === 'working' ? 'Claude arbeitet hier noch.' : 'Im Terminal laufen noch Prozesse.';
    sheet(`<div class="sheet-head"><h2>„${esc(t.name)}“ schliessen?</h2><p>${why} Mit dem Tab endet alles, was darin läuft${t.kind === 'claude' ? '; die Claude-Session lässt sich danach wieder öffnen' : ''}.</p></div>
      <div class="sheet-foot"><button class="btn danger block" data-a="close-confirm">Schliessen</button><button class="btn quiet block" data-a="sheet-close">Abbrechen</button></div>`);
  }
  function removeSheet(m) {
    sheet(`<div class="sheet-head"><h2>${esc(m.name)} entfernen?</h2><p>Das Handy vergisst ${esc(m.name)} und kann ihn nicht mehr steuern. Willst du ihn später wieder steuern, koppelst du neu.</p></div>
      <div class="sheet-foot"><button class="btn danger block" data-a="remove-confirm" data-id="${m.id}">Entfernen</button><button class="btn quiet block" data-a="sheet-close">Abbrechen</button></div>`);
  }
  function renameSheet() {
    sheet(`<div class="sheet-head"><h2>Name dieses Handys</h2></div>
      <div class="sheet-body" style="padding:0 calc(var(--g) + 4px) 8px"><label class="fld" style="margin-top:6px"><input id="rename" maxlength="40" autocomplete="off" value="${esc(S.settings.phoneName)}" aria-label="Name dieses Handys"><small>Höchstens 40 Zeichen. Verbundene Rechner sehen ihn sofort.</small></label></div>
      <div class="sheet-foot"><button class="btn primary block" data-a="rename-save">Speichern</button></div>`);
  }
  function bgSheet() {
    sheet(`<div class="sheet-head"><h2>Im Hintergrund verbunden bleiben</h2><p>Damit sich das Handy auch bei ausgeschaltetem Bildschirm meldet, hält THub die Verbindung zu deinen Rechnern. Android fragt dich dafür gleich zweimal:</p></div>
      <div class="sheet-body">
        <div class="opt" aria-disabled="true">${icon('bell')}<span class="txt"><span class="t" style="color:var(--text);font-weight:500">Benachrichtigungen</span><span class="d">Ohne sie kommt kein Hinweis an.</span></span></div>
        <div class="opt" aria-disabled="true">${icon('refresh')}<span class="txt"><span class="t" style="color:var(--text);font-weight:500">Ausnahme von der Akku-Optimierung</span><span class="d">Ohne sie trennt Android die Verbindung, sobald das Handy ruht.</span></span></div>
      </div>
      <div class="sheet-foot"><button class="btn primary block" data-a="bg-continue">Weiter</button><button class="btn quiet block" data-a="sheet-close">Nicht jetzt</button></div>`);
  }
  function linkSheet(url) {
    const local = /^https?:\/\/(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(url);
    const m = machine();
    sheet(local
      ? `<div class="sheet-head"><h2>Diese Seite läuft auf ${esc(m.name)}</h2><p>Sie ist von hier aus nicht erreichbar.</p><p class="mono">${esc(url)}</p></div>
         <div class="sheet-foot"><button class="btn block" data-a="link-copy" data-url="${esc(url)}">${icon('copy')}Adresse kopieren</button><button class="btn quiet block" data-a="sheet-close">Schliessen</button></div>`
      : `<div class="sheet-head"><h2>Link im Browser öffnen?</h2><p class="mono">${esc(url)}</p></div>
         <div class="sheet-foot"><button class="btn primary block" data-a="link-open">${icon('link')}Öffnen</button><button class="btn quiet block" data-a="sheet-close">Abbrechen</button></div>`);
  }

  // ---------- Verhalten der nachgemachten Programme ----------
  function setStatus(t, s) {
    t.status = s;
  }
  function claudeReply(t, sm, label, text, ms = 3200) {
    sm.busy = true;
    sm.busyLabel = label;
    sm.busySecs = 3;
    setStatus(t, 'working');
    sm.job = later(() => {
      sm.busy = false;
      sm.job = null;
      if (text) sm.log.push({ t: 'say', text });
      // Fertig, während ich den Tab steuere und sehe: gilt als angeschaut. Sonst bleibt „fertig“ stehen.
      setStatus(t, S.scr === 'tab' && S.tabId === t.id && S.control === 'phone' ? 'idle' : 'finished');
      refresh();
    }, ms);
  }
  function claudeKey(t, sm, k) {
    if (sm.phase === 'ask') {
      if (k === 'up') sm.sel = (sm.sel + 2) % 3;
      else if (k === 'down') sm.sel = (sm.sel + 1) % 3;
      else if (k === 'enter' || k === 'esc' || k === 'cc') {
        const no = k !== 'enter' || sm.sel === 2;
        if (no) {
          sm.phase = 'cancelled';
          setStatus(t, 'idle');
        } else {
          sm.phase = 'working';
          claudeReply(t, sm, 'Prüfe die Legende', '', 3400);
          const job = sm.job;
          later(() => { if (sm.job === job || sm.phase === 'working') sm.phase = 'done'; }, 3390);
        }
      }
      return;
    }
    if (sm.busy) {
      if (k === 'esc' || k === 'cc') {
        clearTimeout(sm.job);
        sm.busy = false;
        if (sm.phase === 'working') sm.phase = 'cancelled';
        else sm.log.push({ t: 'note', text: 'Interrupted · What should Claude do instead?' });
        setStatus(t, 'idle');
      }
      return;
    }
    if (k === 'enter') {
      if (!sm.pending.trim()) return;
      sm.log.push({ t: 'user', text: sm.pending });
      sm.last = sm.pending;
      sm.pending = '';
      claudeReply(t, sm, 'Überlege', 'Ich schaue es mir an und melde mich, sobald ich etwas gefunden habe. (Im Prototyp antwortet Claude nicht wirklich.)');
    } else if (k === 'esc' || k === 'cc' || k === 'ctrl-c') sm.pending = '';
    else if (k === 'stab') sm.mode = ((sm.mode || 0) + 1) % 3;
    else if (k === 'up') sm.pending = sm.last || sm.pending;
    else if (k === 'ctrl-l') sm.log = sm.log.slice(-2);
  }
  function shellKey(t, sm, k) {
    const ln = Term.ln, s = Term.s;
    if (sm.running) {
      if (k === 'cc' || k === 'ctrl-c') {
        sm.running = false;
        sm.log.push({ lines: () => [ln(s('fg', '^C'))] });
        setStatus(t, 'idle');
      } else if (k === 'enter') sm.log.push({ lines: () => [ln('')] });
      return;
    }
    if (k === 'enter') {
      const cmd = sm.pending;
      sm.pending = '';
      if (cmd.trim()) sm.last = cmd;
      const r = Term.shellRun(cmd, t);
      if (r.clear) {
        sm.cleared = true;
        sm.log = [];
        return;
      }
      sm.log.push({ lines: r.lines });
      if (r.claude) {
        t.kind = 'claude';
        t.content = 'claudeNew';
        const fresh = Term.newSim(t);
        fresh.cwd = t.cwd;
        sims.set(t.id, fresh);
      } else if (r.dev) {
        sm.running = true;
        setStatus(t, 'processes');
      }
    } else if (k === 'esc') sm.pending = '';
    else if (k === 'cc' || k === 'ctrl-c') {
      const cut = sm.pending;
      sm.pending = '';
      sm.log.push({ lines: (cols) => [ln(s('fg', `PS ${t.cwd}> ${cut}`.slice(0, cols - 2)) + s('red', '^C'))] });
    } else if (k === 'up') sm.pending = sm.last || sm.pending;
    else if (k === 'ctrl-l') {
      sm.cleared = true;
      sm.log = [];
    }
  }
  /** Kurze Rückmeldung über der Eingabezeile, dass eine Tastenfolge abgegangen ist, die man im Terminal nicht sieht. */
  function flashKey(text) {
    S.keyNote = text;
    clearTimeout(flashKey.t);
    flashKey.t = later(() => {
      S.keyNote = null;
      if (S.scr === 'tab') syncTab();
    }, 1800);
  }
  function pressKey(k) {
    const t = curTab();
    if (!t || S.control !== 'phone' || machine().conn !== 'connected' || t.status === 'paused') return;
    if (k === 'ctrl' || k === 'ctrl-cancel') {
      S.ctrl = k === 'ctrl' && !S.ctrl;
      return syncTab();
    }
    if (S.ctrl) S.ctrl = false;
    if (k.startsWith('ctrl-')) flashKey(`Ctrl+${k.slice(5).toUpperCase()} gesendet`);
    const sm = sim(t);
    if (isClaude(t)) claudeKey(t, sm, k);
    else shellKey(t, sm, k);
    syncTab('end');
  }
  /**
   * Schickt den Text der Eingabezeile ab. Er verlässt das Feld erst, wenn der Rechner ihn bestätigt hat: Im WLAN merkt
   * man davon nichts, im Mobilfunk steht er so lange da, mit „Unterwegs zum Rechner“.
   */
  function sendText(enter) {
    const ta = $('#ta', vis);
    const t = curTab();
    if (!ta || !t || S.sending) return;
    if (machine().conn !== 'connected') {
      // Während eines Unterbruchs geht nichts ab. Der Text bleibt in der Zeile.
      S.notSent = true;
      return syncTab();
    }
    const job = { tab: t.id, machine: S.machine, text: ta.value, enter };
    if (!S.lag) return deliver(job);
    S.sending = job;
    syncTab();
    later(() => {
      if (S.sending !== job) return;
      S.sending = null;
      if (M[job.machine] && M[job.machine].conn !== 'connected') {
        S.notSent = true;
        return S.scr === 'tab' && syncTab();
      }
      deliver(job);
    }, S.lag);
  }
  function deliver({ tab: id, machine: mid, text, enter }) {
    const t = M[mid] && findTab(id, M[mid]);
    if (!t) return;
    const here = S.scr === 'tab' && S.tabId === id && S.machine === mid;
    const sm = sim(t);
    if (text) {
      if (isClaude(t) && sm.phase === 'ask') {
        if (/^[123]$/.test(text.trim())) {
          sm.sel = +text.trim() - 1;
          claudeKey(t, sm, 'enter');
          enter = false;
        } else {
          sm.phase = 'cancelled';
          sm.pending = text;
        }
      } else if (!sm.running && !sm.busy) sm.pending = (sm.pending || '') + text.replace(/\n/g, ' ');
      else if (sm.busy) sm.pending = text.replace(/\n/g, ' ');
    }
    delete S.drafts[id];
    if (here) {
      $('#ta', vis).value = '';
      updateSend();
    }
    if (enter) {
      if (isClaude(t)) {
        if (sm.busy && sm.pending) {
          // Claude arbeitet noch: Der Auftrag steht in der Schlange.
          sm.log.push({ t: 'user', text: sm.pending });
          sm.pending = '';
        } else claudeKey(t, sm, 'enter');
      } else shellKey(t, sm, 'enter');
    }
    if (here) syncTab('end');
  }

  // ---------- Abläufe ----------
  function unlock() {
    if (S.keyInvalid || S.scr !== 'lock') return;
    const m = machine();
    Sys.bio({
      machine: m.name,
      onOk: () => {
        m.locked = false;
        S.prevMachine = null;
        nav = [];
        const target = S.pendingTab;
        S.pendingTab = null;
        if (target && findTab(target)) {
          S.tabId = target;
          nav = ['overview'];
          show('tab', 'fade');
        } else show('overview', 'fade');
      },
    });
  }
  /** Zeigt den gewählten Rechner: gesperrt mit seiner Sperre, und der Dialog von Android kommt von selbst. */
  function enterMachine() {
    nav = [];
    S.closed = [];
    S.tabId = null;
    const m = machine();
    if (m.locked && m.conn === 'connected') {
      show('lock', 'fade');
      later(unlock, 460);
    } else show('overview', 'fade');
  }
  /** „Jetzt sperren“ und die Sperre nach fünf Minuten sperren alle Rechner. Der Inhalt ist sofort weg, ohne Ausblenden. */
  function lockNow() {
    S.sheet = false;
    layer.classList.remove('open');
    layer.innerHTML = '';
    $$('.snack', appEl).forEach((n) => n.remove());
    // Mit dem Sperren geht die Steuerung an die Rechner zurück; Bild, Verlauf und angefangener Text sind weg.
    Object.values(M).forEach((m) => {
      m.locked = true;
      m.control = 'host';
    });
    S.drafts = {};
    S.size = null;
    S.sending = null;
    S.prevMachine = null;
    nav = [];
    show('lock', 'cut');
  }
  function openTab(id) {
    const t = findTab(id);
    if (!t) return;
    closeSheet();
    S.tabId = id;
    S.usageOpen = false;
    S.ctrl = false;
    S.notSent = false;
    S.note = null;
    S.mask = false;
    viewed(t);
    if (S.scr === 'tab') {
      clearSelection();
      lastDraw = '';
      $('#ta', vis).value = S.drafts[id] || '';
      syncTab('end');
    } else go('tab');
  }
  /** Ein Tab gilt als angeschaut, wenn das Handy steuert und ihn zeigt: „fertig“ und „API-Fehler“ verschwinden. */
  function viewed(t) {
    if (S.control === 'phone' && (t.status === 'finished' || t.status === 'error')) setStatus(t, 'idle');
  }
  /** Übernimmt die Steuerung. Ein pausierter Tab bleibt dabei pausiert: Fortsetzen ist ein eigener Schritt. */
  function steer() {
    const t = curTab();
    if (machine().conn !== 'connected') return;
    S.control = 'phone';
    S.note = null;
    if (t) viewed(t);
    refresh();
    if (S.scr === 'tab') syncTab('end');
  }
  /** „Fortsetzen“ an einem pausierten Tab: übernimmt bei Bedarf die Steuerung und lässt Claude die Session fortsetzen. */
  function resume() {
    const t = curTab();
    if (!t || t.status !== 'paused' || machine().conn !== 'connected') return;
    S.control = 'phone';
    S.note = null;
    t.content = 'claudeDone';
    setStatus(t, 'idle');
    sims.delete(t.id);
    lastDraw = '';
    syncTab('end');
  }
  /** Gibt die Steuerung ab. Die Rückmeldung ist der Balken „… steuert“ selbst; eine Kurzmeldung würde „Steuern“ verdecken. */
  function release(id) {
    const m = (id && M[id]) || machine();
    m.control = 'host';
    if (m === machine()) {
      S.ctrl = false;
      S.size = null;
      Sys.keyboard(false, true);
    }
    refresh();
    if (S.scr === 'tab') syncTab('end');
  }
  /**
   * Die App war länger als eine Minute nicht zu sehen: Die Steuerung ist von selbst an die Rechner zurückgegangen.
   * Angefangener Text bleibt stehen (er geht erst mit der Sperre nach fünf Minuten verloren).
   */
  function awayReturn() {
    const had = Object.values(M).filter((m) => m.control === 'phone');
    if (!had.length || machine().locked) return;
    had.forEach((m) => (m.control = 'host'));
    S.ctrl = false;
    S.size = null;
    S.sending = null;
    Sys.keyboard(false, true);
    const names = had.map((m) => m.name).join(' und ');
    const text = `Du warst über eine Minute weg: ${names} ${had.length > 1 ? 'steuern' : 'steuert'} wieder selbst.`;
    if (S.scr === 'tab') {
      S.note = text;
      syncTab('end');
      later(() => {
        S.note = null;
        if (S.scr === 'tab') syncTab();
      }, 5200);
    } else {
      refresh();
      snack(text);
    }
  }
  function closeTab(t) {
    const m = machine();
    const list = flat(m);
    const g = groupOf(t.id, m);
    const holder = g ? g.tabs : m.order;
    const index = holder.indexOf(t);
    holder.splice(index, 1);
    if (g && !g.tabs.length) m.order.splice(m.order.indexOf(g), 1);
    S.closed.unshift({ tab: t, group: g ? g.id : null, index });
    S.closed = S.closed.slice(0, 10);
    closeSheet();
    void list;
    if (S.scr === 'tab') {
      nav.pop();
      show('overview', 'back');
    } else refresh();
    snack(`„${t.name}“ geschlossen`, 'Wieder öffnen', () => reopen(0));
  }
  function reopen(i) {
    const c = S.closed.splice(i, 1)[0];
    if (!c) return;
    const m = machine();
    const g = c.group && m.order.find((e) => e.id === c.group);
    const holder = g ? g.tabs : m.order;
    holder.splice(Math.min(c.index, holder.length), 0, c.tab);
    if (c.tab.kind === 'claude' && c.tab.status === 'paused') c.tab.content = 'claudeDone';
    if (c.tab.status !== 'processes' && c.tab.status !== 'working') setStatus(c.tab, 'idle');
    S.control = 'phone';
    closeSheet();
    if (S.scr !== 'overview') show('overview', 'fade');
    else refresh();
    later(() => openTab(c.tab.id), 60);
  }
  function addTab() {
    const m = machine();
    const cwd = RECENT_FOLDERS[NT.folder];
    const name = cwd.split('\\').pop();
    const id = 'n' + Date.now().toString(36);
    const t = tab(id, name === 'mara' ? 'Benutzerordner' : name, 'terminal', 'idle', name === 'mara' ? 0 : ((NT.folder + 6) % 8) + 1, { content: 'psHome', cwd, shell: SHELLS[NT.shell] });
    const known = flat(m).find((x) => x.cwd === cwd || x.cwd.startsWith(cwd + '\\'));
    if (known) t.project = known.project;
    m.order.push(t);
    S.control = 'phone';
    closeSheet();
    if (S.scr === 'overview') refresh();
    later(() => openTab(id), 60);
  }
  function pairSubmit() {
    const p = S.pair;
    p.addr = ($('#pair-addr') || {}).value || '';
    p.code = (($('#pair-code') || {}).value || '').toUpperCase();
    p.name = ($('#pair-name') || {}).value || p.name;
    const addr = p.addr.trim().replace(/^https?:\/\//, '');
    const code = p.code.replace(/[^A-Z0-9]/gi, '');
    p.err = !addr ? 'addrMissing' : !/\S+\.\S+/.test(addr) ? 'addrBad' : !code ? 'codeMissing' : code.length !== 8 ? 'codeWrong' : null;
    if (p.err) return refresh();
    p.busy = true;
    Sys.keyboard(false, true);
    refresh();
    later(() => {
      p.busy = false;
      if (p.next) {
        p.err = p.next;
        p.next = null;
        return refresh();
      }
      S.verify = 'compare';
      go('verify');
    }, 1100);
  }

  // ---------- Klicks ----------
  const A = {
    back: () => back(),
    'pair-start': () => {
      closeSheet();
      // Ab dem zweiten Rechner ist die Adresse des Vermittlers vorbelegt: Es ist fast immer dieselbe.
      const more = S.paired && Object.keys(M).length > 0 && !S.keyInvalid;
      if (!more) M = { zuhause: makeMachines().zuhause };
      S.pair = { addr: more ? RELAY : '', prefilled: more, code: '', name: S.settings.phoneName, err: null, busy: false };
      S.pairing = more ? 'werkstatt' : 'zuhause';
      if (!more) {
        // Erstes Koppeln: Hinweise sind aus, bis man sie einschaltet.
        S.firstPair = true;
        S.settings.bg = false;
        S.settings.hintDismissed = false;
      }
      S.keyInvalid = false;
      go('pair');
    },
    /** „Einfügen“ im Feld. Der Prototyp liest die Zwischenablage nicht aus (das verlangte eine Erlaubnis) und setzt ein Beispiel ein. */
    paste: (b) => {
      const key = b.dataset.f;
      const input = $('#pair-' + key, vis);
      input.value = key === 'addr' ? RELAY : 'K7PM-4XWD';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      Sys.toast('Aus der Zwischenablage eingefügt');
    },
    'pair-submit': pairSubmit,
    'verify-ok': () => {
      S.verify = 'waiting';
      refresh();
      later(() => {
        S.verify = 'done';
        S.paired = true;
        S.settings.phoneName = S.pair.name || S.settings.phoneName;
        if (S.pairing === 'werkstatt') M.werkstatt = makeWorkshop();
        show('verify', 'fade');
      }, 1600);
    },
    'verify-cancel': () => back(),
    'paired-continue': () => {
      if (S.firstPair && !S.settings.bg) {
        S.firstPair = false;
        S.verify = 'hints';
        nav = [];
        return show('verify', 'fwd');
      }
      afterPairing();
    },
    'hints-yes': () => {
      Sys.permission({
        onAllow: () => {
          S.settings.bg = true;
          S.settings.notifDenied = false;
          afterPairing();
        },
        onDeny: () => {
          S.settings.notifDenied = true;
          afterPairing();
        },
      });
    },
    'hints-later': () => afterPairing(),
    'hints-on': () => bgSheet(),
    'hints-dismiss': () => {
      S.settings.hintDismissed = true;
      refresh();
    },
    'android-lock': () => Sys.toast('Öffnet die Einstellungen von Android'),
    'android-notif': () => {
      S.settings.notifDenied = false;
      Sys.toast('Öffnet die Einstellungen von Android');
      refresh();
    },
    unlock,
    lock: lockNow,
    machines: machinesSheet,
    'machine-pick': (b) => {
      closeSheet();
      if (b.dataset.id === S.machine) return;
      // Wechseln gibt nichts ab: Was du auf dem bisherigen Rechner steuerst, steuerst du weiter.
      S.prevMachine = S.scr === 'lock' ? S.prevMachine : S.machine;
      S.machine = b.dataset.id;
      enterMachine();
    },
    settings: () => go('settings'),
    open: (b) => openTab(b.dataset.id),
    group: (b) => {
      const g = machine().order.find((e) => e.id === b.dataset.id);
      g.collapsed = !g.collapsed;
      refresh();
    },
    newtab: newTabSheet,
    'shell-pick': (b) => {
      NT.shell = +b.dataset.i;
      $$('[data-a="shell-pick"]', layer).forEach((x) => x.setAttribute('aria-checked', x === b));
    },
    'folder-pick': (b) => {
      NT.folder = +b.dataset.i;
      const y = $('.sheet-body', layer).scrollTop;
      newTabSheet();
      $('.sheet-body', layer).scrollTop = y;
    },
    'newtab-open': addTab,
    reopen: (b) => reopen(+b.dataset.i),
    'usage-sheet': usageSheet,
    'usage-toggle': () => {
      S.usageOpen = !S.usageOpen;
      syncTab();
    },
    tablist: tabListSheet,
    'watch-view': (b) => {
      S.watchView = b.dataset.v;
      typeof Proto !== 'undefined' && Proto.sync();
      lastDraw = '';
      syncTab('end');
    },
    resume,
    'sel-clear': () => clearSelection(),
    tabmenu: tabMenuSheet,
    'width-pick': (b) => {
      S.widthMode = b.dataset.v;
      typeof Proto !== 'undefined' && Proto.sync();
      tabMenuSheet();
      lastDraw = '';
      drawTerm('end');
    },
    'close-tab': () => {
      const t = curTab();
      if (running(t)) closeAskSheet(t);
      else closeTab(t);
    },
    'close-confirm': () => closeTab(curTab()),
    steer,
    release: (b) => release(b.dataset.id),
    jump: () => {
      const sc = $('#tscroll', vis);
      stick = true;
      sc.scrollTo({ top: sc.scrollHeight, behavior: screenEl.dataset.motion === 'reduce' ? 'auto' : 'smooth' });
    },
    key: (b) => {
      if (['left', 'right', 'up', 'down'].includes(b.dataset.k)) return; // schon beim Drücken ausgelöst
      pressKey(b.dataset.k);
    },
    mask: () => {
      S.mask = !S.mask;
      syncTab();
    },
    insert: () => sendText(false),
    send: () => sendText(true),
    link: (b) => linkSheet(b.dataset.url),
    'link-open': () => {
      closeSheet();
      Sys.toast('Öffnet den Browser des Handys');
    },
    'link-copy': (b) => {
      closeSheet();
      copy(b.dataset.url);
    },
    'copy-sel': () => {
      const text = selection ? selection.text : '';
      clearSelection();
      copy(text);
    },
    'sheet-close': closeSheet,
    snack: (b) => {
      const el = b.closest('.snack');
      const fn = el._fn;
      el.remove();
      fn && fn();
    },
    toggle: (b) => {
      const k = b.dataset.k;
      if (k === 'bg' && !S.settings.bg) return bgSheet();
      S.settings[k] = !S.settings[k];
      // Wer die Hinweise bewusst ausschaltet, braucht die Zeile in der Übersicht nicht.
      if (k === 'bg') S.settings.hintDismissed = true;
      refresh();
    },
    'bg-continue': () => {
      closeSheet();
      Sys.permission({
        onAllow: () => {
          S.settings.bg = true;
          S.settings.notifDenied = false;
          refresh();
        },
        onDeny: () => {
          S.settings.bg = false;
          S.settings.notifDenied = true;
          refresh();
        },
      });
    },
    rename: renameSheet,
    'rename-save': () => {
      const v = $('#rename', layer).value.trim();
      if (v) S.settings.phoneName = v;
      closeSheet();
      refresh();
    },
    remove: (b) => removeSheet(M[b.dataset.id]),
    'remove-confirm': (b) => {
      const id = b.dataset.id;
      const name = M[id].name;
      delete M[id];
      closeSheet();
      const left = Object.keys(M);
      if (!left.length) {
        S.paired = false;
        nav = [];
        show('welcome', 'fade');
        return;
      }
      if (S.machine === id) {
        S.machine = left.find((k) => !M[k].locked) || left[0];
        enterMachine();
      } else refresh();
      if (S.scr !== 'lock') snack(`${name} entfernt`);
    },
    retry: () => {
      const m = machine();
      const was = m.conn;
      m.conn = 'connecting';
      refresh();
      later(() => {
        m.conn = was;
        refresh();
      }, 1400);
    },
  };
  function copy(text) {
    try {
      navigator.clipboard && navigator.clipboard.writeText(text).catch(() => {});
    } catch (e) { /* ohne Zwischenablage zeigt der Prototyp nur die Meldung */ }
    Sys.toast('Kopiert');
  }

  /** Zurück-Geste und Zurück-Knopf: schliesst, was zuoberst liegt, sonst einen Screen zurück. */
  function back() {
    if (Sys.back()) return true;
    if (clearSelection()) return true;
    if (S.sheet) return closeSheet(), true;
    if (S.scr === 'tab' && S.usageOpen) {
      S.usageOpen = false;
      return syncTab(), true;
    }
    if (S.scr === 'tab' && S.ctrl) {
      S.ctrl = false;
      return syncTab(), true;
    }
    if (nav.length) {
      const prev = nav.pop();
      if (S.scr === 'pair') S.pair.err = null;
      show(prev, 'back');
      return true;
    }
    // Vor der Sperre eines anderen Rechners: zurück zu dem, der schon offen ist.
    if (S.scr === 'lock' && S.prevMachine && M[S.prevMachine] && !M[S.prevMachine].locked) {
      S.machine = S.prevMachine;
      S.prevMachine = null;
      show('overview', 'back');
      return true;
    }
    return false;
  }
  /** Nach dem Koppeln: Der neue Rechner ist gesperrt wie jeder andere und verlangt seine Freischaltung. */
  function afterPairing() {
    S.firstPair = false;
    S.prevMachine = S.pairing === 'werkstatt' ? S.machine : null;
    S.machine = S.pairing;
    machine().locked = true;
    enterMachine();
  }

  // ---------- Zustände für die Steuerleiste des Prototyps ----------
  function toTab(id, control) {
    S.control = control || 'host';
    S.tabId = id;
    nav = ['overview'];
    show('tab', 'fade');
  }
  /** Vor dem ersten Koppeln: kein Rechner, Hinweise aus. */
  function fresh() {
    S.paired = false;
    S.firstPair = true;
    S.settings.bg = false;
    M = { zuhause: makeMachines().zuhause };
  }
  const SCN = {
    start: () => { fresh(); show('welcome', 'fade'); },
    'start-nolock': () => { fresh(); S.noLock = true; show('welcome', 'fade'); },
    pair: () => { fresh(); nav = ['welcome']; show('pair', 'fade'); },
    'pair-filled': () => { fresh(); nav = ['welcome']; S.pair.addr = RELAY; S.pair.code = 'K7PM-4XWD'; show('pair', 'fade'); },
    'pair-error': () => { fresh(); nav = ['welcome']; S.pair.addr = RELAY; S.pair.code = 'K7PM-4XWO'; S.pair.err = 'codeWrong'; show('pair', 'fade'); },
    'pair-old': () => { fresh(); nav = ['welcome']; S.pair.addr = RELAY; S.pair.code = 'K7PM-4XWD'; S.pair.err = 'relayOld'; show('pair', 'fade'); },
    'pair-second': () => { nav = ['overview', 'settings']; S.scr = 'settings'; A['pair-start'](); nav = ['overview', 'settings']; },
    verify: () => { fresh(); nav = ['welcome', 'pair']; show('verify', 'fade'); },
    'verify-wait': () => { fresh(); nav = ['welcome', 'pair']; S.verify = 'waiting'; show('verify', 'fade'); },
    paired: () => { fresh(); S.verify = 'done'; show('verify', 'fade'); },
    'hints-ask': () => { fresh(); S.firstPair = false; S.verify = 'hints'; show('verify', 'fade'); },
    lock: () => { lockAll(); show('lock', 'fade'); },
    'lock-bio': () => { lockAll(); show('lock', 'fade'); later(unlock, 300); },
    'lock-key': () => { lockAll(); S.keyInvalid = true; show('lock', 'fade'); },
    'lock-machine': () => { S.prevMachine = 'zuhause'; S.machine = 'buero'; show('lock', 'fade'); },
    'lock-switch': () => { S.prevMachine = 'zuhause'; S.machine = 'buero'; enterMachine(); },
    ov: () => show('overview', 'fade'),
    'ov-hint': () => { S.settings.bg = false; show('overview', 'fade'); },
    'ov-steer-other': () => { M.zuhause.control = 'phone'; M.buero.locked = false; S.machine = 'buero'; show('overview', 'fade'); },
    'conn-offline': () => { Object.values(M).forEach((m) => { if (m.conn === 'connected') m.conn = 'offline'; }); show('overview', 'fade'); },
    'ov-calm': () => {
      flat(machine()).forEach((t) => { if (t.status === 'waiting') t.status = 'working'; if (t.status === 'error') t.status = 'idle'; });
      sims.clear();
      show('overview', 'fade');
    },
    'ov-quiet': () => {
      flat(machine()).forEach((t) => { if (t.status !== 'processes') t.status = 'idle'; });
      show('overview', 'fade');
    },
    'ov-empty': () => { machine().order = []; show('overview', 'fade'); },
    'ov-long': () => { machine().order = longNameTabs(); show('overview', 'fade'); },
    'ov-many': () => { machine().order = manyTabs(); show('overview', 'fade'); },
    'ov-steer': () => { S.control = 'phone'; show('overview', 'fade'); },
    'ov-usage': () => { machine().usage.session = 94; show('overview', 'fade'); },
    machines: () => { M.buero.order[0].status = 'waiting'; show('overview', 'fade'); later(machinesSheet, 250); },
    'machine-2': () => { M.buero.locked = false; S.machine = 'buero'; show('overview', 'fade'); },
    'conn-connecting': () => { machine().conn = 'connecting'; show('overview', 'fade'); },
    'conn-interrupted': () => { machine().conn = 'interrupted'; show('overview', 'fade'); },
    'conn-unreachable': () => { machine().conn = 'unreachable'; show('overview', 'fade'); },
    'conn-notShared': () => { machine().conn = 'notShared'; show('overview', 'fade'); },
    'conn-notPaired': () => { machine().conn = 'notPaired'; show('overview', 'fade'); },
    'conn-update': () => { machine().conn = 'updateRequired'; show('overview', 'fade'); },
    'conn-limit': () => { machine().conn = 'dailyLimit'; show('overview', 'fade'); },
    'tab-watch': () => toTab('wetter'),
    'tab-ask': () => toTab('wetter', 'phone'),
    'tab-ps': () => toTab('db', 'phone'),
    'tab-dev': () => toTab('web'),
    'tab-work': () => toTab('api'),
    'tab-kb': () => {
      toTab('notizen', 'phone');
      S.drafts.notizen = 'Schreib die drei Punkte als Aufgaben auf';
      $('#ta', vis).value = S.drafts.notizen;
      updateSend();
      later(() => { $('#ta', vis).focus(); Sys.keyboard(true); }, 80);
    },
    'tab-ctrl': () => { toTab('db', 'phone'); S.ctrl = true; syncTab(); },
    'tab-usage': () => { toTab('api'); S.usageOpen = true; syncTab(); },
    'tab-interrupted': () => { machine().conn = 'interrupted'; toTab('wetter'); },
    'tab-notsent': () => {
      toTab('notizen', 'phone');
      machine().conn = 'interrupted';
      S.drafts.notizen = 'Ja, mach das so.';
      $('#ta', vis).value = S.drafts.notizen;
      S.notSent = true;
      syncTab();
    },
    'tab-paused': () => toTab('auswertung'),
    'tab-paused-steer': () => toTab('auswertung', 'phone'),
    'tab-orig': () => { S.watchView = 'orig'; typeof Proto !== 'undefined' && Proto.sync(); toTab('wetter'); },
    'tab-sending': () => {
      toTab('api', 'phone');
      S.drafts.api = 'Schreib bitte auch einen Test für negative Beträge.';
      $('#ta', vis).value = S.drafts.api;
      S.sending = { tab: 'api', machine: 'zuhause', text: S.drafts.api, enter: true };
      syncTab();
    },
    'tab-offline': () => { Object.values(M).forEach((m) => { if (m.conn === 'connected') m.conn = 'offline'; }); toTab('wetter'); },
    'tab-select': () => {
      toTab('wetter', 'phone');
      later(() => { const l = [...vis.querySelectorAll('.ln')].find((x) => x.textContent.includes('Do you want')); if (l) selectLine(l); }, 250);
    },
    'tab-list': () => { toTab('api'); later(tabListSheet, 250); },
    'tab-away': () => { toTab('notizen', 'phone'); later(awayReturn, 500); },
    'tab-taken': () => {
      toTab('notizen', 'phone');
      S.drafts.notizen = 'Fass das bitte noch';
      $('#ta', vis).value = S.drafts.notizen;
      later(() => hostTakes(), 900);
    },
    'tab-masked': () => { toTab('db', 'phone'); S.mask = true; $('#ta', vis).value = 'geheim-2026'; syncTab(); },
    'tab-error': () => toTab('import'),
    'tab-menu': () => { toTab('web', 'phone'); later(tabMenuSheet, 250); },
    'tab-link': () => { toTab('web'); later(() => linkSheet('http://localhost:5173/'), 250); },
    newtab: () => { show('overview', 'fade'); later(newTabSheet, 250); },
    'close-ask': () => { toTab('web', 'phone'); later(() => closeAskSheet(curTab()), 250); },
    closed: () => {
      S.control = 'phone';
      show('overview', 'fade');
      const t = findTab('db');
      later(() => { closeTab(t); later(newTabSheet, 500); }, 250);
    },
    'notif-lock': () => { lockAll(); S.settings.bg = true; show('lock', 'fade'); notifScene('lockscreen'); },
    'notif-headsup': () => { S.settings.bg = true; show('overview', 'fade'); notifScene('headsup'); },
    'notif-shade': () => { S.settings.bg = true; show('overview', 'fade'); notifScene('shade'); },
    settings: () => { nav = ['overview']; S.settings.bg = false; S.settings.hintDismissed = true; show('settings', 'fade'); },
    'settings-bg': () => { nav = ['overview']; S.settings.bg = false; show('settings', 'fade'); later(bgSheet, 250); },
    'settings-on': () => { nav = ['overview']; S.settings.bg = true; show('settings', 'fade'); },
    'settings-denied': () => { nav = ['overview']; S.settings.bg = false; S.settings.notifDenied = true; show('settings', 'fade'); },
    'settings-perm': () => { nav = ['overview']; S.settings.bg = false; show('settings', 'fade'); later(() => A['bg-continue'](), 250); },
    'settings-remove': () => { nav = ['overview']; show('settings', 'fade'); later(() => removeSheet(M.buero), 250); },
    'settings-rename': () => { nav = ['overview']; show('settings', 'fade'); later(renameSheet, 250); },
  };
  /** Der Rechner holt die Steuerung zurück: Die Eingabezeile wird zum Balken, angefangener Text bleibt stehen. */
  function hostTakes() {
    if (S.control !== 'phone') return;
    S.control = 'host';
    S.ctrl = false;
    Sys.keyboard(false, true);
    // Wer gerade tippt, soll wissen, dass nichts verloren ist.
    const typed = S.scr === 'tab' && $('#ta', vis) && $('#ta', vis).value;
    S.sending = null;
    S.note = `${machine().name} hat die Steuerung zurückgeholt.${typed ? ' Dein Text bleibt stehen.' : ''}`;
    refresh();
    if (S.scr === 'tab') {
      syncTab('end');
      const wb = $('.watchbar', vis);
      wb.classList.remove('flash');
      void wb.offsetWidth;
      wb.classList.add('flash');
    }
    later(() => {
      S.note = null;
      if (S.scr === 'tab') syncTab();
    }, 4200);
  }
  function notifScene(name) {
    const m = M.zuhause;
    const lockscreen = name === 'lockscreen';
    // Auf dem Sperrbildschirm steht nur, dass Claude wartet, nicht in welchem Tab und auf welchem Rechner.
    const items = lockscreen
      ? [{ kind: 'waiting', title: 'Claude wartet auf dich', when: 'jetzt', tab: 'wetter' }]
      : name === 'headsup'
        ? [{ kind: 'waiting', title: 'Claude wartet auf dich', text: `${m.name} · wetterkarte`, when: 'jetzt', tab: 'wetter' }]
        : [
            { kind: 'waiting', title: 'Claude wartet auf dich', text: `${m.name} · wetterkarte`, when: 'jetzt', tab: 'wetter' },
            { kind: 'error', title: 'API-Fehler', text: `${m.name} · import`, when: 'vor 6 Min.', tab: 'import' },
            { kind: 'finished', title: 'Claude ist fertig', text: `${m.name} · notizen`, when: 'vor 12 Min.', tab: 'notizen', silent: true },
          ];
    Sys.scene(name, {
      items,
      // Die Dauerbenachrichtigung steht nur in der Liste, nicht auf dem Sperrbildschirm.
      connected: S.settings.bg && !lockscreen ? bgTitle() : '',
      connectedText: Object.values(M).filter((o) => o.conn === 'connected').length > 1 ? Object.values(M).filter((o) => o.conn === 'connected').map((o) => o.name).join(', ') : '',
      onOpen: (tabId) => {
        if (!tabId) return;
        S.machine = 'zuhause';
        if (S.locked) {
          S.pendingTab = tabId;
          if (S.scr !== 'lock') show('lock', 'cut');
          later(unlock, 280);
        } else {
          S.tabId = tabId;
          nav = ['overview'];
          show('tab', 'fade');
        }
      },
    });
  }
  const lockAll = () => Object.values(M).forEach((m) => { m.locked = true; m.control = 'host'; });
  function scenario(name) {
    if (!SCN[name]) return false;
    baseline();
    lastDraw = '';
    SCN[name]();
    return true;
  }

  function init(el) {
    screenEl = el;
    appEl = $('#app', el);
    appEl.innerHTML = '<div class="scrs" id="scrs"></div><div class="layer" id="layer"></div>';
    scrs = $('#scrs', appEl);
    layer = $('#layer', appEl);
    screenEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true' || !appEl.contains(b)) return;
      const fn = A[b.dataset.a];
      if (fn) fn(b, e);
    });
    // Code beim Koppeln: gross, mit Bindestrich nach vier Zeichen.
    screenEl.addEventListener('input', (e) => {
      const id = e.target.id || '';
      if (!id.startsWith('pair-')) return;
      const key = id.slice(5);
      if (key === 'code') {
        const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
        e.target.value = raw.length > 4 ? raw.slice(0, 4) + '-' + raw.slice(4) : raw;
      }
      S.pair[key] = e.target.value;
      const fld = e.target.closest('.fld');
      const paste = $('.paste', fld);
      if (paste) paste.hidden = !!e.target.value;
      // Wer in ein Feld mit Fehlermeldung tippt, ist dabei, ihn zu beheben: Die Meldung geht weg.
      if (S.pair.err && PAIR_ERR[S.pair.err][0] === key) {
        S.pair.err = null;
        fld.removeAttribute('data-err');
        $('small', fld).textContent = pairHelp()[key];
      }
    });
    screenEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.id && e.target.id.startsWith('pair-')) pairSubmit();
      if (e.key === 'Enter' && e.target.id === 'rename') A['rename-save']();
    });
    Sys.onKeyboard(() => {
      if (S.scr === 'tab') requestAnimationFrame(() => drawTerm());
    });
    // Zurück-Geste von Android bzw. Zurück im Browser: ein Eintrag im Verlauf fängt sie ab. In einem eingebetteten
    // Rahmen gehört der Verlauf der fremden Seite; dort bleibt er unberührt, und alles geht mit den Knöpfen der App.
    let framed = true;
    try {
      framed = window.self !== window.top;
    } catch (e) { /* fremde Herkunft: eingebettet */ }
    if (!framed) {
      try {
        history.replaceState({ thub: 0 }, '');
        history.pushState({ thub: 1 }, '');
        window.addEventListener('popstate', () => {
          if (back()) history.pushState({ thub: 1 }, '');
        });
      } catch (e) { /* ohne Verlauf bleibt der Zurück-Knopf der App */ }
    }
    // Der Dev-Server lebt: ab und zu eine neue Zeile.
    setInterval(() => {
      const t = S.scr === 'tab' && curTab();
      if (!t || t.content !== 'dev' || machine().conn !== 'connected' || S.locked || !$('#tscroll', vis)) return;
      const sm = sim(t);
      if (sm.running === false || sm.log.length > 24) return;
      const d = new Date();
      const time = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
      const files = ['/src/warenkorb/Summe.tsx', '/src/versand/Auswahl.tsx', '/src/styles/warenkorb.css', '/src/gutschein/Feld.tsx'];
      sm.log.push({ lines: Term.hmr(time, files[sm.log.length % files.length]) });
      syncTab();
    }, 6500);
    baseline();
  }

  return {
    init, scenario, back, refresh, hostTakes, awayReturn, lockNow,
    relayout: () => {
      Sys.relayout();
      // Knapp ist der Platz, wenn die Breite für die vergrösserte Schrift nicht reicht (360 dp, oder 412 dp ab 130 %):
      // Dann lassen Zeilen mit festen Teilen ihr Unwichtigstes weg, statt umzubrechen.
      const fs = Math.min(parseFloat(screenEl.style.getPropertyValue('--fs')) || 1, 1.3);
      screenEl.toggleAttribute('data-tight', screenEl.clientWidth / fs < 380);
      screenEl.toggleAttribute('data-fsup', fs >= 1.3);
      if (S.scr === 'tab') { lastDraw = ''; drawTerm(); }
    },
    get state() { return S; },
    get machines() { return M; },
    setWidthMode: (v) => { S.widthMode = v; lastDraw = ''; if (S.scr === 'tab') drawTerm('end'); },
    set: (o) => { Object.assign(S, o); if (S.scr === 'tab') { lastDraw = ''; syncTab('end'); } },
    zoom: (d) => {
      if (S.scr !== 'tab') return;
      const mode = termMode();
      const cur = parseFloat(getComputedStyle($('#tscroll', vis)).fontSize);
      S.zoom[mode] = d === 0 ? null : clamp(Math.round((cur + d) * 2) / 2, 7, 24);
      drawTerm();
    },
    scenarios: () => Object.keys(SCN),
  };
})();
