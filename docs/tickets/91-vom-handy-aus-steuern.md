# 91 – Vom Handy aus steuern

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 90
Herkunft: Spezifikation „App fürs Android-Handy“ vom 2026-12-24.
Spezifikation: [android-app.md](../specs/android-app.md), User Stories 17 bis 21; „Bedienung“, „Freischalten“, „Gestaltung“; [fernsteuerung.md](../specs/fernsteuerung.md), „Steuerung im Workspace-Kern“, „Verbindung“ (Quittungen, alte Eingaben), „Zwischenablage“; Aussehen: `prototype/app/`, „Tab“, „Tabs öffnen und schliessen“

## Ziel

Ich übernehme mit einem Tippen die Steuerung, beantworte Claudes Frage, gebe einen neuen Auftrag oder tippe einen Befehl, und lege das Handy wieder weg. Am Rechner ist danach alles wie vorher.

## Was gebaut wird

1. **Übernehmen:** Beim Zuschauen steht unten „Zuhause steuert“ (bzw. der andere Gast) mit „Steuern“. Das übernimmt die Steuerung und macht den Tab zum gemeinsamen aktiven. Bei einem pausierten Claude-Tab steht dort „Fortsetzen“ und dass es die Steuerung übernimmt. Von selbst setzt er nie fort, auch nicht, wenn man beim Steuern zu ihm wechselt. Bei einem Gast setzt heute jeder pausierte Tab fort, den er aktiv macht; für ein Handy gilt das nicht.
2. **Abgeben:** „Steuerung abgeben“ gibt sie dem eigenen Rechner zurück. Dafür braucht es einen neuen Befehl für Gäste, der nur wirkt, wenn der Gast selbst steuert. Nach einer Minute ausserhalb der App und beim Sperren geschieht dasselbe von selbst (Ticket 89). Zurück in der App steht, dass der Rechner wieder steuert.
   - Der Wechsel zu einem anderen Rechner gibt nichts ab. Die Übersicht nennt den noch gesteuerten mit „Abgeben“.
   - Bei offener Tastatur steht „Abgeben“ in der Leiste oben.
   - Holt der Rechner sie zurück, wird die Eingabezeile zum Balken; angefangener Text bleibt stehen.
3. **Grösse:** beim Steuern die des Handys oder die Breite des Rechners, wie Ticket 84 entschieden hat; umschaltbar im Menü des Tabs. Die Bildschirmtastatur ändert nur die sichtbaren Zeilen, nicht bei jedem Auf- und Zuklappen die Grösse der Shell.
4. **Eingabezeile:** ein gewöhnliches, mehrzeiliges Textfeld mit Autokorrektur, Vorschlägen und Diktat der Tastatur.
   - „Senden“ fügt den Text als Einfügung ein und schickt danach Enter; „Ohne Enter“ fügt nur ein. Ist die Zeile leer, schickt „Senden“ nur Enter.
   - Mehrzeiliger Text wird nie zeilenweise ausgeführt, auch nicht in PowerShell und cmd. Es gelten die Wege des Notebooks (`pasteRoute`).
   - Schaltet ein Programm die Anzeige der Eingabe aus (Passwort), lässt sich das nicht erkennen; „Verdecken“ macht die Zeile unlesbar und schaltet Vorschläge und Lernen der Tastatur ab.
   - Der Text eines Tabs bleibt stehen, bis er gesendet ist oder die App sich sperrt.
5. **Tastenreihe:** Esc, Tab, Shift+Tab, Pfeile (mit Wiederholung beim Halten), Enter, Ctrl+C und „Ctrl“ für genau eine nächste Taste, aus einer kleinen Auswahl (C, D, L, R, Z, O, B) oder von der Bildschirmtastatur. Die Tastenfolgen richten sich nach den Modi des Terminals (Pfeile im Anwendungsmodus).
6. **Vollbild-Programme:** Wischen schickt das Mausrad, wenn das Programm die Maus eingeschaltet hat, sonst blättert es im Verlauf. Tippen ins Terminal schickt keinen Klick.
7. **Tabs:** neuer Tab (Shell und zuletzt benutzter Ordner), pausierten fortsetzen, schliessen mit der bestehenden Rückfrage, zuletzt geschlossene als Liste im Blatt „Neuer Tab“. Öffnen übernimmt die Steuerung und sagt es; schliessen geht nur, solange man steuert. Umbenennen, Umsortieren und Gruppen nicht.
8. **Verlässlich:** Die Zeile leert sich erst, wenn der Rechner die Eingabe quittiert hat; ab 300 ms steht dort „Unterwegs zum Rechner“. Quittungen und die Grenze für alte Eingaben gelten unverändert. Eine Eingabe während eines Unterbruchs geht nicht ab; der Text bleibt in der Zeile, und die App sagt „Nicht gesendet“. Nachgeschickt wird nie etwas von selbst.
9. **Zwischenablage:** Text, den ein Programm am Rechner kopiert, kommt beim Steuern aufs Handy, als vertraulich markiert.
10. **Doku:** `docs/entwicklung.md`.

