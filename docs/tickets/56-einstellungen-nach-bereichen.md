# 56 – Einstellungen nach Bereichen ordnen

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: –
Herkunft: Wunsch des Nutzers am 2026-12-04: Die Einstellungen aus allen Bereichen stehen untereinander auf einer Seite, das ist unübersichtlich.
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), User Story 75, Abschnitte zur „Übersicht der Tastenkürzel“ und zur Version; [aufgaben.md](../specs/aufgaben.md), „Oberfläche“ → „Einstellungen“; [claude-konten.md](../specs/claude-konten.md), „Einstellungen“

## Ziel

Heute ist der Einstellungsdialog eine lange, scrollende Seite: Allgemein, Darstellung, Hinweise, Aufgaben, Claude-Konten und ganz unten die Version. Seit den Claude-Konten (Tickets 53 und 54) ist sie deutlich länger geworden, und „Mit Windows starten“ steht fachfremd unter „Aufgaben“. Die Übersicht der Tastenkürzel ist ein eigener Dialog hinter dem Link „Alle Tastenkürzel …“.

Künftig hat der Dialog links eine Seitenleiste mit den Bereichen. Rechts stehen nur die Einstellungen des gewählten Bereichs.

```
┌ Einstellungen ─────────────────────────────────────────────────────────┐
│ ▸ Allgemein      │  Allgemein                                          │
│   Darstellung    │                                                     │
│   Hinweise       │  Standardordner          [Benutzerordner] [Ändern …]│
│   Aufgaben       │  Hier starten neue Terminals.                       │
│   Claude-Konten  │                                                     │
│   Tastenkürzel   │  Standard-Shell                   [PowerShell 7  ▾] │
│                  │  Für + und Ctrl+Shift+T.                            │
│                  │                                                     │
│                  │  Mit Windows starten                          (○ )  │
│                  │  THub startet nach der Anmeldung, damit …           │
│                  │                                                     │
│   THub 0.8.1     │                                            [Fertig] │
└────────────────────────────────────────────────────────────────────────┘
```

## Entscheidung

Der Nutzer hat am 2026-12-04 bestätigt:

- **Seitenleiste links** mit den Bereichen, rechts der Inhalt des gewählten Bereichs. Verworfen wurden Reiter oben (zu eng bei sechs Bereichen) und eine neu geordnete einzelne Seite (löst die Länge nicht).
- **Die Bereiche, in dieser Reihenfolge:**

  | Bereich | Einstellungen |
  |---|---|
  | Allgemein | Standardordner, Standard-Shell, **Mit Windows starten** (heute unter „Aufgaben“) |
  | Darstellung | Design, Schriftgrösse im Terminal |
  | Hinweise | Hinweise im Fenster, Offene Punkte aus Claudes Antworten anzeigen |
  | Aufgaben | Erinnern ohne Uhrzeit um |
  | Claude-Konten | Konten, Standard-Konto, Regeln nach Ordner (alles, was heute im Abschnitt steht) |
  | Tastenkürzel | die Übersicht, nur zum Lesen |

  Die Claude-Konten bekommen einen eigenen Bereich, statt mit den Hinweis-Schaltern unter „Claude“ zusammenzukommen.
- **Tastenkürzel als Bereich in den Einstellungen:** Der eigene Dialog und der Link „Alle Tastenkürzel …“ entfallen. „Tastenkürzel anzeigen“ in der Befehlspalette öffnet die Einstellungen beim Bereich „Tastenkürzel“.

Beim Schreiben des Tickets festgelegt (so umsetzen; eine Abweichung in den Hinweisen aus der Umsetzung begründen):

- **Nur der Ort ändert sich:** Name, Beschreibung, Standardwert und Wirkung jeder Einstellung bleiben, ebenso der gespeicherte Zustand (kein neues Feld, kein neuer Befehl an den Kern).
- **Start immer bei „Allgemein“:** über das Zahnrad und den Befehl „Einstellungen“ in der Palette. THub merkt sich den zuletzt gezeigten Bereich nicht. „Konten verwalten …“ in der Leiste unten öffnet beim Bereich „Claude-Konten“ (heute scrollt der Dialog dorthin), „Tastenkürzel anzeigen“ beim Bereich „Tastenkürzel“.
- **Version unten in der Seitenleiste,** gedämpft wie heute; ein Klick kopiert sie, mit derselben Rückmeldung „In die Zwischenablage kopiert“.
- **Gleich bleibende Grösse:** Der Dialog ändert beim Wechsel des Bereichs weder Höhe noch Breite. Ist ein Bereich höher als der Platz (etwa „Claude-Konten“ mit mehreren Konten und Regeln, oder ein niedriges Fenster bis zur Mindestgrösse von 600 × 360), scrollt nur der rechte Teil; Titel, Seitenleiste und „Fertig“ bleiben sichtbar.
- **Kein Suchfeld:** Dafür sind es zu wenige Einstellungen.

