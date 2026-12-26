// THub App, Prototyp: erfundene Rechner, Tabs und Texte. Kein Teil der App.
// Das Repository ist öffentlich: Alle Namen von Rechnern, Projekten, Ordnern und Adressen sind ausgedacht.
'use strict';

/** Status als Text, Wortlaut vom Desktop (TabIcon.tsx). */
const STATUS_TEXT = {
  idle: 'Ruht',
  working: 'Claude arbeitet',
  waiting: 'Claude wartet auf dich',
  processes: 'Prozesse laufen',
  error: 'API-Fehler',
  finished: 'Claude ist fertig',
  paused: 'Pausiert',
};
/** Kurzform rechts in der Zeile der Übersicht. Ruhende Tabs tragen keine. */
const STATUS_SHORT = {
  idle: '',
  working: 'arbeitet',
  waiting: 'wartet',
  processes: 'Prozesse laufen',
  error: 'API-Fehler',
  finished: 'fertig',
  paused: 'pausiert',
};

/** Zustände der Verbindung zu einem Rechner, Wortlaut vom Desktop (Handbuch „Koppeln“, „Verbindung“). */
const CONN_TEXT = {
  connected: 'verbunden',
  connecting: 'wird verbunden …',
  interrupted: 'unterbrochen, wird neu aufgebaut',
  offline: 'kein Netz am Handy',
  unreachable: 'nicht erreichbar',
  notShared: 'nicht freigegeben',
  notPaired: 'nicht mehr gekoppelt',
  updateRequired: 'Update nötig',
  dailyLimit: 'Tageslimit erreicht',
};

const RELAY = 'thub-k3x9q2.beispiel.workers.dev';

function tab(id, name, kind, status, project, extra = {}) {
  return { id, name, kind, status, project, shell: 'PowerShell', cwd: 'C:\\Projekte\\' + name, content: null, ...extra };
}

/** Die Tabs von „Zuhause“, in der Reihenfolge der Leiste. Ein Eintrag mit `tabs` ist eine Gruppe. */
function homeTabs() {
  return [
    tab('wetter', 'wetterkarte', 'claude', 'waiting', 1, { content: 'claudeAsk' }),
    {
      id: 'g-laden',
      name: 'Laden',
      collapsed: false,
      selected: 'api',
      tabs: [
        tab('api', 'api', 'claude', 'working', 2, { content: 'claudeWork', cwd: 'C:\\Projekte\\laden\\api' }),
        tab('web', 'web', 'terminal', 'processes', 2, { content: 'dev', cwd: 'C:\\Projekte\\laden\\web' }),
        tab('db', 'db', 'terminal', 'idle', 2, { content: 'ps', cwd: 'C:\\Projekte\\laden' }),
      ],
    },
    tab('notizen', 'notizen', 'claude', 'finished', 3, { content: 'claudeDone' }),
    tab('home', 'Benutzerordner', 'terminal', 'idle', 0, { content: 'psHome', cwd: 'C:\\Users\\mara' }),
    {
      id: 'g-kunde',
      name: 'Kunde',
      collapsed: true,
      selected: 'portal',
      tabs: [
        tab('portal', 'portal', 'claude', 'paused', 5, { content: 'paused', cwd: 'C:\\Projekte\\kundenportal' }),
        tab('abrechnung', 'abrechnung', 'terminal', 'idle', 5, { content: 'psHome', cwd: 'C:\\Projekte\\kundenportal\\abrechnung' }),
      ],
    },
    tab('import', 'import', 'claude', 'error', 6, { content: 'claudeError' }),
    tab('auswertung', 'auswertung', 'claude', 'paused', 4, { content: 'paused' }),
  ];
}

function officeTabs() {
  return [
    tab('bericht', 'quartalsbericht', 'claude', 'finished', 7, { content: 'claudeDone' }),
    tab('server', 'server', 'terminal', 'processes', 8, { content: 'dev' }),
    tab('buero-home', 'Benutzerordner', 'terminal', 'idle', 0, { content: 'psHome', cwd: 'C:\\Users\\mara' }),
  ];
}

/** Ein dritter Rechner, der im Prototyp neu gekoppelt wird. */
function workshopTabs() {
  return [
    tab('messung', 'messstation', 'claude', 'working', 4, { content: 'claudeWork' }),
    tab('werk-home', 'Benutzerordner', 'terminal', 'idle', 0, { content: 'psHome', cwd: 'C:\\Users\\mara' }),
  ];
}

function longNameTabs() {
  return [
    tab('l1', 'kundenportal-migration-auf-die-neue-datenbank-und-auswertung-viertes-quartal', 'claude', 'waiting', 5, { content: 'claudeAsk' }),
    {
      id: 'g-lang',
      name: 'Zusammenarbeit mit der Agentur für das neue Erscheinungsbild',
      collapsed: false,
      selected: 'l2',
      tabs: [
        tab('l2', 'erscheinungsbild-komponenten-bibliothek-storybook', 'claude', 'working', 3, { content: 'claudeWork' }),
        tab('l3', 'C:\\Projekte\\agentur\\erscheinungsbild\\pakete\\symbole\\quellen', 'terminal', 'processes', 3, { content: 'dev' }),
      ],
    },
    tab('l4', 'Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichen', 'claude', 'finished', 4, { content: 'claudeDone' }),
    tab('l5', 'x', 'terminal', 'idle', 0, { content: 'psHome' }),
    {
      id: 'g-lang2',
      name: 'Eine zugeklappte Gruppe mit einem ausgesprochen langen Namen',
      collapsed: true,
      selected: 'l6',
      tabs: [
        tab('l6', 'gewählter-tab-mit-einem-langen-namen-der-nicht-passt', 'claude', 'error', 6, { content: 'claudeError' }),
        tab('l7', 'zweiter', 'claude', 'waiting', 6, { content: 'claudeAsk' }),
      ],
    },
  ];
}

