import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MenuEntry } from '../../src/renderer/popup/Menu';
import type { PaletteContext, PaletteGroup, PaletteItem } from '../../src/renderer/palette/paletteEntries';
import { PROJECT_COLOR_COUNT, PROJECT_COLOR_NAMES } from '../../src/shared/projectColors';
import type { GroupSnapshot, ResolvedTheme, TabSnapshot, THubApi, WorkspaceCommand } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Farbe pro Projekt in der Oberfläche (Ticket 75): die Palette in tokens.css (keine Statusfarbe, gut zu unterscheiden,
// lesbar auf jeder Fläche eines Tabs), in der Tab-Leiste die Linie am Tab und am Gruppen-Tab und die Marke in der Liste
// einer Gruppe, in der Seitenleiste (Ticket 77) der Streifen an den Zeilen und an einer zugeklappten Gruppe, die Zeile
// im Tooltip und die Wahl im Rechtsklick-Menü und in der Befehlspalette. Ohne Fenster: Der Rechner, dessen Tabs die
// Oberfläche zeigt, und `window.thub` sind nachgemacht.

const sent: WorkspaceCommand[] = [];
const fakeApi: Partial<THubApi> = {
  send: (command) => void sent.push(command),
  loadRecentDirs: async () => [],
  loadClosedTabs: async () => [],
};
vi.stubGlobal('window', { thub: fakeApi });
const computer = fakeComputer('own', { onSend: (command) => void sent.push(command) });

// Erst jetzt laden; `window.thub` ist ab hier nachgemacht.
const { SideGroupHead, SideTabRow } = await import('../../src/renderer/tabs/sidebar/SideRows');
const { Tab } = await import('../../src/renderer/tabs/Tab');
const { GroupTab } = await import('../../src/renderer/tabs/GroupTab');
const { groupListEntries } = await import('../../src/renderer/tabs/groupMenu');
const { tabMenuEntries } = await import('../../src/renderer/tabs/tabMenu');
const { tabTipRows } = await import('../../src/renderer/tabs/TabTip');
const { groupTipRows } = await import('../../src/renderer/tabs/groupLabels');
const { projectColorEntries } = await import('../../src/renderer/tabs/projectColor');
const { colorGroups, rootGroups } = await import('../../src/renderer/palette/paletteEntries');

function tab(id: string, name: string, overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id,
    name,
    shellId: 'cmd',
    shellName: 'cmd',
    cwd: `C:\\code\\${name}`,
    process: 'running',
    kind: 'terminal',
    status: 'idle',
    paused: false,
    ...overrides,
  };
}

const WEB = tab('w', 'web', { project: { folder: 'C:\\code\\web', name: 'web', color: 3, manual: false } });
const API = tab('a', 'api', { project: { folder: 'C:\\code\\api', name: 'api', color: 6, manual: true } });
const HOME = tab('h', 'anna', { cwd: 'C:\\Users\\anna' });
const TASKS = tab('t', 'Aufgaben', { special: 'tasks', kind: 'claude' });

// ---------- Palette ----------

const CSS = readFileSync(new URL('../../src/renderer/styles/tokens.css', import.meta.url), 'utf8');

