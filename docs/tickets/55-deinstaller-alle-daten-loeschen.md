# 55 – Deinstaller: auf Wunsch alle Daten löschen

Status: `erledigt` (2026-12-03, Abnahme von Hand siehe `docs/abnahme.md`) · Typ: AFK
Blockiert durch: –
Herkunft: Spezifikation „Mehrere Claude-Konten“ vom 2026-12-03, vierter Schritt der Umsetzung. Die weiteren Claude-Konten liegen im Datenordner von THub und sollen mit dem Entfernen aller THub-Dateien verschwinden.
Spezifikation: [claude-konten.md](../specs/claude-konten.md), User Stories 55 bis 58; Abschnitt „Deinstaller“

## Ziel

Heute lässt der Deinstaller den ganzen Datenordner von THub stehen (Tabs, Verlauf, Aufgaben), damit ein Update oder eine Neuinstallation nichts verliert. Künftig bietet er an, auch alle Daten zu löschen. Dazu gehören die Ordner der weiteren Claude-Konten (Tickets 53 und 54). Der normale Ordner `.claude` bleibt immer unberührt.

```
┌ THub deinstallieren ─────────────────────────────────────────────┐
│ THub wird von diesem Computer entfernt.                          │
│                                                                  │
│ ☐ Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und  │
│   die weiteren Claude-Konten)                                    │
│                                                                  │
│                                   [Deinstallieren]  [Abbrechen]  │
└──────────────────────────────────────────────────────────────────┘
```

## Was gebaut wird

1. **Häkchen im Deinstaller** im eigenen Skript des Installers (`build.nsis.include`): „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und die weiteren Claude-Konten)“, anfangs aus.
   - Lässt electron-builder (Version im Projekt) kein Häkchen auf einer Seite des Deinstallers zu, ist es eine Rückfrage mit dieser Frage und vorgewähltem „Nein“. Die gewählte Form und den Grund im Ticket festhalten.
2. **Gewählt:** Der Deinstaller löscht den Datenordner der installierten THub ganz (`%APPDATA%\THub`), nach dem Entfernen der Programmdateien.
3. **Nie gelöscht wird:**
   - bei einem Update (`${isUpdated}`, der neue Installer ruft den alten Deinstaller mit `--updated` auf);
   - bei einer stillen Deinstallation (ohne Oberfläche, etwa `/S`);
   - der Ordner `.claude` und alles ausserhalb des Datenordners der installierten THub, auch nicht der Datenordner der Entwicklungs-THub (`THub-dev`).
4. **Läuft THub noch,** verhält sich der Deinstaller wie heute (electron-builder fragt nach dem Beenden); gelöscht wird erst, wenn THub beendet ist. Kann ein Teil nicht gelöscht werden, bleibt er liegen, ohne dass die Deinstallation scheitert.
5. **Doku:** Handbuch (Abschnitt zur Deinstallation, dazu der Hinweis, dass ein Update nie etwas löscht), `docs/entwicklung.md` (Abschnitt zum Installer), Spezifikation von THub 2 (Deinstallation), Changelog (ergänzt der Koordinator).

## Akzeptanzkriterien

- [x] Test des Skripts (`test/main/`, wie der Test zum Schritt „Mit Windows starten“ aus Ticket 48): Das Häkchen bzw. die Rückfrage steht im Skript, das Löschen steht nur in `${ifNot} ${isUpdated}` und nicht bei einer stillen Deinstallation, es nennt nur den Datenordner der installierten THub, und `build.nsis.include` bindet das Skript ein.
- [x] `npm run dist` baut den Installer ohne Fehler; der gebaute Deinstaller enthält den Schritt (etwa über die Ausgabe von makensis oder einen Blick in das Skript, das electron-builder erzeugt).
- [x] Eine echte Deinstallation führt der Agent **nicht** aus (sie entfernte die THub des Nutzers); sie steht in der Abnahme von Hand.
- [x] Die bisherigen Tests laufen weiter, auch der Schritt „Mit Windows starten“.
- [x] Handbuch, `docs/entwicklung.md` und Spezifikation von THub 2 beschreiben das Verhalten.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Deinstallieren ohne Häkchen: Der Datenordner bleibt, nach einer Neuinstallation sind Tabs und Aufgaben wieder da.
- [ ] Deinstallieren mit Häkchen: Der Datenordner ist weg, `.claude` ist unverändert.
- [ ] Ein Update über die installierte THub löscht nichts.

