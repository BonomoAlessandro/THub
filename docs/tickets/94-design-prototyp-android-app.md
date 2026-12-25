# 94 – Klickbarer Design-Prototyp der Android-App

Status: `ready-for-human` · Typ: HITL
Blockiert durch: –
Herkunft: Wunsch des Nutzers vom 2026-12-25: „Die App soll hochwertig, intuitiv und sauber aussehen. Sie soll wirken, als wäre sie von einem professionellen Entwicklerteam designed und erstellt worden.“ Das Design übernehmen Agenten mit Fable 5.2, höchstens zwei; alles Übrige der App entsteht mit Opus 5.6.
Spezifikation: [android-app.md](../specs/android-app.md), alle User Stories mit etwas Sichtbarem; „Freischalten“, „Hinweise“, „Bedienung“

## Ziel

Du siehst und bedienst die App auf deinem Handy, bevor sie gebaut wird, und gibst ihr Aussehen frei. Vorbild ist Ticket 02, mit dem der Look von THub entstanden ist. Änderungen am Prototyp kosten wenig, an der fertigen App viel.

## Was gebaut wird

1. **Ein klickbarer Prototyp** unter `prototype/app/`, in HTML, CSS und JavaScript ohne Baukasten und ohne fremde Quellen, ausserhalb von `src/`. Terminals, Tabs und Claude sind nachgemacht. Auf einem Handy füllt er den Bildschirm, am Rechner steht er in einem Rahmen mit einer kleinen Steuerleiste zum Durchschalten der Zustände.
2. **Er zeigt:**
   - den ersten Start ohne gekoppelten Rechner und das Koppeln mit Adresse, Code und Prüfzahl;
   - die Sperre;
   - die Übersicht mit „Wartet auf dich“, Gruppen, Projektfarben, jedem Status und Verbrauch, dazu leer, mit sehr langen Namen und mit vielen Tabs;
   - den Wechsel zwischen zwei Rechnern und jeden Zustand der Verbindung;
   - einen Tab beim Zuschauen, beim Steuern, mit offener Tastatur, bei einer Rückfrage von Claude, unterbrochen und pausiert;
   - neuen Tab, Rückfrage beim Schliessen, zuletzt geschlossen;
   - Benachrichtigungen auf dem Sperrbildschirm und bei entsperrtem Handy;
   - die Einstellungen der App;
   - alles hell und dunkel, im Hoch- und im Querformat.
3. **Entscheidungen** danach in der Spezifikation: Farben, Schriften samt Terminalschrift, Grössen, Abstände, Symbole, Bewegung, Texte, App-Symbol. Die Design-Variablen so festhalten, dass Ticket 87 sie übernehmen kann.

**Ablauf:** Ein Agent entwirft und baut. Ein zweiter, der den Entwurf nicht kennt, prüft ihn als Kritiker an Bildern und am Prototyp; der erste arbeitet die Befunde ein. Dann bekommst du ihn, gibst Rückmeldung, und er wird angepasst, bis du ihn freigibst.

## Akzeptanzkriterien

- [ ] Alle Zustände aus Punkt 2 sind erreichbar, hell und dunkel.
- [ ] Die App ist als THub zu erkennen: Status-Symbole, Status- und Projektfarben und die neutrale Hervorhebung ohne Akzentfarbe wie auf dem Desktop.
- [ ] Berührungsziele mindestens 48 × 48 dp; Schrift und Symbole mit genügend Kontrast (Text 4,5 : 1); nichts wird nur durch Farbe unterschieden; vergrösserte Systemschrift bricht nichts.
- [ ] Leiste oben, Gesten-Leiste, Aussparung und Bildschirmtastatur verdecken nichts.
- [ ] Bei 360, 412 und 480 dp Breite und im Querformat gibt es weder abgeschnittenen Text noch waagrechtes Scrollen der Seite.
- [ ] Der Prototyp lädt nichts aus dem Netz. Typecheck, Tests und Build von THub sind unberührt.
- [ ] Die Entscheidungen stehen in der Spezifikation, und die Tickets 87 bis 92 passen dazu.

## Abnahme von Hand

- [ ] Du hast den Prototyp auf deinem Handy bedient und den Look freigegeben. (T94)

## Hinweise

- Das Repository ist öffentlich: nur erfundene Rechner, Projekte und Texte.
- Wie breit Claude beim Steuern läuft, entscheidet Ticket 84 an echten Bildern. Der Prototyp zeigt beide Wege.
- Der Prototyp ist ein Wegwerf-Werkzeug zum Abstimmen. Verbindlich sind danach die Entscheidungen in der Spezifikation.
- Vorbild: `prototype/` und [Ticket 02](02-design-prototyp.md); Farben in `src/renderer/styles/tokens.css`.