/** Design-Variablen eines Designs aus tokens.css. */
function tokens(theme: ResolvedTheme): Record<string, string> {
  const block = new RegExp(`:root\\[data-theme='${theme}'\\]\\s*\\{([^}]*)\\}`).exec(CSS);
  if (!block) throw new Error(`Block ${theme} fehlt in tokens.css`);
  return Object.fromEntries([...block[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

type Rgba = [number, number, number, number];

/** Eine Farbe aus tokens.css: `#rrggbb`, `rgba(r, g, b, a)` oder `var(--name)`. */
function color(value: string, all: Record<string, string>): Rgba {
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  if (ref) return color(all[ref[1]], all);
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as Rgba;
  const rgba = /^rgba?\(([^)]+)\)$/.exec(value);
  if (rgba) {
    const [r, g, b, a = 1] = rgba[1].split(',').map((p) => Number(p.trim()));
    return [r, g, b, a];
  }
  throw new Error(`Keine Farbe: ${value}`);
}

/** `top` über `bottom` gemischt. */
function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top[3];
  return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1) as Rgba;
}

const linear = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

function contrast(a: Rgba, b: Rgba): number {
  const lum = ([r, g, bl]: Rgba) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(bl);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function lab([r, g, b]: Rgba): [number, number, number] {
  const [R, G, B] = [linear(r), linear(g), linear(b)];
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** Farbabstand nach CIEDE2000. */
function deltaE2000(c1: Rgba, c2: Rgba): number {
  const [L1, a1, b1] = lab(c1);
  const [L2, a2, b2] = lab(c2);
  const rad = Math.PI / 180;
  const Cbar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const [a1p, a2p] = [(1 + G) * a1, (1 + G) * a2];
  const [C1p, C2p] = [Math.hypot(a1p, b1), Math.hypot(a2p, b2)];
  const hue = (b: number, a: number) => (b === 0 && a === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const [h1p, h2p] = [hue(b1, a1p), hue(b2, a2p)];
  let dh = 0;
  if (C1p * C2p !== 0) dh = h2p - h1p > 180 ? h2p - h1p - 360 : h2p - h1p < -180 ? h2p - h1p + 360 : h2p - h1p;
  const dL = L2 - L1;
  const dC = C2p - C1p;
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh / 2) * rad);
  const Lbar = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbar = h1p + h2p;
  if (C1p * C2p !== 0) hbar = (Math.abs(h1p - h2p) > 180 ? hbar + (hbar < 360 ? 360 : -360) : hbar) / 2;
  const T =
    1 -
    0.17 * Math.cos((hbar - 30) * rad) +
    0.24 * Math.cos(2 * hbar * rad) +
    0.32 * Math.cos((3 * hbar + 6) * rad) -
    0.2 * Math.cos((4 * hbar - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hbar - 275) / 25) ** 2));
  const RC = 2 * Math.sqrt(Cbarp ** 7 / (Cbarp ** 7 + 25 ** 7));
  const SL = 1 + (0.015 * (Lbar - 50) ** 2) / Math.sqrt(20 + (Lbar - 50) ** 2);
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2 * dTheta * rad) * RC;
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

/** Die Farben, mit denen eine Projekt-Farbe nicht verwechselbar sein darf: der Status und der neutrale Balken. */
const STATUS_TOKENS = ['--st-working', '--st-waiting', '--st-processes', '--st-finished', '--st-paused', '--st-error', '--accent'];

/** Die Flächen, auf denen der Streifen liegt: Tab ruhend, überfahren und angezeigt, auch beim entfernten Rechner. */
function tabSurfaces(t: Record<string, string>): Record<string, Rgba> {
  const surfaces: Record<string, Rgba> = {};
  for (const [bar, base] of [['eigen', '--win-solid'], ['entfernt', '--titlebar-remote']] as const) {
    for (const surface of ['--tab-bg', '--tab-hover', '--tab-active-bg']) {
      surfaces[`${surface} (${bar})`] = over(color(t[surface], t), color(t[base], t));
    }
  }
  surfaces['--menu-bg'] = color(t['--menu-bg'], t);
  return surfaces;
}

