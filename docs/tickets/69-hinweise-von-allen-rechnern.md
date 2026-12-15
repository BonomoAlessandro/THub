# 69 – Hinweise von allen Rechnern

Status: `erledigt` (2026-12-10) · Typ: AFK
Blockiert durch: 67
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 46 und 78 bis 82; Abschnitte „Hinweise“, „Was der Gast bekommt und darf“ (Aufgabe erfasst)

## Ziel

Wird Claude zuhause fertig oder wartet es auf mich, erscheint der Hinweis auch auf dem Notebook, egal, welchen Rechner es gerade zeigt. Ein Klick führt direkt in den richtigen Tab. Was ich auf einer Seite erledige, ist auf beiden erledigt.

```
                          ┌──────────────────────────────────────┐
                          │ ● Wartet auf dich                  × │
                          │ Zuhause · projekt                    │
                          │ Zum Tab wechseln →                   │
                          └──────────────────────────────────────┘
```

## Was gebaut wird

1. **Welche Hinweise ein Gast bekommt:** „wartet“, „fertig“, API-Fehler und offene Punkte eines Tabs, Meldungen zum gescheiterten Wechsel des Kontos eines Tabs und der Fehler beim Wachhalten. Nie Erinnerungen, Sammelhinweise, „Aufgabe gelöscht“, „Aufgaben nicht lesbar“, übrige Meldungen zu Konten und Hinweise des Aufgaben-Tabs.
2. **Gemeinsam geführt:** Der Kern des Gastgebers führt jeden Hinweis einmal und schickt die erlaubten an alle verbundenen Gäste, auch an solche, die nur im Hintergrund verbunden sind. Wegklicken, Öffnen und Ablaufen gelten für alle Seiten. Wegklicken und Anhalten gehen ohne Steuerung, aber nur für Hinweise, die dieser Gast bekommt: Die Kennungen sind fortlaufend, und mit einer erratenen liesse sich sonst eine Erinnerung quittieren oder der Aufgaben-Tab öffnen.
3. **Einstellung je Seite:** Jeder Gast meldet, ob bei ihm „Hinweise im Fenster“ an ist. Der Kern erzeugt Hinweise, sobald es mindestens eine verbundene Seite will, den eigenen Rechner eingeschlossen; jede Seite zeigt sie nach ihrer eigenen Einstellung. Schaltet der eigene Rechner sie aus, bleiben sie für einen Gast bestehen, der sie will.
   - „Offene Punkte“ richtet sich weiter nach dem Gastgeber, weil dessen THub die Anweisung an Claude gibt.
4. **Countdown von „fertig“:** Er läuft, solange das Fenster mindestens einer Seite sichtbar ist, die Hinweise zeigt, und steht, solange auf irgendeiner Seite die Maus auf dem Hinweis ist. Verschwindet diese Seite (Abbruch), zählt ihre Maus nicht mehr. Die Seiten zeigen dieselbe Restzeit, auch wenn ihre Uhren verschieden gehen.
5. **Anzeige beim Gast:** im selben Stapel wie die eigenen Hinweise, in der Reihenfolge des Eintreffens, mit dem Namen des Rechners vor dem Tab. Bei einer Gruppe steht wie lokal deren Name dabei. Die Lage über der Eingabe (Tickets 32 und 35) richtet sich nach dem gerade gezeigten Terminal, auch dem eines entfernten Rechners.
6. **Klick:** schaltet auf den Rechner um, übernimmt die Steuerung und zeigt den Tab. Hinweise ohne Tab (Fehler beim Wachhalten, gescheiterter Wechsel des Kontos) schliesst ein Klick nur; sie erscheinen wie lokal unabhängig von „Hinweise im Fenster“. Am zuschauenden eigenen Rechner holt ein Klick auf einen Hinweis zu einem Tab die Steuerung zurück (Ticket 61). Ist er inzwischen nicht mehr erreichbar, sagt THub das, statt umzuschalten.
7. **Abbruch:** Hinweise eines nicht mehr erreichbaren Rechners verschwinden; nach dem Verbinden kommen die, die noch stehen.
8. **Eigene Hinweise** erscheinen auch, während das Fenster einen entfernten Rechner zeigt.
9. **Aufgabe erfasst:** Erfasst Claude beim Gastgeber eine Aufgabe, bekommt der steuernde Gast die Kurzmeldung „Aufgabe erfasst auf Zuhause“ mit dem Titel, ohne Liste, Termin, Klick und Knöpfe. Am Gastgeber erscheint sie wie heute. Andere Gäste bekommen nichts.
10. **Doku:** `docs/entwicklung.md`; `termhub-v2.md` verweist bei den Hinweisen auf die Fernsteuerung.

