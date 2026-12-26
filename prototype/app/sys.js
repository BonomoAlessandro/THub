// THub App, Prototyp: nachgemachtes Android um die App herum. Leiste oben, Gesten-Leiste, Bildschirmtastatur, der
// Dialog zum Entsperren, die Rückfrage für Benachrichtigungen, Sperrbildschirm und Benachrichtigungen.
// Nichts davon gestaltet die App; es zeigt nur, worin sie steht. Kein Teil der App.
'use strict';

const Sys = (() => {
  let root, screenEl;
  let frame = true;
  let kbOn = false;
  let target = null;
  let shift = false;
  let modalCancel = null;
  const listeners = { kb: [] };
  const $ = (sel, el = root) => el.querySelector(sel);

  const SB_ICONS =
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13.2 1.2 5.6a9.6 9.6 0 0 1 13.6 0z" fill="currentColor"/></svg>' +
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M14 2v12H2z" fill="currentColor"/></svg>' +
    '<svg viewBox="0 0 10 16" aria-hidden="true"><path d="M3.5 1h3v1.4H8a1 1 0 0 1 1 1V14a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V3.4a1 1 0 0 1 1-1h1.5z" fill="currentColor"/></svg>';

  const ROWS = [['q', 'w', 'e', 'r', 't', 'z', 'u', 'i', 'o', 'p'], ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'], ['y', 'x', 'c', 'v', 'b', 'n', 'm']];
  const DICTATION = 'Schreib bitte noch einen Test für das Aufklappen der Legende.';

  function init(el, opts) {
    screenEl = el;
    frame = opts.frame;
    root = document.createElement('div');
    root.className = 'sysui';
    root.innerHTML = `
      <div class="kbd" id="kbd" hidden></div>
      <div class="sys-scene" id="sys-scene" hidden></div>
      <div class="sys-modal" id="sys-modal" hidden></div>
      <div class="sys-toast" id="sys-toast" hidden></div>
      <div class="sb" id="sb"><span class="sb-time">09:41</span><span class="sb-icons">${SB_ICONS}</span></div>
      <div class="cut"></div>
      <div class="navpill"><i></i></div>`;
    screenEl.appendChild(root);
    buildKeyboard();

    // Bildschirmtastatur: nur im Rahmen nachgemacht. Auf einem echten Handy kommt die echte.
    screenEl.addEventListener('focusin', (e) => {
      if (!isField(e.target)) return;
      target = e.target;
      if (frame) keyboard(true);
    });
    if (!frame && window.visualViewport) {
      const vv = window.visualViewport;
      let base = vv.height;
      let baseW = vv.width;
      const check = () => {
        // Gedreht: Die Höhe ohne Tastatur ist eine andere.
        if (Math.abs(vv.width - baseW) > 1) { baseW = vv.width; base = vv.height; }
        if (vv.height > base) base = vv.height;
        const on = base - vv.height > 120;
        if (on !== kbOn) {
          kbOn = on;
          // Die echte Tastatur verkleinert das Fenster selbst; die App rückt nur zusammen.
          screenEl.toggleAttribute('data-kb', on);
          listeners.kb.forEach((fn) => fn(on));
        }
      };
      vv.addEventListener('resize', check);
      realCheck = check;
    }
  }
  let realCheck = null;
  const isField = (el) => el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes(el.type)));

  // ---------- Tastatur ----------
  function buildKeyboard() {
    const k = (label, attrs = '', cls = '') => `<button type="button" class="kk${cls ? ' ' + cls : ''}" ${attrs} tabindex="-1">${label}</button>`;
    const kbd = $('#kbd');
    kbd.innerHTML = `
      <div class="kb-sug">
        <button type="button" class="kk-sug" data-w="Legende" tabindex="-1">Legende</button>
        <button type="button" class="kk-sug" data-w="ja" tabindex="-1">ja</button>
        <button type="button" class="kk-sug" data-w="bitte" tabindex="-1">bitte</button>
        <button type="button" class="kk-mic" data-mic aria-label="Diktieren" tabindex="-1">${icon('mic')}</button>
      </div>
      <div class="kb-row">${ROWS[0].map((c) => k(c, `data-c="${c}"`)).join('')}</div>
      <div class="kb-row half">${ROWS[1].map((c) => k(c, `data-c="${c}"`)).join('')}</div>
      <div class="kb-row">${k(icon('shift'), 'data-shift aria-label="Umschalt"', 'fn')}${ROWS[2].map((c) => k(c, `data-c="${c}"`)).join('')}${k(icon('backspace'), 'data-bs aria-label="Löschen"', 'fn')}</div>
      <div class="kb-row">${k('?123', '', 'fn wide')}${k(',', 'data-c=","')}${k('Deutsch', 'data-c=" "', 'space')}${k('.', 'data-c="."')}${k(icon('enter'), 'data-nl aria-label="Neue Zeile"', 'fn wide')}</div>
      <div class="kb-foot"><button type="button" class="kk-hide" data-hide aria-label="Tastatur schliessen" tabindex="-1">${icon('down')}</button></div>`;
    // pointerdown statt click, und ohne den Fokus zu nehmen: Das Feld bleibt aktiv wie bei einer echten Tastatur.
    kbd.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.hide !== undefined) return keyboard(false, true);
      if (!target || !document.contains(target)) return;
      target.focus({ preventScroll: true });
      if (b.dataset.c !== undefined) {
        type(shift ? b.dataset.c.toUpperCase() : b.dataset.c);
        if (shift) setShift(false);
      } else if (b.dataset.w) type((needsSpace() ? ' ' : '') + b.dataset.w + ' ');
      else if (b.dataset.mic !== undefined) dictate(b);
      else if (b.dataset.bs !== undefined) document.execCommand('delete');
      else if (b.dataset.nl !== undefined) {
        if (target.tagName === 'TEXTAREA') type('\n');
        else target.form?.requestSubmit?.() ?? target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      } else if (b.dataset.shift !== undefined) setShift(!shift);
    });
  }
  const needsSpace = () => target && target.value && !/\s$/.test(target.value);
  const type = (text) => document.execCommand('insertText', false, text);
  function setShift(on) {
    shift = on;
    $('#kbd').classList.toggle('shift', on);
  }
  /** Diktat der Tastatur: Der Text erscheint Wort für Wort im Feld, wie bei Gboard. */
  function dictate(btn) {
    if (btn.classList.contains('on')) return;
    btn.classList.add('on');
    const words = DICTATION.split(' ');
    let i = 0;
    const lead = needsSpace() ? ' ' : '';
    const tick = () => {
      if (!kbOn || !target || !document.contains(target)) return btn.classList.remove('on');
      target.focus({ preventScroll: true });
      type((i ? ' ' : lead) + words[i]);
      i += 1;
      if (i < words.length) setTimeout(tick, 170);
      else btn.classList.remove('on');
    };
    setTimeout(tick, 350);
  }

  /** Öffnet oder schliesst die nachgemachte Tastatur. `blur` nimmt dem Feld den Fokus. */
  function keyboard(on, blur = false) {
    if (!frame) {
      if (!on && document.activeElement && isField(document.activeElement)) document.activeElement.blur();
      return;
    }
    if (on === kbOn) return;
    kbOn = on;
    $('#kbd').hidden = !on;
    screenEl.toggleAttribute('data-kb', on);
    screenEl.style.setProperty('--kb-h', on ? $('#kbd').offsetHeight + 'px' : '0px');
    if (!on) {
      setShift(false);
      if (blur && document.activeElement && isField(document.activeElement)) document.activeElement.blur();
    }
    listeners.kb.forEach((fn) => fn(on));
  }
  function relayout() {
    // Erst wissen, ob die Tastatur offen ist: Davon hängt ab, wie die App die neue Höhe versteht.
    if (realCheck) realCheck();
    if (frame && kbOn) screenEl.style.setProperty('--kb-h', $('#kbd').offsetHeight + 'px');
  }

  // ---------- Dialoge von Android ----------
  let modalTok = 0;
  function closeModal() {
    const m = $('#sys-modal');
    m.classList.remove('open');
    modalCancel = null;
    setTimeout(() => { if (!m.classList.contains('open')) { m.hidden = true; m.innerHTML = ''; } }, 240);
  }
  function openModal(html, cls) {
    const m = $('#sys-modal');
    m.hidden = false;
    m.className = 'sys-modal ' + cls;
    m.innerHTML = `<div class="sys-scrim"></div>${html}`;
    void m.offsetWidth;
    m.classList.add('open');
    return m;
  }
  /** Der Dialog von Android zum Freischalten (BiometricPrompt). Ein Tippen auf den Sensor steht für den Finger. */
  function bio({ machine, onOk, onCancel }) {
    keyboard(false, true);
    const m = openModal(
      `<div class="bio" role="dialog" aria-label="${machine} entsperren">
        <div class="bio-app">${appIcon(28)}<span>THub</span></div>
        <h2>${machine} entsperren</h2>
        <p>Bestätige, dass du es bist. Erst dann zeigt ${machine}, was in seinen Tabs steht.</p>
        <button type="button" class="bio-sensor" data-ok aria-label="Fingerabdruck">${icon('fingerprint')}</button>
        <div class="bio-hint">Fingerabdrucksensor berühren</div>
        <div class="bio-acts"><button type="button" data-cancel>Abbrechen</button><button type="button" data-ok>PIN verwenden</button></div>
      </div>`,
      'bottom',
    );
    modalCancel = () => { closeModal(); onCancel && onCancel(); };
    m.onclick = (e) => {
      if (e.target.closest('[data-ok]')) {
        const sensor = $('.bio-sensor', m);
        if (sensor.classList.contains('ok')) return;
        sensor.classList.add('ok');
        sensor.innerHTML = icon('check');
        $('.bio-hint', m).textContent = 'Erkannt';
        modalCancel = null;
        const tok = modalTok;
        setTimeout(() => { if (tok !== modalTok) return; closeModal(); onOk && onOk(); }, 520);
      } else if (e.target.closest('[data-cancel]') || e.target.classList.contains('sys-scrim')) modalCancel && modalCancel();
    };
  }
  /** Rückfrage von Android, ob die App Benachrichtigungen senden darf. */
  function permission({ onAllow, onDeny }) {
    const m = openModal(
      `<div class="perm" role="dialog">
        <div class="perm-ic">${icon('bell')}</div>
        <h2>THub erlauben, dir Benachrichtigungen zu senden?</h2>
        <div class="perm-acts"><button type="button" data-allow>Zulassen</button><button type="button" data-deny>Nicht zulassen</button></div>
      </div>`,
      'center',
    );
    modalCancel = () => { closeModal(); onDeny && onDeny(); };
    m.onclick = (e) => {
      if (e.target.closest('[data-allow]')) { closeModal(); onAllow && onAllow(); }
      else if (e.target.closest('[data-deny]')) modalCancel && modalCancel();
    };
  }

  // ---------- Sperrbildschirm und Benachrichtigungen ----------
  const notif = (n, extra = '') => `
    <button type="button" class="notif${n.silent ? ' silent' : ''}" data-tab="${n.tab || ''}" data-kind="${n.kind}">
      <span class="notif-chip" data-kind="${n.kind}">${notifIcon()}</span>
      <span class="notif-txt">
        <span class="notif-meta">THub${n.when ? ' · ' + n.when : ''}</span>
        <span class="notif-title">${n.title}</span>
        ${n.text ? `<span class="notif-text">${n.text}</span>` : ''}
      </span>${extra}
    </button>`;

  /**
   * Zeigt eine Szene von Android über der App: `lockscreen`, `headsup` oder `shade`. `items` sind die Benachrichtigungen,
   * `onOpen(tab)` läuft nach einem Tippen auf eine.
   */
  function scene(name, { items = [], connected = '', connectedText = '', onOpen } = {}) {
    const el = $('#sys-scene');
    keyboard(false, true);
    if (!name) {
      el.classList.remove('open');
      screenEl.removeAttribute('data-scene');
      setTimeout(() => { if (!el.classList.contains('open')) { el.hidden = true; el.innerHTML = ''; } }, 260);
      return;
    }
    const persistent = connected
      ? `<div class="notif silent static"><span class="notif-chip">${notifIcon()}</span><span class="notif-txt"><span class="notif-meta">THub</span><span class="notif-title">${connected}</span>${connectedText ? `<span class="notif-text">${connectedText}</span>` : ''}</span><span class="notif-act">Trennen</span></div>`
      : '';
    let html = '';
    if (name === 'lockscreen') {
      html = `<div class="ls">
        <div class="ls-date">Fr., 25. Dez.</div>
        <div class="ls-clock">09:41</div>
        <div class="ls-list">${items.map((n) => notif(n)).join('')}${persistent}</div>
        <div class="ls-foot">${icon('lock')}<span>Zum Entsperren nach oben wischen</span></div>
      </div>`;
    } else if (name === 'headsup') {
      html = `<div class="home">
        <div class="home-grid">${'<i></i>'.repeat(12)}</div>
        <div class="home-dock">${'<i></i>'.repeat(4)}</div>
        <div class="hu-list">${items.map((n) => notif(n)).join('')}</div>
      </div>`;
    } else {
      const loud = items.filter((n) => !n.silent);
      const silent = items.filter((n) => n.silent);
      html = `<div class="shade">
        <div class="shade-qs"><i>Internet</i><i>Bluetooth</i><i>Nicht stören</i><i>Taschenlampe</i></div>
        <div class="shade-label">Benachrichtigungen</div>
        <div class="shade-list">${loud.map((n) => notif(n)).join('')}</div>
        <div class="shade-label">Lautlos</div>
        <div class="shade-list">${silent.map((n) => notif(n)).join('')}${persistent}</div>
      </div>`;
    }
    el.hidden = false;
    el.className = 'sys-scene ' + name;
    el.innerHTML = html;
    screenEl.setAttribute('data-scene', name);
    void el.offsetWidth;
    el.classList.add('open');
    el.onclick = (e) => {
      const n = e.target.closest('button.notif');
      // Ein Tippen daneben schliesst die Szene (steht für Wischen): Es geht auch ohne Zurück-Geste.
      if (!n) return e.target.closest('.notif') ? undefined : scene(null);
      scene(null);
      onOpen && onOpen(n.dataset.tab, n.dataset.kind);
    };
  }

  function toast(text) {
    const el = $('#sys-toast');
    el.textContent = text;
    el.hidden = false;
    el.classList.remove('out');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => (el.hidden = true), 200);
    }, 1600);
  }

  /** Alles von Android zu, ohne Rückfrage und ohne Folgen: für den Wechsel des Zustands im Prototyp. */
  function reset() {
    modalTok += 1;
    modalCancel = null;
    const m = $('#sys-modal');
    m.classList.remove('open');
    m.hidden = true;
    m.innerHTML = '';
    m.onclick = null;
    scene(null);
    keyboard(false, true);
    clearTimeout(toast.t);
    $('#sys-toast').hidden = true;
  }

  /** Zurück-Geste, soweit Android sie selbst verbraucht: Dialog, Szene, Tastatur. Liefert true, wenn etwas zuging. */
  function back() {
    if (modalCancel) return modalCancel(), true;
    if (!$('#sys-scene').hidden && $('#sys-scene').classList.contains('open')) return scene(null), true;
    if (frame && kbOn) return keyboard(false, true), true;
    return false;
  }

  return {
    init, keyboard, relayout, bio, permission, scene, toast, back, reset,
    onKeyboard: (fn) => listeners.kb.push(fn),
    get keyboardOn() { return kbOn; },
    get sceneOpen() { return root && !$('#sys-scene').hidden; },
    get modalOpen() { return root && !$('#sys-modal').hidden; },
  };
})();
