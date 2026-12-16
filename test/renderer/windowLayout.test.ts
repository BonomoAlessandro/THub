import { createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TabLayout } from '../../src/shared/types';
import { WindowLayout } from '../../src/renderer/WindowLayout';

// Aufbau des Fensters für beide Darstellungen der Tabs (Ticket 80), ohne Fenster: was je nach Einstellung gezeichnet
// wird, und dass die Terminal-Fläche in beiden an derselben Stelle im Baum steht. Gleicher Typ und gleicher Schlüssel an
// derselben Stelle heisst für React: dieselbe Komponente, also bleiben die Terminals bei einem Wechsel samt Inhalt,
// Grösse und Fokus; nur Titelleiste, Seitenleiste und Balken kommen und gehen.

/** Ein Platzhalter für einen Teil des Fensters, im Markup als `<i data-part="…">`. */
function Part({ name }: { name: string }) {
  return createElement('i', { 'data-part': name });
}

/** Die Terminal-Fläche; dasselbe Element in beiden Darstellungen. */
const TERMINALS = createElement(Part, { key: 'own:terminals', name: 'terminals' });

function parts(withBar = true) {
  return {
    tabBar: vi.fn(() => createElement(Part, { key: 'own:tabs', name: 'tabbar' })),
    sideTitleBar: vi.fn(() => createElement(Part, { key: 'own:titlebar', name: 'side-titlebar' })),
    sidebar: vi.fn(() => createElement(Part, { key: 'own:sidebar', name: 'sidebar' })),
    usageBar: withBar ? vi.fn(() => createElement(Part, { key: 'own:usage', name: 'usage-bar' })) : null,
  };
}

function render(layout: TabLayout, p = parts()): string {
  return renderToStaticMarkup(createElement(WindowLayout, { layout, ...p, children: TERMINALS }));
}

/** Der Weg zu `target` im Baum der Elemente: je Stufe Typ und Schlüssel bzw. die Stelle unter den Kindern. */
function pathTo(node: ReactNode, target: ReactElement): string[] | null {
  if (node === target) return [];
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const rest = pathTo(node[i] as ReactNode, target);
      if (rest) return [`[${i}]`, ...rest];
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const el = node as ReactElement<{ children?: ReactNode; className?: string }>;
  const rest = pathTo(el.props.children, target);
  if (!rest) return null;
  const type = el.type === Fragment ? 'Fragment' : typeof el.type === 'string' ? `${el.type}.${el.props.className}` : 'Komponente';
  return [`${type}${el.key === null ? '' : `#${el.key}`}`, ...rest];
}

describe('Aufbau des Fensters je nach Darstellung der Tabs (Ticket 80)', () => {
  it('Tab-Leiste oben: Titelleiste mit Tabs, darunter die Terminal-Fläche und der Verbrauchsbalken', () => {
    const p = parts();
    expect(render('tabbar', p)).toBe(
      '<i data-part="tabbar"></i><div class="workbench"><div class="workpane">' +
        '<i data-part="terminals"></i><i data-part="usage-bar"></i></div></div>',
    );
    // Was die Seitenleiste braucht, entsteht gar nicht erst.
    expect(p.sideTitleBar).not.toHaveBeenCalled();
    expect(p.sidebar).not.toHaveBeenCalled();
  });

  it('in einem normalen Terminal ohne Balken; das Terminal reicht bis unten', () => {
    expect(render('tabbar', parts(false))).toBe(
      '<i data-part="tabbar"></i><div class="workbench"><div class="workpane"><i data-part="terminals"></i></div></div>',
    );
  });

  it('Seitenleiste links: Titelleiste mit dem Knopf zum Zuklappen, links die Seitenleiste, rechts die Terminal-Fläche, kein Balken', () => {
    const p = parts();
    expect(render('sidebar', p)).toBe(
      '<i data-part="side-titlebar"></i><div class="workbench"><i data-part="sidebar"></i>' +
        '<div class="workpane"><i data-part="terminals"></i></div></div>',
    );
    // Den Verbrauch zeigt der Fuss der Seitenleiste; Tab-Leiste und Balken entstehen nicht.
    expect(p.tabBar).not.toHaveBeenCalled();
    expect(p.usageBar).not.toHaveBeenCalled();
  });

  it('die Terminal-Fläche steht in beiden an derselben Stelle: React behält sie bei einem Wechsel', () => {
    const tree = (layout: TabLayout) => WindowLayout({ layout, ...parts(), children: TERMINALS });
    const inTabBar = pathTo(tree('tabbar'), TERMINALS);
    expect(inTabBar).toEqual(['Fragment', '[1]', 'div.workbench', '[1]', 'div.workpane', '[0]']);
    expect(pathTo(tree('sidebar'), TERMINALS)).toEqual(inTabBar);
  });

  it('die Titelleisten haben verschiedene Schlüssel: Beim Wechsel entsteht die neue, statt die alte umzubauen', () => {
    const first = (layout: TabLayout) => {
      const fragment = WindowLayout({ layout, ...parts(), children: TERMINALS }) as ReactElement<{ children: ReactNode[] }>;
      return fragment.props.children[0] as ReactElement;
    };
    expect([first('tabbar').key, first('sidebar').key]).toEqual(['own:tabs', 'own:titlebar']);
  });
});
