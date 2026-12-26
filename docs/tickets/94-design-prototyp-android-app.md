# 94 – Klickbarer Design-Prototyp der Android-App

Status: `erledigt` (2026-12-26, Aussehen vom Nutzer freigegeben) · Typ: HITL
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

- [x] Alle Zustände aus Punkt 2 sind erreichbar, hell und dunkel.
- [x] Die App ist als THub zu erkennen: Status-Symbole, Status- und Projektfarben und die neutrale Hervorhebung ohne Akzentfarbe wie auf dem Desktop.
- [x] Berührungsziele mindestens 48 × 48 dp; Schrift und Symbole mit genügend Kontrast (Text 4,5 : 1); nichts wird nur durch Farbe unterschieden; vergrösserte Systemschrift bricht nichts.
- [x] Leiste oben, Gesten-Leiste, Aussparung und Bildschirmtastatur verdecken nichts.
- [x] Bei 360, 412 und 480 dp Breite und im Querformat gibt es weder abgeschnittenen Text noch waagrechtes Scrollen der Seite.
- [x] Der Prototyp lädt nichts aus dem Netz. Typecheck, Tests und Build von THub sind unberührt.
- [x] Die Entscheidungen stehen in der Spezifikation, und die Tickets 87 bis 92 passen dazu.

## Abnahme von Hand

- [x] Du hast den Prototyp auf deinem Handy bedient und den Look freigegeben. (T94)

## Hinweise

- Das Repository ist öffentlich: nur erfundene Rechner, Projekte und Texte.
- Wie breit Claude beim Steuern läuft, entscheidet Ticket 84 an echten Bildern. Der Prototyp zeigt beide Wege.
- Der Prototyp ist ein Wegwerf-Werkzeug zum Abstimmen. Verbindlich sind danach die Entscheidungen in der Spezifikation.
- Vorbild: `prototype/` und [Ticket 02](02-design-prototyp.md); Farben in `src/renderer/styles/tokens.css`.

## Hinweise aus der Umsetzung

- **Ablauf:** Ein Agent mit Fable 5.2 hat entworfen und gebaut, ein zweiter hat als Kritiker geprüft, der erste hat die Befunde eingearbeitet. Der Nutzer hat den Prototyp am 2026-12-26 freigegeben; ob er ihn dafür am Handy oder am Rechner bedient hat, ist nicht festgehalten.
- **Tab wechseln:** Zur Wahl standen Pfeile ‹ › neben dem Namen und der Name mit einer Liste. Der Nutzer ist der Empfehlung gefolgt, der Liste; die Pfeile sind entfernt.
- **Öffnen:** `prototype/app/index.html` im Browser. `node prototype/app/serve.mjs` liefert ihn im eigenen Netz ans Handy. Die Steuerleiste erreicht 72 Zustände; die Adresszeile nimmt sie auch direkt (`?s=tab-ask&theme=light&w=360`, Liste im Kopf von `index.html`).
- **Geprüft:** alle 72 Zustände in 23 Lagen (Breite, Format, Design, Schriftgrösse, Tastatur) auf Berührungsziele, Abschneiden, waagrechtes Scrollen und Konsole, dazu Kontrast und die wichtigen Wege. Nach dem Entfernen der Pfeile noch einmal in sechs Lagen. Geprüft ist in Chrome am Rechner, mit nachgemachter Tastatur. Echte Bildschirmtastatur und TalkBack sind nicht geprüft; das holen die Tickets 88 und 91 an der App nach.
- **Offen für Ticket 84:** ob sich die Ausgabe beim Zuschauen umbrechen lässt und welche Breite beim Steuern gilt. Der Prototyp zeigt beide Wege.
- **Nicht aufgenommen:** seit wann Claude wartet, und Knöpfe zum Antworten auf eine Rückfrage. Geantwortet wird mit der Tastenreihe und der Eingabezeile.
