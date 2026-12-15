# 74 – Umgang mit Tabs verbessern

Status: `ready-for-human` · Typ: HITL
Blockiert durch: –
Herkunft: Wunsch des Nutzers am 2026-12-15: Das Handling der Tabs soll besser werden. Wie genau, erarbeiten wir im Rahmen dieses Tickets.
Spezifikation: [termhub-v2.md](../specs/termhub-v2.md), User Stories „Terminals öffnen“, „Tabs benennen und ordnen“, „Rechtsklick-Menü am Tab“, „Schliessen und wieder öffnen“, „Befehlspalette und Tastenkürzel“, „Tab-Gruppen“; Implementierungsentscheidungen „Tab-Namen“ und „Oberfläche (Renderer)“, dazu „Ausserhalb des Umfangs“

## Ziel

Der Umgang mit Tabs in THub passt besser zu deiner Arbeitsweise. Was sich genau ändert, legen wir zu Beginn des Tickets gemeinsam fest. Danach wird es umgesetzt, in diesem Ticket oder in eigenen Tickets, die daraus entstehen.

## Heute (Stand 0.10.0)

Ausführlich im [Handbuch](../handbuch.md#tabs), Abschnitte „Tabs“ bis „Gruppen“.

- **Öffnen:**
  - `+` oder `Ctrl+Shift+T` öffnet ein Terminal mit der Standard-Shell im Standardordner.
  - Der Pfeil neben `+` wählt Shell und Ordner, mit den zuletzt benutzten Ordnern.
  - „Duplizieren“ öffnet einen Tab mit derselben Shell im selben Ordner.
- **Namen:**
  - Ein neuer Tab heisst wie sein Ordner.
  - Umbenennen mit Doppelklick, `F2`, Rechtsklick-Menü oder Befehlspalette.
- **Wechseln:**
  - Klick auf den Tab.
  - `Ctrl+Tab` / `Ctrl+Shift+Tab` und `Ctrl+PageDown` / `Ctrl+PageUp` im Kreis, `Ctrl+1` … `Ctrl+9`.
  - Die Befehlspalette mit unscharfer Suche.
- **Viele Tabs:** Die Tabs werden schmaler, bis 112 px. Danach scrollt die Leiste, auch mit dem Mausrad.
- **Ordnen:**
  - Umsortieren per Ziehen.
  - Gruppen, die als ein Tab mit Liste erscheinen: anlegen, hineinschieben, herausnehmen, umbenennen und schliessen.
  - Bewusst nicht dabei:
    - Gruppen in Gruppen, Farben und automatische Gruppen nach Ordner;
    - Umsortieren in der Liste einer Gruppe.
- **Schliessen:**
  - Mit `×`, der mittleren Maustaste oder `Ctrl+Shift+W`.
  - Eine Rückfrage kommt nur, wenn noch etwas läuft.
  - „Andere Tabs schliessen“.
- **Wieder öffnen:** `Ctrl+Shift+Z` sowie „Zuletzt geschlossen …“ in der Befehlspalette.
- **Status am Tab:** Claude arbeitet, wartet, ist fertig, hat einen API-Fehler; Prozesse laufen; pausiert.
- **Nach einem Neustart** sind Tabs, Reihenfolge und Gruppen wieder da. Claude-Sessions setzen beim Anzeigen fort.
- **Sondertabs:** der Aufgaben-Tab. Seit 0.10.0 dazu die Tabs eines entfernten Rechners (Fernsteuerung), die sich wie eigene bedienen lassen.
- **Ausserhalb des Umfangs** laut Spezifikation:
  - geteilte Ansicht, also mehrere Terminals nebeneinander, und mehrere Fenster;
  - eigene Startbefehle pro Tab.

## Vorgehen

1. **Erarbeiten, gemeinsam:** eine Befragung, Runde um Runde. Ausgangspunkt ist, was dich heute im Alltag stört oder was dir fehlt. Mögliche Einstiegsfragen:
   - Wie viele Tabs und wie viele Claude-Sessions hast du an einem typischen Tag gleichzeitig offen?
   - Wo verlierst du heute Zeit: einen Tab finden, ordnen, Platz in der Leiste, schliessen und wieder öffnen, nach einem Neustart?
   - Reichen die Gruppen, oder ordnest du eigentlich nach Projekt bzw. Ordner?
   - Arbeitest du eher mit Tastatur oder mit Maus?
   - Was nervt an der Leiste selbst (Breite, Namen, Überlauf, Lage)?

   Wo die Wahl über das Aussehen geht, hilft ein klickbarer Prototyp neben der App (wie in Ticket 02, Ordner `prototype/`).
2. **Festhalten:** Die Entscheidungen kommen unten in den Abschnitt „Entscheidungen“: was sich ändert, was bewusst nicht, als User Stories und mit Akzeptanzkriterien, die sich automatisch oder am Code prüfen lassen. Die Spezifikation `termhub-v2.md` bekommt die neuen User Stories. Was bisher „Ausserhalb des Umfangs“ stand und jetzt doch kommt, wird dort gestrichen.
3. **Schneiden:**
   - Ist das Ergebnis klein, setzt dieses Ticket es selbst um.
   - Sonst entstehen eigene AFK-Tickets, jedes ein durchgehender Schnitt (Kern, Oberfläche, Tests), mit Abhängigkeiten in der [Übersicht](README.md). Dieses Ticket ist dann mit dem Schneiden erledigt.
4. **Umsetzen** nach den Spielregeln: Agent, danach Review (`/code-review`, Stufe high), Nacharbeit, Zusammenführen.

## Entscheidungen

Noch offen; entstehen im ersten Schritt.

## Akzeptanzkriterien

- [ ] Die Entscheidungen sind mit dem Nutzer erarbeitet und oben festgehalten, samt dem, was bewusst nicht kommt.
- [ ] Die Spezifikation `termhub-v2.md` enthält die neuen User Stories und Präzisierungen.
- [ ] Die Umsetzung ist entweder:
  - in diesem Ticket erledigt, mit Tests, Handbuch, Abnahme und Changelog, und Typecheck, `npm test` und Build sind grün;
  - oder in eigene Tickets geschnitten, die in der Übersicht stehen.
- [ ] Jede Änderung an Tabs gilt auch für die Tabs eines entfernten Rechners (Fernsteuerung), oder das Ticket sagt, warum nicht. Neue Befehle stehen dann in der Liste der erlaubten Befehle des Gasts (`GUEST_COMMANDS` in `src/main/remote/guestCommands.ts`), mit Test.

## Abnahme von Hand

Folgt aus den Entscheidungen.

## Hinweise

- **Ideen als Einstieg**, nichts davon ist entschieden:
  - Tabs anheften;
  - automatische Gruppen nach Projekt;
  - Farben;
  - Umsortieren in der Liste einer Gruppe;
  - schnelleres Springen zu einem Tab, etwa zum nächsten wartenden Claude;
  - Namen aus der Claude-Session;
  - eine andere Lage der Leiste;
  - eine geteilte Ansicht.

  Ob und was davon kommt, entscheidet allein die Befragung.
- **Workspace-Kern:** Änderungen an Reihenfolge, Gruppen oder Schliessen betreffen den Kern und den gespeicherten Zustand. Ein neues Feld braucht dann eine Übernahme des alten Zustands und einen Test, dass eine ältere THub den neuen Zustand noch liest (wie bei den Gruppen, Ticket 36).
- **Spielregeln** aus [`README.md`](README.md); für die Befragung braucht es keine Test-App.