## Was gebaut wird

1. **Bereiche als reine Daten**, ohne DOM: Kennung und Name je Bereich in fester Reihenfolge (`general`, `appearance`, `notices`, `tasks`, `accounts`, `shortcuts`), dazu die Regel für die Tastatur in der Seitenleiste (welcher Bereich nach Pfeil hoch/runter, Pos1, Ende; an den Enden kein Umlauf). Etwa in `src/renderer/settings/settingsSections.ts`. Die Kennung ersetzt das heutige `initialSection: 'accounts' | null`.
2. **Einstellungsdialog** (`src/renderer/settings/SettingsDialog.tsx`):
   - **Seitenleiste** als `role="tablist"` mit `aria-orientation="vertical"`, je Bereich ein `role="tab"` mit `aria-selected` und nur der gewählte im Tab-Fokus (`tabIndex` 0, die anderen -1). Pfeil hoch/runter, Pos1 und Ende wechseln den Bereich sofort; Tab führt in den Inhalt. Rechts ein `role="tabpanel"` mit `aria-labelledby` auf den Eintrag.
   - **Inhalt:** oben der Name des Bereichs als Überschrift, darunter die Zeilen wie heute (`set-row` mit `set-label`, `set-desc`, `set-ctl`).
   - **„Mit Windows starten“** wandert aus `TaskSettings.tsx` nach „Allgemein“. `TaskSettings` behält nur „Erinnern ohne Uhrzeit um“.
   - **„Claude-Konten“** ist `AccountSettings` wie heute, samt Hinweisen (`accountNotice`), Rückfragen und dem Schliessen des Dialogs beim Anmelden. Das Holen des Anmeldestands (`accountsRefresh`) bleibt beim Öffnen des Dialogs.
   - **„Tastenkürzel“** zeigt `ShortcutList` samt dem Satz „Alle anderen Tasten gehen ans Terminal …“. `ShortcutsDialog` entfällt, in `App.tsx` auch `shortcutsFrom` und der Rückweg „Fertig führt zurück in die Einstellungen“.
   - **Fusszeile** nur noch mit „Fertig“; der Link „Alle Tastenkürzel …“ entfällt.
   - **Fokus beim Öffnen** auf dem Eintrag des gezeigten Bereichs in der Seitenleiste, damit die Pfeiltasten sofort wirken. Braucht `src/renderer/popup/Dialog.tsx` dafür eine Möglichkeit, den ersten Fokus in den Inhalt zu legen, dann so, dass die übrigen Dialoge unverändert bleiben. Escape, ein Klick daneben und „Fertig“ schliessen wie heute; der Fokus geht zurück ins Terminal.
3. **Einsprünge** (`App.tsx`, `src/renderer/palette/paletteEntries.ts`): Zahnrad und „Einstellungen“ öffnen bei „Allgemein“, „Konten verwalten …“ bei „Claude-Konten“, „Tastenkürzel anzeigen“ bei „Tastenkürzel“. Die Namen der Palettenbefehle bleiben.
4. **Aussehen** (`src/renderer/styles/app.css`), hell und dunkel:
   - Seitenleiste mit fester Breite, gewählter Eintrag hervorgehoben wie der gewählte Eintrag der Befehlspalette, Hover wie dort.
   - Feste Höhe des Dialogs (an der Fensterhöhe begrenzt), damit er beim Wechsel nicht springt.
   - Die heutigen Abschnitts-Überschriften (`.set-section h4`) und Abstände nur dort anpassen, wo der neue Aufbau es verlangt.
5. **Doku:**
   - Handbuch, Abschnitt „Einstellungen“: Seitenleiste und Bereiche; die Tabelle mit der Spalte „Bereich“ statt „Abschnitt“ und „Mit Windows starten“ unter „Allgemein“; der Satz zu „Alle Tastenkürzel …“ entfällt; die Version unten in der Seitenleiste. Der Abschnitt zur Übersicht der Tastenkürzel nennt den Bereich statt des Dialogs.
   - Spezifikationen: in `termhub-v2.md` User Story 75 und die Übersicht der Tastenkürzel (heute „ein Dialog im Stil der Einstellungen“) sowie die Lage der Version; in `aufgaben.md` den Ort von „Mit Windows starten“; in `claude-konten.md` „Konten verwalten …“ öffnet den Bereich „Claude-Konten“.
   - `CHANGELOG.md` unter „Unveröffentlicht“, „Geändert“ (56).