## Akzeptanzkriterien

- [ ] Tests mit Gast-Kern und echtem Gastgeber: übernehmen, tippen, abgeben; Rechner holt zurück; ein Notebook übernimmt vom Handy und umgekehrt; nach dem Abgeben haben alle Tabs die Grösse des Rechners.
- [ ] Abgeben ohne Steuerung und für einen anderen Gast bleibt ohne Wirkung. Der neue Befehl steht in der Liste aus Ticket 89 mit Entscheidung.
- [ ] Senden: ein- und mehrzeilig, mit Umlauten, Emoji und sehr langem Text, in cmd, PowerShell, Git Bash und im nachgemachten Claude. Enter kommt genau einmal und nach dem Text.
- [ ] Zweimal schnell auf „Senden“ getippt sendet einmal.
- [ ] Unterbruch genau beim Senden: Entweder kam der Text ganz an, oder er steht noch in der Zeile mit „Nicht gesendet“; ist es ungewiss, sagt die App das und schickt nichts nach.
- [ ] Jede Taste der Reihe ergibt dieselbe Folge wie dieselbe Taste am Rechner, in beiden Modi der Pfeiltasten (Test gegen die Regeln des Desktops).
- [ ] Beim Zuschauen und gesperrt geht nichts ans Programm.
- [ ] Die Tastatur auf- und zuklappen ergibt keine neue Grösse für die Shell.
- [ ] Neuer Tab, fortsetzen, schliessen mit Rückfrage, wieder öffnen. Beim Steuern zu einem pausierten Tab gewechselt: Er bleibt pausiert, bis man „Fortsetzen“ tippt; bei einem Notebook bleibt es wie bisher.
- [ ] „Ctrl“ und dann ein Buchstabe der Bildschirmtastatur ergibt genau eine Ctrl-Taste, danach ist die Zeile wieder gewöhnlich.
- [ ] Tasten, Eingabezeile und Blätter tragen Namen für TalkBack (Test am Markup).
- [ ] Im Emulator gegen eine Test-App von THub mit dem nachgemachten Claude: eine Rückfrage mit Pfeilen und Enter beantworten, einen Auftrag senden, abbrechen mit Esc. Bildschirmfotos hell und dunkel, mit und ohne Tastatur.
- [ ] Typecheck, `npm test`, `npm run test:shells`, `npm run test:app` und der Build sind grün.

## Abnahme von Hand

- [ ] Eine echte Claude-Session vom Handy aus: Rückfrage beantworten, Auftrag diktieren und senden, mit Esc abbrechen. Die Bildschirmtastatur verdeckt weder Eingabezeile noch Tastenreihe. (T91)
- [ ] Handy weglegen: Nach gut einer Minute steuert der Rechner wieder, und die Terminals haben ihre alte Breite. (T91)
- [ ] Zeit vom Antippen einer Taste bis zum Zeichen im Mobilfunk: fühlt sich brauchbar an. (T91)

## Hinweise

- **Ausserhalb dieses Tickets:** direktes Tippen ins Terminal, angeschlossene Tastaturen, Bilder an Claude schicken.
- Der Sprach-Knopf des Desktops (Tickets 81 und 83) gehört zum Mikrofon des Rechners und erscheint in der App nicht. Diktiert wird mit der Tastatur des Handys; die App braucht dafür kein Mikrofon.
- Zu alte Eingaben beenden die Sitzung mit Absicht: Aus einzelnen verspäteten Tasten könnte ein anderer Befehl werden. Im Mobilfunk kommt das öfter vor; die App muss danach ohne Zutun wieder bereit sein.
- Fundstellen: `src/main/remote/guestCommands.ts`, `guestSide.ts` (`command`, Quittungen), `freshness.ts`; `takeControl`, `reclaimControl` und `revokeControl` im Kern; `src/renderer/remote/remoteMouse.ts` (`pasteRoute`), `ControlBar.tsx`; `src/shared/remoteInput.ts`, `terminalInput.ts`.
