// Farbe pro Projekt in der Oberfläche (Ticket 75): in der Tab-Leiste die Linie am Tab und am Gruppen-Tab und die Marke
// in der Liste einer Gruppe, die Zeile „Projekt“ in den Tooltips, das Farbfeld und die Wahl der Farbe im
// Rechtsklick-Menü und in der Befehlspalette. Den Streifen an den Zeilen der Seitenleiste zeichnet seit Ticket 77
// `SideStripe` (`tabs/sidebar/SideRows.tsx`). Projekt und Farbe bestimmt der Rechner, dem der Tab gehört
// (`TabSnapshot.project`); die Oberfläche zeigt sie mit den Design-Variablen ihres Designs (`--project-1` …
// `--project-8` in tokens.css).

import type { CSSProperties } from 'react';
import { PROJECT_COLOR_NAMES, projectColorVar } from '../../shared/projectColors';
import type { Computer, TabProject, TabSnapshot } from '../../shared/types';
import type { MenuEntry } from '../popup/Menu';
import type { TipRow } from './groupLabels';

/**
 * Die feine Linie am unteren Rand eines Tabs der Tab-Leiste in der Farbe seines Projekts, über die volle Breite seiner
 * Fläche und mit ihren runden Ecken; ohne Projekt keine. Beim Gruppen-Tab die des gewählten Tabs.
 */
export function ProjectLine({ project }: { project: TabProject | undefined }) {
  if (!project) return null;
  return (
    <span
      className="tab-project"
      data-color={project.color}
      style={{ '--project': projectColorVar(project.color) } as CSSProperties}
      aria-hidden="true"
    />
  );
}

/** Ein kleines Farbfeld, etwa vor einer Farbe im Menü „Farbe des Projekts“; `null` ist das leere Feld für „Automatisch“. */
export function ProjectSwatch({ color }: { color: number | null }) {
  if (color === null) return <span className="project-swatch auto" aria-hidden="true" />;
  return (
    <span
      className="project-swatch"
      style={{ '--project': projectColorVar(color) } as CSSProperties}
      aria-hidden="true"
    />
  );
}

/** Die Zeile „Projekt“ im Tooltip eines Tabs oder einer Gruppe: der letzte Teil des Projektordners; ohne Projekt keine. */
export function projectTipRow(tab: TabSnapshot): TipRow | null {
  return tab.project ? { label: 'Projekt', value: tab.project.name } : null;
}

/**
 * Die Marke vor einem Tab in der Liste einer Gruppe: die Farbe seines Projekts als CSS-Wert; ohne Projekt keine.
 */
export function projectMark(tab: TabSnapshot): string | undefined {
  return tab.project ? projectColorVar(tab.project.color) : undefined;
}

/** Ob sich die Farbe des Projekts dieses Tabs wählen lässt: nur mit Projekt, nie beim Aufgaben-Tab. */
export function choosesProjectColor(tab: TabSnapshot): boolean {
  return tab.project !== undefined && tab.special === undefined;
}

/**
 * „Farbe des Projekts ▸“ im Rechtsklick-Menü am Tab: öffnet an derselben Stelle das Menü mit den Farben
 * (`projectColorEntries`). Fehlt bei Tabs ohne Projekt und beim Aufgaben-Tab. Als Symbol die heutige Farbe.
 */
export function projectColorMenuEntry(tab: TabSnapshot, open: () => void): MenuEntry | null {
  if (!choosesProjectColor(tab) || !tab.project) return null;
  return {
    kind: 'item',
    label: 'Farbe des Projekts',
    icon: <ProjectSwatch color={tab.project.color} />,
    submenu: true,
    run: open,
  };
}

/**
 * Das Menü „Farbe des Projekts“: die acht Farben der Palette und „Automatisch“. Die Wahl gilt für alle Tabs des
 * Projekts; der Haken steht bei der von Hand gewählten Farbe bzw. bei „Automatisch“. Die heutige Farbe trägt, wenn sie
 * automatisch vergeben ist, das Etikett „jetzt“. Der Befehl geht an den Rechner des Tabs (Ticket 60).
 */
export function projectColorEntries(computer: Computer, tab: TabSnapshot): MenuEntry[] {
  const project = tab.project;
  if (!project || !choosesProjectColor(tab)) return [];
  const send = (color: number | null) => computer.send({ type: 'setProjectColor', tabId: tab.id, color });
  return [
    { kind: 'header', label: `Projekt „${project.name}“` },
    ...PROJECT_COLOR_NAMES.map(
      (name, color): MenuEntry => ({
        kind: 'item',
        label: name,
        icon: <ProjectSwatch color={color} />,
        checked: project.manual && project.color === color,
        ...(!project.manual && project.color === color ? { badge: 'jetzt' } : {}),
        run: () => send(color),
      }),
    ),
    { kind: 'separator' },
    {
      kind: 'item',
      label: 'Automatisch',
      icon: <ProjectSwatch color={null} />,
      checked: !project.manual,
      run: () => send(null),
    },
  ];
}