function manyTabs() {
  const names = ['wetterkarte', 'laden-api', 'laden-web', 'laden-db', 'notizen', 'kundenportal', 'abrechnung', 'import', 'auswertung', 'handbuch',
    'vermittler', 'symbole', 'farben', 'export', 'archiv', 'versand', 'gutschein', 'warenkorb', 'suche', 'anmeldung', 'profil', 'rechnung',
    'mahnung', 'statistik', 'karten', 'legende', 'messwerte', 'stationen', 'radar', 'prognose', 'warnungen', 'startseite'];
  const stat = ['waiting', 'working', 'processes', 'idle', 'finished', 'idle', 'idle', 'error', 'paused', 'idle', 'working', 'idle', 'idle',
    'waiting', 'idle', 'idle', 'processes', 'idle', 'finished', 'idle', 'idle', 'working', 'idle', 'idle', 'idle', 'waiting', 'idle', 'idle',
    'idle', 'paused', 'idle', 'idle'];
  const flat = names.map((n, i) => {
    const kind = ['processes'].includes(stat[i]) || (stat[i] === 'idle' && i % 3 === 0) ? 'terminal' : 'claude';
    const content = { waiting: 'claudeAsk', working: 'claudeWork', processes: 'dev', finished: 'claudeDone', error: 'claudeError', paused: 'paused' }[stat[i]]
      || (kind === 'claude' ? 'claudeDone' : 'psHome');
    return tab('m' + i, n, kind, stat[i], (i % 8) + 1, { content });
  });
  const out = flat.slice(0, 4);
  out.push({ id: 'g-m1', name: 'Kunde', collapsed: false, selected: 'm5', tabs: flat.slice(4, 10) });
  out.push(...flat.slice(10, 16));
  out.push({ id: 'g-m2', name: 'Laden', collapsed: false, selected: 'm16', tabs: flat.slice(16, 23) });
  out.push({ id: 'g-m3', name: 'Wetter', collapsed: true, selected: 'm25', tabs: flat.slice(23, 31) });
  out.push(flat[31]);
  return out;
}

/**
 * Die gekoppelten Rechner. `control`: wer die Tabs dieses Rechners steuert ('host' oder 'phone'). `locked`: Jeder
 * Rechner verlangt seine eigene Freischaltung; im Prototyp ist „Zuhause“ schon freigeschaltet.
 */
function makeMachines() {
  return {
    zuhause: {
      id: 'zuhause', name: 'Zuhause', conn: 'connected', control: 'host', locked: false, order: homeTabs(),
      usage: { account: 'Privat', session: 38, sessionReset: '15:40', week: 21, weekReset: 'Mo 09:00', stand: '09:38', standTab: 'api' },
      size: { cols: 118, rows: 34 },
    },
    buero: {
      id: 'buero', name: 'Büro', conn: 'connected', control: 'host', locked: true, order: officeTabs(),
      usage: { account: 'Firma', session: 92, sessionReset: '11:20', week: 64, weekReset: 'Do 08:00', stand: '09:12', standTab: 'quartalsbericht' },
      size: { cols: 140, rows: 40 },
    },
    notebook: {
      id: 'notebook', name: 'Notebook', conn: 'notShared', control: 'host', locked: true, order: [],
      usage: null,
      size: { cols: 100, rows: 30 },
    },
  };
}

function makeWorkshop() {
  return {
    id: 'werkstatt', name: 'Werkstatt', conn: 'connected', control: 'host', locked: true, order: workshopTabs(),
    usage: { account: 'Privat', session: 38, sessionReset: '15:40', week: 21, weekReset: 'Mo 09:00', stand: '09:40', standTab: 'messstation' },
    size: { cols: 120, rows: 30 },
  };
}

/** Zuletzt benutzte Ordner von „Zuhause“ für „Neuer Tab“. */
const RECENT_FOLDERS = ['C:\\Projekte\\wetterkarte', 'C:\\Projekte\\laden', 'C:\\Projekte\\kundenportal', 'C:\\Projekte\\notizen', 'C:\\Users\\mara'];
const SHELLS = ['PowerShell', 'Eingabeaufforderung', 'Git Bash', 'Ubuntu (WSL)'];

/** Modell und Kosten je Claude-Tab (Handbuch „Fuss der Seitenleiste“). */
const TAB_USAGE = {
  default: { model: 'Opus 5.6', effort: 'high', cost: '$4.12' },
  api: { model: 'Sonnet 5.6', effort: 'medium', cost: '$1.37' },
  notizen: { model: 'Haiku 5.5', effort: '', cost: '$0.21' },
};
