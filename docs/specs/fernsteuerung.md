# THub: Fernsteuerung zwischen Rechnern

> Status: `ready-for-agent`
> Entstanden aus einer Befragung am 2026-12-07 (vier Runden), am 2026-12-08 nach zwei Reviews präzisiert, am 2026-12-09 nach der Vorprüfung ([Spike](../spikes/fernsteuerung.md), Ticket 59), am 2026-12-11 um das ergänzt, was die Umsetzung anders gemacht hat (siehe [unten](#was-die-umsetzung-anders-gemacht-hat-tickets-60-bis-72)). Baut auf THub 2 auf ([termhub-v2.md](termhub-v2.md)): Begriffe wie „Workspace-Kern“, „Port“, „Ansicht bereit“, „Hinweis“, „Claude-Tab“, „pausiert“ und „Datenordner“ haben dort ihre Bedeutung; den Aufgaben-Tab beschreibt [aufgaben.md](aufgaben.md), Konten und Verbrauchsbalken [claude-konten.md](claude-konten.md). Umsetzung in den Tickets 59 bis 72 ([docs/tickets](../tickets/README.md#fernsteuerung)).

## Problemstellung

Zuhause läuft mein Rechner, und in THub arbeiten mehrere Claude-Sessions und Shells. Sitze ich an einem anderen Rechner, komme ich nicht an sie heran.

- Ich sehe nicht, ob Claude fertig ist, auf eine Antwort wartet oder an einem Fehler hängt.
- Ich kann keine Antwort geben und keinen neuen Auftrag starten. Eine Session, die nach einer Minute eine Rückfrage stellt, steht bis am Abend still.
- Die eingebaute Fernsteuerung von Claude Code zeigt einzelne Claude-Sessions im Browser oder auf dem Handy, aber keine normalen Shells, keine Gruppen, keinen Status und keine Hinweise von THub.
- Ein VPN oder ein Programm für Fernwartung will oder darf ich nicht auf jedem Rechner installieren.

## Lösung

THub auf einem Rechner zeigt und steuert die Tabs von THub auf einem anderen. Ausgeführt wird alles auf dem anderen Rechner. Ausser THub muss nirgends etwas installiert werden.

- **Verbindung:** Beide THub verbinden sich nach aussen mit einem kleinen Vermittler in meinem eigenen kostenlosen Cloudflare-Konto. THub richtet ihn selbst ein. Er reicht nur verschlüsselte Pakete weiter.
- **Koppeln:** Einmal pro Paar koppele ich die Rechner mit einem kurzen Code und einer Prüfzahl, die beide zeigen. Gesteuert werden kann nur ein Rechner, auf dem ich die Freigabe eingeschaltet habe.
- **Umschalten:** Ganz links in der Titelleiste wähle ich, welchen Rechner das Fenster zeigt. Vom anderen Rechner kommen nur die Tabs; Aufgaben und Einstellungen bleiben immer die des Rechners, an dem ich sitze.
- **Steuern:** Mit dem Umschalten übernehme ich die Steuerung. Die andere Seite zeigt live mit und kann die Steuerung mit einem Klick zurückholen.
- **Hinweise:** THub zeigt die Hinweise aller gekoppelten Rechner, auch wenn ich gerade einen anderen anschaue.
- **Wachhalten:** Die Freigabe hält den Rechner wach, und vom steuernden Rechner aus kann ich das beenden, damit er einschläft.

## Begriffe

| Begriff | Bedeutung |
|---|---|
| **Vermittler** | Das kleine Programm bei Cloudflare, über das sich die Rechner finden. Es leitet verschlüsselte Pakete weiter. |
| **Freigabe** | Einstellung eines Rechners: Gekoppelte Rechner dürfen ihn steuern. Anfangs aus. |
| **Kopplung** | Zwei Rechner kennen ihre Schlüssel, und der eine darf den anderen steuern. Sie gilt für eine Richtung. |
| **Gastgeber** | Die Seite, auf der die Shells laufen. |
| **Gast** | Die Seite, die die Tabs des Gastgebers anzeigt. |
| **Steuerung** | Das Recht, Tabs zu bedienen und die Grösse der Terminals zu bestimmen. Es liegt immer bei genau einer Seite: beim Gastgeber selbst oder bei einem Gast. |
| **Zuschauen** | Anzeigen ohne Steuerung: nur scrollen, kopieren und die Steuerung übernehmen. |
| **Eigener Rechner** | Der Rechner, an dem ich sitze. „Entfernter Rechner“ ist jeder andere. |
| **Spiegel** | Ein Terminal ohne Anzeige im Hauptprozess des Gastgebers. Es kennt Bildschirm, Modi und Verlauf eines Tabs. |
| **Bild** | Der vollständige Stand eines Terminals zu einem Zeitpunkt, aus dem Spiegel. |

Beispiele in dieser Spezifikation nennen den Gastgeber „Zuhause“ und den Gast „Notebook“. Jede THub kann beides sein, auch gleichzeitig.

## User Stories

### Vermittler einrichten

1. Als Nutzer möchte ich, dass sich ohne eingerichtete Fernsteuerung nichts an THub ändert, damit sie niemandem im Weg ist, der sie nicht braucht.
2. Als Nutzer möchte ich in den Einstellungen einen Bereich „Fernsteuerung“ finden, der mit dem Einrichten beginnt, solange es keinen Vermittler gibt.
3. Als Nutzer möchte ich mit „Vermittler einrichten“ bei Cloudflare ein bereits ausgefülltes Formular für den Zugangsschlüssel öffnen, damit ich keine Berechtigungen zusammensuchen muss.
4. Als Nutzer möchte ich den Schlüssel in THub einfügen und danach nichts weiter tun, damit ich weder eine Konsole noch ein Werkzeug von Cloudflare brauche.
5. Als Nutzer möchte ich während des Einrichtens sehen, welcher Schritt gerade läuft, damit ich nicht glaube, THub hänge.
6. Als Nutzer möchte ich bei einem Fehler lesen, woran es liegt (Schlüssel ungültig, Berechtigung fehlt, kein Netz), und es erneut versuchen können.
7. Als Nutzer möchte ich bei mehreren Cloudflare-Konten wählen, in welches der Vermittler kommt.
8. Als Nutzer möchte ich danach die Adresse des Vermittlers sehen und kopieren können, weil ich sie auf dem zweiten Rechner brauche.
9. Als Nutzer möchte ich, dass THub den Cloudflare-Schlüssel nicht speichert, damit auf dem Rechner nichts liegt, womit jemand an mein Cloudflare-Konto kommt.
10. Als Nutzer möchte ich einen Hinweis, wenn eine neue THub einen neueren Vermittler braucht, und ihn über denselben Weg aktualisieren, ohne neu koppeln zu müssen.
11. Als Nutzer möchte ich, dass niemand ausser meinen Rechnern meinen Vermittler benutzen kann, auch wenn er die Adresse kennt.

### Koppeln

12. Als Nutzer möchte ich am Rechner, der gesteuert werden soll, „Rechner koppeln“ wählen und einen kurzen Code sehen, der zehn Minuten gilt.
13. Als Nutzer möchte ich auf dem anderen Rechner nur die Adresse des Vermittlers und diesen Code eingeben, ohne dort etwas bei Cloudflare zu tun.
14. Als Nutzer möchte ich auf beiden Rechnern dieselbe sechsstellige Prüfzahl sehen, am zu steuernden Rechner „Erlauben“ und am anderen „Zahl stimmt überein“ klicken, damit niemand dazwischen sitzen kann, auch nicht gegenüber dem Rechner, der steuern will.
15. Als Nutzer möchte ich „Ablehnen“ klicken können, wenn die Zahlen nicht übereinstimmen, und dass danach nichts gekoppelt ist.
16. Als Nutzer möchte ich, dass ein Code nur einmal gilt und nach mehreren falschen Versuchen verfällt.
17. Als Nutzer möchte ich mehrere Rechner koppeln können, etwa Zuhause, Büro und Notebook.
18. Als Nutzer möchte ich, dass eine Kopplung einen Neustart und ein Update von THub übersteht.
19. Als Nutzer möchte ich, dass eine Kopplung nur die Richtung erlaubt, die ich bestätigt habe, damit mein Notebook nicht von selbst auch steuerbar wird.
20. Als Nutzer möchte ich beim Verbinden keine weitere Abfrage, weil meine Windows-Anmeldung als Schutz reicht.
21. Als Nutzer möchte ich eine Kopplung auf jeder der beiden Seiten entfernen können und dass eine bestehende Verbindung damit sofort endet.

### Freigabe

22. Als Nutzer möchte ich, dass die Freigabe auf jedem Rechner zuerst ausgeschaltet ist, damit nichts steuerbar ist, ohne dass ich es dort bewusst einschalte.
23. Als Nutzer möchte ich beim Einschalten lesen, dass gekoppelte Rechner damit vollen Zugriff auf diesen Rechner haben und dass ich das bei einem Firmengerät mit der IT klären soll.
24. Als Nutzer möchte ich dort auch darauf hingewiesen werden, dass THub nach einem Neustart erst wieder nach der Anmeldung läuft, und „Mit Windows starten“ gleich einschalten können.
25. Als Nutzer möchte ich in der Titelleiste ein Symbol sehen, solange die Freigabe an ist, hervorgehoben, wenn ein Rechner verbunden ist.
26. Als Nutzer möchte ich über dieses Symbol die verbundenen Rechner sehen und die Freigabe ausschalten können.
27. Als Nutzer möchte ich in den Einstellungen zu jedem gekoppelten Rechner sehen, wann er zuletzt verbunden war.
28. Als Nutzer möchte ich, dass das Ausschalten der Freigabe alle Gäste sofort trennt und die Steuerung an diesen Rechner zurückgibt.
29. Als Nutzer möchte ich weder ein Protokoll noch Windows-Benachrichtigungen zu Verbindungen.

### Umschalten

30. Als Nutzer möchte ich ganz links in der Titelleiste einen Umschalter mit dem Namen des angezeigten Rechners, sobald ich mindestens einen Rechner steuern kann.
31. Als Nutzer möchte ich im Menü des Umschalters alle Rechner mit ihrem Zustand sehen: erreichbar, nicht erreichbar, nicht freigegeben, Update nötig.
32. Als Nutzer möchte ich dort auch sehen, wie viele Sessions eines Rechners fertig sind oder auf mich warten, ohne umzuschalten.
33. Als Nutzer möchte ich, dass die Titelleiste bei einem entfernten Rechner eine eigene Farbe hat, damit ich jederzeit weiss, wo ein Befehl landet.
34. Als Nutzer möchte ich mit `Ctrl+Shift+R` umschalten: bei einem gekoppelten Rechner direkt hin und her, bei mehreren über das Menü.
35. Als Nutzer möchte ich auch über die Befehlspalette zu einem bestimmten Rechner wechseln.
36. Als Nutzer möchte ich, dass THub immer mit dem eigenen Rechner startet, damit das Aufklappen des Notebooks niemandem die Steuerung wegnimmt.
37. Als Nutzer möchte ich, dass jeder Rechner seinen Windows-Namen mitbringt und ich ihn auf dem Rechner selbst ändern kann, etwa in „Zuhause“.
38. Als Nutzer möchte ich, dass meine eigenen Tabs weiterlaufen und unverändert sind, wenn ich zurückschalte.

### Was vom entfernten Rechner kommt

39. Als Nutzer möchte ich alle Tabs und Gruppen des entfernten Rechners sehen, Shells ebenso wie Claude, mit Name, Symbol und Status.
40. Als Nutzer möchte ich den Verbrauchsbalken eines entfernten Claude-Tabs mit dessen Modell, Limits und Konto sehen.
41. Als Nutzer möchte ich das Konto eines entfernten Claude-Tabs wechseln können, aber dessen Konten nicht verwalten.
42. Als Nutzer möchte ich die Aufgaben, Erinnerungen und Einstellungen des entfernten Rechners nicht sehen, auch nicht seinen Aufgaben-Tab.
43. Als Nutzer möchte ich, dass Aufgaben-Knopf, Wachhalten und Zahnrad rechts in der Titelleiste immer zu meinem eigenen Rechner gehören.
44. Als Nutzer möchte ich mit dem Aufgaben-Knopf auf meinen eigenen Rechner zurückschalten und dort meinen Aufgaben-Tab öffnen.
45. Als Nutzer möchte ich, dass Design, Schriftgrösse und Tastenkürzel die meines eigenen Rechners sind.
46. Als Nutzer möchte ich, dass eine Aufgabe, die Claude auf dem entfernten Rechner erfasst, dort gespeichert wird und die Kurzmeldung bei mir diesen Rechner nennt.

### Steuern

47. Als Nutzer möchte ich mit dem Umschalten sofort die Steuerung übernehmen, damit ich direkt weiterarbeiten kann.
48. Als Nutzer möchte ich die Steuerung behalten, wenn ich kurz auf meinen eigenen Rechner zurückschalte, damit sich die Terminals nicht bei jedem Wechsel neu aufbauen.
49. Als Nutzer möchte ich, dass sich die Terminals nach meinem Fenster richten, solange ich steuere, damit nichts abgeschnitten ist.
50. Als Nutzer möchte ich beim Anzeigen eines Tabs den aktuellen Bildschirm und die letzten 1000 Zeilen sehen, auch bei Claude im Vollbild.
51. Als Nutzer möchte ich tippen, Claudes Fragen beantworten, abbrechen und die Maus in Programmen benutzen wie an einem lokalen Tab.
52. Als Nutzer möchte ich Tabs öffnen, schliessen, umbenennen, duplizieren, verschieben und gruppieren und zuletzt geschlossene wieder öffnen.
53. Als Nutzer möchte ich beim Schliessen dieselbe Rückfrage wie sonst, wenn in einem entfernten Tab noch etwas läuft.
54. Als Nutzer möchte ich, dass ein pausierter Claude-Tab seine Session fortsetzt, sobald ich ihn aus der Ferne anzeige.
55. Als Nutzer möchte ich für einen neuen Tab aus den zuletzt benutzten Ordnern des entfernten Rechners wählen oder einen Pfad eingeben, mit Vorschlägen für vorhandene Unterordner.
56. Als Nutzer möchte ich beim entfernten Rechner keinen Eintrag „Ordner im Explorer öffnen“, weil sich das Fenster dort öffnen würde; „Pfad kopieren“ bleibt.
57. Als Nutzer möchte ich Links im Browser meines eigenen Rechners öffnen.
58. Als Nutzer möchte ich bei einem Link auf `localhost` lesen, dass die Seite auf dem entfernten Rechner läuft und hier nicht erreichbar ist, statt eine leere Seite zu bekommen.

### Zuschauen und übernehmen

59. Als Nutzer möchte ich am gesteuerten Rechner live sehen, was passiert, mit einem Balken „Wird von Notebook gesteuert“ und dem Knopf „Steuerung zurückholen“.
60. Als Nutzer möchte ich, dass beide Seiten denselben Tab zeigen.
61. Als Nutzer möchte ich beim Zuschauen scrollen und Text kopieren können, aber nichts verändern.
62. Als Nutzer möchte ich nach dem Zurückholen auf dem Notebook lesen, dass jetzt „Zuhause“ steuert, und dort die Steuerung wieder übernehmen können.
63. Als Nutzer möchte ich, dass ein dritter Rechner, der umschaltet, die Steuerung übernimmt und die anderen zuschauen.
64. Als Nutzer möchte ich am gesteuerten Rechner meine Aufgaben und Einstellungen weiter bedienen können, ohne die Steuerung zurückzuholen.
65. Als Nutzer möchte ich, dass die Fernsteuerung bei gesperrtem Windows und minimiertem Fenster gleich gut funktioniert.

### Zwischenablage

66. Als Nutzer möchte ich Text von meinem Rechner in jedes Programm des entfernten Rechners einfügen, auch mehrzeiligen in PowerShell, ohne dass Zeilen einzeln ausgeführt werden.
67. Als Nutzer möchte ich Text, den ein Programm auf dem entfernten Rechner kopiert (etwa Claude mit `/copy`), in meiner eigenen Zwischenablage haben.
68. Als Nutzer möchte ich, dass die Zwischenablage nur beim Steuern und nur mit dem entfernten Rechner im Vordergrund geteilt wird.
69. Als Nutzer möchte ich, dass Passwörter aus einem Passwortmanager nicht übertragen werden.

### Verbindung

70. Als Nutzer möchte ich, dass sich THub nach dem Start von selbst mit meinen Rechnern verbindet.
71. Als Nutzer möchte ich bei einem Abbruch das letzte Bild blass weiter sehen, mit „Verbindung unterbrochen, wird neu aufgebaut“.
72. Als Nutzer möchte ich, dass Eingaben während eines Abbruchs verworfen und nicht später nachgeschickt werden.
73. Als Nutzer möchte ich, dass sich THub von selbst wieder verbindet, auch nach dem Aufklappen des Notebooks, und dann den aktuellen Stand zeigt.
74. Als Nutzer möchte ich, dass auf dem entfernten Rechner bei einem Abbruch alles weiterläuft.
75. Als Nutzer möchte ich mich auch mit verschiedenen THub-Versionen verbinden können, solange sie verträglich sind, und sonst lesen, welcher Rechner ein Update braucht.
76. Als Nutzer möchte ich lesen, dass das Tageslimit bei Cloudflare erreicht ist und ab wann es weitergeht.
77. Als Nutzer möchte ich, dass die Verbindung aus einem Firmennetz mit Proxy funktioniert, soweit dort Webseiten erreichbar sind.

### Hinweise

78. Als Nutzer möchte ich die Hinweise aller verbundenen Rechner sehen, bei einem entfernten mit dessen Namen, auch wenn ich ihn gerade nicht anzeige.
79. Als Nutzer möchte ich mit einem Klick auf einen solchen Hinweis zum Rechner und zum Tab wechseln.
80. Als Nutzer möchte ich, dass ein Hinweis auf beiden Seiten verschwindet, sobald ich ihn auf einer erledigt habe.
81. Als Nutzer möchte ich, dass ein Tab nur dann als angeschaut gilt, wenn er beim steuernden Rechner im Vordergrund ist.
82. Als Nutzer möchte ich auf jedem Rechner selbst entscheiden, ob dort Hinweise erscheinen.

### Wachhalten und Schliessen

83. Als Nutzer möchte ich, dass ein freigegebener Rechner automatisch wach bleibt, ein Notebook nur am Netzteil, damit ich ihn erreiche.
84. Als Nutzer möchte ich dieses automatische Wachhalten in den Einstellungen abschalten können.
85. Als Nutzer möchte ich im Menü des Umschalters das Wachhalten eines entfernten Rechners beenden und wieder einschalten können, damit er einschläft, wenn ich ihn nicht mehr brauche.
86. Als Nutzer möchte ich dabei lesen, dass ich ihn von unterwegs nicht mehr wecken kann.
87. Als Nutzer möchte ich, dass das nur bis zum nächsten Aufwachen gilt oder bis dort jemand die Steuerung zurückholt, damit er beim nächsten Mal wieder erreichbar ist.
88. Als Nutzer möchte ich eine kurze Rückfrage, wenn ich THub auf einem freigegebenen Rechner schliesse, damit ich ihn nicht aus Gewohnheit unerreichbar mache.

### Daten

89. Als Nutzer möchte ich, dass die Schlüssel der Fernsteuerung verschlüsselt gespeichert sind und nur mit meiner Windows-Anmeldung lesbar.
90. Als Nutzer möchte ich, dass „alle Daten löschen“ beim Deinstallieren auch sie entfernt.
91. Als Nutzer möchte ich, dass die Entwicklungs-THub ihre eigenen Kopplungen hat und die installierte nie berührt.

## Implementierungsentscheidungen

### Überblick

```mermaid
flowchart LR
  subgraph N[Notebook, Gast]
    UI1[Oberfläche] <--> G[Gast-Seite]
  end
  subgraph Z[Zuhause, Gastgeber]
    W[Workspace-Kern] <--> H[Gastgeber-Seite]
    W <--> UI2[Oberfläche]
    W --> SP[Spiegel]
    SP --> H
  end
  G <-- Ende zu Ende verschlüsselt --> V((Vermittler))
  V <--> H
```

- **Grundidee:** Oberfläche und Workspace-Kern sprechen schon heute nur über Schnappschuss, Ereignisse und Befehle. Der Gast bekommt genau diese Schnittstelle über das Netz, eingeschränkt auf das Erlaubte. Die Shells bleiben beim Gastgeber, und der Kern bleibt die einzige Stelle mit Tab-Logik.
- **Module:**
  - **Vermittler** (neu, läuft bei Cloudflare): Anmeldung, Räume zum Koppeln, Weiterleiten, Anwesenheit. Die Regeln sind ein reines Modul, das Programm für Cloudflare ist eine dünne Hülle darum.
  - **Verschlüsselung und Koppeln** (neu, rein): Schlüssel, Prüfzahl, Sitzung.
  - **Fernsteuerung** (neu, ohne Electron): die Verbindung zum Vermittler, die Liste der Rechner, die Gastgeber-Seite und die Gast-Seite.
  - **Spiegel** (neu, ohne Electron): ein Terminal ohne Anzeige pro Tab.
  - **Workspace-Kern** (erweitert): mehrere Ansichten mit einer Steuerung, Wachhalten aus mehreren Gründen, Hinweise für mehrere Seiten.
  - **Oberfläche** (erweitert): Umschalter, Rechner als Quelle aller Tab-Ansichten, Zuschauen, Bereich „Fernsteuerung“.
- **Neue Ports:**
  - **Vermittler-Verbindung:** eine WebSocket-Verbindung öffnen, senden, empfangen, schliessen, dazu der Rückstau beim Senden.
  - **Cloudflare:** die Aufrufe zum Einrichten.
  - **Geheimnisse:** Text mit der Windows-Anmeldung verschlüsseln und lesen (`safeStorage` von Electron).
  - **Fernsteuerungs-Speicher:** laden und speichern wie der Aufgaben-Speicher.
  - **Energie:** Netzteil oder Akku, Einschlafen und Aufwachen, Eingaben am Rechner nach dem Aufwachen.
  - **Zwischenablage:** Text lesen und schreiben, Änderungen melden.
- **Nicht die lokale Schnittstelle:** Sie bleibt nur auf `127.0.0.1`. Ihr Token kennt jeder Prozess in einem Tab, es taugt also nicht als Zugang von aussen. Die Fernsteuerung öffnet auf keinem Rechner einen Port nach aussen; beide Seiten bauen nur ausgehende Verbindungen auf.

### Vermittler

- **Aufbau:** ein Cloudflare Worker mit einem Durable Object (mit SQLite-Speicher, weil das Gratis-Angebot nur diese Art erlaubt) und der WebSocket-API mit „Hibernation“. Ruhende Verbindungen bleiben damit offen und kosten keine Laufzeit.
- **Eine Verbindung pro Rechner:** Jede THub hält genau eine WebSocket-Verbindung, auch wenn sie mehrere Rechner kennt. Jedes Paket nennt den Empfänger; der Vermittler setzt den Absender ein und leitet weiter. Den Inhalt kann er nicht lesen.
- **Zugang:** Beim Einrichten erzeugt THub einen zufälligen Zugangsschlüssel (256 Bit) und hinterlegt ihn als Geheimnis im Worker. Jede Verbindung schickt ihn in einer Kopfzeile, nie in der Adresse. Ohne ihn lehnt der Worker ab, bevor das Durable Object beteiligt ist. Einzige Ausnahme ist das Beitreten zu einem Raum beim Koppeln, über einen eigenen Pfad: Eine solche Verbindung erreicht nur den offenen Raum, mit Nachrichten bis 4 KB, und endet mit ihm.
- **Kennung beweisen:** Jeder Rechner hat neben dem Schlüssel für die Sitzungen ein Schlüsselpaar zum Unterschreiben (Ed25519); seine Kennung ist dessen Hash. Beim Verbinden unterschreibt er Adresse (Host samt Port und Pfad, ohne Schema, weil der Worker `https` sieht, wo THub `wss` öffnet), Kennung und Zeit, und der Worker prüft das (höchstens fünf Minuten alt). Geht die Uhr eines Rechners falsch, nennt der Vermittler seine Zeit; THub rechnet die Abweichung ein und unterschreibt neu. So kann auch ein früher gekoppelter Rechner, der den Zugangsschlüssel noch kennt, keinen anderen verdrängen oder in dessen Namen senden.
- **Anwesenheit:** Der Vermittler meldet jedem Rechner, wenn ein anderer mit ihm verbunden oder getrennt ist, nur mit dessen Kennung. Getrennt ist eine Verbindung auch, wenn sie mit einem Fehler endet (`webSocketError`); ein hart beendeter Rechner endet so.
- **Kein Speicher im Weg:** Beim Weiterleiten und bei Meldungen zur Anwesenheit schreibt das Durable Object nichts in seinen Speicher, auch keine Zähler. Jeder Schreibvorgang hielte das Paket bis zur Bestätigung auf und verdoppelte die Zeit durch den Vermittler. Angaben zu einer Verbindung stehen nur an ihr selbst.
- **Nichts gespeichert:** Der Vermittler hält keine Pakete vor. Ist der Empfänger nicht verbunden, verwirft er das Paket und sagt es dem Absender. Eine Zusicherung ist das nicht; ob etwas ankam, klären die Rechner selbst (siehe „Verbindung“ → „Quittungen“).
- **Lebenszeichen:** alle 60 Sekunden genau ein fester Text, nie Teil eines Pakets, den Cloudflare beantwortet, ohne das Durable Object zu wecken; jeder andere Text weckte es. Bleiben zwei Antworten aus, gilt die eigene Verbindung als unterbrochen.
- **Verschwundene Rechner:** Schläft ein Rechner ein oder fällt sein Netz aus, schliesst sich seine Verbindung nicht von selbst. Der Vermittler wertet deshalb aus, wann Cloudflare ihm zuletzt ein Lebenszeichen beantwortet hat, anfangs ab dem Verbinden: beim Weiterleiten und alle zwei Minuten über einen Alarm, solange mindestens zwei Rechner verbunden sind. Nach 150 Sekunden ohne Lebenszeichen trennt er ihn und meldet ihn als getrennt. Weil eine verstummte Verbindung bis zum Abbruch von TCP bei ihm bleibt, vermerkt er das an ihr und übergeht sie danach überall. Vor dem Einschlafen trennt sich THub selbst.
- **Antworten des Workers** sind JSON mit einer eigenen Kennzeichnung, auch bei eigenen Fehlern; was keine trägt (etwa eine Ablehnung durch einen Proxy), gilt als Fehler bzw. Proxy. `permessage-deflate` handelt er nicht aus; die Pakete sind ohnehin verschlüsselt.
- **Version:** Der Vermittler nennt beim Verbinden seine Version. Braucht THub eine neuere, steht das im Bereich „Fernsteuerung“ mit „Vermittler aktualisieren“.
- **Verworfen:**
  - ein VPN wie Tailscale (zusätzliche Software);
  - ein offener Port im Router (Rechner für das ganze Internet sichtbar, geht nicht bei jedem Anbieter);
  - Dev Tunnels von Microsoft (fremder Dienst, rund 5 GB pro Monat);
  - eine direkte Verbindung mit WebRTC (klappt nicht in jedem Netz, der Vermittler bliebe trotzdem nötig). Sie kommt nur in Frage, wenn Tempo oder Limit nicht reichen.

### Einrichten bei Cloudflare

1. „Vermittler einrichten“ öffnet im Browser das Formular für einen Zugangsschlüssel, über die Vorlagen-Adresse von Cloudflare mit Name „THub“ und den Berechtigungen `workers_scripts` (bearbeiten) und `account_settings` (lesen) vorausgefüllt.
2. Der Nutzer fügt den Schlüssel in THub ein. THub prüft ihn und liest die erreichbaren Cloudflare-Konten; bei mehreren wählt der Nutzer.
3. THub liest die `workers.dev`-Adresse des Kontos. Fehlt sie, legt THub eine an, und der Nutzer bestätigt den vorgeschlagenen Namen.
4. THub lädt den Worker hoch, samt Bindung an das Durable Object, dessen Migration und dem Zugangsschlüssel, und schaltet ihn auf `workers.dev` frei. Er heisst `thub-` und sechs zufällige Zeichen: Der Name des Kontos steht in öffentlichen Verzeichnissen von Zertifikaten, und wer die Adresse kennt, könnte das Tageslimit mit abgelehnten Anfragen aufbrauchen.
5. THub wartet, bis der Vermittler antwortet. Direkt nach dem ersten Hochladen kann Cloudflare rund eine Minute lang Fehler liefern; THub versucht es bis zu zwei Minuten. *Seit dem Probelauf (Ticket 72): ohne Cloudflare-Schlüssel, erst über DNS über HTTPS, bis zu 45 Minuten, und über einen Neustart hinweg; siehe „Probelauf mit echtem Cloudflare (Ticket 72)“ unten.*
6. THub speichert Adresse und Zugangsschlüssel des Vermittlers und verwirft den Cloudflare-Schlüssel. Er steht nie in einer Datei, einer Ausgabe oder einer Fehlermeldung. *Seit Ticket 72 verwirft THub ihn schon nach dem Freischalten.*

- **Aktualisieren** läuft gleich, mit demselben Zugangsschlüssel; alle Kopplungen bleiben gültig.
- **Schon ein Vermittler im Konto**, dessen Zugangsschlüssel dieser Rechner nicht kennt: THub überschreibt ihn nicht von selbst. Es erklärt, dass ein Ersetzen alle bisherigen Kopplungen trennt, und schlägt vor, stattdessen zu koppeln.
- **Fehler** haben einen eigenen Text je Grund: Schlüssel ungültig, Berechtigung fehlt, Cloudflare nicht erreichbar, Vermittler antwortet nicht.
- **Entfernen** lässt sich der Vermittler nur bei Cloudflare. THub bietet „Vermittler vergessen“: Adresse, Zugangsschlüssel und alle Kopplungen dieses Rechners verschwinden, nach einer Rückfrage.

### Koppeln

- **Identität:** Jede THub erzeugt beim ersten Gebrauch zwei dauerhafte Schlüsselpaare: X25519 für die Sitzungen und Ed25519 für die Anmeldung beim Vermittler. Die Kennung eines Rechners ist der Hash des zweiten. Beim Koppeln werden beide öffentlichen Schlüssel ausgetauscht.
- **Ablauf:**
  1. Am zu steuernden Rechner „Rechner koppeln“: THub öffnet beim Vermittler einen Raum für zehn Minuten und zeigt die Adresse und einen Code aus acht Zeichen (ohne verwechselbare wie `0`/`O` und `1`/`I`).
  2. Am anderen Rechner Adresse und Code eingeben. Für diesen Raum genügt der Code; den Zugangsschlüssel kennt der Rechner noch nicht.
  3. Beide tauschen ihre Schlüssel aus, jede Seite mit 32 frischen Zufallsbytes:
     - Der zu steuernde Rechner schickt zuerst nur den Hash über Raum, eigene Schlüssel und Zufall.
     - Der andere schickt seine Schlüssel und seinen Zufall.
     - Der erste deckt Schlüssel und Zufall auf, und der andere prüft den Hash; stimmt er nicht, bricht er ab.
     - Aus dem Hash über den ganzen Austausch entsteht auf beiden Seiten die sechsstellige Prüfzahl. Ohne den frischen Zufall könnte ein Vermittler, der die dauerhaften Schlüssel kennt, in Minuten passende eigene suchen.
  4. Beide Rechner bestätigen die Prüfzahl, in beliebiger Reihenfolge. Am zu steuernden Rechner steht „Notebook möchte diesen Rechner steuern“ mit der Prüfzahl, „Erlauben“ und „Ablehnen“. Der andere zeigt dieselbe Zahl mit „Zahl stimmt überein“ und „Abbrechen“. (Entschieden nach dem Review von Ticket 64: Bestätigte nur der zu steuernde Rechner, könnte ein Vermittler dem anderen einen eigenen Rechner unterschieben und sofort „Erlauben“ schicken.)
  5. Erst nach „Erlauben“ schickt der zu steuernde Rechner über den schon verschlüsselten Weg seinen Namen und den Zugangsschlüssel des Vermittlers und speichert die Kopplung. Der andere speichert erst, wenn sein Nutzer die Zahl bestätigt hat und „Erlauben“ da ist, und meldet „gespeichert“. Bricht er vorher ab oder scheitert das Speichern, nimmt der zu steuernde Rechner ihn wieder heraus; eine einseitige Kopplung bleibt nie.
- **Schutz:** Der Vermittler hat höchstens einen offenen Raum; ein neuer ersetzt den alten. Er endet auch, wenn sich der Rechner, der ihn öffnete, neu mit dem Vermittler verbindet. Wer beitritt, schickt den Hash des Codes. Ein falscher zählt gegen den offenen Raum, und nach zwanzig falschen schliesst ihn der Vermittler; bei rund einer Billion möglicher Codes ist das sicher genug. Der Code gilt einmal und für höchstens einen Teilnehmer. Gegen den Vermittler selbst schützt nicht der Code, sondern die Prüfzahl.
  - **Bekannte Grenze:** Beitreten geht ohne Zugangsschlüssel. Wer die Adresse kennt, kann deshalb mit vielen Versuchen Anfragen vom Tageslimit verbrauchen und einen offenen Raum mit zwanzig falschen Codes schliessen; dann beginnt man das Koppeln neu. Gewöhnliche Anfragen an den Pfad zum Beitreten beantwortet der Worker selbst, ohne das Durable Object; dorthin geht nur ein WebSocket-Aufbau mit gültig geformtem Hash.
- **Eine Richtung pro Kopplung:** Bestätigt wird am Rechner, der gesteuert werden soll, und nur das gilt. Für die Gegenrichtung koppelt man dort noch einmal. Die Einstellungen führen deshalb zwei Listen: „Dürfen diesen Rechner steuern“ und „Diese Rechner kann ich steuern“.
- **Entfernen:** auf jeder Seite, nach einer Rückfrage. Der Gastgeber trennt den Gast sofort und lehnt ihn danach ab. Die andere Seite zeigt den Rechner als „nicht mehr gekoppelt“, bis man ihn dort auch entfernt. Diese Meldung kann der Gast nicht prüfen; sie ist nur Anzeige und löscht nie etwas.
- **Verlorenes Gerät:** Am Gastgeber entfernen. Ist man unterwegs, löscht man den Vermittler bei Cloudflare; dann kommt niemand mehr durch. Entfernen allein entzieht dem Gerät nicht den Zugang zum Vermittler: Es kann sich dort noch anmelden, sieht die Kennungen der verbundenen Rechner und kann das Tageslimit aufbrauchen, aber nichts mehr lesen oder steuern. Ganz aussperren lässt es sich, indem man den Vermittler ersetzt und neu koppelt. Das Handbuch beschreibt das.

### Verschlüsselte Sitzung

- **Verfahren:** das Noise-Protokoll mit dem Muster KK (beide kennen den Schlüssel des anderen aus der Kopplung), mit X25519, AES-256-GCM und SHA-256. Das ist ein veröffentlichtes Verfahren mit Testvektoren und braucht nur die Bausteine aus Node; kein eigenes Verfahren und kein neues Paket. Geprüft: X25519, AES-256-GCM und HKDF gibt es in Electron 45; ChaCha20-Poly1305 dort nicht.
- **Eigenschaften:** gegenseitige Anmeldung, neue Schlüssel pro Verbindung, zählende Nonces gegen Wiederholen und Vertauschen.
- **Sitzungskennung:** Jede Sitzung hat eine zufällige Kennung und eine Richtung (wer Gast ist). Beides steht aussen am Paket und geht in die Schlüssel ein. Pakete einer unbekannten oder alten Sitzung übergeht THub; nur ein nicht prüfbares Paket der eigenen Sitzung beendet sie. Die erste Nachricht lässt sich wiederholen; der Gastgeber zählt einen Gast deshalb erst nach dessen zweiter gültiger Nachricht als verbunden und ersetzt erst dann eine bestehende Sitzung.
- **Grosse Inhalte:** Noise erlaubt höchstens 65'535 Bytes pro Nachricht. Ein Paket enthält deshalb beliebig viele davon hintereinander, zusammen höchstens 4 MiB; mehrere Nachrichten in einem Paket zählen bei Cloudflare als eine.
- **Berechtigung:** Der Gastgeber nimmt eine Sitzung nur an, wenn die Freigabe an ist und der Schlüssel in „Dürfen diesen Rechner steuern“ steht.
- **Verträglichkeit:** Der erste Austausch nennt die Protokollversion mit der ältesten noch verstandenen, die THub-Version und die Fähigkeiten. Überschneiden sich die Protokollversionen nicht, endet die Sitzung mit „Auf Zuhause läuft THub 0.10.0, dieser Rechner braucht ein Update“ oder umgekehrt. Unbekannte Nachrichten und Felder übergeht THub; eine Funktion ohne passende Fähigkeit der anderen Seite ist ausgeblendet. Die erste Fassung nennt noch keine Fähigkeiten; alles in dieser Spezifikation gehört zur Protokollversion 1.

### Verbindung

- **Über Chromium:** Die Verbindung läuft über `WebSocket` aus dem Modul `net` von Electron, also über den Netzwerk-Teil von Chromium. Damit gelten der Proxy und die Zertifikate von Windows, auch in Firmennetzen, die verschlüsselte Verbindungen prüfen. Node hat ein eigenes `WebSocket`, das beides nicht berücksichtigt. Aus demselben Grund laufen die Aufrufe beim Einrichten und die Frage nach dem Grund über `fetch` derselben Session wie die Verbindung; `net.fetch` liefe an einem Proxy der Session vorbei. Beides geht erst nach `app.whenReady()`.
- **Grund einer Ablehnung:** `WebSocket` nennt bei einem gescheiterten Aufbau nur einen Text von Chromium im Grund des `close` (Status oder Kennung wie `net::ERR_CONNECTION_REFUSED`), nie die Antwort selbst. THub liest daraus nur über Muster, ob überhaupt eine Antwort kam, und fragt dann einmal mit `fetch` denselben Vermittler: Zugang abgelehnt, Uhr, Tageslimit, Fehler. Fehler des Durable Object übersetzt der Worker in eine eigene Antwort. Proxy-Fehler sind ein eigener Grund; ein Proxy mit Anmeldung über Basic geht nicht.
- **Zeitgrenzen:** 20 Sekunden für den Aufbau (Chromium gibt sonst erst nach 240 Sekunden auf) und eine eigene für die Frage nach dem Grund. Auf das Ereignis `close` wartet THub nie; es kann gegen eine stumme Gegenseite eine Minute und länger dauern. Eine aufgegebene Verbindung gilt sofort als beendet, ihre späteren Ereignisse übergeht THub.
- **Wann:** THub verbindet sich nach dem Start, sobald ein Vermittler eingerichtet ist und die Freigabe an ist oder eine der beiden Listen nicht leer ist. So kann ein Rechner auch „nicht freigegeben“ antworten und meldet es den anwesenden Gästen, sobald die Freigabe wieder an ist. Ohne Freigabe und Kopplung bleibt THub getrennt, und der Bereich „Fernsteuerung“ zeigt „bereit, noch kein Rechner gekoppelt“. Zu jedem anwesenden steuerbaren Rechner baut es eine Sitzung auf.
- **Neu verbinden:** nach 1 Sekunde, danach mit wachsendem Abstand bis 30 Sekunden, nach dem Aufwachen und bei wiederkehrendem Netz sofort. Ob es ein Netz gibt, fragt THub nur während eines Unterbruchs ab, alle 5 Sekunden.
- **Quittungen:** Der Gastgeber bestätigt jede Eingabe und jede Bildanforderung zusammen mit der nächsten Ausgabe, ohne Ausgabe gesammelt nach höchstens 1 Sekunde; Mausbewegungen ohne gedrückte Taste brauchen keine. Ist etwas unbestätigt und kommt 5 Sekunden lang gar kein gültiges Paket, gilt die Sitzung als unterbrochen, und der Gast baut eine neue auf. Eine langsame, aber lebende Verbindung bleibt so bestehen.
- **Alte Eingaben:** Jedes Paket des Gasts nennt die Zeit, zu der es wirklich gesendet wurde, seit Beginn der Sitzung. War eine Eingabe mehr als 5 Sekunden länger unterwegs als das schnellste Paket der letzten zehn Minuten, beendet der Gastgeber die Sitzung, und alles Weitere daraus verfällt ohne Bestätigung. Einzelne zu alte Tasten zu überspringen wäre gefährlich: Aus `echo del x` könnte `del x` werden. Der Vergleich nur mit den letzten zehn Minuten verträgt Uhren, die über Tage auseinanderlaufen.
- **Grosse Einfügungen** gehen in Paketen zu höchstens 64 KB. Der Gastgeber gibt eine Einfügung erst weiter, wenn sie vollständig da ist.
- **Im Hintergrund** überträgt eine Sitzung nur Zustand und Hinweise. Terminal-Ausgabe bekommt ein Gast nur für den Tab, den er gerade sichtbar zeigt; bei minimiertem Fenster keine.

### Was der Gast bekommt und darf

Die Gastgeber-Seite filtert, nicht die Oberfläche des Gasts. Erlaubt ist nur, was aufgezählt ist.

- **Zustand:**
  - Tabs und Gruppen ohne den Aufgaben-Tab, aktiver Tab, wer steuert; seit Ticket 75 mit Projekt und Farbe jedes Tabs, die der Gastgeber bestimmt;
  - Shells und Standard-Shell;
  - Verbrauch, Namen und Anmeldestand der Konten für den Verbrauchsbalken;
  - Hinweise zu Tabs;
  - ob und warum der Rechner wach gehalten wird.
- **Nie:** Aufgaben, Listen, Erinnerungen, Einstellungen, Regeln der Konten, gespeicherte Verläufe, Token der lokalen Schnittstelle, Schlüssel.
- **Befehle mit Steuerung:**
  - alles zu Tabs und Gruppen, dazu Rückfrage und Wiederöffnen;
  - Eingabe, Grösse und Neustart einer Shell;
  - Konto eines Tabs wechseln;
  - Farbe des Projekts eines Tabs wählen oder auf „Automatisch“ setzen (Ticket 75, eine Nummer der Palette oder `null`).
- **Befehle ohne Steuerung:** Steuerung übernehmen, Bild anfordern, Hinweis wegklicken oder anhalten, Wachhalten aussetzen und fortsetzen, zuletzt benutzte Ordner und geschlossene Tabs abfragen.
- **Ordner vorschlagen:** Zu einem angefangenen Pfad liefert der Gastgeber höchstens 50 passende Unterordner, nur Namen.
- **Aufgabe erfasst:** Der Gast, der steuert, bekommt zur Kurzmeldung nur den Titel. Sie heisst dort „Aufgabe erfasst auf Zuhause“ und hat keinen Klick und keine Knöpfe.
- **Werte prüfen:** Der Gastgeber prüft jeden Befehl wie Daten von aussen. Unbrauchbares übergeht er. Geprüft wird auch das Ziel: Ein Befehl zu einem Tab oder Hinweis, den der Gast nicht bekommt, hat keine Wirkung, auch wenn er die Kennung errät.

### Steuerung im Workspace-Kern

- **Zustand:** Der Kern führt, wer steuert: der eigene Rechner oder ein Gast. Er steht nur im Arbeitsspeicher; nach einem Neustart steuert der eigene Rechner.
- **Wechsel:**
  - Ein Gast übernimmt, wenn er auf den Rechner umschaltet oder „Steuerung übernehmen“ klickt.
  - Der eigene Rechner übernimmt mit „Steuerung zurückholen“.
  - Die Steuerung bleibt sonst, wo sie ist, auch wenn der Gast zurückschaltet oder die Verbindung abbricht.
  - Freigabe aus oder Kopplung entfernt: zurück zum eigenen Rechner.
- **Wirkung:** Befehle zu Tabs zählen nur von der steuernden Seite. Andere übergeht der Kern. Das Ereignis zum Wechsel geht an alle Seiten. Den Verlauf zum Sichern liefert immer der eigene Rechner, auch wenn ein Gast steuert, und nie ein Gast: mit Spiegel der Spiegel, sonst die Oberfläche.
- **Bereit und Grösse je Seite:** „Ansicht bereit“ und Grösse merkt sich der Kern für jede Seite, auch für die zuschauende; wirksam ist die Angabe der steuernden. Beim Wechsel der Steuerung gilt sofort die gemerkte der neuen. Ausgabe, für die am eigenen Rechner noch keine Ansicht da ist, hält der Kern zurück, bis sie bereit ist.
- **Grösse:** Es gilt die Grösse der steuernden Seite. Ein Gast bestimmt die Grösse eines Tabs, wenn er ihn anzeigt; Tabs, die er nie anzeigt, behalten ihre. Holt der eigene Rechner die Steuerung zurück, bekommt jeder abweichende Tab wieder dessen Grösse. Jede Seite ausser dem selbst steuernden eigenen Rechner ändert ihre Ansicht erst mit dem nummerierten Ereignis des Kerns, auch der steuernde Gast; er schickt vorher nur die gewünschte Grösse. Sonst landete Ausgabe für die alte Grösse in einer neuen Ansicht. Gemeldet wird immer die Grösse, die in die eigene Fläche passt, auch beim Zuschauen, nie die der gerade angezeigten Ansicht; nur so stellt das Zurückholen die richtige wieder her.
- **Start einer Shell:** Wie heute erst nach „Ansicht bereit“, jetzt von der steuernden Seite. Ein Tab, den ein Gast kurz vor einem Abbruch öffnet, startet nach dem Verbinden oder wenn der eigene Rechner übernimmt.
- **Aktiver Tab:** Er gilt für alle Seiten gemeinsam und ist nie der Aufgaben-Tab. Übernimmt ein Gast und ist der gemeinsame Tab pausiert, setzt er fort.
- **Ausnahme Aufgaben-Tab:** Er gehört immer dem eigenen Rechner, samt seinem Claude-Fenster. Steuerung, gemeinsame Grösse und gemeinsamer aktiver Tab betreffen ihn nicht. Ob der eigene Rechner ihn gerade zeigt, führt der Kern getrennt; solange er das tut, zeigt er den gemeinsamen Tab nicht, und der gilt dort auch nicht als angeschaut. Öffnet man ihn am gesteuerten Rechner, bleibt der gemeinsame aktive Tab im Hintergrund derselbe, und der Gast merkt nichts davon. Ein Klick auf einen anderen Tab verlässt ihn und zeigt wieder den gemeinsamen, ohne die Steuerung zu ändern. Ob er als angeschaut gilt, richtet sich nach dem eigenen Fenster.
- **Positionen eines Gasts** zählen in seiner Leiste ohne Aufgaben-Tab: verschieben, nächster und vorheriger Tab, Tab an einer Stelle. „Andere Tabs schliessen“ eines Gasts lässt den Aufgaben-Tab offen, und nach dem Schliessen des aktiven Tabs wird nie er der gemeinsame aktive.
- **Wirkung am zuschauenden eigenen Rechner:** Ein Klick auf einen eigenen Hinweis zu einem Tab (nicht zum Aufgaben-Tab) und „Anmelden“ bei einem Claude-Konto (öffnet einen Tab) holen die Steuerung zurück. Beides sind ausdrückliche Handlungen am Rechner selbst.
- **Letzter Tab:** Schliesst ein Gast den letzten Tab, läuft THub beim Gastgeber weiter.

### Spiegel und Bild

- **Warum:** Den Inhalt eines Terminals kennt heute nur die Oberfläche. Bei minimiertem Fenster oder gesperrtem Bildschirm bremst Chromium sie stark, und genau dann wird gesteuert. Gemessen antwortet eine minimierte Oberfläche je nach Vorgeschichte nach 0,1 Sekunden oder nach über 30 Minuten nicht, mit laufender Ausgabe gar nicht mehr. Das Bremsen dauerhaft abzuschalten geht nicht ohne Nebenwirkung: Die Seite meldete sich dann immer als sichtbar, und die Countdowns der Hinweise (Ticket 33) liefen falsch.
- **Lösung:** Solange die Freigabe an ist, führt der Hauptprozess pro laufender Shell ein xterm.js ohne Anzeige (`@xterm/headless`, genau dieselbe Version wie in der Oberfläche, mit `allowProposedApi`) mit 1000 Zeilen Scrollback. Es bekommt dieselbe Ausgabe und dieselben Grössen. Ohne Freigabe gibt es keine Spiegel und keine Kosten. Der Aufgaben-Tab hat nie einen.
- **Einschalten bei laufenden Shells:** Der Spiegel beginnt mit dem Inhalt, den die Oberfläche in diesem Moment liefert, ähnlich wie beim Sichern des Verlaufs, aber mit Vollbild-Puffer und Modi. Für diese Abfrage löst der Hauptprozess die Bremse der Oberfläche höchstens 5 Sekunden lang und setzt sie danach wieder; solange übergeht der Kern ihre Meldung, sie sei sichtbar. Antwortet sie trotzdem nicht, beginnt der Spiegel leer und füllt sich mit der weiteren Ausgabe.
- **Auch was THub selbst ins Terminal schreibt** (wiederhergestellter Verlauf, Hinweise, „Prozess beendet“, der leere Bereich vor einem Neustart der Shell), steht im Spiegel. Diese Texte entstehen deshalb an einer gemeinsamen Stelle für Oberfläche und Spiegel.
- **Bild:** Der Spiegel serialisiert den normalen Puffer, den Vollbild-Puffer und die Modi, mit einem eigenen Serialisierer, abgeleitet von dem in xterm.js. Der von xterm.js reicht nicht: Er macht Links zu unterstrichenem Text, verliert Unterstreichungsart und -farbe, setzt beim Vollbild-Puffer falsche Farben und lässt aus, was Programme wie Claude brauchen, etwa die Kodierung der Mausmeldungen (`?1006`; ohne sie kämen Klicks des Gasts nie an) und den versteckten Cursor. Was die öffentliche Schnittstelle nicht zeigt (Scrollbereich, gespeicherter Cursor, Zeichensätze, Tabstopps), liest der eigene aus internen Feldern von xterm.js, statt es mitzuverfolgen; so taugt er auch für den Stand aus der Oberfläche. Deshalb gilt für xterm.js genau eine Version, und ein Test prüft die benutzten internen Felder. Eine angefangene Escape-Sequenz oder ein halbes Zeichen am Ende der Ausgabe kennt kein Serialisierer; der Spiegel erkennt sie und hängt sie roh ans Bild.
- **Gleiche Einstellungen:** Spiegel und Ansicht des Gasts laufen mit derselben Angabe zu ConPTY wie die Ansicht des eigenen Rechners. Eine neue Grösse gilt überall erst, nachdem alle frühere Ausgabe verarbeitet ist; xterm.js zöge sie sonst vor.
- **Überlauf:** xterm.js wirft ab 50 MB unverarbeiteter Ausgabe einen Fehler und verarbeitet das Angenommene trotzdem noch sekundenlang. Der Spiegel lässt es nie so weit kommen: Er schreibt in Stücken bis 64 KB mit Rückruf, hält höchstens 1 MB bei xterm.js und den Rest in einer eigenen Liste. Wächst sie über 8 MB, verwirft er sie und beginnt mit einem neuen Terminal; Gäste bekommen ein neues Bild, die Shell merkt nichts.
- **Verlauf:** Solange ein Tab einen Spiegel hat, liefert der Spiegel den Verlauf zum Sichern, regelmässig und beim Schliessen, statt der womöglich gebremsten Oberfläche.
- **Ohne Lücke:** Die Ausgabe jedes Tabs ist fortlaufend nummeriert. Das Bild nennt die letzte enthaltene Nummer, danach bekommt der Gast alles ab der nächsten. So geht nichts verloren und nichts kommt doppelt.
- **Pro Anzeige ein neues Bild:** Zeigt der Gast einen Tab an, baut er dessen Ansicht aus einem neuen Bild auf, auch beim Zurückwechseln.
- **Antworten an Programme:** Programme fragen das Terminal nach Merkmalen, Cursor und Farben. Antworten darf nur eine Stelle. Solange ein Tab einen Spiegel hat, ist das immer der Spiegel, egal wer steuert; die Ansichten des eigenen Rechners und des Gasts unterdrücken ihre Antworten und schicken nur echte Eingaben, Mausmeldungen und Fokus. Gemessen fragen nur die ConPTY (bei jedem Start) und Claude (beim Start); ohne Antwort startet jede Shell 3 Sekunden später. Eine Ansicht, die sich aus einem Bild aufbaut, verwirft die Fokusmeldung, die xterm.js beim Einschalten der Fokusmeldungen von selbst schickt. Ohne Spiegel antwortet wie heute die Oberfläche. Den Übergang gibt es damit nur beim Ein- und Ausschalten der Freigabe, gebunden an die Nummer der Ausgabe. Eine Antwort nach der steuernden Seite zu verteilen ginge schief: Die Oberfläche liest verzögert und beantwortete beim Wechsel Anfragen doppelt oder gar nicht.
- **Farben für Antworten:** Der Spiegel nennt die Terminal-Farben des geltenden Designs. Sie stehen dafür an einer Stelle, die Hauptprozess und Oberfläche lesen; ein Test hält sie mit den Design-Variablen gleich.

### Übertragung und Limit

Im Gratis-Angebot von Cloudflare sind 100'000 Anfragen pro Tag enthalten, und jede Nachricht an den Vermittler zählt dazu. Für die Abrechnung zählt Cloudflare 20 eingehende WebSocket-Nachrichten als eine Anfrage; ob das auch für das Gratis-Limit gilt, sagt die Doku nicht. THub plant deshalb ohne diesen Vorteil. Ausgehende Nachrichten des Vermittlers sind kostenlos.

- **Bündeln:** Die erste Ausgabe nach einer Eingabe geht sofort weg, damit ein Echo ohne Verzögerung kommt; sonst sammelt Ausgabe höchstens 250 ms. Gemessen spart das gegenüber „sofort nach jeder Ruhepause“ rund 30 % der Nachrichten, ohne dass die grösste Verzögerung über 250 ms steigt; ein kürzerer Abstand nach einer Eingabe brachte in Claude nichts und verdoppelte die Nachrichten beim Tippen, während Claude zeichnet.
- **Zustand** (Tabs, Verbrauch, Hinweise) fährt mit der Ausgabe mit. Gibt es keine, geht er gebündelt, höchstens alle 250 ms und nur bei Änderungen.
- **Eingaben** gehen sofort; was innerhalb von 15 ms dazukommt, geht zusammen. Ein Bündel behält die einzelnen Stücke, und der Gastgeber gibt sie einzeln an den Kern, weil der aus einzelnen Tasten den Claude-Status ableitet.
- **Mausbewegungen:** Claude im Vollbild lässt sich jede Bewegung melden. Von Bewegungen ohne gedrückte Taste geht nur die letzte, höchstens alle 250 ms, in der Sparstufe jede Sekunde, und sie zählen beim Bündeln nicht als Eingabe.
- **Komprimieren:** Bilder und grössere Bündel werden vor dem Verschlüsseln komprimiert, mit `deflateRaw` Stufe 1 (ein Bild aus 1000 Zeilen wird drei- bis viermal kleiner in wenigen Millisekunden). Entpackt wird höchstens 16 MiB.
- **Rückstau:** Der Gast bestätigt die zuletzt verarbeitete Nummer der Ausgabe, spätestens alle 128 KB oder 5 Sekunden, möglichst zusammen mit einer Eingabe. Sind mehr als 256 KB unbestätigt, verwirft der Gastgeber aufgelaufene Ausgabe und schickt stattdessen ein neues Bild, sobald der Gast aufgeholt hat. Der Sendepuffer allein genügt nicht: `bufferedAmount` zeigt nur, was Electron noch nicht an das Netz gegeben hat, nicht den Weg bis Cloudflare und schon gar nicht eine langsame Leitung des Gasts. Er hat auch keine Grenze; ab 1 MiB darin sendet THub deshalb keine Ausgabe mehr und gibt die Verbindung ab 8 MiB auf. Ein `cat` einer grossen Datei blockiert so weder die Shell noch die Eingabe.
- **Verbrauch:** Gemessen braucht eine durchgehend sichtbare, ständig zeichnende Claude-Session rund 9'900 Nachrichten pro Stunde für die Ausgabe und 10'700 samt Bestätigungen und Lebenszeichen. Das Limit reicht damit rund 6,5 Stunden bis zur Sparstufe und insgesamt rund 13,5. Ein gemischter Tag mit 4 Stunden ständig zeichnender Session und 10'000 Tastendrücken kommt auf rund 73'000.
- **Sparstufe:** Jede Seite zählt ihre gesendeten Nachrichten pro Tag (UTC). Die Zahl fährt in Nachrichten mit, die ohnehin gehen, und löst nie selbst eine aus. Ab 70 % des Limits bündelt THub grober, höchstens eine Ausgabe pro Sekunde ausser dem Echo nach einer Eingabe.
- **Limit erreicht:** Lehnt Cloudflare deshalb ab, zeigt THub „Tageslimit bei Cloudflare erreicht, weiter ab 01:00“ mit der lokalen Uhrzeit von 00:00 UTC und versucht es erst dann wieder. Das Handbuch nennt das Bezahlangebot als Ausweg.

### Oberfläche

- **Umschalter:**
  - ganz links in der Titelleiste, erst wenn „Diese Rechner kann ich steuern“ nicht leer ist;
  - Menü wie die übrigen Menüs: eigener Rechner, dann die anderen mit Zustand und „2 fertig“ bzw. „1 wartet“; wählbar sind nur erreichbare;
  - je erreichbarem entfernten Rechner „Wach halten“ als Eintrag mit Häkchen.
- **Farbe:** Bei einem entfernten Rechner hat die Titelleiste samt Fensterknöpfen (seit Ticket 77 auch die Seitenleiste) eine eigene Farbe, dieselbe für alle entfernten, in hell und dunkel. Sie ist keine Statusfarbe.
- **Zwei Arbeitsflächen:** Die Terminal-Ansichten des eigenen Rechners bleiben beim Umschalten bestehen und werden nur verdeckt, wie heute inaktive Tabs. Ein entfernter Rechner hat eine eigene Fläche mit höchstens der Ansicht des angezeigten Tabs.
- **Quelle statt globaler Schnittstelle:** Alles, was Tabs zeigt oder bedient (Tab-Leiste, Menüs, Palette, Terminal, Verbrauchsbalken; seit Ticket 77 Seitenleiste samt Fuss), bekommt seinen Rechner hineingereicht, statt die eine globale Schnittstelle zu benutzen. Für den eigenen Rechner ist das die heutige Schnittstelle.
- **Immer vom eigenen Rechner:** rechts in der Titelleiste alles, Einstellungen, Aufgaben, Design, Schriftgrösse, Tastenkürzel. Die Befehlspalette zeigt die Tab-Befehle des angezeigten Rechners und sonst die eigenen.
- **`Ctrl+Shift+R`:** nach dem erzeugten Buchstaben wie `Ctrl+Shift+A`, in der Übersicht der Tastenkürzel unter „Fenster“. Bei genau einem steuerbaren, erreichbaren Rechner wechselt es hin und her, sonst öffnet es das Menü. Ohne steuerbaren Rechner geht die Taste ans Terminal.
- **Zuschauen:**
  - Balken über dem Terminal: „Wird von Notebook gesteuert“ mit „Steuerung zurückholen“ bzw. „Zuhause steuert“ mit „Steuerung übernehmen“;
  - Das Terminal hat die Spalten und Zeilen der steuernden Seite und wird, wenn nötig, verkleinert, nie vergrössert.
  - Scrollen und Kopieren gehen; Tasten, Einfügen und Mausklicks gehen nicht ans Programm. Tippt man, blinkt der Balken kurz auf.
- **Unterbrochen:** Das letzte Bild wird blass, darüber „Verbindung unterbrochen, wird neu aufgebaut“. Die Tab-Leiste (seit Ticket 77 die Seitenleiste) bleibt stehen und ist gesperrt. Eingaben werden verworfen. Nach dem Verbinden kommt ein neues Bild; die Steuerung liegt, wo sie lag.
- **Neuer Tab in einem Ordner:** Beim entfernten Rechner öffnet „Ordner wählen …“ statt des Windows-Dialogs ein Textfeld mit Vorschlägen. Die zuletzt benutzten Ordner stehen wie gewohnt im Menü.
- **Klicks, die sonst dem Programm gehören:** Schaltet ein Programm die Maus ein (Claude im Vollbild), bekommt es lokal auch Rechtsklick und `Ctrl` + Klick; Claude fügt dann selbst aus der Zwischenablage ein und öffnet Links selbst, also auf seinem Rechner. Bei einem entfernten Tab nimmt THub beide immer selbst: Rechtsklick fügt den Text des Gasts ein bzw. kopiert, wenn THub etwas markiert hat, und `Ctrl` + Linksklick öffnet einen Link beim Gast und bewirkt ohne Link nichts. Alle anderen Klicks bekommt das Programm.
- **Links:** `http` und `https` öffnen im eigenen Browser. Bei `localhost`, `127.0.0.0/8`, `0.0.0.0` und `[::1]` erscheint stattdessen ein Hinweis mit dem Namen des Rechners und „Adresse kopieren“.
- **Symbol der Freigabe:** rechts in der Titelleiste neben dem Wachhalten, nur bei eingeschalteter Freigabe. Menü: verbundene Rechner, „Freigabe ausschalten“, „Einstellungen …“.
- **Bereich „Fernsteuerung“** in den Einstellungen, zwischen „Claude-Konten“ und „Tastenkürzel“:
  - Vermittler: einrichten, Adresse mit Kopieren, aktualisieren, vergessen;
  - Name dieses Rechners;
  - Freigabe mit Erklärung, „Rechner wach halten, solange die Freigabe an ist“;
  - „Dürfen diesen Rechner steuern“ mit „zuletzt verbunden am …“, „Rechner koppeln“, „Entfernen“;
  - „Diese Rechner kann ich steuern“ mit Zustand, „Mit Code koppeln“, „Entfernen“.

### Zwischenablage

- **Einfügen:** Der Gast liest seine eigene Zwischenablage und schickt den Text als Einfügung. Wo THub heute `Ctrl+V` dem Programm überlässt (PowerShell ohne Bracketed Paste), legt der Gastgeber den Text vorher in seine Zwischenablage und schickt dann `^V`.
- **Zurück zum Gast:** Ändert sich der Text in der Zwischenablage des Gastgebers, während der Gast steuert und den Rechner im Vordergrund zeigt, übernimmt ihn der Gast. Was schon vorher darin stand, wird nie übertragen, ebenso nicht, was THub selbst dort abgelegt hat.
- **Erkennen** über die Änderungsnummer der Zwischenablage von Windows, ohne den Inhalt laufend zu lesen, und nur in dieser Zeit.
- **Ausgenommen** ist Text, den ein Programm als nicht zu überwachen oder nicht zu übertragen markiert (`ExcludeClipboardContentFromMonitorProcessing`, `CanUploadToCloudClipboard`), wie es Passwortmanager tun, und Text über 1 MB. Umgesetzt (Ticket 68) zählt auch `Clipboard Viewer Ignore`; Text, der nur aus dem Verlauf der Zwischenablage ausgenommen ist (`CanIncludeInClipboardHistory`), gilt nicht als vertraulich.

### Hinweise

- **Welche:** „wartet“, „fertig“, API-Fehler, offene Punkte, Meldungen zum Konto eines Tabs und der Fehler beim Wachhalten. Nie Erinnerungen und Meldungen zu Aufgaben.
- **Anzeige:** im selben Stapel wie die eigenen, mit dem Namen des Rechners vor dem Tab („Zuhause · termhub“). Ein Klick schaltet um, übernimmt die Steuerung und zeigt den Tab.
- **Gemeinsam:** Der Kern des Gastgebers führt jeden Hinweis einmal. Wegklicken, Anschauen oder Ablaufen gilt für alle Seiten.
- **Angeschaut** ist ein Tab, wenn die steuernde Seite ihn gerade zeigt und ihr Fenster im Vordergrund ist: beim Gast nur, wenn er diesen Rechner zeigt, beim eigenen Rechner nur, wenn er nicht den Aufgaben-Tab zeigt.
- **Countdown** von „fertig“: Er läuft, solange das Fenster auf mindestens einer verbundenen Seite sichtbar ist, die den Hinweis zeigt; die Maus auf dem Hinweis hält ihn auf jeder Seite an.
- **Ohne Tab:** Der Fehler beim Wachhalten und Meldungen zum Konto gehören zu keinem Tab. Ein Klick schliesst sie nur, und sie erscheinen wie lokal unabhängig von „Hinweise im Fenster“.
- **Einstellung:** Der Kern erzeugt Hinweise, sobald mindestens eine verbundene Seite „Hinweise im Fenster“ eingeschaltet hat. Jede Seite zeigt sie nach ihrer eigenen Einstellung.

### Wachhalten

- **Wirksame Stufe** des Kerns ist die höhere aus zwei Gründen:
  - von Hand, wie heute;
  - durch die Freigabe: „nur Rechner“, wenn die Freigabe und ihre Einstellung an sind und der Rechner am Netzteil hängt oder keinen Akku hat.
- **Aussetzen durch einen Gast:** hebt beide Gründe sofort auf, ohne die Einstellungen zu ändern. Es endet, wenn ein Gast „Wach halten“ wieder einschaltet, wenn nach dem nächsten Aufwachen jemand den Rechner benutzt, wenn jemand am Rechner selbst die Steuerung zurückholt oder das Wachhalten dort von Hand einschaltet, sobald die Freigabe ausgeht und mit dem Ende von THub. Ein Aufwachen ohne Eingabe am Rechner zählt nicht: Windows weckt ihn nachts auch für Updates, und danach soll er wieder einschlafen.
- **Hinweis beim Aussetzen:** „Zuhause schläft nach der dort eingestellten Zeit ein, auch wenn Claude noch arbeitet oder du gerade steuerst. Aufwecken geht von hier aus nicht.“ mit „Einschlafen lassen“ und „Abbrechen“. Eingaben über die Fernsteuerung zählen für Windows nicht als Aktivität.
- **Anzeige am Rechner:** Der Schalter in der Titelleiste zeigt weiter nur die eigene Wahl. Sein Tooltip nennt zusätzlich „durch die Freigabe wach gehalten“ bzw. „von Notebook ausgesetzt“.
- **Fehler** beim Wachhalten durch die Freigabe erscheinen wie heute, schalten aber die Freigabe nicht aus.
- **THub weckt nie** einen Rechner und versetzt ihn nie selbst in den Schlaf.

### Schliessen

- Ist die Freigabe an, fragt THub beim Schliessen des Fensters: „Dieser Rechner ist für die Fernsteuerung freigegeben. Nach dem Schliessen ist er nicht mehr erreichbar.“ mit „THub schliessen“ und „Abbrechen“.
- Ist das Fenster minimiert, stellt THub es vorher wieder her und holt es nach vorne.
- Keine Rückfrage bei Abmeldung, Neustart oder Herunterfahren von Windows.
- Der Installer beendet THub hart oder wie ein Klick auf `×` und wartet nicht auf eine Antwort. Damit dabei nichts verloren geht, sichert THub Zustand und Verlauf schon, wenn die Rückfrage erscheint.
- Ein Symbol im Infobereich gibt es nicht; minimiert läuft alles weiter.

### Datenmodell

- **Eigene Datei** `fernsteuerung.json` im Datenordner, getrennt von `state.json`, mit eigener Schema-Version, tolerant gelesen und bei einem Schaden beiseitegelegt wie `aufgaben.json`:
  - Adresse, Name und Version des Vermittlers;
  - Name dieses Rechners, Freigabe, Wachhalten durch die Freigabe;
  - beide Listen von Kopplungen: Kennung, öffentlicher Schlüssel, zuletzt gemeldeter Name, gekoppelt am, zuletzt verbunden am;
  - Zählung der gesendeten Nachrichten für den laufenden Tag;
  - seit Ticket 72 ein hochgeladener Vermittler, der noch auf seine erste Antwort wartet (`pendingRelay`: Adresse, Name, Konto, Zugangsschlüssel verschlüsselt, ob er einen bisherigen ersetzt, hochgeladen am).
- **Geheimnisse** (eigene private Schlüssel, Zugangsschlüssel des Vermittlers) stehen darin nur über den Port Geheimnisse verschlüsselt. Lassen sie sich nicht mehr lesen, etwa auf einem anderen Windows-Konto, gelten alle Kopplungen als verloren, und der Bereich „Fernsteuerung“ erklärt das.
  - **Bekannte Grenze** (gemessen in Ticket 64): In einem neuen Datenordner schreibt Chromium den Schlüssel von `safeStorage` erst rund 10 Sekunden nach dem ersten Verschlüsseln in die Datei `Local State`. Wird THub vorher hart beendet (Absturz, Task-Manager, Installer), lassen sich danach alle Geheimnisse nicht mehr lesen: neue Kennung, Vermittler und Kopplungen verloren. Gemessen mit einer Test-App: nach 4 Sekunden verloren, nach 15 Sekunden nicht. Electron bietet keine Schnittstelle, die Datei früher zu schreiben.
- **Löschen:** Die Datei liegt im Datenordner und verschwindet mit „alle Daten löschen“ im Deinstaller; dessen Text nennt die Kopplungen. Der Vermittler bleibt bei Cloudflare, bis man ihn dort löscht.
- **Entwicklungs-THub:** eigener Datenordner, also eigene Schlüssel und Kopplungen.

### Entwicklung und Testmodus

- **Zwei THub auf einem Rechner:** Zwei Test-THub mit je eigenem Datenordner (den gibt es im Testmodus schon) laufen nebeneinander und koppeln sich.
- **Bis zur Freischaltung versteckt:** Eine einzige Stelle entscheidet, ob es die Fernsteuerung gibt, samt Bereich, Tastenkürzel und Einträgen der Palette. Bis zum letzten Ticket nur im Testmodus und im Entwicklungsstart, nie in der installierten THub. Seit Ticket 72 gibt es sie überall; `THUB_TEST_REMOTE=0` schaltet sie im Testmodus und im Entwicklungsstart für Prüfungen aus, und ohne eingerichteten Vermittler bleibt sie ohne Wirkung.
- **Lokaler Vermittler:** Im Testmodus und im Entwicklungsstart darf die Adresse ein Vermittler auf `127.0.0.1` ohne TLS sein. Die installierte THub nimmt nur `https`-Adressen.
- **Nie echt im Testmodus:** kein Aufruf bei Cloudflare, keine echte Zwischenablage, kein echtes Wachhalten, kein Browser.

## Testentscheidungen

### Was einen guten Test ausmacht

Wie in THub 2: Getestet wird äusseres Verhalten an den bestehenden Teststellen, nicht der innere Aufbau.

- Ein Test bedient die Schnittstelle der Oberfläche auf der einen Seite und prüft, was auf der anderen ankommt: Eingaben im Terminal-Backend, Ereignisse, Hinweise, Grössen, Stufe des Wachhaltens.
- Kein Test prüft einzelne Nachrichten zwischen den Rechnern oder innere Felder. Das Protokoll darf sich ändern, solange das Verhalten stimmt. Ausnahmen sind die Testvektoren der Verschlüsselung und die Verträglichkeit mit einer älteren Protokollversion.
- Ein Neustart ist ein neuer Kern auf denselben gespeicherten Daten.

### Teststelle 1: zwei Kerne mit einem Vermittler dazwischen

Die wichtigste Teststelle, als Erweiterung des bestehenden Gerüsts: zwei Workspace-Kerne mit ihren nachgemachten Ports und der echten Fernsteuerung, verbunden über die echten Regeln des Vermittlers im Arbeitsspeicher. Die Uhr ist steuerbar. Die Verbindung lässt sich trennen, verzögern und stauen. Verschlüsselung und Spiegel laufen echt.

- **Koppeln:** gleiche Prüfzahl, Erlauben, Ablehnen, falscher Code, abgelaufener Code, zweiter Versuch mit demselben Code, dritter Teilnehmer, vertauschte Schlüssel durch einen Angreifer in der Mitte ergeben verschiedene Prüfzahlen, dieselben Rechner ergeben bei jedem Versuch eine andere Prüfzahl, eine falsche Aufdeckung bricht ab, nur eine Richtung, Neustart beider Seiten; beide bestätigen in beliebiger Reihenfolge, ein Vermittler, der dem anderen Rechner einen eigenen unterschiebt und sofort „Erlauben“ schickt, führt ohne dessen Bestätigung nie zu einer gespeicherten Kopplung, und ein Abbruch nach „Erlauben“ lässt keine einseitige Kopplung zurück.
- **Freigabe:** aus heisst kein Zugriff, Ausschalten trennt und gibt die Steuerung zurück, Entfernen trennt sofort, unbekannter Schlüssel abgelehnt.
- **Filter:** kein Aufgaben-Tab, keine Aufgaben, Einstellungen und Erinnerungen im Zustand des Gasts; jeder nicht erlaubte Befehl ohne Wirkung, auch mit Steuerung; Befehle zu Tabs ohne Steuerung ohne Wirkung.
- **Steuern:** Umschalten übernimmt, Eingabe kommt an, Grösse folgt, Zurückholen stellt die Grössen wieder her, Zurückschalten behält die Steuerung, dritter Rechner übernimmt, neuer Tab startet mit der Grösse des Gasts, pausierter Claude-Tab setzt fort, Schliessen mit Rückfrage, Aufgaben-Tab am gesteuerten Rechner bleibt bedienbar.
- **Bild:** 1000 Zeilen, Vollbild-Puffer, Modi samt Mauskodierung und verstecktem Cursor; Ausgabe während des Bilds ohne Lücke und ohne Doppeltes; Freigabe bei laufender Shell eingeschaltet; Oberfläche des Gastgebers antwortet nicht (minimiert) und das Bild stimmt trotzdem. Verglichen wird der Inhalt zweier xterm.js, nicht die Zeichenkette.
- **Antworten an Programme:** genau eine Antwort auf eine Anfrage, egal wer steuert und wer den Tab zeigt, auch beim Ein- und Ausschalten der Freigabe.
- **Verbindung:** Gegenstelle verstummt, ohne sich zu schliessen, Abbruch mit verworfenen Eingaben, neu verbinden mit aktuellem Bild, Aufwachen, Abstände beim Wiederholen, ältere und unverträgliche Protokollversion, Tageslimit mit Uhrzeit.
- **Übertragung:** Zahl der Nachrichten für eine aufgezeichnete, ständig zeichnende Claude-Session über eine Stunde innerhalb des Ziels; nichts für unsichtbare Tabs und minimierte Fenster; Rückstau führt zu einem neuen Bild; Sparstufe ab 70 %.
- **Hinweise:** auf beiden Seiten, Wegklicken und Anschauen gelten gemeinsam, Einstellung je Seite, Klick schaltet um, keine Erinnerungen, Kurzmeldung mit dem Namen des Rechners.
- **Wachhalten:** Netzteil, Akku, kein Akku, Einstellung aus, zusammen mit dem Schalter von Hand, Aussetzen und jedes seiner Enden.
- **Zwischenablage:** Einfügen mit und ohne Bracketed Paste, Rückweg nur mit Steuerung und im Vordergrund, alter Inhalt nie, markierter Inhalt nie.
- **Speichern:** eigene Datei, beschädigte Datei, unlesbare Geheimnisse, nichts davon in `state.json`, kein Geheimnis im Klartext.

Vorbilder: das bestehende Gerüst mit simuliertem Neustart, die Tests zu Hinweisen, Wachhalten und Aufgaben-Speicher.

### Teststelle 1: reine Logik

- Verschlüsselung gegen veröffentlichte Testvektoren von Noise; jedes veränderte, wiederholte oder vertauschte Paket beendet die Sitzung.
- Regeln des Vermittlers: Anmeldung, Weiterleiten, Anwesenheit, Räume.
- Oberfläche ohne DOM bzw. als Markup: Umschalter in jedem Zustand, Balken beim Zuschauen, Bereich „Fernsteuerung“ vor und nach dem Einrichten, Menüs eines entfernten Tabs ohne „Ordner im Explorer öffnen“, Kürzel auf der Schweizer Tastatur, Erkennen von `localhost`-Adressen, Skalierung beim Zuschauen.

### Teststelle 1, Hauptprozess

- Port Cloudflare mit nachgemachten Antworten nach der Doku: erstes Einrichten, fehlende `workers.dev`-Adresse, mehrere Konten, Aktualisieren, fremder Vermittler, jeder Fehler mit eigenem Text; der Schlüssel taucht in keiner Ausgabe, Datei oder Fehlermeldung auf.
- Ports Geheimnisse, Energie und Zwischenablage mit nachgemachtem Electron bzw. Windows, dazu ihr Testmodus.
- Deinstaller: Der Text nennt die Kopplungen.

### Teststelle 3: der echte Vermittler, lokal

Ein eigener Testlauf wie der für die echten Shells: Das Programm für Cloudflare läuft unverändert in der Laufzeit von Cloudflare auf diesem Rechner (`miniflare`, nur zur Entwicklung, ohne Konto). Geprüft werden Anmeldung, Weiterleiten, Anwesenheit, Räume samt Ablauf, Lebenszeichen und das Verhalten nach dem Ruhen, mit echten WebSocket-Verbindungen.

### Nicht automatisch getestet

- Das Einrichten in einem echten Cloudflare-Konto, die Verzögerung über das Internet, der tatsächliche Verbrauch und fremde Netze.
- Echter Schlaf und echtes Aufwachen.
- Beides steht in der Abnahme von Hand. Agenten rufen die API von Cloudflare nie auf.

## Ausserhalb des Umfangs

- Handy und Browser als Gast; die Fernsteuerung von Claude Code bleibt davon unberührt. *Seit dem 2026-12-24 gibt es für das Handy eine eigene Spezifikation: [App fürs Android-Handy](android-app.md), Tickets 84 bis 94.*
- Andere Personen einladen, Benutzer, unterschiedliche Rechte.
- Bilder und Dateien übertragen.
- Seiten auf `localhost` des entfernten Rechners durchleiten.
- Eine direkte Verbindung ohne Vermittler, auch im gleichen WLAN.
- Aufgaben, Einstellungen oder Tabs zwischen Rechnern abgleichen.
- Einstellungen und Konten des entfernten Rechners verwalten, dort bei Claude anmelden.
- Einen Rechner aufwecken oder sofort schlafen legen.
- THub im Infobereich, THub vor der Anmeldung bei Windows.
- Ein Protokoll der Verbindungen, Windows-Benachrichtigungen dazu, eine PIN.
- Mehrere Rechner gleichzeitig nebeneinander zeigen, über einen Rechner auf einen dritten zugreifen.
- Eine Farbe pro Rechner.
- THub auf dem entfernten Rechner aktualisieren.

## Weitere Hinweise

- **Festgelegt ohne eigene Frage in der Befragung:**
  - Eine Kopplung gilt für eine Richtung, weil nur am gesteuerten Rechner bestätigt wird.
  - Der Aufgaben-Tab und sein Claude-Fenster bleiben am gesteuerten Rechner immer bedienbar.
  - Der Countdown von „fertig“ läuft, sobald eine Seite den Hinweis sichtbar zeigt.
  - Text aus Passwortmanagern ist von der geteilten Zwischenablage ausgenommen.
  - Ab 70 % des Tageslimits bündelt THub grober.
  - Das Aussetzen des Wachhaltens fragt einmal nach.
  - Bei einem entfernten Tab nimmt THub Rechtsklick und `Ctrl` + Klick auf Links immer selbst.
  - Ein Klick auf einen Hinweis zu einem Tab holt am gesteuerten Rechner die Steuerung zurück.
- **Risiko der gewählten Reihenfolge:** Die Vorprüfung läuft nur lokal, und ausgeliefert wird erst, wenn alles fertig ist. Verzögerung, Verbrauch des Gratis-Limits und das Einrichten in einem neuen Konto zeigen sich also erst in der Abnahme. Dagegen helfen das echte Programm des Vermittlers in Teststelle 3, das Ziel für die Zahl der Nachrichten und dass die Verbindung ein Port ist: Ein anderer Weg liesse sich einsetzen, ohne den Rest zu ändern.
- **Schon geprüft am 2026-12-07:**
  - Aus dem Netz, in dem der Entwicklungsrechner an diesem Tag war, ist eine bestehende `workers.dev`-Adresse erreichbar, und eine WebSocket-Verbindung dorthin lässt sich öffnen (246 ms). Daten hin und zurück sind nicht gemessen.
  - Electron 45.4.1 hat `WebSocket` im Modul `net` mit eigenen Kopfzeilen und X25519, AES-256-GCM und HKDF über Node.
  - `@xterm/headless` gibt es in derselben Version 6.0.0 wie das xterm.js der Oberfläche.
  - Der Serialisierer von xterm.js schreibt Mausmeldung ein/aus, aber nicht ihre Kodierung.
- **Aus der Doku von Cloudflare** (abgerufen am 2026-12-07):
  - Gratis-Angebot: [100'000 Anfragen pro Tag](https://developers.cloudflare.com/durable-objects/platform/pricing/), neu ab 00:00 UTC, danach Fehler; [WebSocket-Nachrichten bis 32 MiB](https://developers.cloudflare.com/durable-objects/platform/limits/).
  - [Ruhende Verbindungen](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) kosten keine Laufzeit. `setTimeout` und `setInterval` im Durable Object verhindern das Ruhen; der Ablauf eines Raums darf es also nicht dauerhaft wach halten.
  - [Vorlagen-Adresse für Zugangsschlüssel](https://developers.cloudflare.com/fundamentals/api/how-to/account-owned-token-template/), [Hochladen mit Durable Object, Migration und Geheimnis](https://developers.cloudflare.com/workers/configuration/multipart-upload-metadata/) und [Freischalten auf `workers.dev`](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/subdomain/) gehen über die API.
  - Für die `workers.dev`-Adresse des Kontos [genügt das Recht, Worker zu bearbeiten](https://developers.cloudflare.com/api/resources/workers/subresources/subdomains/methods/update/).
  - Durable Objects lassen sich auf zwei Wegen anlegen, [`migrations` oder das neuere `exports`](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/). Ein Worker kann nur einen benutzen, und von `exports` führt kein Weg zurück. THub nimmt `migrations`, weil die Doku zum Hochladen über die API diesen Weg beschreibt.
  - **Nicht belegt** und in der Abnahme zu prüfen (offen bis zum Probelauf, Fragen im [Spike](../spikes/fernsteuerung.md#offen-bis-zum-probelauf-ticket-72)): welche Berechtigung das Auflisten der Konten braucht (die Doku nennt keine; angefragt wird `account_settings`, lesen) und ob sich die `workers.dev`-Adresse in einem ganz neuen Konto über die API anlegen lässt. Für beides gibt es einen Ausweg von Hand: die Kontokennung eingeben bzw. den Namen einmal bei Cloudflare anlegen. *Im Probelauf (Ticket 72) belegt: Der Schlüssel aus der Vorlagen-Adresse durfte die Konten auflisten, und THub legte die Adresse in einem neuen Konto über die API an.*
- **Vorprüfung** (Ticket 59, erledigt am 2026-12-09, Befunde und Entscheidungen in [docs/spikes/fernsteuerung.md](../spikes/fernsteuerung.md)). Geprüft wurde:
  1. Ein laufendes Claude, auch im Vollbild, über Spiegel und Bild in einem zweiten xterm.js, auch mitten in einer Escape-Sequenz: Was fehlt im Bild, welche Anfragen stellen ConPTY, Claude und die Shells, und beantwortet der Spiegel sie richtig?
  2. Grössenwechsel bei laufendem Claude hin und zurück.
  3. Kosten der Spiegel bei 20 Tabs und starker Ausgabe.
  4. Zahl und Grösse der Nachrichten einer typischen Stunde mit den geplanten Abständen.
  5. Die geplante Verschlüsselung und das Programm des Vermittlers in `miniflare`: Zeit von der Taste bis zum Echo, ohne und mit einer künstlichen Verzögerung von 50 und 150 ms.
  6. `WebSocket` aus `net`: Kopfzeilen, Rückstau, Verhalten nach dem Aufwachen und mit Proxy; der Grund einer abgelehnten Verbindung über `net.fetch`.
- **Reihenfolge der Umsetzung** (Nummern der Tickets):
  - 59 Vorprüfung; 60 und 61 Umbau von Oberfläche und Workspace-Kern, ohne sichtbare Änderung.
  - 62 Vermittler und Verbindung; 63 Einrichten bei Cloudflare; 64 Koppeln und Freigabe.
  - 65 Umschalter und Tabs eines entfernten Rechners; 66 Terminals live mitsehen; 67 Steuern und übernehmen.
  - 68 Zwischenablage, Ordner und Links; 69 Hinweise von allen Rechnern; 70 Wachhalten und Schliessen; 71 sparsam übertragen und Tageslimit.
  - 72 Freischalten, Handbuch und Abnahme mit echtem Cloudflare.
- **Auslieferung:** ein Installer mit der Fernsteuerung erst, wenn alle Schritte fertig sind. Bis dahin darf ein Zwischenstand auf `main` in einem anderen Installer mitgehen, weil die Fernsteuerung in der installierten THub bis Ticket 72 versteckt ist. Seit dem Freischalten in Ticket 72 zeigt jeder Installer aus diesem Stand sie; ausgeliefert wird erst nach dem Probelauf und auf Wunsch des Nutzers.
- **Doku anpassen:** Abschnitt „Fernsteuerung“ im Handbuch samt Einrichten, verlorenem Gerät und Grenzen; Aufbau und Teststelle 3 in der Entwicklungsdoku; in der Spezifikation von THub 2 und im Handbuch die Stellen zu Wachhalten (jetzt auch durch die Freigabe), Schliessen, Titelleiste und Deinstallation.
- **Abnahme von Hand** (Sammlung für die Prüflisten der Tickets; ausgearbeitet in [docs/abnahme.md](../abnahme.md), Abschnitt „Fernsteuerung“, F1 bis F37), mit zwei echten Rechnern:
  - Vermittler in einem neuen Cloudflare-Konto einrichten, danach den Schlüssel bei Cloudflare löschen;
  - koppeln, Prüfzahl vergleichen, einmal ablehnen;
  - aus dem Firmennetz, über einen Hotspot und im gleichen WLAN: verbinden, tippen, Claude im Vollbild bedienen;
  - Windows am Gastgeber gesperrt und Fenster minimiert;
  - Notebook zuklappen und wieder aufklappen;
  - Steuerung hin und zurück, beide Bildschirme nebeneinander;
  - mehrzeiliger Text in PowerShell, `/copy` in Claude, ein Passwort aus dem Passwortmanager;
  - einen Arbeitstag lang benutzen und den Verbrauch bei Cloudflare ablesen;
  - Wachhalten aussetzen, einschlafen lassen, von Hand wecken, wieder verbinden.

## Was die Umsetzung anders gemacht hat (Tickets 60 bis 72)

Gesammelt aus den „Hinweisen aus der Umsetzung“ der Tickets, nach den Abschnitten oben. Wo hier etwas anderes steht als oben, gilt das hier; Einzelheiten in den Tickets und in [docs/entwicklung.md](../entwicklung.md), Abschnitt „Fernsteuerung“.

### Freischalten (Ticket 72)

- Eine Stelle entscheidet beim Start alles zur Fernsteuerung (`remoteStartup` in `src/main/remote/enabled.ts`): Es gibt sie überall; Testvariablen gelten nur im Testmodus und im Entwicklungsstart: `THUB_TEST_REMOTE=0` schaltet sie für Prüfungen aus, und ein Vermittler ohne TLS sowie einer aus der Umgebung zählen. Die installierte THub beachtet keine davon (`THUB_TEST_REMOTE` seit der Nacharbeit nach dem Review).
- Die Übersicht der Tastenkürzel nennt „Rechner wechseln“ (`Ctrl+Shift+R`) schon, bevor ein Rechner gekoppelt ist; die Taste selbst geht bis dahin ans Terminal. Sonst ändert sich ohne eingerichteten Vermittler ausser dem Bereich „Fernsteuerung“ nichts.
- Das Häkchen des Deinstallers ist drei Zeilen hoch, damit der längere Text Platz hat.

### Vermittler und Verbindung (Ticket 62)

- Bezeichner, Pfade und Nachrichten sind englisch wie der übrige Code (`/connect`, `/join`, `hello`, `joined`, `left`); eigene Close-Codes 4001 (ersetzt), 4002 (verstummt), 4010 und 4011 (Raum).
- `permessage-deflate` verhindert das Durable Object mit `Sec-WebSocket-Extensions: none` in seiner Antwort; anders liess es sich in `miniflare` nicht abschalten.
- „Ersetzt“ (eine andere THub mit derselben Kennung) ist ein eigener Grund ohne weiteren Versuch bis zum nächsten Aufwachen oder Start; sonst verdrängten sich zwei solche THub gegenseitig. Die Abstände beginnen erst nach `hello` wieder bei 1 Sekunde. Ein zweites „Uhr“ hintereinander wartet die üblichen Abstände ab.
- Das Tageslimit erkennt der Worker am Text des Fehlers aus dem Durable Object, THub zusätzlich am Fehler 1027 von Cloudflare, aber nur mit einem Status ab 400 (Ticket 71); ein 429 allein ist ein gewöhnlicher Unterbruch.
- Prüfbindungen (`TEST_HOOKS`, `TEST_SILENT_MS`, `TEST_CHECK_MS`) gibt es nur in Teststelle 3; das Einrichten setzt sie nie.

### Einrichten bei Cloudflare (Ticket 63)

- Ein Kontoschlüssel aus der Vorlagen-Adresse lässt sich nur über `/accounts/{konto}/tokens/verify` prüfen. THub liest deshalb zuerst die Konten und prüft dann; ein Benutzerschlüssel geht ebenso. Die Aufrufe für Worker sind in der Doku als „deprecated“ markiert, aber nur sie beschreiben Migrationen beim Hochladen.
- Speichern ist ein eigener Schritt nach dem Warten; ab dort gibt es kein „Abbrechen“ mehr. Beim Warten zählt nur „bereit“ mit der Version des mitgelieferten Programms; das Tageslimit und ein Zugang, der eine Minute lang abgelehnt bleibt, beenden es mit eigenem Text.
- Weitere Fehler: „Konto unbekannt“, „Zugang abgelehnt“, „Tageslimit erreicht“. Was kein Schlüssel sein kann, scheitert sofort als „Schlüssel ungültig“, ohne Aufruf.
- Ein halb eingerichteter Vermittler steht nur im Arbeitsspeicher; nach einem Neustart von THub gilt er als fremd, und „Ersetzen“ lädt unter demselben Namen hoch. *Seit Ticket 72 steht er ab dem Freischalten als „wartet auf die erste Antwort“ in der Datei (siehe unten).* Ist der eigene Zugangsschlüssel unlesbar, bietet THub „Neu einrichten …“ mit neuem Zugangsschlüssel an.
- Aktualisieren legt einen bei Cloudflare gelöschten Vermittler neu an, mit demselben Zugangsschlüssel. Darum gehört nach einem verlorenen Gerät „Vermittler vergessen“ und ein neues Einrichten dazu, nicht „Erneut hochladen“ (Handbuch).
- Der vorgeschlagene Name der `workers.dev`-Adresse ist `thub-` und acht zufällige Zeichen, nicht der Name des Kontos.

### Koppeln und Freigabe (Ticket 64)

- Beide Rechner bestätigen die Prüfzahl (oben schon eingetragen).
- Die Hinweise „unbekannt“ und „freigegeben“ gehen unverschlüsselt (für einen Unbekannten gibt es keinen Schlüssel); sie stossen nur einen Aufbau bzw. die Anzeige „nicht mehr gekoppelt“ an.
- Der Gast zeigt „erreichbar“ erst mit `welcome` nach der zweiten gültigen Nachricht. Bleibt der Aufbau einer Sitzung ohne Antwort, versucht er es nach 5 Sekunden wieder, wachsend bis 60.
- Ohne Vermittler ist der Schalter der Freigabe gesperrt. Verlässt man die Einstellungen mitten im Koppeln, bricht es ab. Eine andere Adresse beim Koppeln führt zu einer Rückfrage; gewechselt wird erst nach „Erlauben“.
- Die Version des Vermittlers bleibt 1, weil noch keine Fassung ausgeliefert ist.

### Workspace-Kern (Tickets 61 und 67)

- `controller` steht auch im Schnappschuss, nicht nur im Ereignis; eine neu geladene Oberfläche weiss sonst nicht, wer steuert.
- Was der Kern für den eigenen Rechner zurückhält, ist auf 2 MB Zeichen begrenzt; darüber fallen ganze Ausgaben weg, und an der Lücke steht „Hier fehlt ältere Ausgabe …“.
- Ansichten und Grössen eines Gasts merkt sich der Kern über sein Abmelden hinaus. Die eigene Ansicht, die beim Zuschauen der Grösse eines Gasts folgt, meldet das mit `follows`; Zurückholen kann zwei Grössenwechsel ergeben.
- Der zuschauende eigene Rechner erreicht und verlässt seinen Aufgaben-Tab auch mit `Ctrl+Tab` und `Ctrl+1` … `Ctrl+9`.

### Gastgeber- und Gast-Seite (Tickets 65, 67 und 71)

- Die Gastgeber-Seite schickt bei jeder Änderung den ganzen erlaubten Stand statt einzelner Ereignisse; nach einem Abbruch ist er so ohne Weiteres vollständig. Rückfrage und neue Gruppe gehen erst nach einem frischen Stand.
- Zu den Konten gehen Name und Anmeldestand samt E-Mail-Adresse und Organisation, weil Tooltip und Auswahl des Verbrauchsbalkens sie zeigen.
- Als zu alt gelten neben Eingaben alle Befehle, die Tabs ändern können, auch Übernehmen und Öffnen eines Hinweises; nicht die Grösse, Wegklicken und Anhalten eines Hinweises. Eine Nachricht ohne brauchbare Zeit gilt als zu alt. Nach zehn Minuten ohne Paket gilt die eben angekommene als die schnellste. Dauern misst THub mit einer monotonen Uhr, damit eine korrigierte Uhrzeit nichts beendet.
- Grosse Eingaben gehen in Teilen zu höchstens 64 KB (als JSON gezählt), der nächste erst nach der Quittung des vorigen; höchstens 1024 Teile und 16 Mi Zeichen. Was der Gastgeber abwiese, schickt der Gast gar nicht und sagt „Der Text ist zu gross …“.
- Ein Paket trägt mehrere Nachrichten (Stand, Hinweise, Ereignisse, Quittung, Ausgabe) und wird als Ganzes ab 512 Bytes komprimiert. Eingaben gehen am Ende des laufenden Ablaufs; ein Bündel hat höchstens 1000 Stücke. Als Echo gilt nur Ausgabe bis 500 ms nach einer Eingabe.
- **Abweichung:** Hinweise ohne wartende Ausgabe gehen sofort als eigene Nachricht, nicht gebündelt höchstens alle 250 ms (Tickets 69 und 71); sie sind selten, und die Restzeit eines Countdowns störte sonst den Vergleich der Stände.
- Der Rückstau von 256 KB zählt ohne Bilder; was unbestätigt unterwegs ist, zählt auch nach einem neuen Bild weiter.
- Gezählt wird nur, was Cloudflare erreicht (ein Aufbau mit Antwort samt Frage nach dem Grund, Gesendetes über eine offene Verbindung). Jede Seite nennt alle Zahlen des Tages, die sie kennt; pro Rechner gilt die grösste. Gespeichert wird höchstens einmal pro Minute und beim geordneten Beenden. Die Zeile „Heute rund …“ steht im Bereich, sobald heute etwas gezählt ist, nicht erst in der Sparstufe.

### Oberfläche (Tickets 65 bis 68)

- Der eigene Rechner heisst im Umschalter und in der Palette „Dieser Rechner“, nicht wie im Bereich „Fernsteuerung“. Der Knopf trägt einen Punkt, wenn ein anderer Rechner etwas Wartendes oder Fertiges hat; ein API-Fehler zählt nicht mit.
- Ist ein angezeigter Rechner nicht mehr freigegeben, nicht mehr gekoppelt oder braucht ein Update, steht statt „Verbindung unterbrochen“ der Grund mit „Zu diesem Rechner zurück“.
- Die Farbe eines entfernten Rechners ist Petrol (`--titlebar-remote`, dunkel `#0d3436`, hell `#cfeee9`). Im Entwicklungsstart hat „Neu laden erzwingen“ `Ctrl+Shift+F5`.
- Ein Klick auf eine Windows-Benachrichtigung einer Erinnerung schaltet auf den eigenen Rechner zurück.
- Die Ansicht beim Gast wird über die Schriftgrösse verkleinert (halbe Pixel, nicht unter 6 px), nicht über eine Transformation; so treffen Markieren und Maus die richtigen Zellen. Was in die Fläche passt, misst ein unsichtbares xterm.js daneben.
- Beim Zuschauen nimmt THub Rechtsklick und `Ctrl` + Klick ebenfalls selbst: Rechtsklick kopiert eine Markierung oder lässt den Balken aufleuchten, ein Link öffnet im eigenen Browser.

### Spiegel und Bild (Ticket 66)

- Der leere Bereich vor einem Neustart der Shell ist ein nummeriertes Ereignis des Kerns (`restart`); vorher schrieb ihn die Oberfläche beim ersten Tastendruck.
- Auch beendete Shells bekommen beim Einschalten der Freigabe einen Spiegel, damit „Prozess beendet …“ zu sehen ist.
- Ein Bild, das nicht in ein Paket passt, kommt beim nächsten Mal mit 200 Zeilen Scrollback, danach nur mit dem sichtbaren Bereich; aufgelaufene Ausgabe für einen Gast höchstens 512 KB, dann ein neues Bild. Fehlt dem Gast eine Nummer, holt er ein neues Bild.
- Den Verlauf zum Sichern liefert nur ein Spiegel, der alles hat; sonst die Oberfläche wie vorher.

### Zwischenablage, Ordner und Links (Ticket 68)

- Der Rechtsklick fügt immer als Eingabe ein, auch in PowerShell; nur `Ctrl+V` geht dort über die Zwischenablage des Gastgebers. Bis `^V` geschickt ist, warten weitere Eingaben und Befehle desselben Gasts.
- Die Grenze von 1 MB zählt als JSON (ein Steuerzeichen bis sechs Bytes), damit jede Nachricht in ein Paket passt.
- Die Änderungsnummer fragt THub alle 300 ms ab, solange jemand beobachtet. Was THub selbst ablegt, erkennt es an der Änderungsnummer und, bis etwas anderes kommt, am Text.
- Ohne Steuerung liefert der Gastgeber keine Vorschläge für Ordner. Nach der Zeitgrenze ist offen, ob es den Ordner gibt; Enter öffnet dann trotzdem. Gesucht wird je Laufwerk bzw. Server nacheinander.
- Erkannt als Adresse auf den Rechner selbst werden auch `[::]` und die Formen von `127.0.0.0/8` in IPv6. Der Hinweis dazu hat „Adresse kopieren“ und „Schliessen“.

### Hinweise (Ticket 69)

- Bricht ein Gast ab, verschwinden „wartet“, „fertig“ und API-Fehler, die keine verbundene Seite mehr zeigt; nach dem Verbinden kommen die, die eine Seite noch zeigt.
- Die Kurzmeldung „Aufgabe erfasst auf …“ bekommt der steuernde Gast nur für Tabs, die er sieht, nicht für den Aufgaben-Tab. „+N weitere Aufgaben erfasst“ zählt sie nicht mit.
- „Zuhause ist nicht erreichbar“ ist eine eigene Karte der Oberfläche. Lange Texte in Hinweisen für einen Gast kürzt der Gastgeber auf 8192 Zeichen.

### Wachhalten und Schliessen (Ticket 70)

- Der Gast sieht nur, ob der Rechner wach gehalten wird, ausgesetzt ist oder warum nichts wach hält, nicht wer ausgesetzt hat. Dazu gibt es den gedämpften Eintrag „dort gescheitert“.
- Zurückholen beendet das Aussetzen nur, wenn ein Gast steuerte. Nach einem gescheiterten Wachhalten durch die Freigabe versucht THub es erst beim nächsten Wechsel des Grunds wieder.
- `powerMonitor` unterscheidet „ohne Akku“ nicht von „am Netzteil“; im Betrieb gilt beides als Netzteil.
- Mit Freigabe holt THub das Fenster bei jedem Schliessen nach vorne, nicht nur ein minimiertes. Nach einer Anfrage von Windows zum Abmelden oder Herunterfahren schliesst THub 30 Sekunden lang ohne Rückfrage; kommt das Ende nicht, war es abgebrochen, und THub fragt wieder. Bekannte Grenze von vorher: Der Kern bleibt nach einem abgebrochenen Herunterfahren eingefroren, bis THub neu startet.

### Probelauf mit echtem Cloudflare (Ticket 72)

Der Probelauf in einem neuen, kostenlosen Konto (Netz mit eigenem DNS-Server im LAN, ohne Proxy) ging bis „verbunden“, zeigte aber drei Abweichungen beim Warten auf die erste Antwort; Befunde im [Spike](../spikes/fernsteuerung.md#offen-bis-zum-probelauf-ticket-72) und in Ticket 72. Geändert ist deshalb:

- **Warten bis zu 45 Minuten statt zwei**, mit dem Hinweis, dass Cloudflare die neue Adresse bereitstellt und das bei einem neuen Konto bis zu einer halben Stunde dauern kann. Begründung: Die neue Adresse kannte der öffentliche DNS von Cloudflare erst nach rund 7 Minuten (mit Aussetzern bis rund 23 Minuten), der DNS des lokalen Netzes bis rund 30 Minuten nach dem Hochladen nicht.
- **Erst DNS über HTTPS, dann der Vermittler:** THub fragt einen neuen Namen zuerst bei `cloudflare-dns.com` (JSON, über `fetch` der Session wie die übrigen Aufrufe, also mit Proxy), alle 10 Sekunden, bis er drei Mal hintereinander auflöst; erst dann fragt es den Vermittler und damit den DNS des Netzes, alle 3 Sekunden. Kennt der DNS des Netzes die Adresse trotzdem nicht, fragt es nur jede Minute. Ist DNS über HTTPS zwei Minuten lang nicht erreichbar, fragt es den Vermittler direkt, jede Minute. Nicht bei der schon eingerichteten Adresse (Aktualisieren) und nicht bei einer IP-Adresse. Begründung: Die frühen Fragen von THub (alle 3 Sekunden ab Sekunde 0) liessen den DNS des Netzes „gibt es nicht“ merken (negatives Caching; das SOA von `workers.dev` nennt 1800 Sekunden).
- **Ab dem Freischalten ohne Cloudflare-Schlüssel**, statt ihn bis nach dem Speichern zu behalten (oben Schritt 6): Der Versuch mit dem Schlüssel endet dort; das Warten braucht nur Adresse und Zugangsschlüssel.
- **Geänderte Entscheidung „erst nach der ersten Antwort speichern“:** Ändert der neue Vermittler den eingerichteten (erstes Einrichten, Ersetzen, Neu einrichten), speichert THub ihn nach dem Freischalten als „wartet auf die erste Antwort“ (`pendingRelay` in `fernsteuerung.json`, Zugangsschlüssel verschlüsselt wie die übrigen Geheimnisse); eingerichtet ist er erst mit der ersten Antwort. Begründung: Der neue Versuch im Probelauf verlangte den Schlüssel noch einmal, obwohl nur Warten und Speichern fehlten; Cloudflare zeigt einen Schlüssel nur einmal, und der Nutzer hatte ihn nicht mehr. So übersteht das Warten „Abbrechen“ (es hält nur das Warten an; „Weiter warten“), das Schliessen der Einstellungen und einen Neustart von THub, nach dem es von selbst weiterwartet, wenn es beim Beenden lief. Ein angehaltenes Warten (abgebrochen oder gescheitert) steht als `paused` in der Datei und bleibt nach einem Neustart angehalten (Nacharbeit nach dem Review): Sonst ersetzte ein wartender aus „Ersetzen“ später ohne Zutun den eingerichteten samt Kopplungen. Ein neuer Versuch mit Schlüssel im selben Konto benutzt den wartenden weiter, auch nach einem Neustart. Beim Aktualisieren steht schon alles gespeichert; dort wartet THub nur im Arbeitsspeicher und vergisst einen älteren wartenden, der den eingerichteten sonst nach einem Neustart ersetzte.
- **„Vermittler vergessen“** entfernt auch den wartenden und steht deshalb auch dann da, wenn nur er existiert. Ebenso beendet jedes andere Einrichten eines Vermittlers (etwa beim Koppeln übernommen) das Warten, auch noch während des Speicherns; sonst ersetzte der wartende ihn. Lässt sich sein Zugangsschlüssel beim Start nicht lesen, fällt er weg.
- **Ersetzen erst nach dem Verschlüsseln** (Nacharbeit nach dem Review): Den bisherigen Vermittler vergisst `configure` mit `replace` erst, wenn der neue Zugangsschlüssel verschlüsselt ist. Scheitert das, bleiben der bisherige eingerichtet und der wartende gespeichert.
- **Grund in Ausgabe und Ansicht:** Die Frage an den Vermittler nennt, warum keine Antwort kam (Name nicht auflösbar, keine Verbindung, TLS, HTTP-Status ohne Antwort des Vermittlers); das Warten schreibt jeden neuen Grund in die Ausgabe (mit dem Fehler des Netzes bzw. dem Status von DNS, nie mit einem Schlüssel) und zeigt ihn im Bereich in einem Satz, dazu „andere Version“, „Zugang abgelehnt“, „Uhr“ und die Gründe von DNS. „Vermittler antwortet nicht“ nennt den letzten.
- **„Schlüssel ungültig“** sagt, dass Cloudflare einen Schlüssel nur einmal anzeigt und ein neuer über „Schlüssel bei Cloudflare erstellen“ schnell gemacht ist.

### Sicherheitsprüfung (Ticket 72)

Die Prüfung über die Tickets 62 bis 71 (Vorgehen von `/security-review`, in zwei Teilen) fand keinen Befund mit hoher Zuversicht. Diese Grenzen des Entwurfs bleiben bewusst; das Handbuch beschreibt sie für den Nutzer:

- Wer die Adresse des Vermittlers kennt, kann über `/join` Anfragen erzeugen, die vom Tageslimit zählen, und einen offenen Raum mit zwanzig falschen Codes schliessen (oben unter „Koppeln“ → „Schutz“). Ob halb geschlossene Verbindungen über `/join` das Durable Object bis zu seiner Höchstzahl an Verbindungen füllen können, ist auch nach dem Probelauf weiter offen ([Spike](../spikes/fernsteuerung.md#offen-bis-zum-probelauf-ticket-72)).
- Ein entfernter oder verlorener Rechner kennt den Zugangsschlüssel weiter (oben unter „Verlorenes Gerät“).
- Ein Proxy, der TLS aufbricht, sieht den Zugangsschlüssel. Spielt er eine Anmeldung innert fünf Minuten erneut ab, verdrängt er den Rechner bis zum nächsten Aufwachen („ersetzt“); mitlesen kann er nicht, weil Noise KK Ende zu Ende verschlüsselt.
- Beim Koppeln beweist der Gast nicht, dass ihm sein Ed25519-Schlüssel gehört. Das erlaubt höchstens, die Kopplung eines anderen Gasts zu stören, und nur mit Code und „Erlauben“ am Gastgeber.
- Ob ein Gast steuert, sagt der Gastgeber; ein bösartiger Gastgeber kann deshalb auch einem nur zuschauenden Gast Text in die Zwischenablage legen.
- Text, der nur `CanIncludeInClipboardHistory = 0` trägt, gilt nicht als vertraulich; erkannt werden `ExcludeClipboardContentFromMonitorProcessing`, `Clipboard Viewer Ignore` und `CanUploadToCloudClipboard = 0`, wie Passwortmanager sie setzen.
