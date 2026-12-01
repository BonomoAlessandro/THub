# 48 – Einstellungen für Aufgaben und Start mit Windows

Status: `ready-for-agent` · Typ: AFK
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

- [ ] Kern-Tests (`test/workspace/`, aufzeichnender Port Autostart):
  - `reminderTime` ändern verschiebt Erinnerungen ohne Uhrzeit, und eine dadurch fällige Erinnerung kommt sofort;
  - ungültige Werte werden abgelehnt;
  - `openAtLogin` an und aus geht an den Port;
  - beim Start wird nur geschrieben, wenn der Eintrag abweicht; ein im Task-Manager deaktivierter Eintrag wird nicht wieder eingeschaltet;
  - beide Felder überstehen einen Neustart und werden vom Leser der älteren Version weiter gelesen.
- [ ] Tests des Ports (`test/main/`, `app` hineingereicht wie `nativeTheme` an `src/main/theme.ts`): Testmodus und Entwicklungsstart nur mit Ausgabe; gepackt ruft er `setLoginItemSettings` mit `openAtLogin` und `name: "THub"` auf.
- [ ] Markup des Abschnitts „Aufgaben“ im Einstellungsdialog.
- [ ] In der Test-App über CDP (Ordner von `claude.exe` für die Test-App aus dem PATH genommen oder nachgemachtes `claude` aus `test/shells/stub/` vorne, wie in Ticket 44): Die Uhrzeit ändern verschiebt in der Übersicht eine Aufgabe ohne Uhrzeit; der Schalter ergibt die Zeile des Testmodus in der Ausgabe.
- [ ] Deinstallation: Der Befund steht in den Hinweisen aus der Umsetzung. Fehlt der Schritt im Deinstaller, liegt die `.nsh`-Datei im Repository, `package.json` bindet sie über `nsis.include` ein, der Schritt steht in `${ifNot} ${isUpdated}`, und `npm run dist` läuft ohne Fehler von NSIS. Installiert wird dabei nichts.
- [ ] Die bisherigen Tests laufen weiter.
- [ ] Handbuch, beide Spezifikationen und Changelog beschreiben das Verhalten.
- [ ] Typecheck, `npm test` und der Build sind grün.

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
