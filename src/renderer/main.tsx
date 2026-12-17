// Einstieg der React-Oberfläche. CSS-Imports bündelt esbuild nach dist/renderer/renderer.css.
import '@xterm/xterm/css/xterm.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/relaySetup.css';
// Fernsteuerung: gekoppelte Rechner, Koppeln, Symbol der Freigabe (Ticket 64).
import './styles/remote.css';
// Umschalter und Tabs eines entfernten Rechners (Ticket 65).
import './styles/remoteTabs.css';
// Gruppen per Ziehen bilden, ordnen und auflösen in der Tab-Leiste (Ticket 76).
import './styles/groupDrag.css';
// Tabs in einer Seitenleiste (Ticket 77), seit Ticket 80 wählbar statt der Tab-Leiste.
import './styles/sidebar.css';
import { createRoot } from 'react-dom/client';
import type { ImportOutcome } from '../shared/dataTransfer';
import { App } from './App';
import { ownComputer } from './ownComputer';
import { loadSidebarPrefs, saveSidebarPrefs, withImportedSidebar } from './tabs/sidebar/sidebarPrefs';
import { followTheme } from './theme';

/**
 * Wie der letzte Import ausging (Ticket 82), einmal nach seinem Neustart. Hat er die Seitenleiste übernommen, steht sie
 * vor dem ersten Zeichnen im `localStorage`, damit sie gleich so erscheint.
 */
async function takeImportOutcome(): Promise<ImportOutcome | null> {
  const outcome = await window.thub.loadImportOutcome().catch(() => null);
  if (outcome?.kind === 'done') saveSidebarPrefs(withImportedSidebar(loadSidebarPrefs(), ownComputer.id, outcome.sidebar));
  return outcome;
}

// Erst das Design übernehmen, dann zeichnen, damit Oberfläche und Terminals gleich im richtigen
// Design erscheinen. Bis dahin zeigt das Fenster schon seine deckende Hintergrundfarbe.
void Promise.all([followTheme(), takeImportOutcome()]).then(([, importOutcome]) => {
  // Bewusst ohne StrictMode: Er würde jede Terminal-Ansicht in der Entwicklung zweimal erzeugen und
  // zweimal „bereit“ melden lassen; Ausgabe dazwischen ginge an die verworfene Ansicht.
  createRoot(document.getElementById('root')!).render(<App importOutcome={importOutcome} />);
});
