# 74 – Umgang mit Tabs verbessern

Status: `erledigt` (2026-12-15, geschnitten in die Tickets 75 bis 77) · Typ: HITL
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

## Vorschläge (2026-12-15)

Grundlage für die Befragung, noch nichts davon ist entschieden. Als Kern empfohlen sind A, B und C: Sie lösen, was bei mehreren Claude-Sessions am meisten Zeit kostet, nämlich einen Tab erkennen, ihn finden und sehen, wo der Nutzer gebraucht wird.

| | Vorschlag | Aufwand | Berührt |
|---|---|---|---|
| A | **Claude-Tabs heissen wie ihr Thema.** Claude Code setzt den Titel des Terminals auf das Thema der Session (abschaltbar mit `CLAUDE_CODE_DISABLE_TERMINAL_TITLE`). THub übernimmt ihn als Namen, solange der Tab nicht von Hand umbenannt ist. Nach dem Ende von Claude heisst der Tab wieder wie sein Ordner. | klein bis mittel | gespeicherter Name (automatisch oder von Hand); Palette, Hinweise und Fernsteuerung zeigen ihn mit |
| B | **Mit einer Taste dorthin, wo Claude wartet.** Ein Kürzel (etwa `Ctrl+Shift+J`) zeigt den nächsten Tab, der den Nutzer braucht: wartet, dann API-Fehler, dann fertig, auch in Gruppen. Rechts in der Titelleiste steht dann „2 warten“, ein Klick öffnet die Liste. Dazu ein Befehl in der Palette. | klein | nur Oberfläche |
| C | **Alle Tabs auf einen Blick.** Ein Knopf am Ende der Leiste und ein Kürzel (etwa `Ctrl+Shift+O`) öffnen eine Übersicht nach Gruppe und Projekt. Pro Zeile: Status, Name, Ordner und „ruht seit …“. Tippen filtert. Mehrere lassen sich markieren und gemeinsam schliessen. | mittel | Zeitpunkt der letzten Anzeige pro Tab; Befehl der Fernsteuerung zum gemeinsamen Schliessen |
| D | **Eine Farbe pro Projekt.** Jeder Tab erhält eine feine Linie in der Farbe seines Projekts (Git-Repository, sonst Ordner, wie bei den Aufgaben-Listen). Die Farbe kommt automatisch und bleibt fest; auf Wunsch lässt sie sich von Hand wählen. | klein bis mittel | streicht „keine Akzentfarbe“ und „Farben für Gruppen“ aus „Ausserhalb des Umfangs“ |
| E | **Feste Tabs anheften.** Angeheftete Tabs stehen ganz links, sind nur so breit wie ihr Symbol und haben kein `×`. „Andere Tabs schliessen“ lässt sie stehen, `Ctrl+1` trifft sie zuerst. | mittel | Workspace-Kern und gespeicherter Zustand (neues Feld; eine ältere THub muss ihn noch lesen); Fernsteuerung |
| F | **Gruppen leichter pflegen**, in Teilen wählbar. „Nach Projekt ordnen“ legt einmal auf Knopfdruck Gruppen an, mit Vorschau und nie automatisch (Entscheidung aus Ticket 36). In der Liste lässt sich ziehen und herausziehen. `Ctrl+Shift+T` legt einen Tab in die aktive Gruppe. | mittel | Workspace-Kern; Fernsteuerung |
| G | **Tabs als Seitenleiste.** Die Tabs stehen links untereinander, in zwei Zeilen (Name sowie Status oder Ordner). Gruppen lassen sich aufklappen, die Leiste lässt sich einklappen. In Ticket 36 als zu grosser Umbau verworfen; G ersetzt Teile von C und F. | gross | fast die ganze Oberfläche |

Bewusst nicht vorgeschlagen:
- geteilte Ansicht und mehrere Fenster;
- Gruppen, die sich ohne Zutun des Nutzers bilden;
- Gruppen in Gruppen.

