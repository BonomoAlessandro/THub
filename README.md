# THub

THub ist ein Terminal-Fenster für Windows mit Tabs. Es merkt sich alle Terminals über jeden Neustart hinweg und versteht [Claude Code](https://claude.com/claude-code): Am Tab siehst du, ob Claude gerade arbeitet, auf dich wartet oder fertig ist, und nach einem Neustart geht die Claude-Session im selben Tab weiter. Ohne Claude Code ist THub ein schlichtes Terminal-Fenster mit Tabs.

## Was THub kann

- **Mehrere Terminals in einem Fenster.** PowerShell 7, Windows PowerShell, Eingabeaufforderung (cmd), Git Bash und WSL; THub erkennt selbst, was installiert ist.
- **Alles kommt zurück.** Beim nächsten Start sind alle Tabs wieder da, mit Namen, Shell und dem zuletzt benutzten Ordner. Der frühere Inhalt steht ausgegraut darüber.
- **Claude Code ohne Einrichtung.** Du tippst wie gewohnt `claude`. THub erkennt die Session, zeigt ihren Status am Tab und setzt sie nach einem Neustart fort. Deine `~/.claude/settings.json` bleibt unberührt.
- **Hinweise unten rechts.** Wenn Claude in einem anderen Tab auf dich wartet oder fertig ist, und wenn eine Antwort offene Fragen an dich enthält. Ein Klick springt in den Tab.
- **Verbrauch im Blick.** In jedem Claude-Tab zeigt ein Balken unten im Fenster (bzw. der Fuss der Seitenleiste) das Modell mit seinem Effort-Level, den Verbrauch deiner Session und deiner Woche mit Reset und was die Session über die API gekostet hätte, mit mehreren Claude-Konten auch das Konto. Er ersetzt in THub Claudes eigene Statuszeile.
- **Aufgaben über Claude.** Sag in einer Claude-Session in THub „Bis Freitag muss ich noch …“, und THub merkt sich die Aufgabe mit Frist und einem oder mehreren Terminen („Erinnere mich am Montag und am Mittwoch an …“). Zu jedem Termin und zur Frist erinnert THub mit einem Hinweis im Fenster und einer Windows-Benachrichtigung („Erledigt“, „Später“, „Öffnen“); auf Wunsch startet THub dafür mit Windows. Der Knopf „Aufgaben“ zeigt, wie viele Aufgaben überfällig oder heute fällig sind, und öffnet einen eigenen Tab: links die Übersicht nach Zeit oder nach Liste zum Überblicken, Abhaken und Bearbeiten (Löschen mit „Rückgängig“), rechts Claude zum Erfassen.
- **Rechner wach halten.** Ein Schalter neben dem Zahnrad verhindert den Energiesparmodus, solange THub läuft, wahlweise auch das Ausschalten des Bildschirms. Er bleibt über einen Neustart von THub eingeschaltet.
- **Fernsteuerung zwischen Rechnern.** Vom Notebook aus siehst und steuerst du die Tabs und Claude-Sessions von THub auf deinem Rechner zuhause, über einen kleinen Vermittler in deinem eigenen, kostenlosen Cloudflare-Konto, den THub selbst einrichtet; wie das geht, steht im [Handbuch](docs/handbuch.md#fernsteuerung).
- **Schnell bedienbar.** Die Tabs stehen oben in einer Tab-Leiste oder, wenn du es in den Einstellungen wählst, links in einer Seitenleiste, die du breiter oder schmaler ziehst oder auf Symbolbreite zuklappst. Tabs umbenennen, per Ziehen umsortieren und zu Gruppen zusammenfassen, duplizieren, schliessen und wieder öffnen. Eine Befehlspalette mit Suche über alle Tabs. Ein Standardordner für neue Terminals, helles und dunkles Design.

## Installieren

THub läuft unter Windows 10 und 11 (64 Bit). Claude Code ist optional.

Den Installer baust du selbst; dafür brauchst du [Node.js](https://nodejs.org/) (getestet mit Version 24) und Git:

```powershell
git clone https://github.com/BonomoAlessandro/THub.git
cd THub
npm install
npm run dist
```

Danach liegt der Installer unter `release\THub Setup <Version>.exe`. Er ist nicht signiert; Windows zeigt deshalb beim ersten Start eine SmartScreen-Warnung („Weitere Informationen“ → „Trotzdem ausführen“). Für den eigenen Benutzer braucht die Installation keine Administratorrechte.

Welche Version installiert ist, steht unten in den Einstellungen; ein Klick darauf kopiert sie, etwa für eine Fehlermeldung. Was sich je Version geändert hat, steht im [CHANGELOG](CHANGELOG.md).

## Verwenden

1. **Terminal öffnen:** `+` rechts neben den Tabs (bzw. oben in der Seitenleiste) öffnet ein Terminal im Standardordner. Der Pfeil daneben bietet die anderen Shells und die zuletzt benutzten Ordner an.
2. **Tabs ordnen:** Ein Doppelklick oder `F2` benennt einen Tab um, ein Rechtsklick öffnet sein Menü (Duplizieren, Ordner im Explorer öffnen, Pfad kopieren, Schliessen), und mit der Maus lässt er sich an eine andere Stelle ziehen; kurz auf einem anderen Tab verweilt, bilden beide eine Gruppe.
3. **Einstellen:** Das Zahnrad oben rechts öffnet die Einstellungen: Standardordner, Standard-Shell, Design, Tabs oben oder links, Schriftgrösse und Hinweise.
4. **Claude starten:** In einem Tab `claude` tippen. Am Tab zeigt dann ein Symbol, was los ist:

   | Symbol | Bedeutung |
   |---|---|
   | violetter Stern, dreht sich | Claude arbeitet |
   | oranger Punkt mit Ring | Claude wartet auf dich, etwa auf eine Freigabe |
   | blauer Punkt | im Tab laufen noch Prozesse, etwa ein Dev-Server |
   | grüner Punkt | Claude ist fertig geworden, während du woanders warst |
   | graues Pause-Symbol | die Session wird beim Öffnen des Tabs fortgesetzt |

5. **Einfach schliessen:** Fenster zu, Rechner aus. Beim nächsten Start ist alles wieder da: Der zuletzt aktive Claude-Tab läuft gleich weiter, die anderen beim ersten Anklicken.

### Die wichtigsten Tastenkürzel

| Kürzel | Wirkung |
|---|---|
| `Ctrl+Shift+T` | neues Terminal |
| `Ctrl+Shift+W` | Tab schliessen (fragt nur nach, wenn noch etwas läuft) |
| `Ctrl+Shift+Z` | zuletzt geschlossenen Tab wieder öffnen |
| `Ctrl+Tab`, `Ctrl+1` … `9` | Tab wechseln |
| `Ctrl+Shift+P` | Befehlspalette |
| `Ctrl+Shift+A` | Aufgaben-Tab öffnen |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | kopieren / einfügen (oder Rechtsklick ins Terminal) |
| `Ctrl` + Klick | Link im Browser öffnen |

Alle Kürzel zeigt THub selbst an: Befehlspalette → „Tastenkürzel anzeigen“.

## Mehr dazu

- [Handbuch](docs/handbuch.md): die ganze Bedienung, alle Tastenkürzel, wie THub mit Claude Code zusammenarbeitet, bekannte Grenzen
- [Aufbau und Entwicklung](docs/entwicklung.md): Architektur, Tests, Entwicklung und Testmodus
- [Spezifikation](docs/specs/termhub-v2.md) und [Tickets](docs/tickets/README.md)

## Entwickeln

```powershell
npm install
npm start              # bauen und starten (eigener Datenordner, berührt eine installierte THub nicht)
npm test               # Unit- und Kern-Tests
npm run test:shells    # Tests mit den echten Shells
```

Details in [docs/entwicklung.md](docs/entwicklung.md).
