# 93 – Android-App: echter Vermittler, Handbuch, Abnahme auf dem Handy

Status: `ready-for-human` · Typ: HITL
Blockiert durch: 91, 92
Herkunft: Spezifikation „App fürs Android-Handy“ vom 2026-12-24.
Spezifikation: [android-app.md](../specs/android-app.md), alle User Stories; „APK“, „Was bleibt“

## Ziel

Die App läuft auf dem echten Handy über den echten Vermittler, ist beschrieben und auf ihre Sicherheit geprüft.

## Was gebaut wird

1. **Vermittler aktualisieren** (der Nutzer gibt den Schlüssel von Cloudflare selbst ein, der Agent wertet die Ausgabe aus): von Version 1 auf 2, mit demselben Namen, ohne neue Migration. Bestehende Kopplungen zwischen Rechnern bleiben gültig, auch mit einem Rechner, auf dem noch THub 0.14.0 läuft.
2. **Echte APK:** Der Nutzer führt `npm run app:apk` aus; dabei entsteht sein eigener Schlüssel zum Unterschreiben. Er lädt die Datei aufs Handy und installiert sie.
3. **Stand der Entwickler-Verifizierung** bei Google nachlesen: Gilt sie inzwischen in der Schweiz bzw. im Land des Nutzers, und was heisst das für das Installieren und Aktualisieren von Hand? Handbuch und Spezifikation entsprechend anpassen.
4. **Messen im Alltag:** Zeit bis zum Echo im Mobilfunk, Nachrichten eines Tages mit dem Handy im Hintergrund gegen das Tageslimit, Akku.
5. **Sicherheitsprüfung:** `/security-review` über alle Änderungen der Tickets 85 bis 92, dazu gezielt: Was erreicht ein gesperrtes, ein entferntes und ein gestohlenes Handy? Was steht in APK, Protokoll von Android, Benachrichtigungen und Datenordner? Welche fremden Pakete stecken in der APK, in welcher Version?
6. **Doku:**
   - **Handbuch**, neuer Abschnitt „App fürs Android-Handy“: APK bauen, aufs Handy laden und installieren, mit den Hinweisen von Android und dem Weg über `adb`; aktualisieren; Schlüssel zum Unterschreiben sichern; koppeln; freischalten; mitsehen und steuern; Hinweise und Akku; **verlorenes Handy** (an einem Rechner entfernen; unterwegs ohne Rechner den Vermittler bei Cloudflare löschen); was als Risiko bleibt; Grenzen.
   - Geändert: Abschnitt „Fernsteuerung“ und „verlorenes Gerät“, README mit einem Satz und Verweis, Datenschutz-relevante Stellen.
   - `docs/abnahme.md`: die Prüfliste unten und die der Tickets 84 bis 92.
   - `android-app.md`: was die Umsetzung anders gemacht hat.
7. **Auslieferung** auf Wunsch des Nutzers: Version erhöhen, Changelog, Tag, Installer und APK aus demselben Stand.

## Akzeptanzkriterien

- [ ] Alle 26 User Stories der Spezifikation sind einem Test oder einem Punkt der Abnahme zugeordnet; die Liste steht in den Hinweisen aus der Umsetzung.
- [ ] Befunde der Sicherheitsprüfung sind behoben oder begründet.
- [ ] Handbuch, Spezifikationen, Abnahme und README beschreiben das Verhalten.
- [ ] Ohne gekoppeltes Handy ändert sich an THub nichts ausser der Zeile zur neuen Version des Vermittlers.
- [ ] Im Repository stehen kein Schlüssel zum Unterschreiben, keine echte Adresse und kein Gerätename; keine APK ist eingecheckt.
- [ ] Typecheck, `npm test`, `npm run test:relay`, `npm run test:shells`, `npm run test:app` und der Build sind grün.

## Abnahme von Hand

- [ ] **A1** Vermittler aktualisieren; zwei Rechner sind danach ohne neues Koppeln wieder verbunden. (T86)
- [ ] **A2** APK bauen, aufs Handy laden, installieren; später eine höhere Version darüber installieren, die Kopplung bleibt. (T87)
- [ ] **A3** Koppeln mit gleicher Prüfzahl; einmal am Rechner ablehnen. (T88)
- [ ] **A4** Freischalten mit Finger und mit Displaysperre; nach gut fünf Minuten im Hintergrund wieder gesperrt. (T89)
- [ ] **A5** Unterwegs im Mobilfunk: Tabs ansehen, Claudes Frage beantworten, einen Auftrag diktieren. (T90, T91)
- [ ] **A6** Zwischen WLAN und Mobilfunk wechseln, während ein Tab offen ist: Er geht von selbst weiter. (T90)
- [ ] **A7** Zurück am Rechner: Steuerung und Grösse der Terminals stimmen wieder. (T91)
- [ ] **A8** Hinweis mit ausgeschaltetem Bildschirm, nach einer Nacht und auf dem Sperrbildschirm ohne Tab-Namen. (T92)
- [ ] **A9** Das Handy am Rechner entfernen: Die App ist sofort draussen und kommt auch nach einem Neustart nicht mehr zum Vermittler. Danach neu koppeln. (T88)
- [ ] **A10** Einen Tag lang benutzen: Akku und Nachrichten notieren. (T92)

## Hinweise

- Den Schlüssel von Cloudflare gibt der Nutzer selbst in THub ein, nie in einen Chat oder eine Datei. Agenten rufen die API von Cloudflare nie auf.
- Den Schlüssel zum Unterschreiben fasst der Agent nicht an.
- Das Repository ist öffentlich: keine echten Adressen, Rechner- oder Gerätenamen in Befunden und Bildern.
- Gehört der Rechner einer Firma, die Freigabe fürs Handy vorher mit der IT klären.