## Hinweise

- **Ausserhalb dieses Tickets:** Daten beim Entfernen eines einzelnen Kontos löschen (bleibt laut Spezifikation liegen).
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: Agenten installieren den Installer nicht über die THub des Nutzers und deinstallieren sie nie; `%APPDATA%\THub` und `%LOCALAPPDATA%\Programs\THub` nicht anfassen.
- Unabhängig von den Tickets 52 bis 54; kann parallel laufen. Weil es nur den ganzen Datenordner löscht, kennt es die Konten nicht.
- Fundstellen:
  - Skript des Installers: `resources/installer/installer.nsh` (Makro `customUnInstall`), eingebunden über `build.nsis` in `package.json`;
  - Befund zum Deinstaller von electron-builder und zu `--updated`: Spezifikation „Aufgaben“, „Weitere Hinweise“ → „Deinstallation“;
  - Test als Vorbild: `test/main/autostart.test.ts`.

## Hinweise aus der Umsetzung

- **Form: Häkchen, keine Rückfrage.** electron-builder 26.18 lässt eine eigene Seite im Deinstaller sauber zu: Das Makro `customUnWelcomePage` ersetzt dort die Willkommensseite (`templates/nsis/assistedInstaller.nsh`, nur beim Bau des Deinstallers). `resources/installer/installer.nsh` setzt an ihre Stelle eine Seite mit nsDialogs, so wie electron-builder selbst seine Seite zur Installationsart baut:
  - Titel „THub deinstallieren“, darunter „THub wird von diesem Computer entfernt.“;
  - das Häkchen „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und die weiteren Claude-Konten)“ auf zwei Zeilen, anfangs aus;
  - darunter „Ohne Häkchen bleiben die Daten erhalten, und eine neue Installation findet sie wieder. Der Ordner .claude von Claude Code bleibt in jedem Fall unberührt.“;
  - die Knöpfe „Deinstallieren“ (`$(^UninstallBtn)`) und „Abbrechen“.
  - Die Wahl gilt mit „Deinstallieren“ (`$thubAlleDatenLoeschen`). Der Ablauf ist jetzt: diese Seite, die Wahl der Installation (nur wenn THub für den Benutzer und für alle installiert ist), Fortschritt, Fertig. Die bisherige Willkommensseite entfällt, wie in der Skizze des Tickets.
  - **Verworfen: `customUnInstallSection`.** Damit fügt electron-builder eine Komponenten-Seite ein (`MUI_UNPAGE_COMPONENTS` in `installer.nsi`), und zwar vor der Willkommensseite. Das Häkchen wäre dort ein Eintrag einer Baumliste von 195 Dialogeinheiten Breite neben dem grauen Pflichteintrag „Uninstall“; der Text (452 px in MS Sans Serif 8) wäre abgeschnitten.
- **Abweichung: gelöscht wird vor dem Entfernen der Programmdateien, nicht danach.** Der Schritt steht im Makro `customUnInstall`. electron-builder setzt es am Anfang seines Abschnitts ein, nachdem es geprüft hat, dass THub nicht mehr läuft (`un.checkAppRunning`: fragt nach dem Beenden und beendet THub samt allen Prozessen aus dem Installationsordner), und bevor es die Programmdateien entfernt. Danach böte electron-builder nur noch `customUnInstallSection`, und das brächte die Komponenten-Seite von oben. Für den Nutzer ändert die Reihenfolge nichts: Bei einer echten Deinstallation bricht das Entfernen der Programmdateien nie ab, und THub läuft zu diesem Zeitpunkt nicht mehr.
- **Wann gelöscht wird:** nur in `${ifNot} ${isUpdated}`, `${andIfNot} ${Silent}` und `${andIf} $thubAlleDatenLoeschen == ${BST_CHECKED}`, und nur wenn `$APPDATA` nicht leer ist und `$APPDATA\THub` existiert. Bei einer Installation für alle Benutzer schaltet der Schritt dafür auf `SetShellVarContext current`, wie electron-builder bei `--delete-app-data`, weil Electron die Daten immer beim Benutzer ablegt.
  - **Update:** Der neue Installer ruft den alten Deinstaller mit `/S /KEEP_APP_DATA --updated` auf (`include/installUtil.nsh`); beide Bedingungen greifen. Startet jemand den neuen Installer mit `--delete-app-data`, fehlt `--updated`, `/S` aber bleibt.
  - **Still** (`/S`): Die Seite erscheint nicht, die Wahl bleibt leer, und `${Silent}` greift zusätzlich.
