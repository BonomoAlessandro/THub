# 55 – Deinstaller: auf Wunsch alle Daten löschen

Status: `in Arbeit` · Typ: AFK
Blockiert durch: –
Herkunft: Spezifikation „Mehrere Claude-Konten“ vom 2026-12-03, vierter Schritt der Umsetzung. Die weiteren Claude-Konten liegen im Datenordner von THub und sollen mit dem Entfernen aller THub-Dateien verschwinden.
Spezifikation: [claude-konten.md](../specs/claude-konten.md), User Stories 55 bis 58; Abschnitt „Deinstaller“

## Ziel

Heute lässt der Deinstaller den ganzen Datenordner von THub stehen (Tabs, Verlauf, Aufgaben), damit ein Update oder eine Neuinstallation nichts verliert. Künftig bietet er an, auch alle Daten zu löschen. Dazu gehören die Ordner der weiteren Claude-Konten (Tickets 53 und 54). Der normale Ordner `.claude` bleibt immer unberührt.

```
┌ THub deinstallieren ─────────────────────────────────────────────┐
│ THub wird von diesem Computer entfernt.                          │
│                                                                  │
│ ☐ Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und  │
│   die weiteren Claude-Konten)                                    │
│                                                                  │
│                                   [Deinstallieren]  [Abbrechen]  │
└──────────────────────────────────────────────────────────────────┘
```

## Was gebaut wird

1. **Häkchen im Deinstaller** im eigenen Skript des Installers (`build.nsis.include`): „Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und die weiteren Claude-Konten)“, anfangs aus.
   - Lässt electron-builder (Version im Projekt) kein Häkchen auf einer Seite des Deinstallers zu, ist es eine Rückfrage mit dieser Frage und vorgewähltem „Nein“. Die gewählte Form und den Grund im Ticket festhalten.
2. **Gewählt:** Der Deinstaller löscht den Datenordner der installierten THub ganz (`%APPDATA%\THub`), nach dem Entfernen der Programmdateien.
3. **Nie gelöscht wird:**
   - bei einem Update (`${isUpdated}`, der neue Installer ruft den alten Deinstaller mit `--updated` auf);
   - bei einer stillen Deinstallation (ohne Oberfläche, etwa `/S`);
   - der Ordner `.claude` und alles ausserhalb des Datenordners der installierten THub, auch nicht der Datenordner der Entwicklungs-THub (`THub-dev`).
4. **Läuft THub noch,** verhält sich der Deinstaller wie heute (electron-builder fragt nach dem Beenden); gelöscht wird erst, wenn THub beendet ist. Kann ein Teil nicht gelöscht werden, bleibt er liegen, ohne dass die Deinstallation scheitert.
5. **Doku:** Handbuch (Abschnitt zur Deinstallation, dazu der Hinweis, dass ein Update nie etwas löscht), `docs/entwicklung.md` (Abschnitt zum Installer), Spezifikation von THub 2 (Deinstallation), Changelog (ergänzt der Koordinator).

## Akzeptanzkriterien

- [ ] Test des Skripts (`test/main/`, wie der Test zum Schritt „Mit Windows starten“ aus Ticket 48): Das Häkchen bzw. die Rückfrage steht im Skript, das Löschen steht nur in `${ifNot} ${isUpdated}` und nicht bei einer stillen Deinstallation, es nennt nur den Datenordner der installierten THub, und `build.nsis.include` bindet das Skript ein.
- [ ] `npm run dist` baut den Installer ohne Fehler; der gebaute Deinstaller enthält den Schritt (etwa über die Ausgabe von makensis oder einen Blick in das Skript, das electron-builder erzeugt).
- [ ] Eine echte Deinstallation führt der Agent **nicht** aus (sie entfernte die THub des Nutzers); sie steht in der Abnahme von Hand.
- [ ] Die bisherigen Tests laufen weiter, auch der Schritt „Mit Windows starten“.
- [ ] Handbuch, `docs/entwicklung.md` und Spezifikation von THub 2 beschreiben das Verhalten.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

- [ ] Deinstallieren ohne Häkchen: Der Datenordner bleibt, nach einer Neuinstallation sind Tabs und Aufgaben wieder da.
- [ ] Deinstallieren mit Häkchen: Der Datenordner ist weg, `.claude` ist unverändert.
- [ ] Ein Update über die installierte THub löscht nichts.

## Hinweise

- **Ausserhalb dieses Tickets:** Daten beim Entfernen eines einzelnen Kontos löschen (bleibt laut Spezifikation liegen).
- Die Spielregeln aus [`README.md`](README.md) gelten, besonders: Agenten installieren den Installer nicht über die THub des Nutzers und deinstallieren sie nie; `%APPDATA%\THub` und `%LOCALAPPDATA%\Programs\THub` nicht anfassen.
- Unabhängig von den Tickets 52 bis 54; kann parallel laufen. Weil es nur den ganzen Datenordner löscht, kennt es die Konten nicht.
- Fundstellen:
  - Skript des Installers: `resources/installer/installer.nsh` (Makro `customUnInstall`), eingebunden über `build.nsis` in `package.json`;
  - Befund zum Deinstaller von electron-builder und zu `--updated`: Spezifikation „Aufgaben“, „Weitere Hinweise“ → „Deinstallation“;
  - Test als Vorbild: `test/main/autostart.test.ts`.