Zu klären je Vorschlag:
- **A:** ob Claude den Titel auch mit `-n` setzt; Zeichen wie „✳“ am Anfang; was nach `/clear` passiert.
- **B:** welche Taste; ob „fertig“ mitzählt.
- **C:** ob die letzte Zeile eines Terminals mit hineinkommt; ob C eine Ergänzung oder ein Teil der Befehlspalette ist.
- **D:** Lage der Linie; Tabs ohne Projekt.
- **E:** angeheftete Gruppen; ob der Aufgaben-Tab von selbst angeheftet ist.
- **F:** welche Teile.
- **G:** wie viele Tabs gleichzeitig offen sind; ob es eine Wahl zwischen oben und links gibt.

## Entscheidungen

Der Nutzer hat am 2026-12-15 aus den Vorschlägen gewählt:

- **Kommt sicher:**
  - **D, eine Farbe pro Projekt** → [Ticket 75](75-farbe-pro-projekt.md).
  - **Aus F nur das Ziehen** → [Ticket 76](76-gruppen-per-ziehen.md):
    - Tabs per Ziehen zu einer Gruppe zusammenführen;
    - Tabs aus einer Gruppe herausziehen;
    - die Reihenfolge in einer Gruppe durch Ziehen ändern.
- **Als Versuch in einem eigenen Branch:** G, die Tabs in einer Seitenleiste → [Ticket 77](77-seitenleiste-versuch.md). Er kommt nur nach `main`, wenn der Nutzer ihn nach dem Ausprobieren übernimmt.
- **Vorerst nicht:**
  - A (Namen aus Claude), B (Springen zu wartenden Tabs), C (Übersicht aller Tabs) und E (Anheften); sie stehen oben und können später eigene Tickets werden;
  - aus F „Nach Projekt ordnen“ und „neuer Tab in die aktive Gruppe“.

**Schnitt:** D und F sind je mittelgross und unabhängig. Beide berühren Kern, gespeicherten Zustand und Fernsteuerung, deshalb je ein Ticket mit eigenem Review; sie lassen sich nebeneinander umsetzen und nacheinander zusammenführen. Der Versuch G baut auf beiden auf und bleibt in seinem Branch.

Einzelheiten zu D und F (Darstellung, Palette, Vergabe, Verweilen beim Ziehen, Befehle im Kern) sind beim Schreiben der Tickets festgelegt und stehen dort unter „Entscheidung“. User Stories 116 bis 121 in der Spezifikation.

## Akzeptanzkriterien

- [x] Die Entscheidungen sind mit dem Nutzer erarbeitet und oben festgehalten, samt dem, was bewusst nicht kommt.
- [x] Die Spezifikation `termhub-v2.md` enthält die neuen User Stories und Präzisierungen.
- [x] Die Umsetzung ist entweder:
  - in diesem Ticket erledigt, mit Tests, Handbuch, Abnahme und Changelog, und Typecheck, `npm test` und Build sind grün;
  - oder in eigene Tickets geschnitten, die in der Übersicht stehen. Erfüllt: Tickets 75 bis 77.
- [x] Jede Änderung an Tabs gilt auch für die Tabs eines entfernten Rechners (Fernsteuerung), oder das Ticket sagt, warum nicht. Neue Befehle stehen dann in der Liste der erlaubten Befehle des Gasts (`GUEST_COMMANDS` in `src/main/remote/guestCommands.ts`), mit Test. Erfüllt: 75 und 76 verlangen beides. 77 nennt als Versuch, was dort fehlt.

## Abnahme von Hand

Keine eigene; sie steht in den Tickets 75 bis 77.

## Hinweise

- **Vorschläge:** Die Ideen vom Anfang sind in den Abschnitt „Vorschläge“ eingeflossen. Ob und was davon kommt, entscheidet allein die Befragung.
- **Workspace-Kern:** Änderungen an Reihenfolge, Gruppen oder Schliessen betreffen den Kern und den gespeicherten Zustand. Ein neues Feld braucht dann eine Übernahme des alten Zustands und einen Test, dass eine ältere THub den neuen Zustand noch liest (wie bei den Gruppen, Ticket 36).
- **Spielregeln** aus [`README.md`](README.md); für die Befragung braucht es keine Test-App.
