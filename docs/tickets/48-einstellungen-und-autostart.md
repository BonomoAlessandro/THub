# 48 – Einstellungen für Aufgaben und Start mit Windows

Status: `erledigt` (2026-12-02, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: 47
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01, letzter Schritt der Umsetzung.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Stories 33, 49 bis 51; Abschnitte „Überblick“ (Port Autostart, Testmodus), „Oberfläche“ → „Einstellungen“, „Weitere Hinweise“ → „Deinstallation“

## Ziel

Der Nutzer stellt im Einstellungsdialog ein, um welche Uhrzeit Termine und Fristen ohne Uhrzeit erinnern. Er kann THub mit Windows starten lassen, damit Erinnerungen auch nach einem Neustart des Rechners kommen, ohne dass er THub von Hand öffnet.

## Was gebaut wird

1. **Abschnitt „Aufgaben“** im Einstellungsdialog:
   - **„Erinnern ohne Uhrzeit um“:** eine Uhrzeit, Standard 09:00, gespeichert als `settings.reminderTime` (das Feld gibt es seit Ticket 42).
     - Ungültige Eingaben werden nicht übernommen.
     - Eine Änderung wirkt sofort auf Zeitleiste und Erinnerungen. Der Kern prüft neu (Ticket 47); was durch die neue Zeit schon fällig ist, erinnert gleich.
   - **„Mit Windows starten“:** ein Schalter, standardmässig aus, gespeichert als `settings.openAtLogin`, tolerant gelesen ohne neue Schema-Version.
2. **Port Autostart** (neu):
   - **Im Betrieb** setzt er den Eintrag über `app.setLoginItemSettings` von Electron (Eintrag unter `Run` des Benutzers), immer mit dem festen Namen `name: "THub"`. Ohne `name` hiesse der Wert wie die App-Kennung, die Ticket 47 setzt, und der Deinstaller müsste sie kennen.
   - THub startet dann mit sichtbarem Fenster wie bei einem Start von Hand, also ohne besondere Argumente.
   - **Abgleich beim Start:** Die Einstellung in `state.json` gilt. THub liest den Eintrag mit `getLoginItemSettings` und schreibt nur, wenn er abweicht (fehlt, obwohl eingeschaltet; da, obwohl ausgeschaltet; anderer Pfad nach einer Neuinstallation).
   - **Task-Manager:** Hat der Nutzer THub im Task-Manager unter „Autostart“ deaktiviert, bleibt das so. THub setzt `enabled` nie von sich aus wieder auf an; nur ein neues Einschalten in THub tut das.
   - **Testmodus** (`THUB_TEST_HIDDEN=1`): Er tut nichts am System und schreibt nur eine Zeile in die Ausgabe („Testmodus: Mit Windows starten → an“). **Agenten erzeugen nie einen echten Autostart-Eintrag.**
   - **Entwicklungsstart** (`app.isPackaged` falsch), als Vorschlag: Er tut ebenfalls nichts und schreibt eine Zeile in die Ausgabe. Sonst zeigte der Eintrag auf `electron.exe` ohne die App.
3. **Deinstallation:**
   - Prüfen, ob der Deinstaller von electron-builder (NSIS, `perMachine: false`) den Eintrag unter `Run` entfernt.
   - Wenn nicht, bekommt er einen Schritt dafür: eine `.nsh`-Datei im Repository mit einem Makro `customUnInstall`, eingebunden über `nsis.include` in `package.json`.
     - Er entfernt den Wert „THub“ unter `Run` und den Eintrag dazu unter `StartupApproved\Run`, falls Electron ihn schreibt (am Code von Electron oder seiner Dokumentation feststellen, nicht durch einen echten Eintrag).
     - **Nicht bei einem Update:** electron-builder ruft den alten Deinstaller auch auf, wenn eine neue Version darüber installiert wird. Der Schritt steht deshalb in `${ifNot} ${isUpdated}`, sonst verschwände der Autostart bei jedem Update.
4. **Doku:**
   - Handbuch: die Einstellungen „Aufgaben“, dass Erinnerungen nur kommen, solange THub läuft, und wozu „Mit Windows starten“ dient.
   - Handbuch: In der Liste dessen, was bewusst nicht dabei ist, steht „Auto-Update, Autostart und Code-Signing“; Autostart entfällt dort.
   - Spezifikation von THub 2: Der Ausschluss „Autostart“ gilt nicht mehr für diese Option, mit Verweis auf die Aufgaben. Beim Wachhalten heisst es dort „Ein Neustart des Rechners startet THub nicht (kein Autostart)“; das gilt nur noch, solange „Mit Windows starten“ aus ist.
   - Changelog.

## Akzeptanzkriterien

- [x] Kern-Tests (`test/workspace/`, aufzeichnender Port Autostart):
  - `reminderTime` ändern verschiebt Erinnerungen ohne Uhrzeit, und eine dadurch fällige Erinnerung kommt sofort;
  - ungültige Werte werden abgelehnt;
  - `openAtLogin` an und aus geht an den Port;
  - beim Start wird nur geschrieben, wenn der Eintrag abweicht; ein im Task-Manager deaktivierter Eintrag wird nicht wieder eingeschaltet;
  - beide Felder überstehen einen Neustart und werden vom Leser der älteren Version weiter gelesen.
- [x] Tests des Ports (`test/main/`, `app` hineingereicht wie `nativeTheme` an `src/main/theme.ts`): Testmodus und Entwicklungsstart nur mit Ausgabe; gepackt ruft er `setLoginItemSettings` mit `openAtLogin` und `name: "THub"` auf.
- [x] Markup des Abschnitts „Aufgaben“ im Einstellungsdialog.
- [x] In der Test-App über CDP (Ordner von `claude.exe` für die Test-App aus dem PATH genommen oder nachgemachtes `claude` aus `test/shells/stub/` vorne, wie in Ticket 44): Die Uhrzeit ändern verschiebt in der Übersicht eine Aufgabe ohne Uhrzeit; der Schalter ergibt die Zeile des Testmodus in der Ausgabe.
- [x] Deinstallation: Der Befund steht in den Hinweisen aus der Umsetzung. Fehlt der Schritt im Deinstaller, liegt die `.nsh`-Datei im Repository, `package.json` bindet sie über `nsis.include` ein, der Schritt steht in `${ifNot} ${isUpdated}`, und `npm run dist` läuft ohne Fehler von NSIS. Installiert wird dabei nichts.
- [x] Die bisherigen Tests laufen weiter.
- [x] Handbuch, beide Spezifikationen und Changelog beschreiben das Verhalten.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

Mit dem Installer.

- [ ] „Erinnern ohne Uhrzeit um“ auf eine Zeit in zwei Minuten stellen: Eine Aufgabe mit Termin heute ohne Uhrzeit erinnert dann.
- [ ] „Mit Windows starten“ einschalten, abmelden und wieder anmelden: THub startet mit sichtbarem Fenster, und eine verpasste Erinnerung erscheint.
- [ ] Im Task-Manager unter „Autostart“ steht THub; ausschalten in THub entfernt den Eintrag.
- [ ] Ein Update (neuer Installer über die installierte THub): Der Autostart bleibt.
- [ ] THub im Task-Manager unter „Autostart“ deaktivieren, THub neu starten: Der Eintrag bleibt deaktiviert.
- [ ] Nach einer Deinstallation steht THub nicht mehr im Autostart.

## Hinweise

- Agenten installieren den Installer nicht über eine bestehende THub-Installation und starten das gepackte `THub.exe` nicht mit Fenster (Spielregeln in [`README.md`](README.md)). Den Deinstaller prüfen sie nur am gebauten Skript.
- Fundstellen:
  - Einstellungsdialog: `src/renderer/settings/SettingsDialog.tsx`, Einstellungen im Kern: `test/workspace/settings.test.ts`;
  - Installer: Abschnitt `build` in `package.json`;
  - Vorbild für einen Port mit Testmodus: Wachhalten (`src/main/keepAwake.ts`).

## Hinweise aus der Umsetzung

- **Befund Deinstaller:** Der Deinstaller von electron-builder 26.18 (`app-builder-lib/templates/nsis/uninstaller.nsh`) entfernt Dateien, Verknüpfungen, die App-Kennung, Dateizuordnungen und seine eigenen Registry-Schlüssel, aber nichts unter `Run` oder `StartupApproved\Run`. Deshalb gibt es jetzt `resources/installer/installer.nsh`, eingebunden über `build.nsis.include`. Das Makro `customUnInstall` entfernt in `${ifNot} ${isUpdated}` mit `DeleteRegValue` die Werte „THub“ unter `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` und `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`. Ein neuer Installer ruft den alten Deinstaller mit `--updated` auf (`include/installUtil.nsh`, ausser er läuft selbst mit `--delete-app-data`), dann bleibt der Autostart.
  - **Geprüft am gebauten Skript:** Ein Bau mit einer vorübergehenden `!warning` im Makro brach beim Bau des Deinstallers (`BUILD_UNINSTALLER`) mit genau dieser Warnung ab; electron-builder setzt das Makro also ein. Ohne sie lief `npm run dist` ohne Fehler von NSIS. Installiert, deinstalliert oder gestartet wurde nichts, und es entstand nie ein echter Eintrag.
  - Deinstaller von THub 0.5.1 und älter kennen den Schritt nicht; mit ihnen gab es aber nie einen Autostart-Eintrag.
- **Electron 45 am Code geprüft** (`shell/browser/browser_win.cc` von v45.4.1, nicht mit einem echten Eintrag): `setLoginItemSettings` schreibt den Wert `name` unter `HKCU\…\Run` als Pfad in Anführungszeichen samt Argumenten. Mit `enabled: true` löscht es den Wert gleichen Namens unter `…\Explorer\StartupApproved\Run`, mit `enabled: false` setzt es ihn auf `03 00 …` (deaktiviert); `openAtLogin: false` löscht beide. `getLoginItemSettings().openAtLogin` prüft nur den Wert mit der App-Kennung, nicht „THub“, und taugt deshalb nicht. Der Port liest `launchItems` und nimmt den Eintrag „THub“ mit `scope: "user"`; `enabled` kommt aus `StartupApproved\Run`.
- **Abweichungen und Festlegungen:**
  - **Anderer Pfad nach einer Neuinstallation:** `launchItems` nennt nur Einträge, deren Programm diese THub ist (`process.execPath`). Einen Eintrag „THub“ mit dem Pfad einer früheren Installation sieht der Port also nicht. Eingeschaltet schreibt THub ihn deshalb beim Start neu (gleicher Name, er wird überschrieben), dabei aber aktiviert. Hatte der Nutzer ihn im Task-Manager deaktiviert, ist er danach wieder aktiviert. Ausgeschaltet bleibt ein solcher Eintrag stehen. Beides kommt nur vor, wenn THub über eine bestehende Installation an einem anderen Ort installiert wird; nach einer Deinstallation gibt es keinen Eintrag mehr. Der Kern behandelt den Fall richtig (`current: false`), nur die Electron-Schnittstelle meldet ihn nicht. Steht im Handbuch.
  - **Ungültige Werte:** `updateSettings` übergeht eine ungültige `reminderTime` und ein `openAtLogin`, das kein Wahrheitswert ist (`usableSettingsPatch` in `schema.ts`); vorher hätte eine ungültige Zeit die Einstellung auf 09:00 zurückgesetzt. Der Rest derselben Änderung gilt.
  - **Uhrzeit erst beim Verlassen oder mit Enter:** Ein Feld `type="time"` meldet schon beim Tippen ganze Zeiten („07:00“ auf dem Weg zu „07:30“), und jede würde sofort neu bewerten und womöglich erinnern. Deshalb gilt die Zeit wie in der aufgeklappten Aufgabe beim Verlassen des Felds, mit Enter, mit „Fertig“ und mit einem Klick neben den Dialog. Escape schliesst den Dialog und nimmt die Eingabe zurück. In der Test-App galt sie zuerst trotzdem, weil das Feld beim Schliessen den Fokus verliert; das Feld merkt sich Escape jetzt vorher.
  - **Dialog scrollt:** Mit dem neuen Abschnitt passte der Einstellungsdialog in einem Fenster von 770 px Höhe nicht mehr ganz hinein, „Aufgaben“ und „Fertig“ wären unerreichbar gewesen. Ist das Fenster zu niedrig, scrollt jetzt der Inhalt der Einstellungen (`.dlg-body:has(> .set-section)`); Titel und „Fertig“ bleiben sichtbar. Andere Dialoge sind nicht betroffen.
  - **Entwicklungsstart** wie vorgeschlagen: nur die Zeile „Entwicklungsstart: Mit Windows starten → an (wirkt nur in der installierten THub)“. Der Testmodus geht vor.
  - **Testmodus beim Start:** Ist „Mit Windows starten“ an, steht „Testmodus: Mit Windows starten → an“ bei jedem Start, weil es im Testmodus nie einen Eintrag gibt und der Abgleich ihn deshalb schreiben will.
  - **Fehler** des Ports stehen nur in der Ausgabe, ohne Hinweis im Fenster: `setLoginItemSettings` meldet Fehler der Registry ohnehin nicht. Lässt sich der Eintrag beim Start nicht lesen, schreibt der Kern nichts.
  - **README:** Der Punkt „Aufgaben über Claude“ nennt den Start mit Windows. Den Changelog ergänzt der Koordinator.
- **Vertrag:**
  - **Gemeinsam:** `Settings.openAtLogin` (Standard `false`). Im Renderer `src/renderer/settings/TaskSettings.tsx` (`TaskSettings`, `acceptedReminderTime`), eingebunden in `SettingsDialog.tsx` als letzter Abschnitt; CSS `.set-time`.
  - **Port** (`ports.ts`): `Autostart` mit `read(): LoginItem | null` (`current`, `enabled`) und `write(order: LoginItemOrder)` (`{ openAtLogin: true, enabled }` oder `{ openAtLogin: false }`), in `WorkspacePorts.autostart`. Im Betrieb `src/main/autostart.ts`: `createAutostart({ testMode, app })`, `ElectronAutostart`, `OutputOnlyAutostart` (Testmodus und Entwicklungsstart), `LOGIN_ITEM_NAME = "THub"`, `outputLine`; verdrahtet in `main.ts`.
  - **Kern:** `src/main/workspace/autostart.ts` mit `loginItemAtStart(openAtLogin, entry)` und `AutostartSync` (`start` im Konstruktor des Workspace-Kerns nach dem Laden, `changed` in `updateSettings`); `usableSettingsPatch` in `schema.ts`.
  - **Tests:** `FakeAutostart` (`test/support/fakes.ts`: `entry`, `writes`, `readError`, `writeError`), in `TestWorkspace.autostart` über Neustarts derselbe wie die Registry, Option `autostart` für den Eintrag vor dem ersten Start; in `test/shells/harness.ts` ein Port ohne Eintrag.
- **Tests:** `test/workspace/taskSettings.test.ts` (33: `reminderTime` gespeichert, gemeldet und im Stand der Aufgaben, verschiebt eine Erinnerung ohne Uhrzeit, eine dadurch fällige kommt sofort, sechs ungültige Werte abgelehnt auch neben einer gültigen Änderung; `openAtLogin` an und aus an den Port, nur echte Änderungen, unbrauchbare Werte, Aus- und Einschalten aktiviert einen deaktivierten Eintrag; Abgleich beim Start für fehlend, stimmend, im Task-Manager deaktiviert, anderer Pfad aktiviert und deaktiviert, ausgeschaltet mit drei Arten von Eintrag, ohne Eintrag, nach einem Neustart, deaktiviert über zwei Neustarts, nicht lesbar, Schreiben scheitert; beide Felder über einen Neustart, tolerant gelesen, Leser von 0.3.1), `test/main/autostart.test.ts` (15: Setzen, deaktiviert, Entfernen, Lesen aus `launchItems` mit Gross/Klein, Argumenten, fremden Namen und `machine`, Testmodus und Entwicklungsstart mit einem `app`, das jeden Zugriff laut scheitern lässt und nie benutzt wird, Vorrang des Testmodus, der Schritt im Deinstaller gegen `LOGIN_ITEM_NAME` und `nsis.include`), `test/renderer/taskSettings.test.ts` (9: Markup des Abschnitts, Feld, Schalter aus und an, wann eine eingegebene Uhrzeit gilt). Gegenproben: Schreibt der Abgleich bei eingeschalteter Einstellung immer, scheitern 6 Kern-Tests; ohne den Testmodus in `createAutostart` scheitern 2 Tests des Ports. Nach dem Zusammenführen mit `main` (Ticket 50): `npm test` 1936 Tests in 86 Dateien (vorher 1879), `npm run test:shells` 508 bestanden, 19 übersprungen (unverändert), Typecheck und Build grün. `npm run dist` lief vor dem Zusammenführen ohne Fehler von NSIS; an Installer und `package.json` änderte das Zusammenführen nichts.
- **In der App geprüft** (Testmodus, eigener Datenordner mit `cmd` als Standard-Shell und `reminderTime` 23:59 in `state.json`, drei Aufgaben als `aufgaben.json` vor dem Start, Ordner von `claude.exe` aus dem PATH genommen und ein eigenes harmloses `claude.cmd` vorne, `Emulation.setFocusEmulationEnabled`, CDP nur auf der eigenen Seite, Debug-Port zufällig und hoch, `--disable-features=CalculateNativeWinOcclusion`, Bildschirmfotos per `PrintWindow`, harte Zeitgrenze, danach nur der eigene Prozessbaum), zuletzt auf dem Stand nach dem Zusammenführen: alle 29 Prüfungen bestanden.
  - Abschnitte „Allgemein, Darstellung, Hinweise, Aufgaben“; Feld „23:59“, Schalter aus. Der Dialog passt in das Fenster von 770 px, sein Inhalt scrollt, „Fertig“ ist sichtbar.
  - **Uhrzeit:** „0“, „8“ getippt: Das Feld zeigt „08:59“, der Kern noch 23:59. Nach „0“, „0“ und Enter hat der Kern 08:00; unter „Morgen“ steht „Ohne Uhrzeit“ (jetzt 08:00) vor „Mit Uhrzeit“ (08:30), vorher umgekehrt. Die Aufgabe heute ohne Uhrzeit war durch die neue Zeit fällig: sofort der Hinweis „Aufgabe fällig · Post“ und die Zeile „Testmodus: Windows-Benachrichtigung „Aufgabe fällig“ – Heute ohne Uhrzeit · Post“.
  - **Schalter:** an, aus, an ergab genau die drei Zeilen „Testmodus: Mit Windows starten → an“, „→ aus“, „→ an“. Nach einem geordneten Neustart standen in `state.json` die Zeit und `openAtLogin: true`, und der Abgleich schrieb beim Start die eine Zeile „→ an“. Keine Zeile „Entwicklungsstart“.
  - **Escape, „Fertig“ und ungültig:** Escape mitten im Tippen schloss den Dialog und liess 08:00 stehen (erst nach der Korrektur, siehe oben). Ein geleertes Feld sprang beim Verlassen auf 08:00 zurück. „0“, „7“ und „Fertig“ übernahm 07:00.
  - **Bildschirmfotos** hell und dunkel: Abschnitt, Feld mit Uhr-Symbol im 24-Stunden-Format und Schalter lesbar.
- **Grenzen:** Ob Windows THub nach einer Anmeldung startet, ob der Task-Manager den Eintrag zeigt und ob Update und Deinstallation ihn richtig behandeln, zeigt nur die Abnahme mit dem Installer; Agenten erzeugen nie einen echten Eintrag.
