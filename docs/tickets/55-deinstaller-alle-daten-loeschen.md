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
- **Welcher Ordner:** Den Ordner bestimmt die erste Seite beim Klick auf „Deinstallieren“, nur mit Häkchen (`un.thubSeiteDatenVerlassen`, Ergebnis in `$thubDatenordner`). Es ist `%APPDATA%\THub` des Kontos, das an der Windows-Sitzung angemeldet ist (`SetShellVarContext current`, weil Electron die Daten immer beim Benutzer ablegt). Den Datenordner eines anderen Kontos löscht der Deinstaller nie (Befund 1 aus dem Review und der Nachprüfung):
  - **Im erhöhten Deinstaller des UAC-Plugins** (`${UAC_IsInnerInstance}`) liefert den Ordner der nicht erhöhte Deinstaller der Person, die deinstalliert, über `UAC_AsUser_Call`; er wartet, solange der erhöhte läuft. So trifft es auch bei einer Erhöhung mit einem anderen Administrator-Konto den Ordner dieser Person.
  - **Sonst** nimmt der Deinstaller seinen eigenen Ordner, aber nur, wenn er unter dem Konto der Sitzung läuft (`un.thubKontoIstSitzungskonto`): `GetUserNameExW` mit `NameSamCompatible` („DOMÄNE\Name“) muss gleich sein wie `WTSDomainName` und `WTSUserName` der eigenen Sitzung aus `WTSQuerySessionInformationW`. Läuft er von Anfang an unter einem anderen Konto („Als Administrator ausführen“ mit einem Administrator-Konto, oder Windows erhöht ein Deinstallationsprogramm aus „Installierte Apps“ selbst), weichen sie ab. Lässt sich eines davon nicht lesen, gilt das ebenfalls als abweichend.
  - **Geprüft wird jeder Ordner** (`un.thubDatenordnerPruefen`), auch ein unerwarteter Wert aus `UAC_AsUser_Call`: Er muss absolut sein (`X:\…` oder `\\Server\…`), auf `\THub` enden (gross geschrieben wie im Skript), darf nicht die Wurzel eines Laufwerks sein und weder `"`, `<`, `>`, `|`, `*`, `?`, einen Doppelpunkt ausser nach dem Laufwerksbuchstaben noch `\..\` enthalten.
  - **Bleibt kein Ordner übrig** (Konto weicht ab, nichts geliefert, Prüfung nicht bestanden), bleibt `$thubDatenordner` leer: Gelöscht wird nichts, und eine MessageBox sagt „Die Daten von THub wurden nicht gelöscht: Der Datenordner des angemeldeten Benutzers liess sich nicht bestimmen.“
- **Wann gelöscht wird:** nur in `${ifNot} ${isUpdated}`, `${andIfNot} ${Silent}` und `${andIf} $thubAlleDatenLoeschen == ${BST_CHECKED}`, und nur wenn der Ordner bestimmt ist und existiert.
  - **Update:** Der neue Installer ruft den alten Deinstaller mit `/S /KEEP_APP_DATA --updated` auf (`include/installUtil.nsh`); beide Bedingungen greifen. Startet jemand den neuen Installer mit `--delete-app-data`, fehlt `--updated`, `/S` aber bleibt.
  - **Still** (`/S`): Die Seite erscheint nicht, die Wahl bleibt leer, und `${Silent}` greift zusätzlich.
- **Befund: `RMDir /r` folgt Junctions.** Das NSIS von electron-builder (3.0.4.1) löschte in einem Versuch im Temp-Ordner mit `RMDir /r` den Inhalt des Ziels einer Junction, die im gelöschten Ordner lag. Eine Junction im Datenordner, etwa auf `.claude`, hätte so Daten ausserhalb gelöscht. Deshalb löscht der Deinstaller mit `rmdir /s /q` von cmd über nsExec, ohne Fenster und ohne AutoRun von cmd (`/d`). Im Versuch entfernte `rmdir /s` nur die Junctions (auch eine tief im Ordner und den Datenordner selbst als Junction), liess ihre Ziele samt Inhalt stehen und löschte schreibgeschützte, versteckte und Systemdateien sowie Namen mit Leerzeichen, `&` und Klammern.
  - **Ordner über eine Umgebungsvariable** (Befund 3 aus dem Review): `cmd /c` ersetzt `%NAME%` auch in Anführungszeichen, mit verzögerter Erweiterung (Registry-Wert `DelayedExpansion`, den `/d` nicht abschaltet) auch `!NAME!`. Beides darf in einem Benutzernamen vorkommen, und dann träfe `rmdir` einen fremden Ordner. Der Deinstaller setzt deshalb die Umgebungsvariable `THUB_DATENORDNER_LOESCHEN` (`SetEnvironmentVariable` über das System-Plugin; der Ordner geht als Register `r0` hinein, nicht als Text im Aufruf) und ruft `cmd.exe /d /v:off /c rmdir /s /q "%THUB_DATENORDNER_LOESCHEN%"` auf. Den Wert einer Variablen wertet cmd nicht nochmals aus, und laut `cmd /?` haben Befehlszeilenoptionen wie `/v:off` Vorrang vor der Registry. Danach löscht der Deinstaller die Variable wieder.
  - **Nur mit sicher gesetzter Variable** (Nachprüfung): Meldet `SetEnvironmentVariable` 0 oder liest `ReadEnvStr` danach nicht genau den Ordner zurück (Vergleich mit Gross und Klein), löscht der Deinstaller nichts, damit `rmdir` nie einen älteren Wert der Variablen trifft. Eine MessageBox sagt dann „Die Daten von THub wurden nicht gelöscht. Sie liegen weiter in: …“.
  - **Was liegen bleibt:** Ist eine Datei gesperrt, löscht `rmdir /s` den Rest und meldet trotzdem 0. Der Deinstaller prüft deshalb, ob der Ordner noch da ist, und versucht es nach je 1 s bis zu dreimal (eben beendete Prozesse von THub, etwa die Shells der Tabs, halten womöglich noch Dateien). Bleibt danach etwas, nennt eine MessageBox den Ordner („Nicht alle Daten von THub liessen sich löschen. Der Rest liegt in: …“), und die Deinstallation läuft weiter.
  - **Keine Meldung in den Details** (Befund 2 aus dem Review): electron-builder zeigt die Details des Deinstallers nie (`ShowUninstDetails nevershow` in `common.nsh`); die erste Fassung schrieb den Rest nur dorthin. Alle drei Meldungen sind deshalb MessageBoxen; sie stehen in den drei Bedingungen und erscheinen also nie bei einer stillen Deinstallation.
  - electron-builders eigenes `--delete-app-data` und die Option `deleteAppDataOnUninstall` löschen mit `RMDir /r` und folgen damit ebenfalls Junctions. THub verwendet beides nicht; `docs/entwicklung.md` warnt davor.
- **Was gelöscht wird:** der ganze Ordner `%APPDATA%\THub` der Person, die deinstalliert, also `state.json`, Verlauf, `aufgaben.json` und der Ordner `aufgaben`, die Hook- und MCP-Dateien für Claude, die Ordner der weiteren Claude-Konten (ab Ticket 53) und was Electron dort ablegt. Nicht gelöscht werden `%APPDATA%\THub-dev`, `%APPDATA%\TermHub` (Ordner vor der Umbenennung, den THub nur einmal liest), `.claude` und `.claude.json`, die Arbeitsordner der Tabs, die Datenordner anderer Konten und alles, worauf eine Junction im Datenordner zeigt. Den Eintrag „Mit Windows starten“ entfernt wie bisher der Schritt aus Ticket 48, auch ohne Häkchen.
- **Grenzen:**
  - **Für alle Benutzer installiert:** Ist THub nur für alle installiert, erhöht sich der Deinstaller schon beim Start (`setInstallModePerAllUsers` in `multiUser.nsh`, aufgerufen aus `un.onInit`), aber nur, wenn er noch keine Administratorrechte hat. Die ganze Oberfläche samt Seite läuft dann im erhöhten Deinstaller, und die Seite erscheint einmal. Ist THub für den Benutzer und für alle installiert und wählt man auf der Seite danach „für alle“, erhöht er sich erst dort; der erhöhte zeigt die Seite nochmals, und es gilt die Wahl dort. Den Ordner liefert in beiden Fällen der nicht erhöhte Deinstaller. Hat der Deinstaller schon beim Start Administratorrechte unter einem anderen Konto, gibt es keinen nicht erhöhten; dann löscht er nichts und sagt es (siehe oben).
  - **Nicht ausgeführt:** Der Weg über `UAC_AsUser_Call` und ein Deinstaller unter einem anderen Konto brauchen eine echte Erhöhung mit Rückfrage von Windows bzw. ein zweites Konto und liessen sich deshalb nicht ausführen. Geprüft sind sie am Skript, an den Vorlagen von electron-builder (`UAC.nsh`, `multiUser.nsh`), mit dem Test und, für den Vergleich der Konten, mit einer Variante des Testprogramms. THub wird normalerweise für den eigenen Benutzer installiert.
  - **Sprache:** Die Seite und die Meldungen sind deutsch, auch wenn der Deinstaller sonst in einer anderen der 26 Sprachen von electron-builder läuft.
  - **Ältere Deinstaller:** Ein Update ruft immer den Deinstaller der installierten Version auf. Das Häkchen gibt es also erst, wenn eine Version mit diesem Ticket installiert ist.
- **Tests:** `test/main/uninstaller.test.ts` (20):
  - `build.nsis.include` und beide Makros;
  - die Seite im Makro `customUnWelcomePage` mit Funktion zum Anzeigen und zum Verlassen, Text des Häkchens, Titel, Knopf „Deinstallieren“ und Hinweis auf `.claude`;
  - anfangs aus (angehakt nur in `${if} $thubAlleDatenLoeschen == ${BST_CHECKED}`), und die Wahl kommt nur aus dem Häkchen;
  - der Ordner: `%APPDATA%\THub` nach `SetShellVarContext current`, mit dem Namen aus `dataFolders` (nie `THub-dev`), sonst leer; im erhöhten Deinstaller über `UAC_AsUser_Call`, sonst aus dem eigenen Prozess nur nach dem Vergleich der Konten; der Vergleich (Prozess gegen Domäne und Name der Sitzung, sonst 0); übernommen erst nach `un.thubDatenordnerPruefen`, vorher geleert, nur mit Häkchen bestimmt, und nichts anderes setzt ihn;
  - im ganzen Skript genau ein Befehl, der löscht, verschiebt oder ein Programm startet: `cmd.exe /d /v:off /c rmdir /s /q "%THUB_DATENORDNER_LOESCHEN%"`. Das System-Plugin ruft nur eine feste Liste auf (Konto, Sitzung, Umgebungsvariable). Löschen und Setzen der Variablen stehen in den drei Bedingungen ohne `${orIf}` und ohne `${else}`; `rmdir` nur bei bestimmtem und vorhandenem Ordner und wenn die Variable gesetzt ist und ihn enthält; `.claude` steht nur im Hinweis;
  - die drei MessageBoxen (Ordner unbekannt, Variable nicht gesetzt, Rest liegt noch) nur in den drei Bedingungen, und keine Meldung nur in den Details;
  - fünf Annahmen über die Vorlagen von electron-builder: eigene erste Seite anstelle der Willkommensseite und vor dem Fortschritt, der Schritt nach `un.checkAppRunning`, ein Update ruft den alten Deinstaller mit `/S` und `--updated` auf, für alle installiert erhöht sich der Deinstaller über das UAC-Plugin schon beim Start, `ShowUninstDetails nevershow`.
  - Der Test aus Ticket 48 läuft unverändert.
  - **Gegenproben:** Jede dieser 26 Änderungen am Skript lässt einen oder zwei Tests scheitern: ohne `${Silent}`, ohne `${isUpdated}`, ohne die Bedingung des Häkchens, `${orIfNot}` statt `${andIfNot}`, `RMDir /r` statt `rmdir /s`, der Ordner in der Befehlszeile statt in der Variablen, ohne `/v:off`, `THub-dev` oder `$PROFILE\.claude` als Ordner, ohne `SetShellVarContext current`, erhöht ohne `UAC_AsUser_Call`, ohne leeren Anfangswert, Rest nur in den Details, ohne Meldung bei unbekanntem Ordner, ohne Prüfung auf leeren Ordner, Häkchen anfangs an, Wahl von aussen gesetzt, anderer Text, ohne Vergleich der Konten, Konto immer gleich, nur Name ohne Domäne, ohne Prüfung des Pfads, Pfad ohne `\THub` am Ende, Rückgabe von `SetEnvironmentVariable` übergangen, ohne `ReadEnvStr`, ohne Startwert für `$1`.
- **Geprüft ohne Deinstallation:**
  - `npm run dist` lief ohne Fehler und ohne Warnung von makensis (`-WX`). Für den Deinstaller meldet makensis „Uninstall: 4 pages“ (diese Seite, Wahl der Installation, Fortschritt, Fertig). Wie bei jedem Bau startet electron-builder dabei sein Zwischenprogramm, das still nur die Datei des Deinstallers schreibt (`WriteUninstaller`); installiert oder deinstalliert wurde nichts.
  - **Gebauter Deinstaller:** `Uninstall THub.exe` mit 7-Zip aus `release\THub Setup 0.7.0.exe` geholt und seinen Kopf mit Node entpackt (nur gelesen, nie gestartet). Er enthält Titel, Untertitel, Häkchen, Hinweis, den Aufruf `cmd.exe" /d /v:off /c rmdir /s /q "%THUB_DATENORDNER_LOESCHEN%"`, die Aufrufe von `GetUserNameExW`, `WTSQuerySessionInformationW` und `SetEnvironmentVariable` und alle drei Meldungen; der Text der Willkommensseite fehlt. Vorgehen in `docs/entwicklung.md` unter „Installer“.
  - **Logik ausgeführt:** ein eigenes, stilles NSIS-Programm, nur im Temp-Ordner, mit den Funktionen der ersten Seite und `customUnInstall` aus `installer.nsh`. Darin war `$APPDATA` durch einen Ordner `appdata` neben dem Programm ersetzt, `${Silent}`, `${isUpdated}` und das Häkchen kamen aus Parametern, eine MessageBox schrieb eine Zeile in eine Datei, und die Zeilen zur Registry waren entfernt. Das Programm lag in einem Ordner `w%HX%b!HY!'&(1)^,$x`, mit `HX=ZZ` und `HY=QQ` in der Umgebung; daneben standen fremde Ordner mit den Namen, die eine Auswertung durch cmd ergäbe.
    - **Stand vor dem Review** im selben Aufbau: Er liess den eigenen Datenordner stehen und löschte den fremden `wZZb!HY!…\appdata\THub` (Befund 3 nachgestellt).
    - **Jetzt:** Der Vergleich der Konten ergab auf diesem Rechner (Azure-AD-Konto) „gleich“. Mit Häkchen ist der eigene Ordner weg; alle drei fremden, das Ziel einer Junction und eine Datei neben dem Datenordner stehen noch. Ohne Häkchen, mit `--updated` und still bleibt alles. Ohne bestimmten Ordner bleibt alles, und es kommt die Meldung „… liess sich nicht bestimmen“. Eine 1,5 s lang gesperrte Datei ist nach dem Wiederholen weg; eine 6 s lang gesperrte bleibt als einzige liegen, und die Meldung nennt den vollen Ordner.
    - **Varianten:** Mit einem anderen Konto der Sitzung (Wert nach dem Lesen ersetzt) bleibt alles, und es kommt „… liess sich nicht bestimmen“. Scheitert `SetEnvironmentVariable` (Rückgabe 0) oder enthält die Variable etwas anderes, bleibt alles, und es kommt „… Sie liegen weiter in: …“.
    - **Prüfung der Pfade:** angenommen werden `C:\Users\ich\AppData\Roaming\THub`, derselbe Pfad mit `%`, `!`, `'`, `&`, Klammern, `^`, Komma und `$` im Benutzernamen und `\\server\freigabe\ich\AppData\Roaming\THub`; abgelehnt werden ein leerer Wert, `THub`, ein relativer Pfad, `C:\THub`, `…\THub-dev`, `…\thub`, `C:\Users\ich\.claude`, `…\THub\`, `C:\Users\ich\..\THub`, ein Pfad mit `"` und eingeschleusten Befehlen, mit `*`, mit `|` und mit einem zweiten Doppelpunkt.
    - `/v:off` gegen `DelayedExpansion` in der Registry ist nicht nachgestellt, denn der Registry-Wert wäre eine Einstellung des Nutzers. Der Reviewer hat mit `/v:on` gezeigt, dass cmd `!NAME!` sonst ersetzt.
  - Typecheck grün, `npm test` 2096 Tests in 89 Dateien (vor dem Ticket 2076 in 88), `node build.mjs` grün; `package-lock.json` blieb unverändert. Bei der Nachprüfung lief der Test „liest Zeichenketten aus der Registry“ in `test/main/shells.test.ts` (echtes `reg query`, nicht vom Deinstaller berührt) auf dem belasteten Rechner zweimal in sein Zeitlimit von 5 s; einzeln und mit `--maxWorkers=4` war alles grün.
