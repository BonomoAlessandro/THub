# 45 – Übersicht mit Zeitleiste und Zahl am Knopf

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 44
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Stories 52, 53, 56 bis 60, 64, 65, 67, 75 (Abhaken); Abschnitte „Oberfläche“ (Knopf mit Zahl, Übersicht: Zeitleiste, Zeile, Leer, Uhr der Oberfläche), „Gemeinsame Regel: Zeitleiste“, „IPC“ (`taskSetDone`)

## Ziel

Der Nutzer sieht auf einen Blick, was ansteht. Der Knopf „Aufgaben“ zeigt die Zahl der überfälligen und heute fälligen Aufgaben, rot bei Überfälligem. Links im Aufgaben-Tab steht die Zeitleiste. Was Claude rechts anlegt, steht sofort links. Abhaken geht mit einem Klick.

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ THub   [api] [web] [✓ Aufgaben]                                   [✓ 3]  ⚙  ─ □ ✕ │
├───────────────────────────────────────────────────────────┬───────────────────────┤
│ Aufgaben                                                  ┃                       │
│                                                           ┃ (Claude)              │
│ ÜBERFÄLLIG                                                ┃                       │
│ ○ Zertifikat erneuern  ● Admin      bis Mo 30.11.         ┃                       │
│ HEUTE                                                     ┃                       │
│ ○ Formular ausfüllen   ● Post       14:00                 ┃                       │
│ ○ Review lesen         ● THub       Mo 30.11.             ┃                       │
│ MORGEN                                                    ┃                       │
│ ○ Installer testen     ● THub       09:00  bis Fr 04.12.  ┃                       │
│ OHNE TERMIN                                               ┃                       │
│ ○ Doku aufräumen       ● Allgemein                        ┃                       │
└───────────────────────────────────────────────────────────┴───────────────────────┘
```

## Was gebaut wird

1. **Zahl am Knopf** aus der gemeinsamen Zeitleiste (Ticket 42):
   - Überfällig + Heute; rot bei mindestens einer überfälligen Aufgabe, sonst neutral; bei 0 fehlt die Zahl.
   - Tooltip „Aufgaben – 1 überfällig, 2 heute“.
2. **Zeitleiste** links im Aufgaben-Tab:
   - **Kopfzeile** „Aufgaben“. Filter, Ansicht und „Erledigte“ kommen mit Ticket 46.
   - **Gruppen** aus der gemeinsamen Funktion, ohne leere Gruppen.
   - **Zeile:** Kreis zum Abhaken, Titel, Liste als farbiger Punkt mit Name, Termin und Frist („bis Fr 04.12.“, rot wenn überfällig, orange wenn heute), mit den Texten der gemeinsamen Funktion.
   - **Abhaken:** Ein Klick auf den Kreis hakt ab (`taskSetDone`, neuer Befehl). Die Aufgabe verschwindet aus der Zeitleiste, bis Ticket 46 „Erledigte“ einblendet.
   - **Leer:** „Noch keine Aufgaben. Erfasse sie rechts mit Claude, etwa: ‚Bis Freitag muss ich noch …‘“
   - **Sofort aktuell:** Jedes Ereignis `tasks` zeichnet die Zeitleiste neu, auch bei Änderungen durch Claude.
3. **Uhr der Oberfläche:** Zeitleiste und Zahl werden im Minutentakt neu berechnet, wie die Uhrzeiten im Verbrauchsbalken. Dafür gibt es keine Meldungen des Kerns.
4. **Listenfarben:** acht Design-Variablen, hell und dunkel, zu den Namen aus Ticket 42. Sie bleiben in beiden Designs lesbar, auch als Punkt auf dem Hintergrund der Zeile.
5. **Doku:** Handbuch, Abschnitt „Aufgaben“ (Übersicht und Zahl), Spezifikation, Changelog.

## Akzeptanzkriterien

- [ ] Kern-Tests (`test/workspace/`): `taskSetDone` hin und zurück, gespeichert, mit Ereignis `tasks`.
- [ ] Reine Tests (`test/renderer/`): Tooltip-Text des Knopfs (überfällig, heute, beides, keines).
- [ ] Markup (`renderToStaticMarkup`, wie Gruppen-Tab und Verbrauchsbalken):
  - Knopf mit Zahl, rot, ohne Zahl;
  - Zeile mit Termin und Frist, rot und orange, mit Listenfarbe;
  - Zeitleiste ohne leere Gruppen;
  - leere Übersicht.
- [ ] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` aus dem PATH genommen oder nachgemachtes `claude` vorne, wie in Ticket 44):
  - Ein MCP-Aufruf an die Test-App erscheint sofort in der Zeitleiste und in der Zahl.
  - Abhaken per Klick über CDP.
  - Eine Aufgabe mit Frist in zwei Minuten wird ohne weiteres Zutun überfällig, und die Zahl wird rot.
  - Bildschirmfotos hell und dunkel per `PrintWindow`, leer und mit Aufgaben in mehreren Gruppen.
- [ ] Die bisherigen Tests laufen weiter.
- [ ] Handbuch, Spezifikation und Changelog beschreiben das Verhalten.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Der Knopf zeigt die richtige Zahl, rot bei Überfälligem; der Tooltip stimmt.
- [ ] Rechts mit Claude erfassen: Die Aufgabe erscheint sofort links in der richtigen Gruppe.
- [ ] Eine Aufgabe mit Termin morgen und Frist heute steht unter „Heute“.
- [ ] Um Mitternacht (oder mit einer Frist in wenigen Minuten) wandern Aufgaben ohne Neustart in die richtige Gruppe.
- [ ] Aussehen hell und dunkel, die acht Listenfarben gut unterscheidbar.

## Hinweise

- **Ausserhalb dieses Tickets:** Bearbeiten von Hand, Löschen, „Nach Liste“, Filter, „Erledigte“ und Listen verwalten (Ticket 46).
- Die Spielregeln aus [`README.md`](README.md) gelten.
- Fundstellen:
  - gemeinsame Zeitleiste aus Ticket 42 (`src/shared/`);
  - Verbrauchsbalken als Vorbild für Uhr und Markup-Tests: `src/renderer/usage/`, `test/renderer/usageItems.test.ts`;
  - Tooltip: `src/renderer/tabs/Tooltip.tsx`;
  - Design-Variablen: `src/renderer/styles/tokens.css`.