## Akzeptanzkriterien

- [x] Tests mit zwei und drei Rechnern:
  - jede erlaubte Art kommt beim Gast an, keine andere; nichts davon enthält Text einer Aufgabe ausser dem Titel in der Kurzmeldung;
  - Wegklicken auf jeder Seite, Öffnen auf jeder Seite, Ablaufen;
  - angeschaut durch die steuernde Seite entfernt den Hinweis überall, durch eine zuschauende nicht;
  - Einstellung in allen vier Kombinationen, auch während ein Hinweis steht;
  - Countdown: eigener Rechner gesperrt und Gast sichtbar, beide unsichtbar, Maus auf einer Seite, Abbruch mit Maus auf dem Hinweis, verstellte Uhr beim Gast;
  - Gast im Hintergrund bekommt Hinweise, aber keine Ausgabe;
  - Abbruch und Verbinden;
  - Wegklicken, Öffnen und Anhalten mit erratenen Kennungen aller übrigen Arten, auch einer Erinnerung: keine Wirkung;
  - Kurzmeldung nur beim steuernden Gast.
- [x] Ohne verbundenen Gast ist das Verhalten der Hinweise unverändert; die bisherigen Tests laufen unverändert.
- [x] Markup: Hinweis mit Rechner, mit Rechner und Gruppe, gemischter Stapel, Kurzmeldung eines entfernten Rechners ohne Knöpfe.
- [x] Zwei Test-Apps über CDP: Meldung des nachgemachten Claude beim Gastgeber, Hinweis beim Gast in der eigenen Ansicht, Klick schaltet um und zeigt den Tab, Hinweis beim Gastgeber weg. Bildschirmfotos hell und dunkel.
- [x] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

In Ticket 72: einen Auftrag zuhause starten, auf dem Notebook lokal weiterarbeiten und den Hinweis abwarten.

## Hinweise

- **Ausserhalb dieses Tickets:** Windows-Benachrichtigungen zum Claude-Status.
- Fundstellen: `src/main/workspace/toasts.ts` (`ToastBoard`, `setWindowVisible`, `hold`), im Workspace-Kern `notify`, `notifyEnd`, `openToast`, `dismissToast`, `updateSettings`; `ToastSnapshot` und `AccountNotice` in `src/shared/`; Oberfläche `src/renderer/toasts/Toasts.tsx`, `useStackPlacement.ts`, `TaskCapturedNotes.tsx`; Tests `test/workspace/toasts.test.ts`, `openPointsToasts.test.ts`, `taskCaptured.test.ts`.

## Hinweise aus der Umsetzung

