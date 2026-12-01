# THub – Aufbau und Entwicklung

Wie THub gebaut ist, wie es getestet wird und wie man daran arbeitet. Die Bedienung steht im [Handbuch](handbuch.md), die Kurzfassung im [README](../README.md).

## Aufbau

| Teil | Technik |
|---|---|
| App-Hülle | [Electron](https://www.electronjs.org/) 45 |
| Oberfläche | [React](https://react.dev/) 19 mit TypeScript, normales CSS mit Design-Variablen (hell/dunkel) |
| Terminal-Darstellung | [xterm.js](https://xtermjs.org/) 6 (`@xterm/xterm`, `addon-fit`, `addon-serialize`) |
| Shell-Prozesse | [node-pty](https://github.com/microsoft/node-pty) über ConPTY, und zwar die mitgelieferte (`conpty.dll`, `OpenConsole.exe` wie im Windows Terminal) |
| Prozess-Sonde, Wachhalten | [koffi](https://koffi.dev/) 3.3.8 (exakt gepinnt) |
| Build | esbuild (Bündeln), TypeScript (nur Typecheck), electron-builder (NSIS-Installer) |
| Tests | Vitest |

### Workspace-Kern und Ports

Der Hauptprozess ist die einzige Quelle der Wahrheit für den Zustand. Die gesamte Tab-Logik besitzt der **Workspace-Kern** [`src/main/workspace/workspace.ts`](../src/main/workspace/workspace.ts), ein tiefes Modul ohne Electron: Tabs anlegen, umbenennen, verschieben, schliessen und wieder öffnen, Wiederherstellen beim Start, aktueller Ordner, Claude-Zuordnung und Status, Hinweise, zuletzt benutzte Ordner, Einstellungen, Fensterangaben, Beenden.

Nach aussen hängt der Kern nur an schmalen **Ports** ([`ports.ts`](../src/main/workspace/ports.ts)), die im Betrieb echt und in den Tests nachgemacht sind:

| Port | Im Betrieb |
|---|---|
| Terminal-Backend: Shell starten, schreiben, Grösse ändern, beenden; meldet Ausgabe, Ende, Prozess-ID | [`ptyManager.ts`](../src/main/ptyManager.ts) (node-pty), Start mit Integration über [`shellLaunch.ts`](../src/main/shellLaunch.ts), Umgebung aus [`shellEnv.ts`](../src/main/shellEnv.ts) |
| Speicher: Zustand und Verlauf pro Tab | [`store.ts`](../src/main/store.ts): `state.json` entprellt und atomar, Verlauf unter `history\` |
| Aufgaben-Speicher (Ticket 42): Listen und Aufgaben | [`taskStore.ts`](../src/main/taskStore.ts): `aufgaben.json` entprellt und atomar, getrennt von `state.json`; eine unlesbare Datei wird als `aufgaben.json.corrupt-<Zeit>` beiseitegelegt |
| Uhr, System (Ordner, Dateien, `.git` in einem Ordner, Benutzer, Bildschirme, 8.3-Kurznamen) | [`system.ts`](../src/main/system.ts) |
| Prozess-Sonde: alle Prozesse in einer Abfrage, gezieltes Beenden | [`processProbe.ts`](../src/main/processProbe.ts) |
| Wachhalten: Stufe aus, nur Rechner, Rechner und Bildschirm | [`keepAwake.ts`](../src/main/keepAwake.ts): Energie-Anforderung bei Windows über koffi; im Testmodus nur eine Zeile in der Ausgabe |

**ConPTY:** Das Terminal-Backend startet jede Shell über die mit node-pty gelieferte ConPTY (`useConptyDll`), dieselbe wie im Windows Terminal. Die ConPTY von Windows schickte, was eine Shell neu zeichnet, erst mit ihrem nächsten Bild, rund 16 ms nach der Taste; das machte das Blättern im Befehlsverlauf träge (Ticket 24, Messungen in der Spezifikation unter „Shell-Integration“). Lässt sich die mitgelieferte nicht starten, nimmt das Backend für den Rest der Sitzung die von Windows. Die mitgelieferte fragt beim Start nach den Merkmalen des Terminals (DA1), worauf xterm.js antwortet, und leert den sichtbaren Bereich nicht selbst: Die Oberfläche setzt den Cursor vor jedem Start oben links in einen leeren Bereich (`startArea`), das Bisherige bleibt im Scrollback.

Die reinen Regeln liegen in eigenen Modulen neben dem Kern, alle ohne Electron:

| Modul | Inhalt |
|---|---|
| [`schema.ts`](../src/main/workspace/schema.ts) | gespeicherter Zustand (Version 2), Prüfung beim Laden, Übernahme aus Version 1; Ansicht des Aufgaben-Tabs (`tasksView`, Ticket 44) |
| [`folders.ts`](../src/main/workspace/folders.ts) | Tab-Namen nach dem Ordner, zuletzt benutzte Ordner |
| [`groups.ts`](../src/main/workspace/groups.ts) | Tab-Gruppen (Ticket 36): Status und Punkt am Pfeil einer Gruppe (`groupDisplay`, Ticket 40), verstreute Tabs zusammenrücken, Einfügestelle ohne eine Gruppe zu teilen; die Einträge der Leiste leiten Kern und Oberfläche gleich ab ([`src/shared/barEntries.ts`](../src/shared/barEntries.ts)) |
| [`cwdReport.ts`](../src/main/workspace/cwdReport.ts) | Ordner-Meldungen der Shell (OSC 7, OSC 9;9) im rohen Ausgabestrom |
| [`claude.ts`](../src/main/workspace/claude.ts) | Claude-Zuordnung: Vertrag von Starter und Hooks, Regeln |
| [`tabStatus.ts`](../src/main/workspace/tabStatus.ts) | Status-Zeilen des Zustandsautomaten, Eingaben (Esc, Antwort), Vorrang der Anzeige |
| [`processRules.ts`](../src/main/workspace/processRules.ts) | ob in einem Tab Prozesse laufen; welche Prozesse mit einem Tab enden |
| [`resume.ts`](../src/main/workspace/resume.ts) | welche Claude-Session fortgesetzt wird, Startbefehl pro Shell: Starter mit `--resume <Kennung>` und, für den Aufgaben-Tab (Ticket 44), Starter ohne Argumente (`newSessionCommand`) |
| [`toasts.ts`](../src/main/workspace/toasts.ts) | Hinweise: Plätze pro Tab, Countdown nur bei sichtbarem Fenster (gemeldet vom Renderer, unabhängig vom Fokus); die gelöschte Aufgabe (Ticket 46) mit 8 Sekunden Countdown, die ihren ganzen Stand für „Rückgängig“ hält, solange sie steht |
| [`openPoints.ts`](../src/main/workspace/openPoints.ts) | Anweisung an Claude und Erkennung offener Punkte |
| [`windowPlacement.ts`](../src/main/workspace/windowPlacement.ts) | wo das Fenster öffnet |
| [`shellIds.ts`](../src/main/workspace/shellIds.ts) | Shell-Kennungen (`pwsh`, `powershell`, `cmd`, `gitbash`, `wsl:<Distribution>`) und Anzeigenamen |
| [`tasks.ts`](../src/main/workspace/tasks.ts) | Aufgaben-Kern (Ticket 42): Listen und Aufgaben erfassen, ändern, erledigen; lädt und speichert über den Port Aufgaben-Speicher. Der Workspace-Kern besitzt ihn und reicht die Aufrufe der Werkzeuge weiter (`claudeToolCall`), ebenso die Befehle der Übersicht (Ticket 46: ändern, löschen und zurückholen, Listen umbenennen, umfärben, löschen). Kennungen vergibt er aus dem Zähler `lastIds`, damit gelöschte nie wiederkommen |
| [`taskLists.ts`](../src/main/workspace/taskLists.ts) | Listen-Zuordnung: genannte Liste (gleicher Name ohne Gross/Klein), Projekt-Liste nach dem Projektordner, „Allgemein“ mit dem Aufgaben-Ordner, ähnliche Listennamen (Damerau-Levenshtein, Anfang; Ticket 43), Farbe einer neuen Liste |
| [`projectFolder.ts`](../src/main/workspace/projectFolder.ts) | Projektordner eines Tabs für die Aufgaben (Ticket 43): vom Ordner der Claude-Session bzw. dem letzten Ordner des Tabs nach oben das nächste Git-Repository (System-Port `hasDotGit`), höchstens bis zum Benutzerordner; `null` („Allgemein“) für Benutzerordner, Laufwerkswurzel, Aufgaben-Ordner, unbekannten Tab und den Aufgaben-Tab (Ticket 44) |
| [`taskSchema.ts`](../src/main/workspace/taskSchema.ts) | `aufgaben.json` (Version 1), tolerantes Lesen |
| [`taskTools.ts`](../src/main/workspace/taskTools.ts), [`taskInstructions.ts`](../src/main/workspace/taskInstructions.ts) | die fünf Aufgaben-Werkzeuge für Claude: Beschreibung für `tools/list`, Prüfen der Argumente, Antworten als Text mit „Jetzt: …“ und Fehler als Ergebnis mit `isError`; die Anleitung für Claude, in einer eigenen Datei |
| [`mcp.ts`](../src/main/workspace/mcp.ts) | Protokoll von `POST /mcp` als reine Funktion (MCP über HTTP, zustandslos, Antworten als JSON) |

Gemeinsamer Code von Kern und Oberfläche in [`src/shared/`](../src/shared): die Einträge der Tab-Leiste (`barEntries.ts`), die Typen der Aufgaben samt Listenfarben (`tasks.ts`), Termin und Frist prüfen und mit Wochentag schreiben (`taskDates.ts`) und die Zeitleiste der Aufgaben (`timeline.ts`, Ticket 42): Gruppen Überfällig bis Ohne Termin, Reihenfolge nach dem Ordnungswert (dem früheren von Termin und Frist), Zahl für den Knopf und Texte für Termin und Frist. Die Werkzeuge gruppieren ihre Antworten danach, die Übersicht im Aufgaben-Tab und die Zahl am Knopf (Ticket 45) ebenso.

[`main.ts`](../src/main/main.ts) verdrahtet alles: Einzelinstanz, Shell-Erkennung ([`shells.ts`](../src/main/shells.ts)) und Prüfung der Execution Policy ([`executionPolicy.ts`](../src/main/executionPolicy.ts)) parallel zum Start, lokale Schnittstelle, Hook-Dateien und MCP-Konfiguration, Aufgaben-Ordner, Kern, Fenster, IPC und geordnetes Beenden. Dazu [`theme.ts`](../src/main/theme.ts) (hell/dunkel, Fensterknöpfe), [`openFolder.ts`](../src/main/openFolder.ts) („Ordner im Explorer öffnen“), [`dataFolder.ts`](../src/main/dataFolder.ts) (Datenordner, Übernahme aus „TermHub“) und [`devMenu.ts`](../src/main/devMenu.ts).

### IPC-Vertrag

[`src/shared/types.ts`](../src/shared/types.ts) ist der Vertrag zwischen Oberfläche und Kern: `WorkspaceSnapshot` beim Laden, danach `WorkspaceEvent` (Tabs, Hinweise, Einstellungen, Verbrauch für den Verbrauchsbalken, Aufgaben samt Ansicht des Aufgaben-Tabs, Ausgabe, Ende, Hinweis im Terminal, Verlauf wiederherstellen bzw. anfordern, Rückfrage beim Schliessen), in die andere Richtung nur `WorkspaceCommand`. Die Kanalnamen stehen in `IPC`. [`preload.ts`](../src/preload/preload.ts) stellt dem Renderer die API `window.thub` bereit.

- Shells startet nur der Kern, und erst, wenn der Renderer die Ansicht des Tabs mit Spalten und Zeilen als bereit gemeldet hat (`viewReady`). So geht keine Ausgabe verloren, und ein wiederhergestellter Verlauf steht vor der ersten Ausgabe der Shell.
- Pausierte Claude-Tabs bekommen ihre Ansicht erst, wenn sie angezeigt werden.
- **Aufgaben** (Ticket 44): Der Schnappschuss enthält `tasks` (Listen, Aufgaben, `reminderTime` und die Ansicht des Aufgaben-Tabs). Jede Änderung, auch durch Claude über `/mcp`, meldet das Ereignis `tasks` mit dem ganzen Stand; der Aufgaben-Kern ruft dafür bei jedem Speichern einen Rückruf des Workspace-Kerns. `openTasks` öffnet den Aufgaben-Tab oder springt zu ihm, `tasksViewChange` ändert Breite und Einklappen des Claude-Fensters sowie Ansicht, Filter und „Erledigte“ (Ticket 46), `taskSetDone` hakt eine Aufgabe in der Übersicht ab oder öffnet sie wieder (Ticket 45). Ticket 46 bringt `taskUpdate` (`TaskEdit`), `taskDelete` mit dem Hinweis `taskDeleted`, `taskRestore` (nur mit der Kennung; den gelöschten Stand hält der Kern im Hinweis), `listRename`, `listRecolor` und `listDelete`; der Stand nennt dazu „Allgemein“ (`generalListId`). Den Aufgaben-Tab erkennt die Oberfläche an `TabSnapshot.special`. Zeitleiste und Zahl am Knopf rechnet die Oberfläche selbst aus dem Stand und ihrer Uhr im Minutentakt (`useMinuteClock`); der Kern meldet dafür nichts.
- Den Ordner für „Ordner im Explorer öffnen“ bestimmt der Kern; der Renderer schickt nur die Tab-Kennung, und geöffnet wird nur ein Ordner, den es gibt.
- Links aus dem Terminal öffnet der Hauptprozess ([`openLink.ts`](../src/main/openLink.ts)) mit `shell.openExternal`, nachdem er die Adresse selbst noch einmal geprüft hat: nur `http:` und `https:` ([`src/shared/links.ts`](../src/shared/links.ts)).

### Lokale Schnittstelle und Hooks

[`localApi.ts`](../src/main/localApi.ts) ist ein kleiner HTTP-Server nur auf `127.0.0.1`, auf einem zufälligen freien Port, mit einem pro Start zufälligen Token. Jedes Terminal bekommt `THUB_TAB_ID`, `THUB_API` (Adresse), `THUB_TOKEN` und, ohne blockierende Gruppenrichtlinie, `THUB_STARTER` (Pfad zum Starter). Ohne gültiges Token (`X-THub-Token`) antwortet der Server mit 403.

| Endpunkt | Von | Antwort |
|---|---|---|
| `POST /claude/launch` | Starter, vor dem Start | Tab-Name, neue Session-Kennung (nur bei einer neuen Session), Pfad zur Hook-Datei (mit oder ohne `statusLine`, je nach Einstellung „Verbrauchsbalken anzeigen“), Pfad zur MCP-Konfiguration `mcpConfig` (Ticket 42; fehlt neben einer verwalteten `managed-mcp.json`); 404 für einen unbekannten Tab |
| `POST /claude/started` | Starter, direkt nach dem Start | leer |
| `POST /claude/exit` | Starter, nach dem Ende | leer |
| `POST /hooks/<Ereignis>` | Claude Code, Tab in `X-THub-Tab` | immer sofort leer, nie Entscheidungsfelder; einzige Ausnahme `SessionStart` mit der Anweisung für offene Punkte |
| `POST /claude/statusline` | der Befehl `statusLine` der Hook-Datei (Ticket 38), Tab in `X-THub-Tab`, Inhalt das JSON der Statuszeile | immer sofort leer, auch bei unbrauchbarem Inhalt oder unbekanntem Tab; Claude zeigt deshalb keine Statuszeile |
| `POST /mcp` | Claude Code, MCP-Server `thub` aus `claude-mcp.json` (Ticket 42), Tab in `X-THub-Tab` | MCP über HTTP, zustandslos, Antworten als JSON, kein SSE, keine `Mcp-Session-Id`: `initialize` (angefragte Protokollversion, sonst `2025-11-25`, dazu `instructions`), `ping`, `tools/list`, `tools/call`; Benachrichtigungen 202 ohne Inhalt, andere Methoden (auch `server/discover`) der JSON-RPC-Fehler -32601; `GET` 405 |

Die Hook-Datei schreibt [`hookFile.ts`](../src/main/hookFile.ts) bei jedem Start neu nach der im Spike geprüften Vorlage (`spikes/claude-hooks/empfohlene-hook-datei.json`): HTTP-Hooks für `SessionEnd`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `Stop`, `StopFailure`, `Notification`, `SubagentStart` und `SubagentStop`, Tab und Token aus der Umgebung (`allowedEnvVars`), 2 Sekunden Zeitlimit. Die beiden letzten führen die laufenden Agenten eines Claude-Tabs (Ticket 37, Regeln in [`tabStatus.ts`](../src/main/workspace/tabStatus.ts)); eine laufende Claude-Session kennt neue Ereignisse erst, wenn sie mit der neuen Hook-Datei gestartet oder fortgesetzt wird. `SessionStart` kennt keine HTTP-Hooks und läuft über das `curl.exe` von Windows; fehlt es, übernimmt das nächste andere Ereignis mit neuer Kennung die Zuordnung. Ein zweiter Start öffnet keinen Server und schreibt keine Hook-Datei. Befunde: [`docs/spikes/claude-hooks.md`](spikes/claude-hooks.md).

**Statuszeile für den Verbrauchsbalken** (Ticket 38): Die Hook-Datei setzt `statusLine` auf einen Befehl, der das JSON der Statuszeile mit `curl.exe` an `/claude/statusline` schickt und nichts ausgibt. Claude kennt dafür keine Exec-Form; es führt die Zeichenkette mit Git Bash aus, ohne Git Bash mit PowerShell. Deshalb steht der Pfad mit `/` und ohne Anführungszeichen da, jedes Argument mit Sonderzeichen in einfachen Anführungszeichen (`statusLineCommand`); lässt sich der Pfad so nicht schreiben oder fehlt `curl.exe`, gibt es keinen Eintrag. Es gibt die Datei zweimal: `claude-hooks.json` mit `statusLine` und `claude-hooks-ohne-statuszeile.json` ohne (`writeHookFiles`); welche ein Start von Claude bekommt, entscheidet der Kern in `claudeLaunch` nach der Einstellung. Claude beobachtet die Datei aus `--settings` nicht, eine laufende Session bleibt also bei ihrer. Die Regeln zum JSON (Modell und Kosten pro Tab, Limits des Kontos, tolerantes Lesen, neuerer Stand pro Limit) stehen in [`usage.ts`](../src/main/workspace/usage.ts), was der Balken zeigt in [`usageItems.ts`](../src/renderer/usage/usageItems.ts). Befunde: [`docs/spikes/claude-hooks.md`](spikes/claude-hooks.md), Abschnitt „Statuszeile (Ticket 38)“.

**Aufgaben-Werkzeuge für Claude** (Ticket 42): Neben die Hook-Dateien schreibt [`hookFile.ts`](../src/main/hookFile.ts) bei jedem Start `claude-mcp.json` mit dem Server `thub`: Typ `http`, die Adresse `<Schnittstelle>/mcp` fest eingetragen, Kopfzeilen `X-THub-Token: ${THUB_TOKEN}` und `X-THub-Tab: ${THUB_TAB_ID}`, die Claude aus der Umgebung des Terminals einsetzt; das Token steht also nicht auf der Platte. Beide Hook-Dateien geben die Werkzeuge mit `permissions.allow: ["mcp__thub"]` frei. Der Starter ergänzt `--mcp-config=<Pfad>` bei jedem Start und Fortsetzen, mit `=`, weil die Option beliebig viele Werte nimmt und sonst einen folgenden Prompt als Konfiguration läse. Liegt `%ProgramFiles%\ClaudeCode\managed-mcp.json` vor, nennt `/claude/launch` keinen Pfad (der Kern fragt das bei jedem Start über den System-Port, `fileExists`), weil Claude mit `--mcp-config` sonst beim Start abbricht. Ein Aufruf eines Werkzeugs ändert die Aufgaben über den Aufgaben-Kern, der die Datei schreibt, bevor die Antwort an Claude geht. Die Anleitung für Claude steht in [`taskInstructions.ts`](../src/main/workspace/taskInstructions.ts), unter 4096 Zeichen, und nennt die fünf Werkzeuge, weil Claude MCP-Werkzeuge verzögert lädt. Befunde: [`docs/spikes/claude-hooks.md`](spikes/claude-hooks.md), Abschnitt „MCP-Werkzeuge (Ticket 41)“, Mitschnitte unter `spikes/claude-mcp/samples/`.

### Shell-Integration und Starter

Jede Windows-Shell startet mit der mitgelieferten Integration aus [`resources/shell/`](../resources/shell) (im Paket als echte Dateien unter `resources\shell`). Sie lädt zuerst das normale Profil des Nutzers, schaltet in PowerShell die Befehlsvorschau von PSReadLine ab (`PredictionSource None`, nur wenn PSReadLine die Option kennt), meldet danach bei jedem Prompt den aktuellen Ordner, richtet den `claude`-Ersatz ein (nur mit `THUB_STARTER`) und führt bei Bedarf einmal einen Startbefehl aus.

| Shell | Start | Ordner-Meldung |
|---|---|---|
| PowerShell 7, Windows PowerShell | `-NoLogo -NoProfile -NoExit -EncodedCommand <integration.ps1>`; die Integration lädt die Profile selbst | OSC 9;9, nur für Orte im Dateisystem |
| cmd | `/s /k ""…\integration.cmd""`, ohne `/d`: AutoRun läuft wie gewohnt | OSC 9;9 vorne im `PROMPT` |
| Git Bash | `--rcfile …/integration.bash -i`; lädt, was eine Login-Shell lädt | OSC 7 (`file://…`) per `PROMPT_COMMAND` |

- Der Kern erkennt die Meldungen im rohen Ausgabestrom, auch über Stückgrenzen, wandelt sie in Windows-Pfade (Prozentkodierung, `/c/…` → `C:\…`, 8.3-Kurznamen) und übernimmt nur Ordner, die es gibt. Die Sequenzen bleiben im Strom; xterm.js zeigt sie nicht an.
- **Startbefehl** (zum Fortsetzen von Claude): läuft genau einmal, sobald die Shell bereit ist; PowerShell und Git Bash bekommen ihn über `THUB_START_CMD` (vor dem Ausführen entfernt), cmd in der `/k`-Zeile hinter der Integration. Ohne `THUB_STARTER` ruft er `claude --resume <Kennung>` direkt auf.
- **Umgebung** ([`shellEnv.ts`](../src/main/shellEnv.ts)): ohne geerbte `THUB_*`, `TERMHUB_*`, `npm_*` und `ELECTRON_*`; `NO_PROXY` um `127.0.0.1,localhost` ergänzt; `PSModulePath` ohne die Modulordner von PowerShell 7, damit Windows PowerShell 5.1 auch dann seine Module lädt, wenn THub aus PowerShell 7 gestartet wurde.
- Fehlt die Integration oder scheitert sie, startet die Shell trotzdem. Mitgelieferte Skripte sind reines ASCII oder UTF-8 mit BOM, weil Windows PowerShell 5.1 UTF-8 ohne BOM falsch liest.
- Befunde: [`docs/spikes/starter.md`](spikes/starter.md).

### Prozess-Sonde

[`processProbe.ts`](../src/main/processProbe.ts) fragt mit einem einzigen asynchronen Aufruf von `NtQuerySystemInformation` über koffi alle Prozesse ab (Prozess-ID, Eltern-ID, Programmname, Startzeit), ohne einen Prozess zu starten; das kostet rund 7 ms auf einem Hilfs-Thread. Der Kern nutzt sie für „Prozesse laufen“, für die Wartezeit nach einer Antwort an Claude und um beim Schliessen den ganzen Prozessbaum eines Tabs zu beenden; das Terminal-Backend räumt damit den Konsolen-Host einer von selbst beendeten Shell weg. Die Regeln stehen in [`processRules.ts`](../src/main/workspace/processRules.ts), die Befunde in [`docs/spikes/prozess-sonde.md`](spikes/prozess-sonde.md).

- Ein Prozess ist (Prozess-ID, Startzeit); ein Kind zählt nur unter einem Elternprozess, der nicht jünger ist als es selbst, weil Windows Prozess-IDs wiederverwendet.
- Wurzel ist die Prozess-ID von node-pty; bei Git Bash genau eine Ebene tiefer das `bash.exe`-Kind des Starters `bin\bash.exe`.
- koffi ist exakt auf 3.3.8 gepinnt. Die Binärdatei kommt als optionales Paket `@koromix/koffi-win32-x64`: nie mit `--omit=optional` installieren. Im Paket liegt sie ausserhalb des asar-Archivs (`asarUnpack`), esbuild lässt koffi als `external` stehen.

### Wachhalten

[`keepAwake.ts`](../src/main/keepAwake.ts) hält den Rechner über eine Energie-Anforderung wach (Ticket 28). Beim ersten Einschalten erzeugt es mit `PowerCreateRequest` eine Anforderung mit dem Grund „THub hält den Rechner wach“ (`POWER_REQUEST_CONTEXT_SIMPLE_STRING`); sie bleibt bis zum Ende des Prozesses. „Nur Rechner“ setzt `PowerRequestSystemRequired`, „Rechner und Bildschirm“ zusätzlich `PowerRequestDisplayRequired`; `PowerClearRequest` hebt auf, was nicht mehr gilt. Erst wird gesetzt, dann aufgehoben, damit beim Wechsel keine Lücke entsteht.

- Der Kern meldet die wirksame Stufe beim Start (nach dem Laden des Zustands) und bei jeder Änderung, die sie ändert. Der Port ist idempotent und lädt koffi erst beim ersten Einschalten; „aus“ beim Start kostet nichts.
- **Fehler (Ticket 31):** `set(level)` liefert ein Versprechen. Scheitert das Setzen einer Art (`phase: 'set'`), hebt der Port alles auf, was gesetzt ist, und weist mit einem `KeepAwakeError` zurück (Grund `windows` mit Fehlercode, `load`, `unsupported` oder `other`). Scheitert nur das Aufheben (`phase: 'clear'`), bleibt die Art gesetzt. Der nächste Aufruf versucht es erneut.
- Der Kern schaltet nach einem gescheiterten Setzen das Wachhalten aus, speichert das und zeigt den Fehler-Hinweis (Art `keepAwakeError`, ohne Tab, höchstens einer, unabhängig von „Hinweise im Fenster“); nach einem gescheiterten Aufheben nur den Hinweis. Fehler für eine Stufe, die nicht mehr gewünscht ist, übergeht er. Der Fehler steht zusätzlich in der Ausgabe.
- Endet THub, gibt Windows die Anforderung mit dem Prozess frei; beim Beenden meldet der Kern deshalb nichts.
- **Nicht** `powerSaveBlocker` von Electron: dessen `prevent-app-suspension` stellt nur `PowerRequestExecutionRequired`, und das hält auf Rechnern mit Modern Standby das System nicht sicher wach (Spezifikation, „Rechner wach halten“).

### Renderer

[`src/renderer/`](../src/renderer) ist die React-Oberfläche: Sie zeigt an und schickt Befehle, die Tab-Logik liegt im Kern.

| Datei oder Ordner | Inhalt |
|---|---|
| `useMinuteClock.ts` | Uhr der Oberfläche: jetzt, neu zu Beginn jeder Minute; für Uhrzeiten im Verbrauchsbalken und für Zeitleiste und Zahl der Aufgaben |
| `main.tsx`, `theme.ts` | Einstieg; zuerst das Design übernehmen, dann zeichnen; Terminal-Farbschema aus den Design-Variablen |
| `App.tsx`, `useWorkspace.ts` | Fenster mit Tab-Leiste, Terminal-Fläche, Hinweisen, Palette und Dialogen; Schnappschuss und Ereignisse des Kerns; meldet dem Kern, ob das Fenster den Fokus hat (`windowForeground`) und ob es sichtbar ist (`windowVisible`, Ticket 33) |
| `shortcuts.ts`, `commands.ts`, `fontSize.ts` | Tabelle der Tastenkürzel; Befehle, die Tastenkürzel, Maus und Palette gemeinsam auslösen; `Ctrl` + Mausrad in Schritte |
| `tabs/` | Titelleiste mit Tab-Leiste, Symbol-Platz, Umbenennen, Tooltip, Pfeil-Menü, Rechtsklick-Menü, Rückfrage beim Schliessen, Umsortieren per Ziehen (`useTabDrag.ts`, Rechnungen in `tabDrag.ts`, auch das Ziehen auf einen Gruppen-Tab), Schalter „Rechner wach halten“ mit Pfeil-Menü (`keepAwakeMenu.tsx`); Gruppen (Ticket 36): Gruppen-Tab (`GroupTab.tsx`), Tooltip und Beschriftung des Pfeils (`groupLabels.ts`, Ticket 40), Liste und Menü am Gruppen-Tab (`groupMenu.tsx`), Namen „Gruppenname › Tabname“ (`tabLabel.ts`) |
| `popup/` | Menü und Dialog wie im Prototyp, Bedienung mit der Tastatur (`menuKeys.ts`) |
| `palette/` | Befehlspalette: Einträge, unscharfe Suche, gekürzte Pfade |
| `settings/` | Einstellungsdialog und Übersicht der Tastenkürzel |
| `toasts/` | Hinweise unten rechts; der Stapel weicht der Eingabe im sichtbaren Tab und den Zeilen darunter aus, mit demselben Abstand wie zum Fensterrand (`--toast-edge`), und bleibt über dem Verbrauchsbalken: Wahl des Bands und Ruhe beim Neuzeichnen als reine Rechnung (`stackPlacement.ts`), Messen und Setzen an der Spalte (`useStackPlacement.ts`) |
| `tasks/` | Aufgaben-Tab (Ticket 44): Knopf „Aufgaben“ in der Titelleiste mit der Zahl (`TasksButton.tsx`, Ticket 45), Übersicht mit Kopfzeile, Knopf zum Ein- und Aufklappen und der Zeitleiste oder den Listen darunter (`TasksPanel.tsx`), Gruppen und Zeilen der Zeitleiste mit gemeinsamen Spalten über `subgrid`, auch die erledigten (`TasksTimeline.tsx`), Zahl, Tooltip, Texte der leeren Übersicht, der Rückfrage und des Umbenennens und Listenfarben als reine Funktionen (`tasksOverview.ts`); Ticket 46: Filter, „Nach Zeit | Nach Liste“ und „Erledigte“ (`TasksToolbar.tsx`), nach Zeit oder Liste gruppieren und filtern als reine Funktionen (`overviewGroups.ts`), die aufgeklappte Aufgabe (`TaskDetails.tsx`), die Ansicht nach Liste mit Kopf, Menü, Umbenennen und Rückfrage (`TasksByList.tsx`), aufgeklappte Aufgabe und Scroll-Lage über einen Tab-Wechsel (`useTasksOverview.ts`, in App.tsx gehalten), ziehbare Trennlinie (`TasksSplitter.tsx`), Breite an der Stelle der Maus mit Mindestbreiten als reine Rechnung (`tasksLayout.ts`). Den Aufbau setzt `TerminalArea.tsx`: Übersicht und Linie stehen vor der Karte mit dem Stapel, der dasselbe Element bleibt; die Karte wird schmaler, und der Grössenbeobachter des Stapels passt die Ansicht an. Eingeklappt hat der Stapel keine Fläche, und `TerminalView.fit` lässt die Grösse dann stehen |
| `usage/` | Verbrauchsbalken unter Claude-Tabs (Ticket 38): Zeile, Stufen für ein schmales Fenster, Uhrzeiten, Mini-Balken und Tooltip als reine Funktionen (`usageItems.ts`; ob ein Reset vorbei ist, entscheidet `shownLimit` in `src/shared/usage.ts`), Messen der Stufen, Uhr im Minutentakt und Tooltip über dem Balken (`UsageBar.tsx`) |
| `terminal/` | ein xterm.js pro Tab, inaktive ausgeblendet statt zerstört; Verlauf serialisieren und ausgegraut wiederherstellen (`history.ts`); Rechtsklick und `Ctrl` + Klick auf Links (`mouse.ts`); ob `Ctrl+C` / `Ctrl+V` kopieren, einfügen oder ans Programm gehen (`clipboardKeys.ts`); Links ohne die gestrichelte Linie von xterm.js (`linkUnderline.ts`); Anfang der Eingabe aus Cursorzeile, umbrochenen Zeilen und Claudes Linie, dazu die geschützten Zeilen darunter (`inputArea.ts`), Lage der Eingabe im Fenster (`TerminalView.inputGeometry`) und Meldung von Änderungen an die Hinweise (`onTerminalChange` in `terminalViews.ts`) |
| `styles/` | Design-Variablen und Terminal-Farbschemata aus dem Prototyp (`tokens.css`), dazu die acht Listenfarben (`--list-<Farbe>`) und die Farben für überfällige und heute fällige Fristen (`--task-overdue`, `--task-today`; Ticket 45), übriges CSS (`app.css`) |

**Menüs und Dialoge über der Titelleiste:** Die Titelleiste ist die Zieh-Fläche des Fensters (`-webkit-app-region: drag`). Was darüber liegt oder hineinragt (Menüs, Abdunkelung eines Dialogs, Tooltip), braucht `-webkit-app-region: no-drag`, sonst verschiebt ein Klick dort das Fenster. Menüs bleiben links der nativen Fensterknöpfe (`navigator.windowControlsOverlay`). Solange ein Menü oder Dialog offen ist (`usePopupOpen`), ruhen die Tastenkürzel.

### Gespeicherter Zustand

Im Datenordner (siehe [Entwicklung](#entwicklung)) liegen `state.json`, der Ordner `history\`, die Hook-Dateien `claude-hooks.json` und `claude-hooks-ohne-statuszeile.json`, die MCP-Konfiguration `claude-mcp.json`, die Aufgaben `aufgaben.json` und der Aufgaben-Ordner `aufgaben\` (Ticket 42). `state.json` hat das Schema Version 2; eine Datei der Version 1 wird beim Start übernommen, eine unlesbare als `state.json.corrupt-<Zeit>` beiseitegelegt.

```json
{
  "version": 2,
  "settings": { "defaultCwd": "", "defaultShellId": "pwsh", "theme": "system", "fontSize": 14, "notifications": true, "openPoints": true,
                "keepAwake": false, "keepAwakeMode": "system", "usageBar": true, "reminderTime": "09:00" },
  "tabs": [
    { "id": "…", "name": "Mein Projekt", "nameIsManual": true, "shellId": "gitbash", "startCwd": "C:\\…", "lastCwd": "C:\\…\\src" },
    { "id": "…", "name": "api", "nameIsManual": false, "shellId": "pwsh", "startCwd": "C:\\…\\api", "groupId": "g1",
      "claude": { "sessionId": "…", "cwd": "C:\\…\\api", "confirmed": true, "hadPrompt": true },
      "openPoints": ["Soll der alte Login parallel weiterlaufen?"] }
  ],
  "groups": [{ "id": "g1", "name": "Kunde X", "selectedTabId": "…" }],
  "activeTabId": "…",
  "recentDirs": ["C:\\…\\Mein Projekt"],
  "closedTabs": [],
  "window": { "bounds": { "x": 200, "y": 100, "width": 1200, "height": 760 }, "maximized": false },
  "usageLimits": { "session": { "usedPercent": 38, "resetsAt": 1795780800000 }, "week": { "usedPercent": 21, "resetsAt": 1795834800000 },
                   "extra": [], "reportedAt": 1795774638306, "tabId": "…", "tabName": "api" },
  "tasksView": { "groupBy": "time", "filter": null, "showDone": false, "claudeWidth": 0.4, "claudeCollapsed": false,
                 "claude": { "sessionId": "…", "hadPrompt": true, "confirmed": true } }
}
```

**Limits des Verbrauchsbalkens** (Ticket 38) kamen ebenso ohne neue Schema-Version dazu: `usageLimits` hält den letzten Stand der Limits des Claude-Kontos (Zeiten in Millisekunden seit 1970), `settings.usageBar` den Schalter (fehlt er, ist er an). Modell und Kosten pro Tab werden nicht gespeichert. Gelesen wird tolerant (`normalizeAccountLimits` in `usage.ts`); eine ältere THub übergeht beides, auch das prüft ein Test mit dem Leser von 0.3.1.

**Aufgaben** (Ticket 42) stehen nicht in `state.json`, sondern in einer eigenen Datei `aufgaben.json` mit eigener Schema-Version 1; so betrifft ein Problem mit dem Zustand der Tabs nie die Aufgaben und umgekehrt. Termin und Frist sind lokale Angaben (`JJJJ-MM-TT` oder `JJJJ-MM-TTTHH:MM`), Erfassung und Erledigung Millisekunden seit 1970. `folder` fehlt bei freien Listen; „Allgemein“ hat den Aufgaben-Ordner, eine Projekt-Liste ihren Projektordner (Ticket 43). `acknowledged` benutzt erst Ticket 47. Gelesen wird tolerant (`readTaskFile` in `taskSchema.ts`): unbekannte Felder werden übergangen, unbrauchbare Einträge fallen weg, eine Aufgabe ohne vorhandene Liste kommt nach „Allgemein“. Kennungen sind kurz („t1“, „l1“), damit Claude sie leicht nennt. Seit Ticket 46 kommen Kennungen gelöschter Aufgaben und Listen nie wieder: `lastIds` hält die höchste je vergebene Nummer, ohne neue Schema-Version; fehlt der Zähler oder ist er kleiner als der Bestand, gilt der Bestand. In `state.json` kam dafür nur `settings.reminderTime` dazu (Uhrzeit für Termine und Fristen ohne Uhrzeit, Standard `"09:00"`, ohne neue Schema-Version).

```json
{
  "version": 1,
  "lastIds": { "task": 1, "list": 2 },
  "lists": [
    { "id": "l1", "name": "Allgemein", "folder": "C:\\…\\THub\\aufgaben", "color": "blue", "createdAt": 1796112000000 },
    { "id": "l2", "name": "Post", "color": "green", "createdAt": 1796115600000 }
  ],
  "tasks": [
    { "id": "t1", "listId": "l1", "title": "Installer testen", "note": "", "termin": "2026-12-03T09:00", "frist": "2026-12-04",
      "createdAt": 1796122800000, "doneAt": null, "acknowledged": { "termin": null, "frist": null } }
  ]
}
```

**Aufgaben-Tab** (Ticket 44), ebenso ohne neue Schema-Version: Er steht als gewöhnlicher Eintrag in `tabs` mit `"special": "tasks"`, festem Namen „Aufgaben“, Startordner im Aufgaben-Ordner und, solange Claude darin läuft, seiner Claude-Zuordnung. `tasksView` hält seine Ansicht und die gemerkte Claude-Session (`claude`), die auch nach dem Schliessen des Tabs und dem Ende von Claude bleibt; aus ihr entscheidet der Kern beim Öffnen und nach einem Neustart, ob Claude fortsetzt oder neu beginnt. Gelesen wird tolerant (`normalizeTasksView` in `schema.ts`): höchstens ein Aufgaben-Tab, nie in einer Gruppe, nie unter `closedTabs`. Ein Filter auf eine Liste, die es in `aufgaben.json` nicht gibt, fällt beim Start auf „alle“ (`null`) zurück (Ticket 46). Eine ältere THub übergeht `special` und `tasksView` und zeigt einen gewöhnlichen Claude-Tab im Aufgaben-Ordner; das prüft ein Test mit dem Leser von 0.3.1.

**Gruppen** (Ticket 36) kamen ohne neue Schema-Version dazu: Die Tabs einer Gruppe stehen in `tabs` zusammen und tragen `groupId`; `groups` nennt Kennung, Name und gewählten Tab. Ein geschlossener Tab merkt sich seine Gruppe in `closedTabs[].group` (Kennung, Name, Stelle in der Gruppe). Gelesen wird tolerant (`normalizeGroups` in `schema.ts`). Eine ältere THub übergeht die Felder und zeigt alle Tabs einzeln; das prüft ein Test gegen eine eingefrorene Kopie ihres Lesers (`test/workspace/fixtures/schema-0.3.1.ts`).

Der Verlauf jedes normalen Tabs liegt in `history\<Tab-Kennung>.json` (`{ "version": 1, "savedAt": …, "content": "…" }`). Die Datei eines geschlossenen Tabs bleibt, solange er unter den zuletzt geschlossenen steht, und wird gelöscht, wenn er aus der Liste fällt. Claude-Tabs haben keinen Verlauf: Wird ein Tab zum Claude-Tab, fällt seine Datei weg; wird er wieder normal, sichert ihn die nächste Sicherung neu. Laufzeit-Angaben (Status, Prozess-IDs) werden nicht gespeichert.

## Tests

```powershell
npm test             # Teststelle 1: Kern, Renderer-Logik, Hauptprozess (Vitest, schnell)
npm run test:shells  # Teststelle 2: echte Shells (eigener Testlauf, rund 3 Minuten)
npm run typecheck    # TypeScript prüfen
```

**`npm test`** ([`vitest.config.mts`](../vitest.config.mts)) läuft in Node, ohne Electron und ohne Fenster; lädt getesteter Code doch Electron, schlägt der Test laut fehl.

- `test/workspace/`: der Workspace-Kern mit allen Ports nachgemacht ([`test/support/`](../test/support)): ein Terminal-Backend, das Startaufträge aufzeichnet und Ausgabe und Prozessende einspeisen lässt, Speicher im Arbeitsspeicher, steuerbare Uhr, steuerbare Prozess-Sonde mit Prozessbäumen, nachgemachtes System, ein Port Wachhalten, der die gemeldeten Stufen aufzeichnet. Die lokale Schnittstelle läuft echt auf `127.0.0.1`; die Tests schicken echte HTTP-Anfragen mit Meldungen des Starters und dokumentierten Hook-Nutzdaten. Ein Neustart ist ein neuer Kern auf demselben gespeicherten Zustand. Geprüft wird äusseres Verhalten: Tabs, Tab-Gruppen, Startaufträge, Ordner-Erkennung, Rückfrage, geschlossene Tabs, Claude-Zuordnung und Status, Einfrieren, Prozess-Regeln, Hinweise, offene Punkte, Wiederherstellen, Übernahme aus Version 1, Rechner wach halten samt Fehlern (Ausschalten, Fehler-Hinweis, überholte Fehler), Verbrauchsbalken (Modell und Kosten pro Tab, neuerer Stand der Limits, tolerantes Lesen, Reset nach der Uhr, Speichern; der Befehl `statusLine` der Hook-Datei echt über Git Bash und Windows PowerShell), Aufgaben (Ticket 42: das Protokoll von `/mcp`, die fünf Werkzeuge über echte MCP-Aufrufe mit steuerbarer Uhr, Listen und Farben, Fehler als Ergebnis, Speichern in `aufgaben.json` auch mit dem echten Speicher im Temp-Ordner, beschädigte Datei samt Hinweis, tolerantes Lesen, `reminderTime`, `claude-mcp.json` und `permissions.allow` in den Hook-Dateien, `/claude/launch` mit und ohne verwaltete `managed-mcp.json`; Ticket 43: Projekt-Listen mit `.git` als Ordner oder Datei im nachgemachten System, ähnliche Listennamen mit `neueListe`, Auflisten im Projekt-Tab, die reinen Regeln in `taskListRules.test.ts`), der Aufgaben-Tab (Ticket 44: höchstens einer, Start im Aufgaben-Ordner mit dem Starter ohne Argumente bzw. zum Fortsetzen, gemerkte Session über Schliessen, Ende von Claude und Neustart, Schliessen ohne Rückfrage und ohne „Zuletzt geschlossen“, abgelehntes Umbenennen, Gruppieren und Duplizieren, „Allgemein“ für Aufgaben aus seinem Claude, das Ereignis `tasks`, `tasksView` über einen Neustart und für den Leser von 0.3.1), Abhaken in der Übersicht (Ticket 45: `taskSetDone` hin und zurück, gespeichert, mit `tasks`, über einen Neustart, unbrauchbare Werte), Bearbeiten von Hand und Listen verwalten (Ticket 46, `taskEdit.test.ts` und `taskListManage.test.ts`: `taskUpdate` für jedes Feld und abgelehnte Werte, `taskDelete` und `taskRestore` mit gleicher Kennung und gleichem `acknowledged`, der Hinweis mit Countdown, auch nach gelöschter Liste, Kennungen, die nach dem Löschen nie wiederkommen, auch über einen Neustart, `listRename` mit doppeltem und ähnlichem Namen, `listRecolor`, `listDelete` samt Aufgaben und das Neuentstehen von Projekt-Liste und „Allgemein“, `tasksView` mit Filter auf eine gelöschte Liste). Dafür gibt es einen Aufgaben-Speicher im Arbeitsspeicher und einen MCP-Client (`test/support/mcpClient.ts`).
- `test/renderer/`: reine Logik der Oberfläche ohne DOM: Zuordnung der Tastenkürzel (auch Schweizer Tastatur und Ziffernblock), Übersicht aus derselben Tabelle, `Ctrl` + Mausrad, Tasten im Menü, das Merkmal „Menü offen“, das die Titelleiste von der Zieh-Fläche ausnimmt (auch wenn ein Menü ein anderes ersetzt), Suche und Wirkung jedes Befehls der Palette (auch mit dem Kern), Einträge zu Gruppen in Palette, Menüs und Liste, Tooltip, Pfeil und Punkt am Gruppen-Tab (mit `renderToStaticMarkup`), gekürzte Pfade, Verlauf und Hinweis vor dem Start mit echtem xterm.js in Node (für die Startsequenzen beider ConPTYs), Einfügestelle und Scrollen beim Ziehen; mit echtem xterm.js auch Rechtsklick mit und ohne Mausmeldung, `Ctrl` + Klick auf Links und Links ohne gestrichelte Linie, `Ctrl+C` / `Ctrl+V` je nach Markierung, Shell und Bracketed Paste; Anfang der Eingabe (umbrochene Shell-Zeilen, Claudes Linie, alter Rahmen, auch auf dem Puffer eines echten xterm.js) und Lage des Stapels der Hinweise (Wahl des Bands, Ruhe bei einer Folge von Cursorständen wie beim Neuzeichnen von Claude, Halten unter der Maus, über dem Verbrauchsbalken); Zeile und Tooltip des Verbrauchsbalkens (Uhrzeiten, Mini-Balken, Stufen für ein schmales Fenster, ohne Daten); die gemeinsame Zeitleiste der Aufgaben (jede Gruppe und ihre Grenzen, Fristen mit und ohne Uhrzeit, Ordnungswert, Reihenfolge mit `reminderTime`, Texte auch über den Jahreswechsel, Zahl für den Knopf) und der Wortlaut des Hinweises zur unlesbaren Aufgaben-Datei; der Aufgaben-Tab (Ticket 44): „Aufgaben öffnen“ in der Palette, `Ctrl+Shift+A` auch auf der Schweizer und der französischen Tastatur, die fehlenden Einträge zu Umbenennen, Gruppen und Duplizieren in Palette und Rechtsklick-Menü, Knopf und Symbol am Tab mit `renderToStaticMarkup`, die Rechnung der Trennlinie; die Übersicht (Ticket 45): Zahl und Tooltip des Knopfs, Knopf mit Zahl, rot und ohne Zahl, Zeilen mit Termin und Frist (rot, orange) und Listenfarbe, die Zeitleiste ohne leere Gruppen und die leere Übersicht, alles mit `renderToStaticMarkup`; Bearbeiten und Listen (Ticket 46, `tasksEdit.test.ts`): Gruppen nach Liste mit „Allgemein“ zuerst und leeren Listen, Filter, Erledigte nach Zeit und nach Liste, die Texte der Rückfrage, des Umbenennens und des Hinweises „gelöscht“ samt Countdown, die aufgeklappte Aufgabe, die erledigte Zeile, der Kopf einer Liste mit Menü und die Kopfzeile als Markup.
- `test/main/`: Hauptprozess ohne Electron: Design hell/dunkel, Entwicklermenü, Datenordner und Übernahme, Umgebung der Shells, Shell-Erkennung mit nachgemachtem Rechner, Start der Shells mit Integration, Wahl der ConPTY samt Rückfall auf die von Windows (mit nachgemachtem node-pty), Prüfung der Execution Policy, Auswertung der Prozess-Sonde, „Ordner im Explorer öffnen“, Links öffnen mit nachgemachtem `shell.openExternal`, der Port Wachhalten mit nachgemachtem kernel32 (Reihenfolge, Idempotenz, nach einem Fehler nichts halb gesetzt, Phase und Grund des Fehlers, erneuter Versuch) und einmal echt gegen Windows (nur Rechner, Rechner und Bildschirm, aus: ohne Fehler), sein Testmodus.

**`npm run test:shells`** ([`test/shells/`](../test/shells)) startet über das echte Terminal-Backend die echten Shells mit der echten Integration: PowerShell 7, Windows PowerShell, cmd und Git Bash; nicht installierte Shells werden übersprungen. Im PATH liegt ein nachgemachtes `claude` (als `.exe`, aus `ClaudeStub.cs` mit dem `csc.exe` von .NET Framework gebaut, und als `.cmd`), das Argumente und Umgebung in eine Datei schreibt. Geprüft werden: Gleichheit der Argumente mit einem direkten Aufruf, Ergänzen und Durchreichen (seit Ticket 42 mit `--mcp-config=<Pfad>` in allen Fällen, auch neben eigenem `--settings` oder `--mcp-config`, mit einem Prompt als erstem Argument und ohne Pfad von `/claude/launch`), die Meldungen des Starters (auch nach `Ctrl+C` und bei Exit-Code ungleich 0), ohne THub und ohne `claude`, Ordner-Meldungen (auch mit Leerzeichen und Umlauten), Laden des Profils, Startbefehl genau einmal, Ende zu Ende mit dem echten Kern und der echten lokalen Schnittstelle (auch mit nachgemachter Gruppenrichtlinie `AllSigned`), Fortsetzen nach einem Neustart (auch ohne `THUB_STARTER`, mit verkürzter Frist für die Start-Meldung), der Startbefehl „Starter ohne Argumente“ des Aufgaben-Tabs (Ticket 44, auch ohne `THUB_STARTER`), das Beenden aller Nachfahren beim Schliessen mit der echten Prozess-Sonde, die abgeschaltete Befehlsvorschau von PSReadLine sowie eine Zeitgrenze für die Pfeiltasten: Die Zeile aus dem Verlauf muss im Median nach weniger als 10 ms beim Terminal-Backend sein, und der Konsolen-Host jeder Shell ist `OpenConsole.exe`. Wie xterm.js in der App beantwortet das Testgerüst die Abfrage der Terminal-Merkmale (DA1). Dazu die Einordnung des Starters allein (`classify.test.ts`, mit `THUB_STARTER_DRYRUN`).

**Warum kein Test eine laufende THub-Instanz anspricht,** auch wenn der Testlauf selbst in einem THub-Tab läuft:

- Kein Test startet die App; der Kern läuft in Node mit Daten im Arbeitsspeicher bzw. in Temp-Ordnern, nie im Datenordner von THub.
- [`test/support/setup.ts`](../test/support/setup.ts) entfernt vor jeder Testdatei alle geerbten `THUB_*`-Variablen. Braucht ein Test eine lokale Schnittstelle, startet er seine eigene (oder eine aufzeichnende Attrappe) auf einem zufälligen Port mit eigenem Token und gibt `THUB_API` und `THUB_TOKEN` ausdrücklich mit.
- Die Shell-Tests setzen die Umgebung der Shells ausdrücklich: PATH nur mit den Systemordnern und dem Ordner des nachgemachten `claude`, so wird nie ein echtes `claude` gefunden; eigenes `HOME` und Testprofil; das Terminal-Backend entfernt geerbte `THUB_*` und `TERMHUB_*`.

## Entwicklung

```powershell
npm install          # nie mit --omit=optional (koffi braucht sein optionales Paket)
npm start            # bauen und App starten
npm run dev          # wie start, mit Sourcemaps und unminifiziert
npm run dist         # Installer bauen -> release\THub Setup <version>.exe
npm run icon         # App-Symbol aus den SVG-Vorlagen neu erzeugen -> resources\icon\icon.ico
git tag -a v<Version> # vor jedem Installer für den Nutzer, siehe „Version und Installer“
```

`build.mjs` bündelt Hauptprozess, Preload und Renderer mit esbuild nach `dist/`; `electron`, `node-pty` und `koffi` bleiben `external`.

### Datenordner

| Start | Datenordner |
|---|---|
| installierte App | `%APPDATA%\THub` |
| unpaketiert (`npm start`, `npm run dev`) | `%APPDATA%\THub-dev` |

Die Entwicklung berührt die installierte App also nie ([`dataFolder.ts`](../src/main/dataFolder.ts)). Die Einzelinstanz-Sperre hängt am Datenordner: Die Entwicklungsversion läuft neben einer installierten THub, aber nur einmal. Unpaketiert gibt es ein Menü mit Neu laden und Entwicklerwerkzeugen, ohne Zoom; die installierte App hat kein Menü.

**Umstieg vom alten Namen:** Bis 2026-11-19 hiess die App „TermHub“. Hat der Datenordner von THub noch keine `state.json`, übernimmt THub beim Start einmalig `state.json` und `history\` aus `%APPDATA%\TermHub` (unpaketiert aus `%APPDATA%\TermHub-dev`); der alte Ordner bleibt unverändert. Wegen der neuen App-Kennung `ch.custom.thub` bleibt eine installierte TermHub 0.1.0 eine eigene Installation und lässt sich wie gewohnt deinstallieren.

### Testmodus

Für automatische Prüfungen der echten App (`npm start`, `electron .` oder die gebaute `THub.exe`) gibt es zwei Umgebungsvariablen. Ohne beide wird die App für Prüfungen nie gestartet; die Regeln für Agenten stehen in [docs/tickets/README.md](tickets/README.md#spielregeln), „Spielregeln“.

- **`THUB_TEST_DATA_DIR=<Temp-Ordner>`** ersetzt `%APPDATA%` als Wurzel der Datenordner: eigene Daten und eigene Einzelinstanz-Sperre (unpaketiert also `<Temp-Ordner>\THub-dev`). Ein umgeleitetes `APPDATA` allein genügt nicht, Electron ignoriert es.
- **`THUB_TEST_HIDDEN=1`:**
  - Das Fenster öffnet ausserhalb des Bildschirms, ohne Aktivierung und ohne Taskleisten-Eintrag; es nimmt niemandem den Fokus.
  - Grösse und Lage des Fensters werden nicht gespeichert, und ein zweiter Start holt es nicht nach vorne.
  - „Ordner im Explorer öffnen“ öffnet kein Explorer-Fenster; der Ordner steht nur in der Ausgabe.
  - `Ctrl` + Klick auf einen Link öffnet keinen Browser; die Adresse steht nur in der Ausgabe („Testmodus: Der Browser würde … öffnen.“).
  - Kopieren, Einfügen und „Pfad kopieren“ benutzen eine eigene Zwischenablage im Speicher statt der echten des Nutzers.
  - Der Ordner-Dialog von Windows („Ordner wählen …“, „Ändern …“, „Standardordner ändern“) geht nicht auf: Als gewählter Ordner gilt `THUB_TEST_PICK_DIR`, ohne diese Variable ein Abbruch.
  - „Rechner wach halten“ stellt keine Anforderung bei Windows; jede Änderung der Stufe steht nur in der Ausgabe („Testmodus: THub würde jetzt den Rechner wach halten.“, „… den Rechner und den Bildschirm wach halten.“, „… nichts mehr wach halten.“).
  - Mit zusätzlich **`THUB_TEST_KEEPAWAKE_FAIL=1`** scheitert jedes Einschalten wie eine abgelehnte Anforderung (Windows-Fehler 5): Der Schalter geht wieder aus, der Fehler-Hinweis erscheint, und in der Ausgabe steht „Testmodus: Die Anforderung scheitert (THUB_TEST_KEEPAWAKE_FAIL).“ (Ticket 31).
  - Chromium hält das Fenster ausserhalb des Bildschirms für verdeckt: Die Seite ist `hidden`, `requestAnimationFrame` läuft nicht, Zeitgeber sind auf rund eine Sekunde gedrosselt, Animationen laufen nicht zu Ende, und ein Bildschirmfoto per `PrintWindow` zeigt nur den leeren Hintergrund. Für Bildschirmfotos und Prüfungen, die zeichnen müssen, beim Start die Chromium-Option `--disable-features=CalculateNativeWinOcclusion` mitgeben (nur für diesen Prozess): Das Fenster bleibt ausserhalb des Bildschirms und ohne Fokus, die Seite ist aber `visible` (Ticket 32).
  - **Sichtbar und nicht sichtbar prüfen** (Countdown von „fertig“, Ticket 33): Der Renderer meldet dem Kern `document.visibilityState`. Ohne die Option gilt das Testfenster als verdeckt, die Seite ist `hidden`, und der Countdown steht still. Mit der Option ist es sichtbar, aber ohne Fokus, und der Countdown läuft. Den Wechsel innerhalb eines Laufs ergibt Minimieren des eigenen Testfensters **ohne Aktivierung**: `ShowWindowAsync(hwnd, SW_SHOWMINNOACTIVE)` (7) und zurück mit `SW_SHOWNOACTIVATE` (4), nur auf das Fenster „THub“ des selbst gestarteten Prozesses; das Vordergrundfenster bleibt dabei dasselbe. Minimierte Fenster legt Windows ausserhalb des Bildschirms ab (`MINIMIZEDMETRICS` mit `ARW_HIDE`), es erscheint also nichts auf dem Desktop. Abgelesen wird über CDP: `document.visibilityState`, `document.hasFocus()`, die Hinweise aus `window.thub.loadSnapshot()` (`countdown.running`, `remainingMs`) und an der Linie `.t-progress` `animationPlayState`. Einen „fertig“-Hinweis ergeben Meldungen an die eigene Schnittstelle der Test-App (Adresse, Token und Tab aus der Umgebung eines cmd-Tabs, etwa mit `echo %THUB_API% %THUB_TOKEN% %THUB_TAB_ID% > <Datei>`): `/claude/launch`, dann die Hooks `SessionStart`, `UserPromptSubmit` und `Stop`. Weil das Testfenster nie den Fokus hat, kommt der Hinweis auch für den aktiven Tab. Verdecken durch andere Fenster, Sperren und ein ausgeschalteter Bildschirm lassen sich so nicht prüfen; sie stehen in der Abnahme von Hand.
  - **Agenten prüfen** (Ticket 37): Wie oben, mit den redigierten Beispielen aus `spikes/claude-hooks/samples/`: `/claude/launch`, `SessionStart`, `UserPromptSubmit`, `PreToolUse` (`Agent`), `SubagentStart` mit einer `agent_id`, `PostToolUse` (`Agent`) und `Stop` mit diesem Agenten in `background_tasks` (`type: "subagent"`, `status: "running"`). Der Tab zeigt dann „arbeitet“ (am Tab `.st[data-s="working"]`). Nach `SubagentStop` mit dem Agenten in `background_tasks` kommen nach der Frist von 3 Sekunden grün und der Hinweis „fertig“. Ist die Standard-Shell im Testdatenordner keine cmd, zuerst einen cmd-Tab anlegen (`window.thub.send({ type: 'createTab', shellId: 'cmd' })`); in eine PowerShell mit dem echten Profil wird nie getippt.
  - **Verbrauchsbalken prüfen** (Ticket 38): Wie oben einen cmd-Tab über `/claude/launch` und `SessionStart` zum Claude-Tab machen, dann das JSON der Statuszeile an `/claude/statusline` schicken (Tab in `X-THub-Tab`, Vorlage `spikes/claude-hooks/samples/StatusLine.json`, `rate_limits.*.resets_at` in Sekunden). Abgelesen wird über CDP: `.usage-bar` (Stufe in `data-level`, sichtbare Zeile `.usage-row`), die Zeilen des aktiven Terminals (`.terminal-host.active .xterm-rows > div`) und `window.thub.loadSnapshot()` (`usage`). Die Fenstergrösse ändert `SetWindowPos` mit `SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE` auf das eigene Fenster (das CDP von Electron kennt `Browser.setWindowBounds` nicht). Damit ein pausierter Claude-Tab beim Anzeigen kein echtes Claude fortsetzt, den Ordner von `claude.exe` für die Test-App aus dem PATH nehmen. Echtes Claude Code (siehe unten) über den Starter starten, damit es die Hook-Datei bekommt: im Startskript statt `claude.exe` `powershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -File "%THUB_STARTER%"` aufrufen und den Ordner von `claude.exe` hinten an den PATH hängen (das doskey-Makro `claude` wirkt in Skripten nicht).
  - **Bildschirmfotos bei Skalierung über 100 %** (Ticket 35): Der Prozess, der `PrintWindow` aufruft, muss sich als DPI-bewusst melden (`SetProcessDPIAware`), sonst liefert `GetWindowRect` logische Masse, und das Bild zeigt nur die linke obere Ecke des Fensters. Für Messungen auf den Pixel genau taugt auch `Page.captureScreenshot` über CDP (Gerätepixel, geteilt durch `devicePixelRatio`).
  - **Zieh-Fläche prüfen** (Tickets 26 und 39): `WM_NCHITTEST` mit `SendMessageTimeout` nur an das Fenster des selbst gestarteten Prozesses. Den Punkt in Bildschirmpixeln rechnet man aus `ClientToScreen` (Ursprung der Seite) und `devicePixelRatio`, im DPI-bewussten Prozess (`SetProcessDpiAwarenessContext(-4)`). Die Nachricht trägt den Punkt in 16 Bit; das Testfenster liegt bei 150 % aber bei −32 768. Deshalb vorher mit `SetWindowPos` (`SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE`) nach etwa −20 000 schieben, weiter ausserhalb des Bildschirms. Nie `WM_NCLBUTTONDOWN` oder `WM_SYSCOMMAND` schicken: Die starten eine Bewegungs- oder Grössen-Schleife von Windows, die der echten Maus folgt. Chromium führt die Zieh-Fläche auch im verdeckten Testfenster nach (Ticket 39: 60 bis 120 ms nach dem Klick über CDP, mit `--disable-features=CalculateNativeWinOcclusion` 20 bis 50 ms). Klicks über CDP (`Input.dispatchMouseEvent`) erreichen die Seite auch auf der Zieh-Fläche; ob Windows einen echten Klick dort der Seite gibt, zeigt nur der Hit-Test.
  - **Aufgaben prüfen** (Ticket 42): Adresse, Token und Tab aus der Umgebung eines cmd-Tabs der Test-App lesen (wie oben mit `echo … > <Datei>`) und MCP-Aufrufe an `<Adresse>/mcp` schicken (`initialize`, `tools/list`, `tools/call` mit `X-THub-Token` und `X-THub-Tab`). Abgelesen wird `aufgaben.json` im Test-Datenordner. Eine beschädigte `aufgaben.json` vor dem Start ergibt den Hinweis `.toast.error[data-toast-kind="tasksLoadError"]`. Mit echtem Claude geht es nach dem Aufbau „Echtes Claude mit Verbindung zur API“ in [docs/tickets/README.md](tickets/README.md#aufgaben): Startskript im cmd-Tab, Claude über den Starter mit `--model haiku`, Prompts über `writeToTab` mit Enter; `/mcp` zeigt dann „thub · 5 tools“. Den Bildschirm liest man über CDP aus `.terminal-host.active .xterm-rows > div`.
  - **Aufgaben-Tab prüfen** (Ticket 44): Er startet Claude von selbst. Deshalb für die Test-App den Ordner von `claude.exe` aus dem PATH nehmen und vorne einen Ordner mit einem eigenen `claude.cmd` einsetzen, das seine Argumente in eine Datei schreibt und danach etwa über ein PowerShell-Skript mit `-NoProfile` Zeilen ausgibt und bei jeder Änderung die Spalten (`$Host.UI.RawUI.WindowSize.Width`). Im Test-Datenordner vorher `state.json` mit `settings.defaultShellId: "cmd"` anlegen, damit der Aufgaben-Tab nie in einer PowerShell mit dem echten Profil startet. Der Knopf ist `button[aria-label="Aufgaben"]`, der Aufbau `.terminal-area.tasks` mit `.tasks-panel`, `.tasks-split` und `.terminal-card`, eingeklappt `.terminal-area.collapsed` mit `.claude-strip`. Die Trennlinie zieht `Input.dispatchMouseEvent` (gedrückt, mehrere Bewegungen, losgelassen); die gespeicherte Ansicht steht in `window.thub.loadSnapshot()` unter `tasks.view`. Nach `window.thub.loadSnapshot()` erst auf das DOM warten: React zeichnet das Ereignis `tasks` bzw. `tabs` etwas später. Geordnet beenden mit `window.close()` über CDP, dann `state.json` lesen und neu starten.
  - **Übersicht prüfen** (Ticket 45): Aufbau wie beim Aufgaben-Tab; Aufgaben entstehen über MCP-Aufrufe an die Test-App (siehe „Aufgaben prüfen“), Listen am einfachsten mit `liste` und `neueListe: true`. Die Zahl ist `button[aria-label="Aufgaben"] .tasks-count` (rot mit `data-overdue`), der Tooltip `.tip` nach einer Mausbewegung über CDP auf den Knopf. Die Zeitleiste besteht aus `.task-group[data-group]` (`overdue`, `today`, `tomorrow`, `thisWeek`, `later`, `noDate`) mit `.task-row[data-task-id]`; darin `.task-title`, `.task-list-name`, `.task-dot`, `.task-termin` und `.task-frist` (`data-due` `overdue` bzw. `today`), leer `.tasks-empty`. Abhaken ist ein Klick über `Input.dispatchMouseEvent` auf `.task-check`. Für den Übergang nach „Überfällig“ eine Aufgabe mit einer Frist in zwei Minuten anlegen und dann nur noch lesen: Mit `--disable-features=CalculateNativeWinOcclusion` sprang sie rund 0,1 s nach Beginn der Minute um. Hell und dunkel schaltet `window.thub.send({ type: 'updateSettings', patch: { theme: 'dark' } })`, nur in der Test-App; die schmale Übersicht (unter 520 px) ergibt `tasksViewChange` mit `claudeWidth: 0.62` im Fenster von 1200 px.
  - **Bearbeiten und Listen prüfen** (Ticket 46): Aufbau wie bei der Übersicht, dazu ein cmd-Tab in einem Ordner mit `.git` (`createTab` mit `cwd`) für eine Projekt-Liste. Vor allen Eingaben `Emulation.setFocusEmulationEnabled` mit `enabled: true` auf der eigenen Seite: Das Testfenster hat nie den Fokus, und ohne Emulation kämen keine Fokus- und Blur-Ereignisse, mit denen Titel, Notiz, Termin und Frist gelten; das Fenster bekommt dabei keinen echten Fokus. Aufklappen ist ein Klick auf `.task-row[data-task-id] .task-title`, darin `.task-details` mit den Feldern `[aria-label="Titel"]`, `[aria-label="Notiz"]`, `[aria-label="Termin, Datum"]`, `[aria-label="Termin, Uhrzeit"]` (ebenso Frist), `.task-remove` („Entfernen“), `select` und `.task-delete`. Text kommt mit `Input.insertText`, Ziffern für ein Uhrzeit-Feld als einzelne Tasten (`Input.dispatchKeyEvent` mit `text`), die Liste mit Pfeiltasten auf dem fokussierten `select`. Der Hinweis ist `[data-toast-kind="taskDeleted"]` mit `.t-action` („Rückgängig“). Die Kopfzeile: `.tasks-filter` (Menü `.menu .mi`), `.tasks-groupby button`, `.tasks-done`. Nach Liste: `.list-group[data-list-id]` mit `.list-name`, `.list-menu-btn`, beim Umbenennen `.list-name-input` und `.list-name-error`; die Rückfrage ist `.dialog` mit `.btn.danger`.
  - **Echtes Claude Code in einem Tab der Test-App** (Ticket 35): In einem cmd-Tab ein Startskript (`.cmd`) im Temp-Ordner aufrufen, das die geerbten `CLAUDE*`-Variablen leert und `CLAUDE_CONFIG_DIR`, `HOME` und `USERPROFILE` auf Temp-Ordner, `ANTHROPIC_API_KEY` auf einen Platzhalter, `ANTHROPIC_BASE_URL` auf einen geschlossenen Port von `127.0.0.1` sowie `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`, `DISABLE_AUTOUPDATER=1` und `CLAUDE_CODE_HIDE_CWD=1` setzt und dann `claude.exe` mit vollem Pfad startet. In `CLAUDE_CONFIG_DIR` liegen eine `.claude.json` mit abgeschlossenem Onboarding, freigegebenem Platzhalter (`customApiKeyResponses.approved`: die letzten 20 Zeichen) und vertrauenswürdigem Arbeitsordner sowie eine `settings.json` mit eigener Statuszeile (`statusLine.refreshInterval` in Sekunden lässt sie regelmässig neu laufen). `CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1` zeigt Claude ohne Vollbild. Tippen über `window.thub.send({ type: 'writeToTab', … })` auf der eigenen Seite; nie Enter, nur tippen und wieder löschen. Beenden mit zweimal `Ctrl+C`, danach den eigenen Prozessbaum der App.

### Installer

`npm run dist` baut mit esbuild und electron-builder einen NSIS-Installer nach `release\THub Setup <version>.exe`, daneben das ungepackte Paket `release\win-unpacked`. Der Installer ist ein Assistent (kein Ein-Klick-Installer) mit wählbarem Installationsordner und erlaubt die Installation für den eigenen Benutzer ohne Administratorrechte (`perMachine: false`). Die Shell-Integration liegt im Paket als echte Dateien unter `resources\shell` (`extraResources`), node-pty und die Binärdatei von koffi ausserhalb des asar-Archivs (`asarUnpack`); `npmRebuild` bleibt aus. Der Installer ist nicht signiert, und es gibt kein Auto-Update.

### Version und Installer

Ticket 30. Die Version steht nur in `package.json` (`version`), nach dem Schema `Haupt.Neben.Korrektur`. Solange THub in Entwicklung ist, bleibt die erste Stelle 0: neue Funktionen erhöhen die zweite Stelle (0.3.0), reine Korrekturen die dritte (0.2.1). 1.0.0 erst, wenn der Nutzer THub für fertig erklärt. Die erste Version mit Nummer ist 0.2.0 (davor hiess jeder Installer 0.1.0); was je Version neu ist, steht in [`CHANGELOG.md`](../CHANGELOG.md).

- electron-builder nimmt die Version für den Namen des Installers (`THub Setup 0.2.0.exe`), die Datei- und Produktversion von `THub.exe` und den Eintrag unter „Installierte Apps“. Die App-Kennung `ch.custom.thub` bleibt, damit ein neuer Installer die bestehende Installation ersetzt.
- `build.mjs` meldet beim Bauen „Baue aus <Commit>“ bzw. „… + Änderungen“, wenn der Arbeitsstand Änderungen hat (`git status --porcelain`). In die App kommt der Commit nicht.
- Der Hauptprozess gibt Version (`app.getVersion()`) und „paketiert“ über `IPC.appInfo` an die Oberfläche; die Zeile baut [`src/renderer/version.ts`](../src/renderer/version.ts). Klick auf die Zeile und „Version kopieren“ in der Palette nehmen beide `copyVersion` aus `commands.ts`.

**Ablauf, wenn ein Agent einen Installer für den Nutzer baut:**

1. Hat sich seit dem letzten Installer etwas an der App geändert, Version nach dem Schema erhöhen und `CHANGELOG.md` ergänzen (Datum, „Neu“, „Geändert“ und „Korrigiert“ mit Ticketnummern). Was zwischen zwei Installern dazukommt, sammelt sich dort unter „Unveröffentlicht“; dieser Abschnitt wird dann zur neuen Version.
2. Committen; der Arbeitsstand ist danach sauber.
3. Tag setzen: `git tag -a v<Version> -m "THub <Version>"` auf diesen Commit (auf `main`).
4. Erst dann `npm run dist`. „Baue aus <Commit>“ ohne „+ Änderungen“ zeigt, dass der Installer genau diesem Commit entspricht.
5. Gepusht werden Commit und Tag zusammen (`git push origin main --follow-tags`), wenn der Nutzer pushen lässt.

### App-Symbol

Das Symbol (Ticket 29: zwei gestapelte Terminals auf einer Graphit-Kachel) liegt unter [`resources/icon/`](../resources/icon):

| Datei | Inhalt |
|---|---|
| `icon-16.svg`, `icon-20.svg`, `icon-24.svg` | von Hand auf ganze Pixel gelegte Vorlagen für die kleinen Grössen |
| `icon-256.svg` | grosse Vorlage für 32 px und mehr |
| `icon.ico` | erzeugt: 16, 20, 24, 32, 40, 48, 64 und 256 px; unter 256 als 32-Bit-Bitmap, 256 als PNG |

- **Ändern:** Vorlage bearbeiten, `npm run icon` ausführen und SVG und `.ico` zusammen committen. Das Skript [`scripts/build-icon.cjs`](../scripts/build-icon.cjs) läuft als Electron-Hauptprozess: Chromium zeichnet jede Grösse aus ihrer Vorlage in einen Canvas, in einem unsichtbaren Fenster ohne Bildschirm. [`scripts/ico.cjs`](../scripts/ico.cjs) schreibt die Datei ohne weitere Abhängigkeiten; `test/main/appIcon.test.ts` prüft Grössen und Formate.
- **Wo es landet:** electron-builder bettet es in `THub.exe`, den Installer und den Deinstaller ein (`build.win.icon` in `package.json`); damit zeigen Taskleiste, `Alt+Tab`, Startmenü, Verknüpfungen und „Installierte Apps“ es. `build.mjs` kopiert es nach `dist/icon.ico`, das Fenster bekommt es über `icon` von `BrowserWindow`, so auch unpaketiert (`npm start`).
- **Prüfen ohne Installation:** `[System.Drawing.Icon]::ExtractAssociatedIcon('release\win-unpacked\THub.exe')` in PowerShell liefert das eingebettete Symbol, ohne die App zu starten.
- Nach einer Installation kann Windows noch eine Weile das alte Symbol aus seinem Zwischenspeicher zeigen, vor allem bei einer an die Taskleiste angehefteten Verknüpfung; lösen und neu anheften hilft.
- Die Entwürfe, aus denen das Symbol gewählt wurde, stehen in [`prototype/icon.html`](../prototype/icon.html).