## Akzeptanzkriterien

- [ ] Reine Tests (`test/renderer/`) der Bereichsliste: Kennungen, Namen und Reihenfolge; die Regel für Pfeil hoch/runter, Pos1 und Ende, ohne Umlauf an den Enden.
- [ ] Markup-Tests des Dialogs ohne Fenster, wie `test/renderer/taskSettings.test.ts` und `accountSettings.test.ts`:
  - die Seitenleiste mit sechs Einträgen in der Reihenfolge, genau einer mit `aria-selected="true"` und `tabIndex` 0;
  - ohne Angabe gewählt „Allgemein“, mit Angabe „Claude-Konten“ bzw. „Tastenkürzel“;
  - je Bereich genau die Einstellungen aus der Tabelle oben, über ihre Namen (`set-label`) geprüft; „Mit Windows starten“ unter „Allgemein“, nicht unter „Aufgaben“;
  - die Version in der Seitenleiste; kein Link „Alle Tastenkürzel …“ mehr.
- [ ] `ShortcutsDialog` gibt es nicht mehr; „Tastenkürzel anzeigen“ öffnet die Einstellungen beim Bereich „Tastenkürzel“. `test/renderer/shortcutOverview.test.ts` läuft weiter.
- [ ] In der Test-App über CDP (Spielregeln in [`README.md`](README.md)):
  - Dialog öffnen, jeden Bereich über die Seitenleiste wählen, je ein Screenshot per `PrintWindow` hell und dunkel;
  - die Grösse des Dialogs (`getBoundingClientRect`) ist in allen Bereichen gleich;
  - bei einem Fenster in Mindestgrösse und „Claude-Konten“ mit drei Konten und zwei Regeln scrollt nur der rechte Teil; Titel, Seitenleiste und „Fertig“ bleiben im Fenster;
  - Pfeiltasten in der Seitenleiste wechseln den Bereich (Tastendruck über CDP, nicht über den Desktop).
- [ ] Der gespeicherte Zustand ändert sich nicht (kein neues Feld in `schema.ts`, kein neuer Befehl in `types.ts`).
- [ ] Die bisherigen Tests laufen weiter; wo sie den alten Aufbau prüfen, sind sie angepasst.
- [ ] Handbuch, Spezifikationen und Changelog beschreiben den neuen Aufbau.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Zahnrad: Der Dialog öffnet bei „Allgemein“. Jeden Bereich anklicken; jede Einstellung wirkt wie bisher.
- [ ] Tastatur: Pfeiltasten in der Seitenleiste, Tab in den Inhalt, Escape schliesst, der Fokus ist danach im Terminal.
- [ ] „Konten verwalten …“ in der Leiste öffnet „Claude-Konten“; „Tastenkürzel anzeigen“ in der Palette öffnet „Tastenkürzel“.
- [ ] Ein Klick auf die Version kopiert sie.
- [ ] Der Dialog springt beim Wechsel des Bereichs nicht.
- [ ] Aussehen hell und dunkel, auch bei einem niedrigen Fenster.

## Hinweise

- **Ausserhalb dieses Tickets:** neue Einstellungen; ein Suchfeld; eigene Tastenkürzel festlegen; ein Tastenkürzel für die Einstellungen; den zuletzt gezeigten Bereich merken.
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: geerbte `THUB_*` entfernen, Testmodus (`THUB_TEST_HIDDEN=1`), keine Eingaben über den Desktop, zufälliger hoher Debug-Port.
- Fundstellen:
  - Dialog: `src/renderer/settings/SettingsDialog.tsx`, Abschnitte `TaskSettings.tsx` und `AccountSettings.tsx`, Texte zu den Konten `accountsText.ts`; Grundbaustein `src/renderer/popup/Dialog.tsx`;
  - Tastenkürzel: `src/renderer/settings/ShortcutsDialog.tsx` (`ShortcutList`), Tabelle und Übersicht `src/renderer/shortcuts.ts`;
  - Einsprünge: `App.tsx` (`settingsOpen`, `settingsSection`, `manageAccounts`, `shortcutsFrom`), Palette `src/renderer/palette/paletteEntries.ts` (`settings`, `shortcuts`), „Konten verwalten …“ in `src/renderer/usage/UsageBar.tsx`;
  - Aussehen: `.dialog.wide`, `.set-section`, `.set-row`, `.set-version` und `.keys-list` in `src/renderer/styles/app.css`; Vorbild für den gewählten Eintrag ist die Befehlspalette;
  - Tests: `test/renderer/taskSettings.test.ts`, `accountSettings.test.ts`, `shortcutOverview.test.ts`.