- **Aufbau** (Einzelheiten in `docs/entwicklung.md`, „Seiten und Steuerung“ → „Hinweise für mehrere Seiten“, „Fernsteuerung“ → `guestToasts.ts` und „Renderer“ → „Hinweise von allen Rechnern“):
  - Kern: Die Tafel (`ToastBoard`) fragt den Kern, ob ein Countdown laufen darf (`runs`, statt `setWindowVisible`), und hält je Seite an (`hold` mit Seite, `release`); ein Hinweis zu den Konten trägt, ob er an Gäste darf. Im Kern `sideShows`, `guestToastKind` (Aufzählung der Arten), `toastsFor`, `emitToasts` je Seite, `wantsStatusToast`, `dropUnwantedStatusToasts`, `guestToasts` (Einstellung und Sichtbarkeit eines Gasts), `openToast`, `dismissToast` und `holdToast` mit Seite, `captureForController` mit dem neuen Ereignis `guestTaskCaptured` (nur der Titel).
  - Hauptprozess: `src/main/remote/guestToasts.ts` (Übernehmen Feld für Feld beim Gastgeber, Lesen beim Gast, Name und Gruppe für den Stapel), dazu in `hostSide.ts` die Nachricht `toasts` und die Kurzmeldung, in `guestSide.ts` das Lesen, `setNotifications` und die Felder `visible` und `notifications` in `window`, in `guestCommands.ts` die drei Befehle zu Hinweisen, in `remoteSides.ts` die Einstellung des eigenen Kerns für die Gast-Seite.
  - Oberfläche: `toasts/remoteToasts.ts` (Stapel aus allen Rechnern, Wortlaut), `Toasts.tsx` (Schlüssel je Rechner, `RemoteToastCard`, `UnreachableCard`, Lage nach dem gezeigten Rechner), `TaskCapturedNotes.tsx` und `taskCaptured.ts` (`RemoteCapturedCard`, `addRemoteCaptured`), `App.tsx` (`openRemoteToast`, Liste, Kurzmeldung), `terminal/inputGeometry.ts` (Lage der Eingabe, aus `TerminalView` herausgelöst, jetzt auch für `RemoteTerminal`), `terminalViews.ts` (`terminalGeometry`).
- **Entscheidungen, die das Ticket offenliess:**
  - **Eigene Nachricht statt im Stand:** Hinweise gehen nicht im ganzen Stand (`state`) mit, sondern als Nachricht `toasts`, sobald sich die Hinweise dieses Gasts ändern, sofort und nicht gebündelt; beim Aufbau gleich nach dem ersten Stand. So stört die Restzeit eines laufenden Countdowns den Vergleich der Stände nicht, und jeder Gast bekommt seine eigene Liste (seine Einstellung). Bündeln regelt Ticket 71. Nimmt die Sitzung sie nicht an, kommen sie mit dem nächsten Versand des Stands.
  - **Gleiche Restzeit:** Der Gastgeber schickt die Restzeit beim Senden; die Uhren zählen nicht. Die Laufzeit des Pakets selbst gleicht nichts aus.
  - **Einstellung und Sichtbarkeit des Gasts** fahren in der Nachricht `window` mit (`visible` des Fensters, egal, welchen Rechner es zeigt, und `notifications`), keine neue Art in `GUEST_MESSAGES`. Bis zur ersten Meldung bekommt ein Gast weder „wartet“ noch „fertig“ noch API-Fehler, und sein Fenster zählt nicht.
  - **Wer filtert:** Der Kern (`guestToastKind`, je Gast mit Einstellung), dazu die Gastgeber-Seite Feld für Feld (`toastsForGuest`) und die Gast-Seite beim Lesen (`readGuestToasts`); eine neue Art oder ein neues Feld erreicht einen Gast an keiner der drei Stellen, bevor es dort steht.
  - **Abbruch:** Hinweise, die nur ein abgebrochener Gast wollte, bleiben stehen (ihr Countdown steht dann), damit nach dem Verbinden die kommen, die noch stehen; verschwinden lässt sie erst ein Ausschalten. Beim Gast verschwinden alle Hinweise eines Rechners, sobald sein Stand nicht mehr aktuell ist.
  - **Kurzmeldung nur aus Tabs, die der Gast sieht:** Erfasst Claude im Aufgaben-Tab oder ohne Tab, bekommt der steuernde Gast nichts; am Aufgaben-Tab arbeitet immer der eigene Rechner.
  - **Nicht mehr erreichbar** sagt eine eigene Karte im Stapel („Zuhause ist nicht erreichbar“), bis ein Klick sie schliesst; sie entsteht nur in der Oberfläche.
  - **Befehle zu Hinweisen** zählen wie alle Befehle ausser `viewReady` und `resizeTab` als „könnte Tabs ändern“: Ein Wegklicken, das zu lange unterwegs war, beendet die Sitzung wie eine alte Taste.
  - **Ein Hinweis zu einem Tab, den der Stand des Gasts noch nicht kennt,** erscheint erst mit dem Stand, der ihn bringt (höchstens 250 ms später).
