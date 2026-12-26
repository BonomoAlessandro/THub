// THub App, Prototyp: Rahmen am Rechner und Steuerleiste zum Durchschalten der Zustände. Kein Teil der App.
//
// Am Rechner steht das Handy in einem Rahmen, rechts die Steuerleiste. Auf einem echten Handy füllt die App den
// Bildschirm; die Steuerleiste öffnet die kleine Lasche am rechten Rand.
// Adresse: ?s=<Zustand>&theme=dark|light&w=360|412|480&o=land&fs=1.3&kb=1&tw=host&ww=orig&lag=1500
//          &motion=reduce&frame=0|1
// Der Prototyp merkt sich nichts im Browser (kein Speicher, kein Cookie) und läuft auch eingebettet in einer fremden
// Seite: Dort fasst er den Verlauf nicht an, und alles geht ohne die Zurück-Taste des Browsers.
'use strict';

const Proto = (() => {
  const q = new URLSearchParams(location.search);
  const $ = (sel, el = document) => el.querySelector(sel);
  const coarse = matchMedia('(pointer: coarse)').matches;
  const device = q.has('frame') ? q.get('frame') === '0' : coarse && Math.min(screen.width, screen.height) <= 600;
  const SIZES = { 360: [360, 780], 412: [412, 915], 480: [480, 1040] };
  const P = {
    theme: q.get('theme') || (device ? 'system' : 'dark'),
    w: SIZES[q.get('w')] ? +q.get('w') : 412,
    land: q.get('o') === 'land',
    fs: +q.get('fs') || 1,
    tw: q.get('tw') === 'host' ? 'host' : 'phone',
    ww: q.get('ww') === 'orig' ? 'orig' : 'wrap',
    lag: q.has('lag') ? Math.max(0, +q.get('lag') || 0) : 150,
    motion: q.get('motion') || 'system',
    scn: q.get('s') || 'lock',
  };
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let screenEl, phone, fit;

  const GROUPS = [
    ['Erster Start und Koppeln', [['start', 'Erster Start'], ['start-nolock', 'Ohne Displaysperre'], ['pair', 'Koppeln'], ['pair-filled', 'Ausgefüllt'], ['pair-error', 'Falscher Code'], ['pair-old', 'Vermittler zu alt'], ['verify', 'Prüfzahl'], ['verify-wait', 'Warten auf „Erlauben“'], ['paired', 'Gekoppelt'], ['hints-ask', 'Frage nach Hinweisen'], ['pair-second', 'Zweiter Rechner']]],
    ['Sperre', [['lock', 'Gesperrt'], ['lock-bio', 'Entsperren'], ['lock-switch', 'Wechsel zu gesperrtem Rechner'], ['lock-machine', 'Büro gesperrt'], ['lock-key', 'Schlüssel ungültig']]],
    ['Übersicht', [['ov', 'Wartet auf dich'], ['ov-calm', 'Nichts wartet'], ['ov-quiet', 'Alles ruht'], ['ov-empty', 'Leer'], ['ov-long', 'Lange Namen'], ['ov-many', 'Viele Tabs'], ['ov-steer', 'Du steuerst'], ['ov-steer-other', 'Du steuerst noch Zuhause'], ['ov-hint', 'Hinweise aus'], ['ov-usage', 'Limit ab 90 %']]],
    ['Rechner und Verbindung', [['machines', 'Rechner wechseln'], ['machine-2', 'Büro'], ['conn-connecting', 'wird verbunden'], ['conn-interrupted', 'unterbrochen'], ['conn-offline', 'kein Netz am Handy'], ['conn-unreachable', 'nicht erreichbar'], ['conn-notShared', 'nicht freigegeben'], ['conn-notPaired', 'nicht mehr gekoppelt'], ['conn-update', 'Update nötig'], ['conn-limit', 'Tageslimit']]],
    ['Tab', [['tab-watch', 'Zuschauen'], ['tab-ask', 'Rückfrage, steuern'], ['tab-ps', 'PowerShell'], ['tab-dev', 'Dev-Server'], ['tab-work', 'Claude arbeitet'], ['tab-kb', 'Tastatur offen'], ['tab-ctrl', 'Ctrl gewählt'], ['tab-usage', 'Verbrauch offen'], ['tab-masked', 'Eingabe verdeckt'], ['tab-orig', 'Zuschauen, Originalbreite'], ['tab-interrupted', 'Unterbrochen'], ['tab-offline', 'Kein Netz'], ['tab-sending', 'Unterwegs'], ['tab-notsent', 'Nicht gesendet'], ['tab-paused', 'Pausiert'], ['tab-paused-steer', 'Pausiert, du steuerst'], ['tab-taken', 'Zurückgeholt'], ['tab-away', 'Eine Minute weg'], ['tab-select', 'Zeile markiert'], ['tab-list', 'Liste der Tabs'], ['tab-error', 'API-Fehler'], ['tab-menu', 'Menü'], ['tab-link', 'Link']]],
    ['Tabs öffnen und schliessen', [['newtab', 'Neuer Tab'], ['close-ask', 'Rückfrage beim Schliessen'], ['closed', 'Zuletzt geschlossen']]],
    ['Benachrichtigungen', [['notif-lock', 'Sperrbildschirm'], ['notif-headsup', 'Entsperrt'], ['notif-shade', 'Liste']]],
    ['Einstellungen', [['settings', 'Einstellungen'], ['settings-bg', 'Hintergrund einschalten'], ['settings-perm', 'Rückfrage von Android'], ['settings-on', 'Hintergrund an'], ['settings-denied', 'Abgelehnt'], ['settings-remove', 'Rechner entfernen'], ['settings-rename', 'Name ändern']]],
  ];

  const chip = (group, value, label, cls = '') => `<button class="pchip${cls ? ' ' + cls : ''}" data-g="${group}" data-v="${value}" aria-pressed="false">${label}</button>`;
  function buildPanel() {
    const el = $('#proto');
    el.innerHTML = `
      <div class="proto-head"><div><b>Prototyp-Steuerung</b><br><span>Nicht Teil der App</span></div><button class="proto-close" data-close aria-label="Schliessen">×</button></div>
      <div class="proto-body">
        <h5>Design</h5>
        <div class="proto-row">${chip('theme', 'dark', 'Dunkel')}${chip('theme', 'light', 'Hell')}${chip('theme', 'system', 'Wie das Gerät')}</div>
        <div class="only-frame">
          <h5>Breite</h5>
          <div class="proto-row">${chip('w', 360, '360 dp')}${chip('w', 412, '412 dp')}${chip('w', 480, '480 dp')}</div>
          <h5>Format</h5>
          <div class="proto-row">${chip('land', 0, 'Hochformat')}${chip('land', 1, 'Querformat')}</div>
        </div>
        <h5>Schriftgrösse von Android</h5>
        <div class="proto-row">${chip('fs', 1, '100 %')}${chip('fs', 1.3, '130 %')}${chip('fs', 1.6, '160 %')}${chip('fs', 2, '200 %')}</div>
        <div class="only-frame">
          <h5>Bildschirmtastatur</h5>
          <div class="proto-row">${chip('kb', 0, 'Zu')}${chip('kb', 1, 'Offen')}</div>
        </div>
        <h5>Terminal beim Steuern</h5>
        <div class="proto-row">${chip('tw', 'phone', 'Breite des Handys')}${chip('tw', 'host', 'Breite des Rechners')}</div>
        <div class="proto-row" style="margin-top:5px">${chip('zoom', -1, 'Schrift −')}${chip('zoom', 1, 'Schrift +')}${chip('zoom', 0, 'Zurücksetzen')}</div>
        <h5>Terminal beim Zuschauen</h5>
        <div class="proto-row">${chip('ww', 'wrap', 'Umgebrochen')}${chip('ww', 'orig', 'Originalbreite')}</div>
        <h5>Rechner bestätigt Gesendetes nach</h5>
        <div class="proto-row">${chip('lag', 150, '0,15 s (WLAN)')}${chip('lag', 1500, '1,5 s (Mobilfunk)')}${chip('lag', 5000, '5 s (schlechtes Netz)')}</div>
        <h5>Bewegung</h5>
        <div class="proto-row">${chip('motion', 'system', 'Wie das Gerät')}${chip('motion', 'full', 'Normal')}${chip('motion', 'reduce', 'Reduziert')}</div>
        <h5>Ereignisse</h5>
        <div class="proto-row">${chip('ev', 'back', 'Zurück-Geste')}${chip('ev', 'taken', 'Rechner holt Steuerung zurück')}${chip('ev', 'away1', 'App 1 Minute verlassen')}${chip('ev', 'away5', 'App 5 Minuten verlassen')}${chip('ev', 'fullscreen', 'Vollbild', 'only-device')}</div>
        ${GROUPS.map(([title, items]) => `<h5>${title}</h5><div class="proto-row">${items.map(([v, l]) => chip('scn', v, l)).join('')}</div>`).join('')}
        <p class="proto-note">Zwei Finger im Terminal ändern die Schrift, ein Finger blättert oder verschiebt den Ausschnitt, langes Drücken markiert. Am Rechner: Esc ist die Zurück-Geste.</p>
      </div>`;
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return document.body.classList.remove('proto-open');
      const b = e.target.closest('.pchip');
      if (!b) return;
      const g = b.dataset.g;
      const v = b.dataset.v;
      if (g === 'scn') {
        P.scn = v;
        App.scenario(v);
        document.body.classList.remove('proto-open');
      } else if (g === 'ev') {
        if (v === 'back') App.back();
        else if (v === 'taken') App.hostTakes();
        else if (v === 'away1') App.awayReturn();
        else if (v === 'away5') App.lockNow();
        else if (v === 'fullscreen') document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
        document.body.classList.remove('proto-open');
      } else if (g === 'zoom') App.zoom(+v);
      else if (g === 'kb') toggleKeyboard(v === '1');
      else {
        P[g] = g === 'w' || g === 'fs' || g === 'lag' ? +v : g === 'land' ? v === '1' : v;
        apply();
      }
      sync();
    });
    const handle = document.createElement('button');
    handle.className = 'proto-handle';
    handle.setAttribute('aria-label', 'Prototyp-Steuerung');
    handle.addEventListener('click', () => document.body.classList.toggle('proto-open'));
    document.body.appendChild(handle);
  }
  function toggleKeyboard(on) {
    if (!on) return Sys.keyboard(false, true);
    const field = $('#ta', screenEl) || $('.scr:last-child input', screenEl);
    if (field && field.offsetParent) field.focus();
    else Sys.keyboard(true);
  }
  function sync() {
    const cur = { theme: P.theme, w: P.w, land: P.land ? 1 : 0, fs: P.fs, kb: Sys.keyboardOn ? 1 : 0, tw: App.state.widthMode, ww: App.state.watchView, lag: App.state.lag, motion: P.motion, scn: P.scn };
    P.ww = cur.ww;
    document.querySelectorAll('.pchip').forEach((b) => {
      if (b.dataset.g in cur) b.setAttribute('aria-pressed', String(cur[b.dataset.g]) === b.dataset.v);
    });
  }

  function apply() {
    const theme = P.theme === 'system' ? (dark.matches ? 'dark' : 'light') : P.theme;
    document.documentElement.dataset.theme = theme;
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'dark' ? '#1d1d22' : '#f3f3f6';
    screenEl.style.setProperty('--fs', P.fs);
    // Ab 160 % gelten ein paar Regeln für knappen Platz (quer: Blätter laufen samt Fuss).
    screenEl.toggleAttribute('data-bigtext', P.fs >= 1.6);
    screenEl.dataset.motion = P.motion === 'system' ? (reduce.matches ? 'reduce' : 'full') : P.motion;
    if (App.state.widthMode !== P.tw) App.setWidthMode(P.tw);
    if (App.state.watchView !== P.ww || App.state.lag !== P.lag) App.set({ watchView: P.ww, lag: P.lag });
    if (device) {
      const so = window.screen.orientation;
      // Die Tastatur macht das Fenster niedrig, aber nicht quer: Darum zählt die Lage des Bildschirms, und das Fenster
      // muss dazu passen (im geteilten Bildschirm kann es hoch sein, obwohl das Handy quer liegt).
      const wide = innerWidth > innerHeight;
      const land = so && so.type ? so.type.startsWith('landscape') && wide : wide && !Sys.keyboardOn;
      screenEl.dataset.orient = land ? 'landscape' : 'portrait';
    } else {
      const [w, h] = SIZES[P.w];
      const [W, H] = P.land ? [h, w] : [w, h];
      screenEl.dataset.orient = P.land ? 'landscape' : 'portrait';
      phone.style.setProperty('--w', W + 'px');
      phone.style.setProperty('--h', H + 'px');
      // Ränder des Systems: Leiste oben, Gesten-Leiste, Aussparung der Kamera (quer links).
      phone.style.setProperty('--f-it', P.land ? '24px' : '36px');
      phone.style.setProperty('--f-ib', P.land ? '16px' : '20px');
      phone.style.setProperty('--f-il', P.land ? '38px' : '0px');
      phone.style.setProperty('--f-ir', '0px');
      scale();
    }
    App.relayout();
  }
  function scale() {
    if (device) return;
    const [w, h] = SIZES[P.w];
    const [W, H] = P.land ? [h + 20, w + 20] : [w + 20, h + 20];
    const stage = $('#stage');
    const k = q.get('scale') ? +q.get('scale') : Math.min(1, (stage.clientHeight - 28) / H, (stage.clientWidth - 28) / W);
    fit.style.width = W * k + 'px';
    fit.style.height = H * k + 'px';
    phone.style.transform = `scale(${k})`;
  }

  function init() {
    screenEl = $('#screen');
    phone = $('#phone');
    fit = $('#phone-fit');
    document.body.classList.toggle('device', device);
    document.body.classList.toggle('no-panel', q.get('panel') === '0');
    Sys.init(screenEl, { frame: !device });
    App.init(screenEl);
    buildPanel();
    apply();
    if (!App.scenario(P.scn)) App.scenario('lock');
    if (q.get('kb') === '1') setTimeout(() => { toggleKeyboard(true); sync(); }, 200);
    if (device && q.get('panel') !== '0') coach();
    sync();
    Sys.onKeyboard(sync);
    addEventListener('resize', () => (device ? apply() : scale()));
    dark.addEventListener('change', apply);
    reduce.addEventListener('change', apply);
    if (window.screen.orientation) window.screen.orientation.addEventListener('change', () => setTimeout(apply, 60));
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !device) {
        e.preventDefault();
        App.back();
      }
    });
    window.__ready = true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /**
   * Beim Öffnen auf dem Handy zeigt ein kurzer Hinweis auf die Lasche am Rand, hinter der die Steuerleiste steckt.
   * Gemerkt wird das nur für diese Sitzung, und nur, wenn der Browser Speicher zulässt; sonst kommt er bei jedem Laden.
   */
  function coach() {
    try {
      if (sessionStorage.getItem('thub-proto-coach')) return;
      sessionStorage.setItem('thub-proto-coach', '1');
    } catch (e) { /* Speicher gesperrt: Der Hinweis kommt jedes Mal, das ist in Ordnung. */ }
    const el = document.createElement('button');
    el.className = 'proto-coach';
    el.innerHTML = '<b>Prototyp</b><span>Zustände und Einstellungen: Lasche am Rand antippen</span>';
    document.body.appendChild(el);
    document.body.classList.add('proto-hint');
    const done = () => {
      el.classList.add('out');
      document.body.classList.remove('proto-hint');
      setTimeout(() => el.remove(), 300);
    };
    el.addEventListener('click', () => { done(); document.body.classList.add('proto-open'); });
    document.querySelector('.proto-handle').addEventListener('click', done, { once: true });
    setTimeout(done, 6000);
  }

  /** Für Prüfskripte: Einstellungen der Steuerleiste setzen. */
  const set = (o) => { Object.assign(P, o); apply(); sync(); };
  return { sync, set, device, P };
})();
