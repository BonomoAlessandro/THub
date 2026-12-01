# 46 – Aufgaben von Hand bearbeiten und Listen verwalten

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 43, 45 (die Tests zum Löschen von Listen erfassen danach im Projekt neu; die Abnahme braucht Projekt-Listen)
Herkunft: Spezifikation „Aufgaben“ vom 2026-12-01.
Spezifikation: [aufgaben.md](../specs/aufgaben.md), User Stories 61 bis 63, 66 (Ansicht, Filter, „Erledigte“), 75 (Wiederöffnen), 76 bis 85; Abschnitte „Oberfläche“ → „Übersicht“ (Kopfzeile, Aufgeklappt, Nach Liste, Erledigte), „Listen-Zuordnung“ Regel 4, „IPC“

## Ziel

In der Übersicht kann der Nutzer eine Aufgabe aufklappen, alle Angaben sehen und von Hand ändern oder löschen, mit „Rückgängig“. Er kann nach Liste gruppieren, auf eine Liste filtern, erledigte Aufgaben einblenden und Listen umbenennen, umfärben und löschen. Neue Aufgaben und Listen entstehen weiterhin nur über Claude.

## Was gebaut wird

1. **Kopfzeile der Übersicht:**
   - „Aufgaben“, Filter „Liste: alle ▾“ (alle Listen oder eine), Umschalter „Nach Zeit | Nach Liste“ und Schalter „Erledigte“.
   - Alle drei stehen in `tasksView` (seit Ticket 44) und überstehen einen Neustart.
   - Ein Filter auf eine Liste, die es nicht mehr gibt, fällt auf „alle“ zurück.
2. **Aufgeklappte Aufgabe** (Klick auf die Zeile, ein zweiter Klick klappt zu; höchstens eine ist aufgeklappt):
   - Titel zum Bearbeiten (leer ist nicht erlaubt, der alte Titel bleibt);
   - Notiz, mehrzeilig, reiner Text, gespeichert beim Verlassen des Felds;
   - Termin und Frist je als Datum mit optionaler Uhrzeit und „Entfernen“;
   - Liste als Auswahl der bestehenden Listen;
   - „Erfasst am“ und gegebenenfalls „Erledigt am“;
   - Symbol zum Löschen.
   - Änderungen gehen als `taskUpdate` an den Kern. Ein geänderter Termin oder eine geänderte Frist macht die Erinnerung wieder scharf, weil `acknowledged` nicht mehr zum Wert passt; das nutzt Ticket 47.
3. **Löschen mit Rückgängig:**
   - Das Symbol löscht ohne Rückfrage (`taskDelete`).
   - Es erscheint ein Hinweis `taskDeleted` („‚Installer testen‘ gelöscht“) mit „Rückgängig“ und dem bestehenden Countdown von 8 Sekunden, ohne Tab und unabhängig von „Hinweise im Fenster“.
   - „Rückgängig“ (`taskRestore`) stellt die Aufgabe mit derselben Kennung und demselben Stand wieder her, auch `acknowledged`.
   - Ist die Liste inzwischen gelöscht, kommt die Aufgabe nach „Allgemein“.
4. **Nach Liste:**
   - Jede Liste ist eine Gruppe mit ihrer Farbe, alphabetisch, „Allgemein“ zuerst.
   - Darin stehen die offenen Aufgaben in der Reihenfolge der Zeitleiste.
   - Auch Listen ohne offene Aufgaben stehen da, damit man sie verwalten kann.
5. **Erledigte** (eingeblendet): eine Gruppe „Erledigt“ am Ende (nach Zeit) bzw. am Ende jeder Liste, durchgestrichen, mit dem Tag der Erledigung, die neuesten zuerst. Der Kreis öffnet die Aufgabe wieder.
6. **Listen verwalten** über ein Menü am Kopf jeder Liste in „Nach Liste“:
   - **Umbenennen** im Kopf selbst (`listRename`). Ein Name, den eine andere Liste schon trägt (ohne Gross/Klein), ist nicht erlaubt; das Feld sagt es. Ähnliche Namen sind von Hand erlaubt. Der `folder` bleibt.
   - **Farbe** (`listRecolor`): die acht Farben.
   - **Löschen…** (`listDelete`): Die Rückfrage lautet „Liste ‚Post‘ mit 4 Aufgaben löschen?“ und zählt offene und erledigte Aufgaben. Bei einer leeren Liste gibt es keine Rückfrage. Gelöscht werden die Liste und alle ihre Aufgaben, ohne Rückgängig.
   - Eine gelöschte Projekt-Liste entsteht beim nächsten Erfassen im Projekt neu (Regeln aus Ticket 43), ebenso „Allgemein“.
