import type { MenuItemConstructorOptions } from 'electron';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEV_MENU, devMenu, FORCE_RELOAD_WITH_REMOTE } from '../../src/main/devMenu';
import { createThemeSource, followTheme, showRemoteChrome, windowChrome, type ThemedWindow } from '../../src/main/theme';
import type { ResolvedTheme, Theme } from '../../src/shared/types';

// Titelleiste eines entfernten Rechners (Ticket 65): eigene Design-Variablen hell und dunkel, dieselbe Farbe hinter den
// Fensterknöpfen von Windows, Kontrast der Schrift mindestens 4,5 : 1, keine Statusfarbe. Dazu das Menü der
// Entwicklungsversion, das Ctrl+Shift+R mit Fernsteuerung dem Umschalter überlässt.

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

/** `top` über `bottom` gemischt; das Ergebnis ist deckend, wenn `bottom` es ist. */
function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top[3];
  return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1) as Rgba;
}

function luminance([r, g, b]: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Abstand zweier Farben in CIELAB (ΔE 1976). */
function deltaE(a: Rgba, b: Rgba): number {
  const lab = ([r, g, bl]: Rgba) => {
    const lin = (c: number) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const [R, G, B] = [lin(r), lin(g), lin(bl)];
    const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
    const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
    const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27) * t / 116 + 16 / 116);
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  };
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

describe('Titelleiste eines entfernten Rechners', () => {
  it.each(['dark', 'light'] as const)('%s: eigene, deckende Farbe, auch hinter den Fensterknöpfen', (theme) => {
    const t = tokens(theme);
    expect(t['--titlebar-remote']).toMatch(/^#[0-9a-f]{6}$/i);
    expect(t['--titlebar-remote']).not.toBe(t['--win-solid']);
    const chrome = windowChrome(theme, true);
    expect(chrome.titleBarOverlay.color).toBe(t['--titlebar-remote']);
    expect(chrome.titleBarOverlay.symbolColor).toBe(t['--text']);
    // Der Hintergrund des Fensters bleibt; nur die Titelleiste wechselt.
    expect(chrome.backgroundColor).toBe(windowChrome(theme).backgroundColor);
  });

  it.each(['dark', 'light'] as const)('%s: Schrift mindestens 4,5 : 1, auch auf einem Tab', (theme) => {
    const t = tokens(theme);
    const bar = color(t['--titlebar-remote'], t);
    expect(contrast(color(t['--text'], t), bar)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color(t['--text-muted'], t), bar)).toBeGreaterThanOrEqual(4.5);
    const tab = over(color(t['--tab-bg'], t), bar);
    expect(contrast(over(color(t['--tab-fg'], t), tab), tab)).toBeGreaterThanOrEqual(4.5);
    const active = over(color(t['--tab-active-bg'], t), bar);
    expect(contrast(over(color(t['--tab-active-fg'], t), active), active)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['dark', 'light'] as const)('%s: keine der Statusfarben', (theme) => {
    const t = tokens(theme);
    const bar = color(t['--titlebar-remote'], t);
    const statuses = Object.keys(t).filter((k) => k.startsWith('--st-'));
    expect(statuses.length).toBeGreaterThanOrEqual(6);
    for (const key of statuses) expect(deltaE(bar, color(t[key], t)), key).toBeGreaterThan(25);
  });

  it('die Fensterknöpfe wechseln mit dem angezeigten Rechner und behalten die Farbe beim Wechsel des Designs', () => {
    const system = {
      shouldUseDarkColors: true,
      themeSource: 'system' as Theme,
      listener: null as (() => void) | null,
      on(_event: 'updated', listener: () => void) {
        this.listener = listener;
      },
    };
    const source = createThemeSource(system);
    let overlay: { color?: string; symbolColor?: string } = {};
    const win: ThemedWindow = {
      isDestroyed: () => false,
      setBackgroundColor: () => undefined,
      setTitleBarOverlay: (options) => (overlay = { ...overlay, ...options }),
      webContents: { send: () => undefined },
    };
    let remote = false;
    followTheme(win, source, () => remote);

    remote = true;
    showRemoteChrome(win, source.current(), remote);
    expect(overlay.color).toBe(tokens('dark')['--titlebar-remote']);
    source.setChoice('light');
    expect(overlay.color).toBe(tokens('light')['--titlebar-remote']);
    remote = false;
    showRemoteChrome(win, source.current(), remote);
    expect(overlay.color).toBe(tokens('light')['--win-solid']);
  });
});

describe('Menü der Entwicklungsversion mit Fernsteuerung', () => {
  /** Alle Einträge des Menüs, auch die in Untermenüs. */
  function allItems(items: MenuItemConstructorOptions[]): MenuItemConstructorOptions[] {
    return items.flatMap((item) => [
      item,
      ...(Array.isArray(item.submenu) ? allItems(item.submenu as MenuItemConstructorOptions[]) : []),
    ]);
  }

  it('„Neu laden erzwingen“ bekommt ein anderes Kürzel als Ctrl+Shift+R; sonst bleibt alles', () => {
    const items = allItems(devMenu(true));
    const forceReload = items.find((item) => item.role === 'forceReload');
    expect(forceReload?.accelerator).toBe(FORCE_RELOAD_WITH_REMOTE);
    expect(FORCE_RELOAD_WITH_REMOTE.toLowerCase().replace(/\s/g, '')).not.toMatch(/^(ctrl|cmdorctrl|commandorcontrol)\+shift\+r$/);
    expect(items.filter((item) => item.accelerator).map((item) => item.role)).toEqual(['forceReload']);
    expect(items.map((item) => item.role)).toEqual(allItems(DEV_MENU).map((item) => item.role));
    // Ohne Fernsteuerung wie bisher.
    expect(allItems(devMenu(false)).filter((item) => item.accelerator)).toEqual([]);
  });
});
