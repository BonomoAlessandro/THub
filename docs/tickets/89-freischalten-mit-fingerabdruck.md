# 89 – Freischalten mit Fingerabdruck, durchgesetzt vom Rechner

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 88
Herkunft: Spezifikation „App fürs Android-Handy“ vom 2026-12-24. Der Nutzer nennt Sicherheit als wichtigsten Punkt. Zwischen Rechnern genügt die Windows-Anmeldung; ein Handy liegt offen auf dem Tisch oder in fremder Hand.
Spezifikation: [android-app.md](../specs/android-app.md), User Stories 6, 7, 11 und 21; „Schlüssel auf dem Handy“, „Freischalten“, „Was bleibt“; Aussehen: `prototype/app/`, „Sperre“

## Ziel

Ohne Fingerabdruck, Gesicht oder Displaysperre zeigt der Rechner dem Handy keinen Inhalt und nimmt nichts von ihm an. Das entscheidet der Rechner anhand einer Unterschrift, nicht die App anhand eines Schalters: Eine veränderte App oder gestohlene Sitzungsschlüssel genügen nicht.

## Was gebaut wird

1. **Freischalt-Schlüssel** in der Hülle: ECDSA P-256 im Android Keystore, nicht auslesbar, Bestätigung bei jeder Benutzung mit starker Biometrie oder Displaysperre. Er entsteht beim Koppeln; sein öffentlicher Teil geht über den verschlüsselten Weg an den Rechner und steht dort in der Kopplung.
   - Ohne eingerichtete Displaysperre lässt sich die App nicht koppeln und sagt, warum.
   - Einem Handy ohne gültigen öffentlichen Schlüssel erlaubt der Rechner das Koppeln nicht.
2. **Ablauf** nach der Spezifikation: 32 zufällige Bytes vom Gastgeber, Unterschrift über Kennzeichnung, beide Kennungen, Sitzungskennung und Zufall, Prüfung mit `node:crypto`. Ein Zufall gilt einmal und höchstens 60 Sekunden. Nach fünf falschen Unterschriften in einer Sitzung endet sie.
3. **Gesperrte Sitzung** auf der Gastgeber-Seite, als Aufzählung des Erlaubten wie `GUEST_MESSAGES`:
   - hinaus: Name und Status der Tabs, Gruppen, Farbe, Erreichbarkeit, Hinweise ohne freie Texte;
   - herein: freischalten, Vordergrund melden, Hinweis wegklicken;
   - alles andere bleibt ohne Wirkung, auch wenn der Gast schon steuerte. Verbrauch und Konten kommen erst nach dem Freischalten.
4. **Ende der Freischaltung,** gemessen vom Gastgeber mit einer monotonen Uhr:
   - fünf Minuten, nachdem die App den Vordergrund verlassen hat oder die Sitzung abriss;
   - höchstens zwölf Stunden nach dem Freischalten;
   - sofort bei „Jetzt sperren“ in der App (gilt für alle Rechner), beim Entfernen und beim Ausschalten der Freigabe.
   - Kommt eine neue Sitzung desselben Handys innert der fünf Minuten, gilt die Freischaltung weiter. Nach einem Neustart von THub nie.
   - Mit dem Ende gehen Bild, Ausgabe und Zwischenablage sofort zu.
   - **Die Steuerung** geht schon nach einer Minute ohne Vordergrund oder ohne Sitzung an den eigenen Rechner zurück, spätestens mit dem Ende. Die Uhr ist dieselbe.
5. **App:** Beim Öffnen steht die Sperre im Vordergrund, dahinter nichts vom Inhalt. Der Dialog von Android kommt von selbst, nach einem Abbruch über „Entsperren“. Die Sperre nennt Rechner und Verbindung, sagt, dass Namen und Status der Tabs trotzdem ankommen, und wie viele Tabs warten. Mit mehreren Rechnern lässt sich auch gesperrt wechseln; jeder verlangt seine eigene Freischaltung. Gesperrt wird ohne Übergang. Beim Sperren verwirft die App Bild und Verlauf aus dem Speicher.
6. **Schlüssel ungültig** (Displaysperre entfernt): Die App sagt, dass und warum man neu koppeln muss, und löscht ihre Kopplung. Ein neu erfasster Finger ändert nichts. Nach gelöschten App-Daten beginnt sie wie beim ersten Start.
7. **Am Rechner:** In der Liste der Geräte steht beim Handy „gesperrt“ oder „freigeschaltet“; das Symbol der Freigabe in der Titelleiste hebt sich erst hervor, wenn es freigeschaltet ist.
8. **Doku:** `docs/entwicklung.md` (Ablauf, Filter, Zeiten).