- **Befund: `RMDir /r` folgt Junctions.** Das NSIS von electron-builder (3.0.4.1) löschte in einem Versuch im Temp-Ordner mit `RMDir /r` den Inhalt des Ziels einer Junction, die im gelöschten Ordner lag. Eine Junction im Datenordner, etwa auf `.claude`, hätte so Daten ausserhalb gelöscht. Deshalb löscht der Deinstaller mit `"$SYSDIR\cmd.exe" /d /c rmdir /s /q "$APPDATA\THub"` über nsExec, ohne Fenster und ohne AutoRun von cmd. Im Versuch entfernte `rmdir /s` nur die Junctions (auch eine tief im Ordner und den Datenordner selbst als Junction), liess ihre Ziele samt Inhalt stehen und löschte schreibgeschützte, versteckte und Systemdateien sowie Namen mit Leerzeichen, `&` und Klammern.
  - **Was liegen bleibt:** Ist eine Datei gesperrt, löscht `rmdir /s` den Rest und meldet trotzdem 0. Der Deinstaller prüft deshalb, ob der Ordner noch da ist, und versucht es nach je 1 s bis zu dreimal (eben beendete Prozesse von THub, etwa die Shells der Tabs, halten womöglich noch Dateien). Bleibt danach etwas, steht unter „Details anzeigen“ „Nicht alle Daten von THub liessen sich löschen; der Rest bleibt in …“, und die Deinstallation läuft weiter.
  - electron-builders eigenes `--delete-app-data` und die Option `deleteAppDataOnUninstall` löschen mit `RMDir /r` und folgen damit ebenfalls Junctions. THub verwendet beides nicht; `docs/entwicklung.md` warnt davor.
- **Was gelöscht wird:** der ganze Ordner `%APPDATA%\THub`, also `state.json`, Verlauf, `aufgaben.json` und der Ordner `aufgaben`, die Hook- und MCP-Dateien für Claude, die Ordner der weiteren Claude-Konten (ab Ticket 53) und was Electron dort ablegt. Nicht gelöscht werden `%APPDATA%\THub-dev`, `%APPDATA%\TermHub` (Ordner vor der Umbenennung, den THub nur einmal liest), `.claude` und `.claude.json`, die Arbeitsordner der Tabs und alles, worauf eine Junction im Datenordner zeigt. Den Eintrag „Mit Windows starten“ entfernt wie bisher der Schritt aus Ticket 48, auch ohne Häkchen.
- **Grenzen:**
  - **Für alle Benutzer installiert:** Der Deinstaller holt sich Administratorrechte erst auf der Seite nach dieser. Der erhöhte Deinstaller zeigt die Seite dann nochmals, und es gilt die Wahl dort. Erhöht er sich mit einem anderen Konto, ist `$APPDATA` das des anderen Kontos, wie bei electron-builder. THub wird normalerweise für den eigenen Benutzer installiert.
  - **Sprache:** Die Seite ist deutsch, auch wenn der Deinstaller sonst in einer anderen der 26 Sprachen von electron-builder läuft.
  - **Ältere Deinstaller:** Ein Update ruft immer den Deinstaller der installierten Version auf. Das Häkchen gibt es also erst, wenn eine Version mit diesem Ticket installiert ist.
