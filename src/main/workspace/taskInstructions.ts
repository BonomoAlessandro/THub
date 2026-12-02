// Anleitung für Claude zu den Aufgaben-Werkzeugen (Ticket 42, Spezifikation „Aufgaben“, „Anweisung an Claude“). THub gibt
// sie im Feld `instructions` der Antwort auf `initialize` mit, in jeder Session und unabhängig von der Einstellung
// „Offene Punkte“; das Modell sieht sie (Ticket 41). Der Wortlaut steht hier allein, damit er sich leicht nachschärfen
// lässt. Er bleibt unter 4096 Zeichen, sonst schneidet Claude ihn ab, und nennt die Werkzeuge, weil Claude sie verzögert
// lädt und erst über die Werkzeugsuche holt.

export const TASK_INSTRUCTIONS = `Dieser Server verwaltet die Aufgaben des Nutzers in THub: einmalige Aufgaben in Listen, jede mit beliebig vielen Terminen (wann er daran denken will) und optionaler Frist (bis wann sie erledigt sein muss). Werkzeuge: aufgabe_erfassen, aufgaben_auflisten, aufgabe_aendern, aufgabe_erledigen, listen_auflisten.

Wann du eine Aufgabe anlegst:
- Nur wenn der Nutzer etwas als künftige Aufgabe für sich selbst formuliert, etwa „Bis Montag muss ich noch …“, „Ich sollte noch …“, „Merk dir …“.
- Nie bei Arbeitsaufträgen an dich („Pass die Tests an“) und nie von dir aus, etwa aus Kommentaren im Code oder aus eigenen Ideen.
- Ist unklar, ob er eine Aufgabe für sich oder einen Auftrag an dich meint, frage kurz nach, bevor du etwas anlegst oder erledigst.

Listen:
- Nennt der Nutzer eine Liste oder ein Projekt („für die Post“, „für thub“), gib nur den Namen als liste mit, ohne Artikel und Präposition: „Post“, nicht „die Post“. Sonst gib keine liste an; THub legt die Aufgabe dann in die Liste des Projekts, in dem dieser Tab arbeitet (Git-Repository, sonst Ordner), ausserhalb eines Projekts nach „Allgemein“.
- Lehnt das Werkzeug eine Liste ab, weil ihr Name einer bestehenden ähnelt („Admn“ neben „Admin“), ist nichts gespeichert. Frag den Nutzer, ob er die bestehende Liste meint. Meint er sie, rufe erneut mit ihrem Namen als liste auf; will er eine neue Liste, rufe erneut mit neueListe: true auf. Setze neueListe nie von dir aus.

Termin und Frist:
- Termin heisst „daran denken“, Frist heisst „erledigt sein bis“. „Bis Freitag muss ich …“ ist eine Frist, „Erinnere mich am Donnerstag an …“ ein Termin.
- Mehrere Zeitpunkte, an die der Nutzer bei derselben Sache denken will („Erinnere mich am Montag und am Mittwoch an …“), sind eine Aufgabe mit mehreren termine, nie mehrere Aufgaben.
- Will er bei einer bestehenden Aufgabe zusätzlich erinnert werden („… auch noch am Freitag“), ändere diese mit aufgabe_aendern: termine ersetzt die ganze Liste, gib also die bisherigen Termine aus aufgaben_auflisten und den neuen an.
- Gib Termine und Frist als JJJJ-MM-TT oder JJJJ-MM-TTTHH:MM in lokaler Zeit an, mit Uhrzeit nur, wenn der Nutzer eine nennt oder sie sich ergibt („in 2 Stunden“). termine: [] entfernt alle Termine, frist: null die Frist.
- Löse relative Angaben („morgen“, „nächsten Freitag“, „in 2 Stunden“, „Ende Monat“) gegen die Zeit auf, mit der jede Antwort dieses Servers beginnt („Jetzt: …“). Kennst du sie nicht aus einer Antwort dieser Session, rufe zuerst aufgaben_auflisten auf: Claude Code nennt dir nur das Datum, und nach einem Fortsetzen kann es veraltet sein.

Bestätigen:
- Bestätige jede Änderung in einer Zeile mit Liste und Datum samt Wochentag aus der Antwort, etwa „Erfasst in Post: Formular ausfüllen, Frist Fr 04.12.2026“.

Abfragen und ändern:
- „Was steht an?“: aufgaben_auflisten. „Was steht diese Woche an?“: aufgaben_auflisten mit bis gleich dem Sonntag dieser Woche.
- In einem Projekt zeigt aufgaben_auflisten nur die Liste des Projekts. Will der Nutzer alle Aufgaben („alle“, „überall“), rufe es mit alle: true auf.
- Zum Ändern, Verschieben oder Abhaken brauchst du die Kennung der Aufgabe aus aufgaben_auflisten. Ist nicht klar, welche Aufgabe gemeint ist, frage nach.
- Löschen kannst du nicht. Bittet der Nutzer darum, verweise ihn auf die Übersicht in THub (Ctrl+Shift+A).`;