## Akzeptanzkriterien

- [ ] Tests mit steuerbarer Uhr: freischalten; falsche Unterschrift; Unterschrift eines anderen Schlüssels, einer anderen Sitzung, eines anderen Gastgebers; derselbe Zufall zweimal; abgelaufener Zufall; fünf Fehler beenden die Sitzung.
- [ ] **Filter:** Jede Nachricht aus `GUEST_MESSAGES` und jeder Befehl aus `GUEST_COMMANDS` einzeln gegen eine gesperrte Sitzung: keine Wirkung ausser den drei erlaubten. Der Test zählt über die Listen, damit eine neue Nachricht ohne Entscheidung auffällt.
- [ ] Was zu einem gesperrten Handy geht, enthält keinen Terminal-Inhalt, keinen Text von Claude, keine offenen Punkte, keine Pfade, keine Konten (Test über alle Nachrichten).
- [ ] Zeiten: 4:59 im Hintergrund und zurück ohne neuen Fingerabdruck; 5:01 gesperrt; Wechsel des Netzes innert 30 Sekunden bleibt frei; zwölf Stunden dauernd im Vordergrund sperren; verstellte Wanduhr ändert nichts.
- [ ] Während des Steuerns: 0:59 im Hintergrund und zurück ändert nichts; ab 1:01 und beim Sperren steuert der eigene Rechner wieder, und die Terminals haben seine Grösse. Ein Notebook als Gast behält die Steuerung wie bisher.
- [ ] Zwei Rechner: Freischalten des einen lässt den anderen gesperrt; „Jetzt sperren“ sperrt beide.
- [ ] Ein Handy, das sich als Rechner ausgibt (ohne Fähigkeit, ohne Schlüssel, mit alter Protokollangabe), bleibt gesperrt. Ein Rechner als Gast ist von allem unberührt.
- [ ] Kopplung ohne Freischalt-Schlüssel wird abgelehnt, auf beiden Seiten mit Meldung.
- [ ] Im Emulator mit simuliertem Fingerabdruck: freischalten, abbrechen, erneut; Displaysperre entfernt: Meldung und neu koppeln.
- [ ] Bildschirmfotos der Sperre und der Liste am Rechner, hell und dunkel.
- [ ] Typecheck, `npm test`, `npm run test:app` und der Build sind grün.

## Abnahme von Hand

- [ ] Mit dem eigenen Finger freischalten; mit einem fremden geht es nicht; mit der Displaysperre geht es. (T89)
- [ ] App verlassen, nach gut fünf Minuten zurück: Sie verlangt den Finger wieder. (T89)

## Hinweise

- **Ausserhalb dieses Tickets:** Terminal und Steuern (90, 91). Der Filter muss sie schon vorher ausschliessen; diese Tickets öffnen dann nur, was freigeschaltet ist.
- **Bewusst mit Displaysperre als Ersatz:** Bei nur starker Biometrie machte ein neu erfasster Finger den Schlüssel ungültig, und viele Handys haben keine starke Gesichtserkennung. Wer die Displaysperre kennt, kommt ohnehin in die meisten Apps; das Handbuch nennt es.
- Ob das Handy im Vordergrund ist, meldet die App selbst. Eine gefälschte Meldung verlängert höchstens eine Freischaltung, die mit dem Finger begann, und nie über zwölf Stunden.
- **Sicherheit im Review:** `/security-review` über dieses Ticket, zusätzlich zum üblichen Review.
- Fundstellen: `src/main/remote/hostSide.ts` (`GUEST_MESSAGES`, `guestMessage`), `guestCommands.ts` (`GUEST_COMMANDS`), `guestState.ts`, `guestToasts.ts`, `freshness.ts` (monotone Uhr); im Kern `revokeControl` und `guestWindow` (`src/main/workspace/workspace.ts`); `src/renderer/remote/SharingButton.tsx`.