- **Nicht geprüft:** wie die Seite und die Meldungen aussehen, ob ein echter Deinstaller den Datenordner löscht, der Weg über `UAC_AsUser_Call` bei einer Installation für alle und ein Deinstaller unter einem anderen Konto. Das steht in der Abnahme von Hand (`docs/abnahme.md`, Ticket 55), samt einer Junction im Datenordner. Den Changelog ergänzt der Koordinator.
- **Nach der zweiten Nachprüfung (Koordinator):** `GetUserNameExW` gibt ein `BOOLEAN` zurück; gemessen standen im Rest des Registers zufällige Werte, sodass `$2 != 0` immer galt (ungefährlich, weil der Name im Fehlerfall leer bleibt). Jetzt zählt nur das unterste Byte (`IntOp $2 $2 & 0xFF`). Die Prüfung der Pfade lehnt zusätzlich `/` ab, weil Windows `C:\x/..\THub` als `C:\THub` liest (nur mit einem gezielt erzeugten Wert erreichbar). Tests ergänzt; der Bau des Installers läuft ohne Warnung von makensis. Mögliche Grenze laut Reviewer, nicht geprüft: Bei Microsoft-Konten oder einer Domänen-Anmeldung per UPN könnte WTS eine andere Form des Namens liefern; dann gilt das Konto als „anders“, und der Deinstaller löscht nichts und meldet es (sicher, aber das Häkchen wirkt dort nicht). Auf dem Azure-AD-Konto des Nutzers ist der Vergleich gemessen „gleich“.