7. **Doku:** Handbuch, Abschnitt „Aufgaben“ (Bearbeiten, Löschen, Listen verwalten), Spezifikation, Changelog.

## Akzeptanzkriterien

- [ ] Kern-Tests (`test/workspace/`):
  - `taskUpdate` für jedes Feld, Entfernen von Termin und Frist, leerer Titel abgelehnt;
  - Wechsel der Liste;
  - `taskDelete` und `taskRestore` mit gleicher Kennung und gleichem `acknowledged`, auch nach gelöschter Liste;
  - `listRename` mit doppeltem Namen abgelehnt, ähnlicher Name erlaubt, `folder` bleibt;
  - `listRecolor`;
  - `listDelete` samt Aufgaben;
  - danach entsteht die Projekt-Liste beim Erfassen im Projekt neu, ebenso „Allgemein“;
  - alles wird gespeichert und übersteht einen Neustart;
  - `tasksView` mit Ansicht, Filter und „Erledigte“ übersteht einen Neustart, ein Filter auf eine gelöschte Liste fällt auf „alle“ zurück.
- [ ] Reine Tests (`test/renderer/`):
  - Gruppen nach Liste mit „Allgemein“ zuerst, leere Listen;
  - Filter;
  - Erledigte nach Zeit und nach Liste, neueste zuerst;
  - Text der Rückfrage zum Löschen einer Liste;
  - Text und Countdown von `taskDeleted`.
- [ ] Markup (`renderToStaticMarkup`): aufgeklappte Aufgabe mit allen Angaben, erledigte Zeile, Kopf einer Liste mit Menü.
- [ ] In der Test-App über CDP auf der eigenen Seite (Ordner von `claude.exe` für die Test-App aus dem PATH genommen oder nachgemachtes `claude` aus `test/shells/stub/` vorne, wie in Ticket 44):
  - Aufgabe aufklappen, Titel und Notiz ändern, Termin entfernen, Liste wechseln;
  - löschen und rückgängig machen;
  - „Nach Liste“, Filter, „Erledigte“;
  - Liste umbenennen (auch doppelt), umfärben und löschen mit Rückfrage;
  - Bildschirmfotos hell und dunkel per `PrintWindow`.
- [ ] Die bisherigen Tests laufen weiter.
- [ ] Handbuch, Spezifikation und Changelog beschreiben das Verhalten.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Eine Aufgabe aufklappen, Notiz schreiben, Termin und Frist ändern und entfernen. Die Zeitleiste ordnet sie sofort richtig ein.
- [ ] Löschen und „Rückgängig“ innerhalb von 8 Sekunden; nach Ablauf ist sie weg.
- [ ] „Nach Liste“: Liste „termhub“ in „THub“ umbenennen. Eine neue Aufgabe aus dem Projekt-Tab landet weiter in „THub“.
- [ ] Eine Liste löschen: Die Rückfrage nennt die richtige Zahl.
- [ ] Erledigte einblenden: durchgestrichen mit Datum. Wieder öffnen über den Kreis.
- [ ] Nach einem Neustart sind Ansicht, Filter und „Erledigte“ wie vorher.

## Hinweise

- **Ausserhalb dieses Tickets:**
  - Neue Aufgaben oder Listen von Hand anlegen. Das geht nur über Claude, ein Feld „Neue Aufgabe“ gibt es bewusst nicht.
  - Das Aufklappen aus einer Erinnerung heraus („Öffnen“, Klick auf die Benachrichtigung) bringt Ticket 47. Das Aufklappen sollte sich deshalb von aussen auslösen lassen.
- Die Spielregeln aus [`README.md`](README.md) gelten.
- Fundstellen:
  - Hinweise mit Countdown: `src/main/workspace/toasts.ts`, `src/renderer/toasts/Toasts.tsx`;
  - Rückfrage-Dialog: `src/renderer/popup/Dialog.tsx`;
  - Menüs: `src/renderer/popup/Menu.tsx`;
  - Übersicht und Zeitleiste aus Ticket 45.
