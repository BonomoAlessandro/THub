# 70 – Freigegebenen Rechner wach halten, einschlafen lassen, Rückfrage beim Schliessen

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 67
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07. Wunsch des Nutzers in der Befragung: Der freigegebene Rechner bleibt automatisch wach, aber vom steuernden Rechner aus lässt er sich einschlafen lassen.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 83 bis 88; Abschnitte „Wachhalten“, „Schliessen“, „Oberfläche“ (Umschalter)

## Ziel

Ein freigegebener Rechner schläft nicht von selbst ein, ein Notebook nur am Netzteil nicht. Brauche ich ihn nicht mehr, beende ich das Wachhalten vom steuernden Rechner aus, und Windows lässt ihn nach der üblichen Zeit einschlafen. Schliesse ich THub auf einem freigegebenen Rechner, fragt es kurz nach.

```
┌ Zuhause ▾ ───────────────────┐     ┌ Zuhause einschlafen lassen? ────────────────────┐
│   Dieser Rechner             │     │ Zuhause schläft nach der dort eingestellten     │
│ ✓ ● Zuhause · 1 wartet       │     │ Zeit ein, auch wenn Claude noch arbeitet oder   │
│      ☑ Wach halten           │     │ du gerade steuerst. Aufwecken geht von hier     │
│   ○ Büro · nicht erreichbar  │     │ aus nicht.                                      │
└──────────────────────────────┘     │               [Abbrechen]  [Einschlafen lassen] │
                                     └─────────────────────────────────────────────────┘
```

## Was gebaut wird

1. **Wirksame Stufe** im Workspace-Kern: die höhere aus zwei Gründen, gemeldet an den Port Wachhalten wie heute.
   - **Von Hand:** Schalter und Stufe wie heute.
   - **Durch die Freigabe:** „nur Rechner“, wenn die Freigabe an ist, ihre Einstellung „Rechner wach halten, solange die Freigabe an ist“ an ist (Vorgabe) und der Rechner am Netzteil hängt oder keinen Akku hat.
2. **Port Energie** (erweitert): am Netzteil, auf Akku oder ohne Akku, mit Meldung bei Wechsel, und ob nach dem Aufwachen jemand den Rechner benutzt hat (Leerlaufzeit von Windows kürzer als die Zeit seit dem Aufwachen); Einschlafen und Aufwachen gibt es seit Ticket 62. Im Betrieb `powerMonitor` von Electron. Im Testmodus einstellbar über `THUB_TEST_POWER=ac|battery`.
3. **Aussetzen durch einen Gast:** hebt beide Gründe sofort auf, ohne die Einstellungen zu ändern, nur im Arbeitsspeicher. Es geht ohne Steuerung. Es endet, wenn
   - ein Gast „Wach halten“ wieder einschaltet,
   - nach dem nächsten Aufwachen jemand den Rechner benutzt (ein Aufwachen ohne Eingabe zählt nicht: Windows weckt ihn auch für Updates, und danach soll er wieder einschlafen),
   - jemand am Rechner selbst die Steuerung zurückholt,
   - jemand dort das Wachhalten von Hand einschaltet (aus und wieder ein, falls es an ist),
   - die Freigabe ausgeht,
   - THub neu startet.
