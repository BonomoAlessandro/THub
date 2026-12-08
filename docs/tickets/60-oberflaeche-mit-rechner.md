# 60 – Umbau: Die Oberfläche bekommt ihren Rechner hineingereicht

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: –
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07, Vorarbeit für den Umschalter.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), „Oberfläche“ → „Quelle statt globaler Schnittstelle“, „Zwei Arbeitsflächen“, „Immer vom eigenen Rechner“

## Ziel

Heute greift fast jedes Modul der Oberfläche direkt auf `window.thub` zu. Damit kann sie nur den einen, eigenen Rechner zeigen. Nach diesem Umbau bekommt alles, was Tabs zeigt oder bedient, seinen Rechner hineingereicht. Es gibt weiterhin nur einen Rechner, und für den Nutzer ändert sich nichts. Ticket 65 setzt danach einen zweiten ein, ohne diese Module noch einmal anzufassen.

## Was gebaut wird

1. **Schnittstelle eines Rechners** (Typ in `src/shared/`): was eine Tab-Oberfläche vom Rechner braucht, also Schnappschuss, Ereignisse, Befehle, zuletzt benutzte Ordner und zuletzt geschlossene Tabs. Dazu Angaben über den Rechner: Kennung, Name, eigener oder entfernter. `window.thub` erfüllt sie für den eigenen Rechner; seine Kennung und sein Name („Dieser Rechner“) sind vorerst feste Werte in der Oberfläche.
2. **Schnittstelle des eigenen Rechners**, getrennt davon: Zwischenablage, Links öffnen, Ordner-Dialog, Explorer, Version, Design. Sie gehört immer zum Rechner, an dem man sitzt.
3. **Welche Module den Rechner bekommen:** Tab-Leiste samt Menüs für Tab, Gruppe und neuen Tab, Befehle und Tastenkürzel zu Tabs, die Tab-Einträge der Befehlspalette, Terminal-Fläche und Terminal-Ansicht, Verbrauchsbalken, die Hinweise zu Tabs und die Rückfrage vor dem Schliessen.
4. **Welche beim eigenen Rechner bleiben:** Einstellungen, Aufgaben samt Erinnerungen und Kurzmeldung, Wachhalten, Design, Schriftgrösse, Version.
5. **Zustand pro Rechner:** Der Hook, der die Anzeige mit dem Kern im Gleichstand hält, arbeitet für einen hineingereichten Rechner. Das Verzeichnis der Terminal-Ansichten gilt pro Rechner, damit gleiche Tab-Kennungen zweier Rechner sich nie treffen.
6. **Fenster-Meldungen** (Vordergrund, sichtbar) gehen an den eigenen Rechner wie heute; die Stelle ist so gebaut, dass später auch ein entfernter sie bekommt.
7. **Doku:** `docs/entwicklung.md` (Aufbau der Oberfläche: welche Schnittstelle wozu).

## Akzeptanzkriterien

- [ ] In den Modulen aus Punkt 3 kommt `window.thub` nicht mehr vor. Ein Test prüft das an den Quelldateien, damit es so bleibt.
- [ ] Die bisherigen Tests laufen weiter. Geändert sind daran nur die Stellen, an denen eine Schnittstelle hineingereicht statt global nachgemacht wird; keine Erwartung ändert sich.
- [ ] Ein Test mit zwei nachgemachten Rechnern nebeneinander: Ein Befehl aus dem Tab-Menü, der Palette und einem Tastenkürzel geht an den Rechner, dessen Tabs gezeigt werden, und nur an ihn.
- [ ] Zwei Ansichten mit derselben Tab-Kennung auf verschiedenen Rechnern bekommen nur die Ausgabe ihres Rechners.
- [ ] In der Test-App über CDP, vor und nach dem Umbau gleich: Tab öffnen, umbenennen, gruppieren, verschieben, schliessen mit Rückfrage, wieder öffnen; Palette; Schriftgrösse; Aufgaben-Tab; Verbrauchsbalken eines Claude-Tabs; Neustart mit wiederhergestelltem Verlauf.
- [ ] Die Kanäle zwischen Hauptprozess und Oberfläche und das Verhalten des Workspace-Kerns sind unverändert.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Keine eigene; THub verhält sich wie vorher.

## Hinweise

- **Ausserhalb dieses Tickets:** ein zweiter Rechner, Umschalter, jede sichtbare Änderung; der Workspace-Kern (61).
- Keine Gelegenheit für andere Umbauten. Je kleiner der Unterschied, desto leichter das Review.
- Das laufende Ticket 58 ändert dieselbe Terminal-Fläche; nacheinander zusammenführen.
- Fundstellen:
  - `const api = window.thub` in `src/renderer/`: `commands.ts`, `useWorkspace.ts`, `theme.ts`, `palette/Palette.tsx`, `palette/paletteEntries.ts`, `tabs/TabBar.tsx`, `tabs/tabMenu.tsx`, `tabs/groupMenu.tsx`, `tabs/newTabMenu.tsx`, `terminal/TerminalArea.tsx`, `terminal/TerminalView.ts`, `toasts/Toasts.tsx`, `toasts/ReminderCards.tsx`, `toasts/TaskCapturedNotes.tsx`, `usage/UsageBar.tsx`, `settings/`;
  - Verzeichnis der Ansichten: `src/renderer/terminal/terminalViews.ts`;
  - Typen: `THubApi` in `src/shared/types.ts`, Preload `src/preload/preload.ts`;
  - Tests, die `window.thub` nachmachen: `test/renderer/` (etwa `paletteCommands.test.ts`).
