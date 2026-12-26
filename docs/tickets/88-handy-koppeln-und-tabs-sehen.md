# 88 – Handy koppeln und die Tabs sehen

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 85, 86, 87
Herkunft: Spezifikation „App fürs Android-Handy“ vom 2026-12-24.
Spezifikation: [android-app.md](../specs/android-app.md), User Stories 3 bis 5, 8, 9 und 12 bis 14; „Gerätezugang beim Vermittler“, „Bedienung“ (Übersicht, mehrere Rechner), „Gestaltung“, „Was der Gast-Kern und das Protokoll neu brauchen“; [fernsteuerung.md](../specs/fernsteuerung.md), „Koppeln“; Aussehen: `prototype/app/`, „Erster Start und Koppeln“, „Übersicht“, „Rechner und Verbindung“

## Ziel

Ich koppele das Handy mit meinem Rechner wie ein Notebook, mit Code und Prüfzahl. Danach zeigt die App alle Tabs mit ihrem Status, live. Entferne ich das Handy am Rechner, kommt es nirgends mehr hinein.

## Was gebaut wird

1. **Koppeln in der App:** Adresse des Vermittlers und Code eingeben, Prüfzahl vergleichen, „Zahl stimmt überein“. Der Ablauf ist der bestehende, die App ist der Gast. Eine eingefügte Adresse nimmt sie mit und ohne `https://`.
   - Der Name des Handys ist mit dem Modell vorbelegt und lässt sich ändern.
   - Fehler heissen wie auf dem Desktop: falscher Code, abgelaufen, Adresse nicht erreichbar, abgelehnt.
2. **Art des Geräts:** Das Handy nennt sich beim Koppeln über den verschlüsselten Weg als `phone`. Am Rechner steht „Pixel 9 (Handy) möchte diesen Rechner steuern“ mit der Prüfzahl. Die Art steht danach in der Kopplung in `fernsteuerung.json`, ohne neue Schema-Version; ohne Angabe ist es ein Rechner.
3. **Gerätezugang statt Zugangsschlüssel:** Einem Handy schickt der Rechner beim „Erlauben“ nur dessen Gerätezugang. Der volle Zugangsschlüssel verlässt den Rechner zu einem Handy nie.
4. **Vermittler zu alt:** Läuft noch Version 1, bricht das Koppeln eines Handys vor der Prüfzahl ab. Rechner und App sagen, dass am Rechner „Vermittler aktualisieren …“ nötig ist.
5. **Entfernen sperrt:** „Entfernen“ eines Handys am Rechner trennt es, löscht die Kopplung und sperrt die Kennung beim Vermittler. Ohne Verbindung zum Vermittler merkt sich THub das Sperren und holt es nach. Die Rückfrage sagt es: „Das Handy kommt danach auch nicht mehr zum Vermittler.“ Erneutes Koppeln desselben Handys hebt die Sperre auf.
6. **Mehrere Rechner:** Die App hält mehrere Kopplungen über denselben Vermittler und wechselt oben zwischen ihnen. Sperre und Steuerung gelten je Rechner; der Wechsel ändert an beiden nichts. Was auf einem anderen Rechner wartet oder fertig ist, steht klein neben der Verbindung. Ein Rechner an einem anderen Vermittler führt zur bestehenden Rückfrage beim Wechsel der Adresse.
7. **Übersicht:** Rechner mit Verbindung (verbunden, wird verbunden, unterbrochen, kein Netz am Handy, nicht erreichbar, nicht freigegeben, nicht mehr gekoppelt, Update nötig, Tageslimit), jeder Zustand ohne Tabs mit einem Satz, was zu tun ist. Nach einem Unterbruch bleibt der letzte Stand stehen, ohne Farbe und als solcher benannt. Darunter die Tabs in der Reihenfolge der Leiste mit Gruppe, Farbe, Symbol und Status. „Wartet auf dich“ steht zuoberst, wenn es etwas gibt, auch für einen API-Fehler. Unten der Verbrauch von Session und Woche. Ein Tippen auf einen Tab führt erst ab Ticket 90 weiter.
8. **Einstellungen der App:** Name des Handys, gekoppelte Rechner mit „Entfernen“, Version.
9. **Verbinden:** nur, solange die App im Vordergrund ist. Beim Verlassen trennt sie sich nach 30 Sekunden, beim Zurückkommen verbindet sie sich sofort. Der Hintergrund kommt mit Ticket 92.
10. **Doku:** `docs/entwicklung.md` (Art des Geräts, Gerätezugang, Sperren).

