import type { ReactNode } from 'react';
import type { TabLayout } from '../shared/types';

interface WindowLayoutProps {
  /** Wie das Fenster die Tabs zeigt (Ticket 80, `Settings.tabLayout` des eigenen Rechners). */
  layout: TabLayout;
  /** Die Titelleiste mit den Tabs (`TabBar`); nur mit der Tab-Leiste gezeichnet. */
  tabBar(): ReactNode;
  /** Die Titelleiste über der Seitenleiste (`SideTitleBar`); nur mit der Seitenleiste gezeichnet. */
  sideTitleBar(): ReactNode;
  /** Die Seitenleiste samt Fuss (`Sidebar`); nur mit der Seitenleiste gezeichnet. */
  sidebar(): ReactNode;
  /** Der Verbrauchsbalken (`UsageBar`), wenn der angezeigte Tab einer hat; nur mit der Tab-Leiste gezeichnet. */
  usageBar: (() => ReactNode) | null;
  /** Die Terminal-Fläche des eigenen Rechners und die eines entfernten. */
  children: ReactNode;
}

/**
 * Der Aufbau des Fensters für beide Darstellungen der Tabs (Ticket 80):
 * - **Tab-Leiste oben:** die Titelleiste mit den Tabs, darunter die Terminal-Fläche, in Claude-Tabs ganz unten der
 *   Verbrauchsbalken, wie bis Version 0.10.0;
 * - **Seitenleiste links** (Ticket 77): die Titelleiste mit dem Knopf zum Zuklappen, darunter links die Seitenleiste
 *   samt Fuss, rechts die Terminal-Fläche.
 *
 * Die Terminal-Fläche steht in beiden an derselben Stelle im Baum (`.workbench` > `.workpane`, davor ein leerer Platz
 * statt der Seitenleiste): So behält React sie bei einem Wechsel, und die Terminals behalten Inhalt, Grösse und Fokus.
 * Nur Titelleiste, Seitenleiste und Balken kommen und gehen. Gezeichnet wird nur, was die Darstellung zeigt.
 */
export function WindowLayout({ layout, tabBar, sideTitleBar, sidebar, usageBar, children }: WindowLayoutProps) {
  const side = layout === 'sidebar';
  return (
    <>
      {side ? sideTitleBar() : tabBar()}
      <div className="workbench">
        {side ? sidebar() : null}
        <div className="workpane">
          {children}
          {!side && usageBar ? usageBar() : null}
        </div>
      </div>
    </>
  );
}