- **Abweichungen:** keine vom Ticket. Geändert ist ein bestehender Test, wie das Ticket es verlangt: `test/remote/guestCommands.test.ts` entscheidet `openToast` („mit Steuerung“), `dismissToast` und `holdToast` („ohne Steuerung“) statt „nie“, hat dafür eine Szene mit Hinweisen (Claude in B und im Aufgaben-Tab, Erinnerung, gelöschte Aufgabe, Hinweis zu den Konten; Starter und Hooks direkt am Kern) und einen Test für Wegklicken und Anhalten ohne Steuerung. Alle übrigen Tests laufen unverändert, auch der Test aus Ticket 61 „… bis Ticket 69 keine Hinweise“: Dort meldet der Gast weder Einstellung noch Sichtbarkeit, und die Hinweise gehören zum Aufgaben-Tab; sein Titel ist seit diesem Ticket nur noch teilweise richtig. `TaskCapturedState.addRemote` ist freiwillig, damit die Tests aus Ticket 50 ihre Zustände unverändert bauen.
- **Tests:** neu `test/remote/remoteToasts.test.ts` (24, zwei und drei Rechner), `test/remote/guestToasts.test.ts` (5), `test/renderer/remoteToasts.test.ts` (8); `guestCommands.test.ts` mit den drei Befehlen. Mit absichtlich eingebauten Fehlern geprüft: Erinnerung für Gäste erlaubt, Maus eines abgebrochenen Gasts nicht losgelassen, Wegklicken ohne Prüfung, Countdown ohne die Gäste, Entstehen ohne die Gäste; jeder fällt auf. Eine Erinnerung, die der Kern durchliesse, hielten Gastgeber- und Gast-Seite trotzdem zurück; das zeigt der Test mit erratenen Kennungen am Kern. `npm test`: 140 Dateien, 3311 Tests (vorher 137 und 3274); Typecheck, `npm run test:relay` (38) und `npm run build` grün. `npm run test:shells` ist nicht gelaufen: Das Ticket ändert an Shells, Starter und Terminal-Backend nichts.
- **Zwei Test-Apps über CDP gegen `relay:dev`** (`THUB_TEST_HIDDEN=1`, eigene Datenordner im Temp-Ordner mit `defaultShellId: "cmd"` und `defaultCwd: "C:\\"`, Debug-Ports von Windows, `--disable-features=CalculateNativeWinOcclusion`, das nachgemachte `claude` vorne im PATH, der Ordner des echten heraus; gekoppelt über die Kanäle), alle Prüfungen gut:
  - Bei Zuhause in einem zweiten cmd-Tab `claude` getippt: Das nachgemachte `claude` läuft über den Starter (Tab und Kennung der Session aus `STUB_OUT`); Hooks bis zur Rückfrage: „wartet“ bei Zuhause.
  - Beim Notebook, das seinen eigenen Rechner zeigt: „Zuhause · C: 2 – Claude wartet auf deine Bestätigung.“ im eigenen Stapel. Ein Klick schaltet um, übernimmt (`controller` Notebook), zeigt den Tab (gemeinsamer Tab bei Zuhause, aktiver Tab beim Notebook); der Hinweis ist bei Zuhause und beim Notebook weg.
  - Kurzmeldung: `aufgabe_erfassen` an Zuhause aus diesem Tab, während das Notebook steuert: beim Notebook „Aufgabe erfasst auf Zuhause – Installer testen“ ohne Knopf und ohne Liste, bei Zuhause die gewohnte mit der Liste. Keine Windows-Benachrichtigung in der Ausgabe beider Apps.
  - Bildschirmfotos hell und dunkel (Notebook mit dem Hinweis von Zuhause, Zuhause mit seinem Hinweis, das Notebook nach dem Klick, die Kurzmeldung); keine Pfade mit Benutzernamen (Ordner `C:\`), nicht eingecheckt.
- **Offen:** Die Lage über der Eingabe eines entfernten Terminals ist gebaut (`terminalGeometry`), aber weder automatisch noch über CDP gemessen; sie gehört in die Abnahme von Hand in Ticket 72. Ebenso das Aussehen des gemischten Stapels mit echten Rechnern.

### Nacharbeit nach dem Review (2026-12-10)

Das Review (`/code-review`, Stufe high) fand sieben Befunde; alle sind berechtigt und eingearbeitet. Jeder neue Test scheitert, wenn man die Korrektur zurücknimmt (geprüft für die Befunde 1 bis 6).

1. **Anhalten blieb hängen:** Ein Loslassen vom Gast wurde abgewiesen, sobald der Hinweis nicht mehr in seiner Liste stand, und die Karte des eigenen Rechners verschwand beim Ausschalten von „Hinweise im Fenster“ ohne `mouseleave`; der Countdown stand dann überall still. Jetzt geht das Loslassen immer (Kern und `GUEST_COMMANDS`; es löst nur, was diese Seite selbst anhält), und eine Seite, die Hinweise ausschaltet, hält die, die sie nicht mehr zeigt, nicht mehr an (`ToastBoard.release` mit Auswahl, in `guestToasts` und `updateSettings`). Tests: `remoteToasts.test.ts` (Maus auf dem Hinweis, dann aus, auf beiden Seiten), `guestCommands.test.ts` (Loslassen mit fremden Kennungen ändert nichts).
2. **Spätes Anhalten beendete die Sitzung:** `actsOnTabs` nimmt `holdToast` und `dismissToast` aus; sie ändern weder Tabs noch Terminals. `openToast` zeigt einen Tab und zählt weiter. Test in `guestCommands.test.ts`.
3. **Langer Fehlertext verlor den Hinweis:** `toastsForGuest` kürzt Claudes Text, offene Punkte (höchstens 50) und die Namen beim gescheiterten Kontowechsel auf 8192 Zeichen, ohne halbes Surrogat-Paar. Test in `guestToasts.test.ts`.
4. **Verborgene Hinweise nach einem Abbruch:** `disconnectGuest` nimmt jetzt wie das Ausschalten „wartet“, „fertig“ und API-Fehler weg, die keine verbundene Seite mehr zeigt. Das ersetzt die Entscheidung oben („Abbruch“): Nach dem Verbinden kommen die, die eine andere Seite noch zeigt. Test in `remoteToasts.test.ts`.
5. **„+N weitere Aufgaben erfasst“** zählt Kurzmeldungen eines entfernten Rechners nicht mehr mit; der Klick öffnet die eigene Übersicht, in der sie nicht stehen. Test in `renderer/remoteToasts.test.ts`.
6. **Kurzmeldung ohne Steuerung:** Die Gast-Seite zeigt `captured` nur, wenn sie laut dem Stand des Gastgebers steuert; die Gastgeber-Seite schickt dafür vorher den neuen Stand (wie bei Rückfrage und neuer Gruppe). Test mit nachgemachter Sitzung in `guestToasts.test.ts`.
7. **Stapel wich einer verschwundenen Eingabe aus:** `RemoteTerminal` meldet `notifyTerminalChange`, wenn es ein Terminal abbaut (neues leeres Bild, Ende der Ansicht). Ohne Test (braucht ein Fenster).

Dazu heisst der Test aus Ticket 61 jetzt „nie ein Ereignis zum Aufgaben-Tab oder zu Aufgaben, auch keinen Hinweis des Aufgaben-Tabs“; sein Inhalt ist unverändert.

Danach grün: Typecheck, `npm test` (140 Dateien, 3318 Tests; ein Lauf scheiterte unter Last einmal an der Zeitgrenze von `mirrorPackage.test.ts`, einzeln und im nächsten ganzen Lauf grün), `npm run test:relay` (38) und `npm run build`.