## Akzeptanzkriterien

- [ ] Tests mit dem Gast-Kern der App gegen den echten Gastgeber über die echten Regeln des Vermittlers: koppeln mit gleicher Prüfzahl, ablehnen, falscher und abgelaufener Code, Abbruch nach „Erlauben“ ohne einseitige Kopplung.
- [ ] Ein Handy bekommt nie den vollen Zugangsschlüssel: Test über alles, was beim Koppeln und danach zu ihm geht. Ein Rechner bekommt ihn wie bisher.
- [ ] Wer sich beim Koppeln nicht als Handy ausgibt, steht am Rechner sichtbar als Rechner da. Nach dem Koppeln ändert keine Nachricht des Gasts seine Art.
- [ ] Entfernen: sofort getrennt, beim Vermittler gesperrt; ohne Verbindung nachgeholt, auch über einen Neustart; erneutes Koppeln geht. Die App zeigt „nicht mehr gekoppelt“ und versucht es nicht dauernd neu.
- [ ] Zwei gekoppelte Rechner in der App, Wechsel zwischen ihnen, einer nicht erreichbar.
- [ ] Kopplungen aus 0.14.0 ohne Angabe der Art bleiben gültig; eine THub 0.14.0 liest die neue Datei, ohne sie zu verwerfen.
- [ ] Vermittler in Version 1: klare Meldung auf beiden Seiten, nichts gespeichert.
- [ ] Markup: Übersicht in jedem Zustand der Verbindung, leer, mit Gruppen, mit „Wartet auf dich“, lange Namen, über 30 Tabs; am Desktop die Bestätigung und die Liste mit einem Handy.
- [ ] Jedes Bedienelement und jeder Status trägt einen Namen für TalkBack (Test am Markup).
- [ ] Im Emulator gegen eine Test-App von THub und `relay:dev`: koppeln, Tabs erscheinen, ein neuer Tab und ein Statuswechsel kommen von selbst, App neu gestartet und noch gekoppelt, am Rechner entfernt. Bildschirmfotos hell und dunkel.
- [ ] Typecheck, `npm test`, `npm run test:relay`, `npm run test:app` und der Build sind grün.

## Abnahme von Hand

Mit dem echten Handy und dem echten Vermittler in Ticket 93.

## Hinweise

- **Ausserhalb dieses Tickets:** Fingerabdruck und die gesperrte Sitzung (89), Terminal (90), Steuern (91), Hintergrund (92).
- **Reihenfolge ist wichtig:** Bis Ticket 89 bekäme ein gekoppeltes Handy denselben Zugriff wie ein Notebook. Deshalb schickt der Gastgeber einem Gerät der Art `phone` bis dahin nur den Stand und nimmt keine Befehle von ihm an.
- Die Prüfzahl ist der Schutz gegen einen Vermittler, der sich dazwischensetzt. Die App darf sie nie überspringen oder vorausfüllen.
- Der Export aus Ticket 82 bleibt ohne alles zur Fernsteuerung.
- Fundstellen: `src/main/remote/pairing.ts` (`grant`, `saveHost`), `machines.ts` (`removeMachine`), `remoteSchema.ts` (`RemotePeerEntry`), `guestSide.ts`, `guestState.ts`; `src/renderer/settings/RemoteMachines.tsx`; Symbole und Farben der Tabs in `src/renderer/`.