describe('Palette in tokens.css', () => {
  it.each(['dark', 'light'] as const)('%s: acht Farben, keine gleicht einer Statusfarbe, alle gut zu unterscheiden', (theme) => {
    const t = tokens(theme);
    const palette = Array.from({ length: PROJECT_COLOR_COUNT }, (_, i) => t[`--project-${i + 1}`]);
    expect(PROJECT_COLOR_NAMES).toHaveLength(8);
    expect(palette.every((v) => /^#[0-9a-f]{6}$/i.test(v))).toBe(true);
    expect(t[`--project-${PROJECT_COLOR_COUNT + 1}`]).toBeUndefined();

    for (const [i, value] of palette.entries()) {
      for (const status of STATUS_TOKENS) {
        expect(deltaE2000(color(value, t), color(t[status], t)), `${PROJECT_COLOR_NAMES[i]} ↔ ${status}`).toBeGreaterThanOrEqual(17);
      }
      for (const [j, other] of palette.entries()) {
        if (j <= i) continue;
        expect(deltaE2000(color(value, t), color(other, t)), `${PROJECT_COLOR_NAMES[i]} ↔ ${PROJECT_COLOR_NAMES[j]}`).toBeGreaterThanOrEqual(17);
      }
    }
  });

  it.each(['dark', 'light'] as const)('%s: als Streifen mindestens 3 : 1 auf jeder Fläche eines Tabs und im Menü', (theme) => {
    const t = tokens(theme);
    for (let i = 0; i < PROJECT_COLOR_COUNT; i++) {
      for (const [surface, rgb] of Object.entries(tabSurfaces(t))) {
        expect(contrast(color(t[`--project-${i + 1}`], t), rgb), `${PROJECT_COLOR_NAMES[i]} auf ${surface}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

// ---------- Linie am Tab und am Gruppen-Tab der Tab-Leiste ----------

function renderTab(t: TabSnapshot, active = false): string {
  return renderToStaticMarkup(
    createElement(Tab, {
      tab: t,
      active,
      renaming: false,
      dragging: false,
      onActivate: vi.fn(),
      onClose: vi.fn(),
      onStartRename: vi.fn(),
      onFinishRename: vi.fn(),
      onHover: vi.fn(),
      onPointerDown: vi.fn(),
      onContextMenu: vi.fn(),
    }),
  );
}

function renderGroup(group: GroupSnapshot, members: TabSnapshot[]): string {
  return renderToStaticMarkup(
    createElement(GroupTab, {
      group,
      selected: members.find((t) => t.id === group.selectedTabId)!,
      members,
      active: true,
      renaming: null,
      dragging: false,
      dropTarget: false,
      listOpen: false,
      onClick: vi.fn(),
      onToggleList: vi.fn(),
      onStartRename: vi.fn(),
      onFinishRename: vi.fn(),
      onHover: vi.fn(),
      onPointerDown: vi.fn(),
      onContextMenu: vi.fn(),
    }),
  );
}

/** Die Linie im HTML eines Tabs: ihre Farbe, oder `null` ohne Linie. */
function line(html: string): string | null {
  const found = /<span class="tab-project" data-color="(\d)" style="--project:var\(--project-(\d)\)"/.exec(html);
  if (!found) {
    expect(html).not.toContain('tab-project');
    return null;
  }
  expect(Number(found[2])).toBe(Number(found[1]) + 1);
  return found[1];
}

describe('Linie am Tab der Tab-Leiste', () => {
  it('ein Tab mit Projekt trägt die Linie in dessen Farbe, aktiv wie ruhend', () => {
    expect(line(renderTab(WEB))).toBe('3');
    expect(line(renderTab(API, true))).toBe('6');
    expect(renderTab(API, true)).toMatch(/^<div class="tab active has-project"/);
  });

  it('ein Tab ohne Projekt und der Aufgaben-Tab haben keine Linie', () => {
    expect(line(renderTab(HOME))).toBeNull();
    expect(line(renderTab(TASKS, true))).toBeNull();
    expect(renderTab(HOME)).toMatch(/^<div class="tab"/);
  });

  it('der Gruppen-Tab trägt die Farbe seines gewählten Tabs, nach einem Wechsel die neue', () => {
    const group: GroupSnapshot = { id: 'g', name: 'Kunde', tabIds: ['w', 'a', 'h'], selectedTabId: 'w', status: 'idle', dot: 'none' };
    const members = [WEB, API, HOME];
    expect(line(renderGroup(group, members))).toBe('3');
    expect(line(renderGroup({ ...group, selectedTabId: 'a' }, members))).toBe('6');
    expect(line(renderGroup({ ...group, selectedTabId: 'h' }, members))).toBeNull();
    expect(renderGroup(group, members)).toMatch(/^<div class="tab group active has-project"/);
  });

  it('vor jedem Tab der Liste einer Gruppe eine Marke in der Farbe seines Projekts, ohne Projekt keine', () => {
    const group: GroupSnapshot = { id: 'g', name: 'Kunde', tabIds: ['w', 'h'], selectedTabId: 'w', status: 'idle', dot: 'none' };
    const entries = groupListEntries(computer, group, [WEB, HOME], 'w', vi.fn());
    expect(item(entries, 'web')?.mark).toBe('var(--project-4)');
    expect(item(entries, 'anna')?.mark).toBeUndefined();
  });
});

// ---------- Streifen an den Zeilen der Seitenleiste (Ticket 77) ----------

function renderRow(t: TabSnapshot, active = false): string {
  return renderToStaticMarkup(
    createElement(SideTabRow, {
      tab: t,
      entry: 0,
      active,
      renaming: false,
      dragging: false,
      dropTarget: false,
      closable: true,
      onActivate: vi.fn(),
      onClose: vi.fn(),
      onStartRename: vi.fn(),
      onFinishRename: vi.fn(),
      onHover: vi.fn(),
      onPointerDown: vi.fn(),
      onContextMenu: vi.fn(),
    }),
  );
}

/** Die zugeklappte Kopfzeile einer Gruppe; aufgeklappt trägt jeder Tab darunter seinen eigenen Streifen. */
function renderHead(group: GroupSnapshot, members: TabSnapshot[]): string {
  return renderToStaticMarkup(
    createElement(SideGroupHead, {
      group,
      selected: members.find((t) => t.id === group.selectedTabId)!,
      entry: 0,
      open: false,
      active: true,
      renaming: null,
      dropTarget: false,
      onClick: () => 'toggle' as const,
      onToggle: vi.fn(),
      onStartRename: vi.fn(),
      onFinishRename: vi.fn(),
      onHover: vi.fn(),
      onPointerDown: vi.fn(),
      onContextMenu: vi.fn(),
    }),
  );
}

/** Der Streifen im HTML einer Zeile: seine Farbe, oder `null` ohne Streifen. */
function stripe(html: string): string | null {
  const found = /<span class="side-stripe" data-color="(\d)" style="--project:var\(--project-(\d)\)"/.exec(html);
  if (!found) {
    expect(html).not.toContain('side-stripe');
    return null;
  }
  expect(Number(found[2])).toBe(Number(found[1]) + 1);
  return found[1];
}

describe('Streifen in der Seitenleiste', () => {
  it('ein Tab mit Projekt trägt den Streifen in dessen Farbe, angezeigt wie ruhend', () => {
    expect(stripe(renderRow(WEB))).toBe('3');
    expect(stripe(renderRow(API, true))).toBe('6');
    expect(renderRow(API, true)).toMatch(/^<div class="side-row side-tab active has-project"/);
  });

  it('ein Tab ohne Projekt und der Aufgaben-Tab haben keinen Streifen', () => {
    expect(stripe(renderRow(HOME))).toBeNull();
    expect(stripe(renderRow(TASKS, true))).toBeNull();
    expect(renderRow(HOME)).toMatch(/^<div class="side-row side-tab"/);
  });

  it('eine zugeklappte Gruppe trägt die Farbe ihres gewählten Tabs, nach einem Wechsel die neue', () => {
    const group: GroupSnapshot = { id: 'g', name: 'Kunde', tabIds: ['w', 'a', 'h'], selectedTabId: 'w', status: 'idle', dot: 'none' };
    const members = [WEB, API, HOME];
    expect(stripe(renderHead(group, members))).toBe('3');
    expect(stripe(renderHead({ ...group, selectedTabId: 'a' }, members))).toBe('6');
    expect(stripe(renderHead({ ...group, selectedTabId: 'h' }, members))).toBeNull();
    expect(renderHead(group, members)).toMatch(/^<div class="side-row side-head closed active"/);
  });
});

// ---------- Menüs, Tooltip und Befehlspalette ----------

function item(entries: readonly MenuEntry[], label: string): Extract<MenuEntry, { kind: 'item' }> | undefined {
  return entries.find((e): e is Extract<MenuEntry, { kind: 'item' }> => e.kind === 'item' && e.label === label);
}

describe('Rechtsklick-Menü am Tab', () => {
  it('„Farbe des Projekts ▸“ steht nach „Duplizieren“ und öffnet das Menü mit den Farben', () => {
    const open = vi.fn();
    const entries = tabMenuEntries(computer, WEB, [], vi.fn(), { onProjectColor: open });
    const labels = entries.map((e) => (e.kind === 'item' ? e.label : e.kind));
    expect(labels.slice(0, 4)).toEqual(['Umbenennen', 'Duplizieren', 'Farbe des Projekts', 'separator']);
    const entry = item(entries, 'Farbe des Projekts')!;
    expect(entry.submenu).toBe(true);
    entry.run();
    expect(open).toHaveBeenCalledOnce();
  });

  it('der Eintrag fehlt bei Tabs ohne Projekt, beim Aufgaben-Tab und beim nur Ansehen', () => {
    const onProjectColor = vi.fn();
    expect(item(tabMenuEntries(computer, HOME, [], vi.fn(), { onProjectColor }), 'Farbe des Projekts')).toBeUndefined();
    // Auch wenn der Aufgaben-Tab ein Projekt nennen würde.
    const tasks = { ...TASKS, project: WEB.project };
    expect(item(tabMenuEntries(computer, tasks, [], vi.fn(), { onProjectColor }), 'Farbe des Projekts')).toBeUndefined();
    expect(item(tabMenuEntries(computer, WEB, [], vi.fn(), { onProjectColor, viewOnly: true }), 'Farbe des Projekts')).toBeUndefined();
    expect(item(tabMenuEntries(computer, WEB, [], vi.fn()), 'Farbe des Projekts')).toBeUndefined();
  });

  it('das Menü mit den Farben: acht Farben und „Automatisch“, der Befehl geht an den Rechner des Tabs', () => {
    const remote = fakeComputer('zuhause', { remote: true });
    const automatic = projectColorEntries(remote, WEB);
    expect(automatic.filter((e) => e.kind === 'item').map((e) => e.kind === 'item' && e.label)).toEqual([...PROJECT_COLOR_NAMES, 'Automatisch']);
    expect(item(automatic, 'Automatisch')?.checked).toBe(true);
    expect(item(automatic, 'Limette')).toMatchObject({ checked: false, badge: 'jetzt' });

    item(automatic, 'Rosa')!.run();
    item(automatic, 'Automatisch')!.run();
    expect(remote.sent).toEqual([
      { type: 'setProjectColor', tabId: 'w', color: 4 },
      { type: 'setProjectColor', tabId: 'w', color: null },
    ]);

    const manual = projectColorEntries(remote, API);
    expect(item(manual, 'Braun')?.checked).toBe(true);
    expect(item(manual, 'Automatisch')?.checked).toBe(false);
    expect(projectColorEntries(remote, HOME)).toEqual([]);
  });
});

describe('Tooltips', () => {
  it('die Tooltips nennen das Projekt in einer Zeile, ohne Projekt keine', () => {
    expect(tabTipRows(WEB)).toContainEqual({ label: 'Projekt', value: 'web' });
    expect(tabTipRows(HOME).map((r) => r.label)).not.toContain('Projekt');
    const group: GroupSnapshot = { id: 'g', name: 'Kunde', tabIds: ['a', 'w'], selectedTabId: 'a', status: 'idle', dot: 'none' };
    expect(groupTipRows(group, API, [API, WEB])).toContainEqual({ label: 'Projekt', value: 'api' });
  });
});

describe('Befehlspalette', () => {
  function palette(tabs: TabSnapshot[], activeTabId: string, viewOnly = false): PaletteGroup[] {
    const ctx: PaletteContext = {
      computer,
      tabs,
      groups: [],
      activeTabId,
      startRename: vi.fn(),
      startRenameGroup: vi.fn(),
      openSettings: vi.fn(),
      openShortcuts: vi.fn(),
      keepAwake: { on: false, mode: 'system' },
      tabLayout: 'tabbar',
      viewOnly,
    };
    return rootGroups(ctx);
  }

  function command(groups: PaletteGroup[], label: string): PaletteItem | undefined {
    return groups.find((g) => g.title === 'Befehle')?.items.find((i) => i.label === label);
  }

  it('„Farbe des Projekts …“ für den aktiven Tab mit Projekt öffnet die Liste der Farben', () => {
    expect(command(palette([WEB, HOME], 'w'), 'Farbe des Projekts …')).toMatchObject({ opens: 'colors', swatch: 3 });
    expect(command(palette([WEB, HOME], 'h'), 'Farbe des Projekts …')).toBeUndefined();
    expect(command(palette([WEB, TASKS], 't'), 'Farbe des Projekts …')).toBeUndefined();
    expect(command(palette([WEB], 'w', true), 'Farbe des Projekts …')).toBeUndefined();
  });

  it('die Liste der Farben wählt wie das Menü, für alle Tabs des Projekts', () => {
    const [group] = colorGroups(computer, API);
    expect(group.title).toBe('Projekt „api“');
    expect(group.items.map((i) => i.label)).toEqual([...PROJECT_COLOR_NAMES, 'Automatisch']);
    expect(group.items[6]).toMatchObject({ swatch: 6, detail: 'gewählt' });
    sent.length = 0;
    group.items[0].run?.();
    group.items[8].run?.();
    expect(sent).toEqual([
      { type: 'setProjectColor', tabId: 'a', color: 0 },
      { type: 'setProjectColor', tabId: 'a', color: null },
    ]);
    expect(colorGroups(computer, HOME)[0].items).toEqual([]);
  });
});
