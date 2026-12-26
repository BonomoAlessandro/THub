// THub App, Prototyp: Symbole. Strichzeichnungen im 24er-Raster wie auf dem Desktop (src/renderer/icons.tsx),
// dazu die wenigen, die nur das Handy braucht. Kein Teil der App.
'use strict';

const ICON_PATHS = {
  // vom Desktop
  plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  bellOff: '<path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="M17 17H3s3-2 3-9a6 6 0 0 1 .3-1.9"/><path d="M8.7 3A6 6 0 0 1 18 8c0 2.6.4 4.5 1 5.9"/><path d="m2 2 20 20"/>',
  wrap: '<path d="M3 6h18"/><path d="M3 12h15a3 3 0 1 1 0 6h-4"/><path d="m16 16-2 2 2 2"/><path d="M3 18h7"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6M14 11v6"/>',
  mic: '<rect x="8.25" y="2.5" width="7.5" height="12" rx="3.75"/><path d="M4.75 11.25c0 4.1 3.05 7 7.25 7s7.25-2.9 7.25-7"/><path d="M12 18.25v3.25"/>',
  // nur Handy
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  arrowUp: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  arrowDown: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  arrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  enter: '<path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/>',
  more: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  phone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
  insert: '<path d="M12 20h-1a2 2 0 0 1-2-2 2 2 0 0 1-2 2H6"/><path d="M13 8h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7"/><path d="M5 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h1"/><path d="M6 4h1a2 2 0 0 1 2 2 2 2 0 0 1 2-2h1"/><path d="M9 6v12"/>',
  fingerprint: '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/>',
  backspace: '<path d="M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z"/><path d="m12 9 6 6"/><path d="m18 9-6 6"/>',
  shift: '<path d="M9 18v-6H5l7-7 7 7h-4v6H9z"/>',
  link: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  group: '<path d="M20 19a2 2 0 0 0 2-2V8.5a2 2 0 0 0-2-2h-7.4a2 2 0 0 1-1.66-.9l-.88-1.3A2 2 0 0 0 8.4 3.5H4a2 2 0 0 0-2 2V17a2 2 0 0 0 2 2Z"/>',
};

/** Ein Symbol als SVG. `cls` ergänzt die Klasse `i`. */
function icon(name, cls = '') {
  return `<svg class="i${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

const SPARK = '<svg class="spark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/></svg>';
const TYPE_TERMINAL = '<svg class="ty" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 16 5-4-5-4"/><path d="M12 17h7"/></svg>';
const TYPE_GROUP = `<svg class="ty" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS.group}</svg>`;
const PAUSE = '<svg class="pause" viewBox="0 0 10 10" aria-hidden="true"><rect x="1.5" y="1" width="2.6" height="8" rx="0.8"/><rect x="5.9" y="1" width="2.6" height="8" rx="0.8"/></svg>';

/**
 * Status-Symbol wie am Tab auf dem Desktop (TabIcon.tsx): ruhend die Art des Tabs, sonst der Status.
 * `kind`: 'claude' | 'terminal' | 'group'.
 */
function statusIcon(status, kind = 'terminal', cls = '') {
  let inner;
  switch (status) {
    case 'idle':
      inner = kind === 'claude' ? SPARK : kind === 'group' ? TYPE_GROUP : TYPE_TERMINAL;
      break;
    case 'working':
      inner = SPARK;
      break;
    case 'waiting':
      inner = '<span class="st-dot"></span><span class="st-ping"></span>';
      break;
    case 'paused':
      inner = PAUSE;
      break;
    default:
      inner = '<span class="st-dot"></span>';
  }
  return `<span class="st${cls ? ' ' + cls : ''}" data-s="${status}" aria-hidden="true">${inner}</span>`;
}

/** Das App-Symbol (resources/icon/icon-256.svg): zwei gestapelte Terminals auf einer Graphit-Kachel. */
function appIcon(size) {
  const id = 'k' + Math.random().toString(36).slice(2, 7);
  return `<svg class="appicon" width="${size}" height="${size}" viewBox="16 16 224 224" aria-hidden="true">
  <defs>
    <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#44444d"/><stop offset="1" stop-color="#17171b"/></linearGradient>
    <mask id="${id}m"><rect width="256" height="256" fill="#fff"/><rect x="40" y="80" width="156" height="132" rx="26" fill="#000"/></mask>
  </defs>
  <rect x="16" y="16" width="224" height="224" rx="52" fill="url(#${id}g)"/>
  <rect x="17.5" y="17.5" width="221" height="221" rx="50.5" fill="none" stroke="#fff" stroke-opacity="0.18" stroke-width="3"/>
  <rect x="84" y="56" width="120" height="96" rx="16" fill="#f4f4f5" fill-opacity="0.42" mask="url(#${id}m)"/>
  <rect x="52" y="92" width="132" height="108" rx="16" fill="#f4f4f5"/>
  <path d="M80 130l24 20-24 20" fill="none" stroke="#1c1c21" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="114" y="162" width="36" height="12" rx="4" fill="#1c1c21"/>
</svg>`;
}

/** Kleines, einfarbiges Zeichen für Benachrichtigungen von Android: die zwei Terminals ohne Kachel. */
function notifIcon() {
  return `<svg class="notif-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4.5h9.5A1.5 1.5 0 0 1 20 6v7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="4" y="8" width="13" height="11.5" rx="2" fill="currentColor"/><path d="m7 11.8 2.4 2-2.4 2" fill="none" stroke="var(--notif-cut, #fff)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 16.2h3.2" stroke="var(--notif-cut, #fff)" stroke-width="1.5" stroke-linecap="round"/></svg>`;
}