- **Tests:** `test/main/uninstaller.test.ts` (11):
  - `build.nsis.include` und beide Makros;
  - die Seite im Makro `customUnWelcomePage` mit Funktion zum Anzeigen und zum Verlassen, Text des Häkchens, Titel, Knopf „Deinstallieren“ und Hinweis auf `.claude`;
  - anfangs aus (angehakt nur in `${if} $thubAlleDatenLoeschen == ${BST_CHECKED}`), und die Wahl kommt nur aus dem Häkchen;
  - im ganzen Skript genau ein Befehl, der löscht, verschiebt oder ein Programm startet: `rmdir /s /q "$APPDATA\THub"` mit dem Namen aus `dataFolders` (nie `THub-dev`, `.claude` nur im Hinweis). Er steht in den drei Bedingungen ohne `${orIf}` und ohne `${else}`, nur wenn der Ordner existiert, und im `%APPDATA%` des Benutzers;
  - drei Annahmen über die Vorlagen von electron-builder: eigene erste Seite anstelle der Willkommensseite und vor dem Fortschritt, der Schritt nach `un.checkAppRunning`, ein Update ruft den alten Deinstaller mit `/S` und `--updated` auf.
  - Der Test aus Ticket 48 läuft unverändert.
  - **Gegenproben:** Jede dieser Änderungen am Skript lässt genau einen Test scheitern: ohne `${Silent}`, ohne `${isUpdated}`, ohne die Bedingung des Häkchens, `${orIfNot}` statt `${andIfNot}`, `RMDir /r` statt `rmdir /s`, `THub-dev` oder `$PROFILE\.claude` als Ordner, Häkchen anfangs an, Wahl von aussen gesetzt, anderer Text, ohne `SetShellVarContext current`.
- **Geprüft ohne Deinstallation:**
  - `npm run dist` lief ohne Fehler und ohne Warnung von makensis (`-WX`). Für den Deinstaller meldet makensis „Uninstall: 4 pages“ (diese Seite, Wahl der Installation, Fortschritt, Fertig). Wie bei jedem Bau startet electron-builder dabei sein Zwischenprogramm, das still nur die Datei des Deinstallers schreibt (`WriteUninstaller`); installiert oder deinstalliert wurde nichts.
  - **Gebauter Deinstaller:** `Uninstall THub.exe` mit 7-Zip aus `release\THub Setup 0.7.0.exe` geholt und seinen Kopf mit Node entpackt (nur gelesen, nie gestartet). Er enthält Titel, Untertitel, Häkchen, Hinweis, den Aufruf `cmd.exe" /d /c rmdir /s /q "` mit `…\THub` und die beiden Zeilen für die Details; der Text der Willkommensseite fehlt. Vorgehen in `docs/entwicklung.md` unter „Installer“.
  - **Logik des Makros ausgeführt:** ein eigenes, stilles NSIS-Programm, nur im Temp-Ordner, mit `customUnInstall` aus `installer.nsh`. Darin war `$APPDATA` durch einen Testordner ersetzt, `${Silent}` und `${isUpdated}` kamen aus Parametern, die Zeilen zur Registry waren entfernt. Mit Häkchen war der Testordner weg (samt schreibgeschützter Datei in `.git\objects\pack` und Junction); das Ziel der Junction und eine Datei neben dem Datenordner standen noch. Ohne Häkchen, mit leerer Wahl, mit `--updated` und still blieb alles. Eine 1,5 s lang gesperrte Datei war nach dem dritten Versuch weg (2,5 s); eine 6 s lang gesperrte blieb als einzige liegen, und das Programm lief zu Ende.
  - Typecheck grün, `npm test` 2087 Tests in 89 Dateien (vorher 2076 in 88), `node build.mjs` grün; `package-lock.json` blieb unverändert.
- **Nicht geprüft:** wie die Seite aussieht und ob ein echter Deinstaller den Datenordner löscht. Beides steht in der Abnahme von Hand (`docs/abnahme.md`, Ticket 55), samt einer Junction im Datenordner. Den Changelog ergänzt der Koordinator.
