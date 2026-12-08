# 69 – Hinweise von allen Rechnern

Status: `ready-for-agent` · Typ: AFK
Blockiert durch: 67
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), User Stories 46 und 78 bis 82; Abschnitte „Hinweise“, „Was der Gast bekommt und darf“ (Aufgabe erfasst)

## Ziel

Wird Claude zuhause fertig oder wartet es auf mich, erscheint der Hinweis auch auf dem Notebook, egal, welchen Rechner es gerade zeigt. Ein Klick führt direkt in den richtigen Tab. Was ich auf einer Seite erledige, ist auf beiden erledigt.

```
                          ┌──────────────────────────────────────┐
                          │ ● Wartet auf dich                  × │
                          │ Zuhause · projekt                    │
                          │ Zum Tab wechseln →                   │
                          └──────────────────────────────────────┘
```

## Was gebaut wird

1. **Welche Hinweise ein Gast bekommt:** „wartet“, „fertig“, API-Fehler und offene Punkte eines Tabs, Meldungen zum gescheiterten Wechsel des Kontos eines Tabs und der Fehler beim Wachhalten. Nie Erinnerungen, Sammelhinweise, „Aufgabe gelöscht“, „Aufgaben nicht lesbar“, übrige Meldungen zu Konten und Hinweise des Aufgaben-Tabs.
2. **Gemeinsam geführt:** Der Kern des Gastgebers führt jeden Hinweis einmal und schickt die erlaubten an alle verbundenen Gäste, auch an solche, die nur im Hintergrund verbunden sind. Wegklicken, Öffnen und Ablaufen gelten für alle Seiten. Wegklicken und Anhalten gehen ohne Steuerung, aber nur für Hinweise, die dieser Gast bekommt: Die Kennungen sind fortlaufend, und mit einer erratenen liesse sich sonst eine Erinnerung quittieren oder der Aufgaben-Tab öffnen.
3. **Einstellung je Seite:** Jeder Gast meldet, ob bei ihm „Hinweise im Fenster“ an ist. Der Kern erzeugt Hinweise, sobald es mindestens eine verbundene Seite will, den eigenen Rechner eingeschlossen; jede Seite zeigt sie nach ihrer eigenen Einstellung. Schaltet der eigene Rechner sie aus, bleiben sie für einen Gast bestehen, der sie will.
   - „Offene Punkte“ richtet sich weiter nach dem Gastgeber, weil dessen THub die Anweisung an Claude gibt.
4. **Countdown von „fertig“:** Er läuft, solange das Fenster mindestens einer Seite sichtbar ist, die Hinweise zeigt, und steht, solange auf irgendeiner Seite die Maus auf dem Hinweis ist. Verschwindet diese Seite (Abbruch), zählt ihre Maus nicht mehr. Die Seiten zeigen dieselbe Restzeit, auch wenn ihre Uhren verschieden gehen.
5. **Anzeige beim Gast:** im selben Stapel wie die eigenen Hinweise, in der Reihenfolge des Eintreffens, mit dem Namen des Rechners vor dem Tab. Bei einer Gruppe steht wie lokal deren Name dabei. Die Lage über der Eingabe (Tickets 32 und 35) richtet sich nach dem gerade gezeigten Terminal, auch dem eines entfernten Rechners.
6. **Klick:** schaltet auf den Rechner um, übernimmt die Steuerung und zeigt den Tab. Hinweise ohne Tab (Fehler beim Wachhalten, gescheiterter Wechsel des Kontos) schliesst ein Klick nur; sie erscheinen wie lokal unabhängig von „Hinweise im Fenster“. Am zuschauenden eigenen Rechner holt ein Klick auf einen Hinweis zu einem Tab die Steuerung zurück (Ticket 61). Ist er inzwischen nicht mehr erreichbar, sagt THub das, statt umzuschalten.
7. **Abbruch:** Hinweise eines nicht mehr erreichbaren Rechners verschwinden; nach dem Verbinden kommen die, die noch stehen.
8. **Eigene Hinweise** erscheinen auch, während das Fenster einen entfernten Rechner zeigt.
9. **Aufgabe erfasst:** Erfasst Claude beim Gastgeber eine Aufgabe, bekommt der steuernde Gast die Kurzmeldung „Aufgabe erfasst auf Zuhause“ mit dem Titel, ohne Liste, Termin, Klick und Knöpfe. Am Gastgeber erscheint sie wie heute. Andere Gäste bekommen nichts.
10. **Doku:** `docs/entwicklung.md`; `termhub-v2.md` verweist bei den Hinweisen auf die Fernsteuerung.

## Akzeptanzkriterien

- [ ] Tests mit zwei und drei Rechnern:
  - jede erlaubte Art kommt beim Gast an, keine andere; nichts davon enthält Text einer Aufgabe ausser dem Titel in der Kurzmeldung;
  - Wegklicken auf jeder Seite, Öffnen auf jeder Seite, Ablaufen;
  - angeschaut durch die steuernde Seite entfernt den Hinweis überall, durch eine zuschauende nicht;
  - Einstellung in allen vier Kombinationen, auch während ein Hinweis steht;
  - Countdown: eigener Rechner gesperrt und Gast sichtbar, beide unsichtbar, Maus auf einer Seite, Abbruch mit Maus auf dem Hinweis, verstellte Uhr beim Gast;
  - Gast im Hintergrund bekommt Hinweise, aber keine Ausgabe;
  - Abbruch und Verbinden;
  - Wegklicken, Öffnen und Anhalten mit erratenen Kennungen aller übrigen Arten, auch einer Erinnerung: keine Wirkung;
  - Kurzmeldung nur beim steuernden Gast.
- [ ] Ohne verbundenen Gast ist das Verhalten der Hinweise unverändert; die bisherigen Tests laufen unverändert.
- [ ] Markup: Hinweis mit Rechner, mit Rechner und Gruppe, gemischter Stapel, Kurzmeldung eines entfernten Rechners ohne Knöpfe.
- [ ] Zwei Test-Apps über CDP: Meldung des nachgemachten Claude beim Gastgeber, Hinweis beim Gast in der eigenen Ansicht, Klick schaltet um und zeigt den Tab, Hinweis beim Gastgeber weg. Bildschirmfotos hell und dunkel.
- [ ] Typecheck, `npm test` und der Build sind grün.

## Abnahme von Hand

In Ticket 72: einen Auftrag zuhause starten, auf dem Notebook lokal weiterarbeiten und den Hinweis abwarten.

## Hinweise

- **Ausserhalb dieses Tickets:** Windows-Benachrichtigungen zum Claude-Status.
- Fundstellen: `src/main/workspace/toasts.ts` (`ToastBoard`, `setWindowVisible`, `hold`), im Workspace-Kern `notify`, `notifyEnd`, `openToast`, `dismissToast`, `updateSettings`; `ToastSnapshot` und `AccountNotice` in `src/shared/`; Oberfläche `src/renderer/toasts/Toasts.tsx`, `useStackPlacement.ts`, `TaskCapturedNotes.tsx`; Tests `test/workspace/toasts.test.ts`, `openPointsToasts.test.ts`, `taskCaptured.test.ts`.