4. **Umschalter:** bei jedem erreichbaren entfernten Rechner „Wach halten“ mit Häkchen nach der wirksamen Stufe. Ausschalten zeigt die Rückfrage aus der Skizze, Einschalten nicht. Hält ohne Aussetzen nichts den Rechner wach (Notebook auf Akku, Einstellung aus), ist der Eintrag ohne Häkchen und nennt den Grund („auf Akku“ bzw. „dort ausgeschaltet“); er lässt sich dann nicht einschalten.
5. **Anzeige am Rechner selbst:** Der Schalter in der Titelleiste zeigt nur die eigene Wahl. Sein Tooltip nennt zusätzlich „durch die Freigabe wach gehalten“, „auf Akku nicht durch die Freigabe wach gehalten“ bzw. „von Notebook ausgesetzt“.
6. **Bereich „Fernsteuerung“:** die Einstellung aus Punkt 1 unter der Freigabe, mit dem Zusatz „Notebooks nur am Netzteil“.
7. **Fehler** beim Wachhalten durch die Freigabe: derselbe Fehler-Hinweis wie heute, mit einem passenden Satz zur Fernsteuerung. Die Freigabe bleibt an, die Einstellung auch; der nächste Versuch folgt beim nächsten Wechsel des Grunds. Das Wachhalten von Hand verhält sich bei Fehlern wie heute.
8. **Schliessen:** Ist die Freigabe an, fragt THub beim Schliessen des Fensters nach, auch über die Taskleiste: „Dieser Rechner ist für die Fernsteuerung freigegeben. Nach dem Schliessen ist er nicht mehr erreichbar.“ mit „THub schliessen“ und „Abbrechen“. Steuert gerade ein Rechner, nennt sie ihn.
   - Ein minimiertes Fenster stellt THub vorher wieder her und holt es nach vorne.
   - Keine Rückfrage bei Abmeldung, Neustart und Herunterfahren von Windows.
   - Der Installer lässt sich nicht erkennen: Er beendet THub hart oder wie ein Klick auf `×` und wartet gut eine Sekunde. Deshalb sichert THub Zustand und Verlauf schon, wenn die Rückfrage erscheint, ohne etwas einzufrieren; den Verlauf liefern dabei die Spiegel (Ticket 66), weil die Oberfläche eines eben noch minimierten Fensters bis zu Sekunden für ihren Rückstand braucht; nach „Abbrechen“ läuft alles weiter.
   - Antwortet die Oberfläche nicht, schliesst ein zweiter Versuch ohne Rückfrage.
9. **Doku:** Handbuch und `termhub-v2.md`, Abschnitte „Rechner wach halten“ und Beenden, werden in Ticket 72 mit dem Rest geändert; hier `docs/entwicklung.md` (Port Energie, Testmodus).

## Akzeptanzkriterien

- [ ] Kern-Tests mit nachgemachten Ports Wachhalten und Energie: jede Kombination aus von Hand (aus, Rechner, Rechner und Bildschirm), Freigabe, Einstellung und Netzteil/Akku/kein Akku; Wechsel des Netzteils; keine Lücke beim Wechsel des Grunds (nie kurz „aus“, wenn ein Grund bleibt).
- [ ] Tests mit zwei Rechnern: Aussetzen und jedes der sechs Enden; Aufwachen ohne Eingabe beendet es nicht; Aussetzen ohne Steuerung; die Einstellungen des Gastgebers bleiben unverändert; Abbruch der Verbindung ändert das Aussetzen nicht; der Gast sieht Stand und Grund.
- [ ] Fehler: durch die Freigabe ausgelöst und von Hand ausgelöst, je mit dem richtigen Hinweis und der richtigen Einstellung danach.
- [ ] Markup: Eintrag im Umschalter in jedem Zustand, Rückfrage, Tooltips, Rückfrage beim Schliessen mit und ohne steuernden Rechner.
- [ ] Schliessen in der Test-App: ohne Freigabe sofort; mit Freigabe Rückfrage, auch minimiert; THub während der Rückfrage hart beendet: Zustand und Verlauf sind gesichert; Abbrechen lässt alles laufen, Bestätigen sichert Zustand und Verlauf wie heute; nachgemachte Windows-Abmeldung ohne Rückfrage.
- [ ] Zwei Test-Apps über CDP: Zeilen des Testmodus zum Wachhalten beim Einschalten der Freigabe, beim Aussetzen und beim Wiedereinschalten.
- [ ] Ohne Freigabe ist das Wachhalten unverändert; die bisherigen Tests laufen unverändert.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

In Ticket 72: Freigabe an und Rechner bleibt über die eingestellte Zeit wach; aussetzen, einschlafen lassen, von Hand wecken, verbindet sich wieder und bleibt wieder wach; Notebook ohne Netzteil schläft ein.

## Hinweise

- **Ausserhalb dieses Tickets:** sofort schlafen legen, warten, bis Claude fertig ist, aufwecken. Der Nutzer hat das in der Befragung ausdrücklich nicht gewählt.
- **Nie echt:** Agenten stellen keine echte Energie-Anforderung ausserhalb des bestehenden Tests, lassen keinen Rechner einschlafen und ändern keine Energieeinstellungen.
- Fundstellen: `reportKeepAwake` und `keepAwakeFailed` im Workspace-Kern, `src/main/keepAwake.ts`, `src/renderer/tabs/keepAwakeMenu.tsx`, `src/renderer/toasts/keepAwakeErrorText.ts`; Schliessen: `handleWindowEnd` und `onBeforeQuit` in `src/main/main.ts`; Installer `resources/installer/installer.nsh`; Tests `test/workspace/keepAwake.test.ts`, `test/main/keepAwake.test.ts`.
