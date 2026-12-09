# 72 – Fernsteuerung freischalten: echtes Cloudflare, Handbuch, Abnahme

Status: `ready-for-human` · Typ: HITL
Blockiert durch: 63, 68, 70, 71
Herkunft: Spezifikation „Fernsteuerung zwischen Rechnern“ vom 2026-12-07. Der Nutzer hat entschieden: Cloudflare erst bei der Abnahme, ausliefern erst, wenn alles fertig ist.
Spezifikation: [fernsteuerung.md](../specs/fernsteuerung.md), alle User Stories; „Weitere Hinweise“ → „Nicht belegt“, „Doku anpassen“, „Abnahme von Hand“

## Ziel

Die Fernsteuerung läuft zwischen zwei echten Rechnern über ein echtes Cloudflare-Konto, ist beschrieben und kommt mit dem nächsten Installer.

## Was gebaut wird

1. **Probelauf mit echtem Cloudflare** (der Nutzer gibt den Schlüssel ein, der Agent wertet aus): Einrichten aus der Entwicklungs-THub in einem neuen Konto. Zu klären ist, was die Doku nicht belegt:
   - Reichen die angefragten Berechtigungen für das Auflisten der Konten, und lässt sich die `workers.dev`-Adresse in einem neuen Konto über die API anlegen?
   - Wie lange dauert es bis zur ersten Antwort?
   - Zählt das Gratis-Limit WebSocket-Nachrichten einzeln oder im Verhältnis 20 zu 1, und zählen Alarme des Durable Object mit (bei zwei dauernd verbundenen Rechnern 720 pro Tag)?
   - Ruht das Durable Object bei Cloudflare wie lokal, und bleiben Verbindungen dabei offen?
   - Wie sieht die Ablehnung beim Erreichen des Limits wirklich aus? Nur aus der Doku und, falls es im Alltag passiert; das Limit nicht absichtlich ausschöpfen.
   - Was abweicht, wird behoben, mit Test.
2. **Messen im Alltag:** Zeit von der Taste bis zum Echo über das Internet aus mindestens zwei Netzen, Nachrichten eines Arbeitstags. Reicht eines von beiden nicht, entscheidet der Nutzer über ein Folgeticket (Abstände, Bezahlangebot, direkte Verbindung), bevor ausgeliefert wird.
3. **Freischalten:** Die eine Bedingung aus Ticket 62 fällt weg; die Fernsteuerung gibt es auch in der installierten THub. Ohne eingerichteten Vermittler bleibt sie ohne jede Wirkung.
   - Der Deinstaller nennt bei „alle Daten löschen“ auch die Kopplungen der Fernsteuerung.
4. **Doku:**
   - Handbuch: Abschnitt „Fernsteuerung“ (einrichten mit Bildern der Schritte in Worten, koppeln, umschalten, steuern und zuschauen, Zwischenablage, Hinweise, Wachhalten, Grenzen, Tageslimit und Bezahlangebot, Proxy (eine Anmeldung am Proxy mit Basic geht nicht), verlorenes Gerät, Vermittler bei Cloudflare löschen und dass „Entfernen“ allein den Zugang zum Vermittler nicht entzieht); geändert: Titelleiste, Tastenkürzel, Einstellungen, Rechner wach halten, Beenden, Deinstallation, „Bekannte Grenzen und bewusst weggelassen“.
   - Spezifikation `termhub-v2.md`: Verweise bei Titelleiste, Tastenkürzeln, Wachhalten, Beenden und „Ausserhalb des Umfangs“.
   - `docs/abnahme.md`: die Prüfliste unten. README: ein Satz mit Verweis.
   - `fernsteuerung.md`: was die Umsetzung anders gemacht hat.
5. **Auslieferung** auf Wunsch des Nutzers: Version 0.10.0, Changelog, Tag, Installer nach dem Ablauf in `docs/entwicklung.md`.

## Akzeptanzkriterien

- [ ] Jede Frage aus Punkt 1 ist in `docs/spikes/fernsteuerung.md` beantwortet oder dort als weiter offen genannt, ohne Adresse, Kontokennung oder Schlüssel.
- [ ] Die installierte THub (ungepacktes Paket) zeigt den Bereich „Fernsteuerung“; ohne eingerichteten Vermittler entstehen keine Datei, keine Verbindung und kein Spiegel (Test). Der Text des Deinstallers nennt die Kopplungen (Test).
- [ ] Handbuch, Spezifikationen, Abnahme und README beschreiben das Verhalten.
- [ ] Alle 91 User Stories der Spezifikation sind einem Test oder einem Punkt der Abnahme zugeordnet; die Liste steht in den Hinweisen aus der Umsetzung.
- [ ] `/security-review` über alle Änderungen der Tickets 62 bis 71; Befunde behoben oder begründet.
- [ ] Typecheck, `npm test`, `npm run test:relay`, `npm run test:shells` und der Build sind grün.

## Abnahme von Hand

Mit zwei echten Rechnern, hier „Zuhause“ und „Notebook“:

- [ ] Vermittler in einem neuen Cloudflare-Konto einrichten, nur mit dem Browser und THub. Danach den Schlüssel bei Cloudflare löschen; alles läuft weiter.
- [ ] Koppeln: Prüfzahl vergleichen, einmal ablehnen, dann erlauben.
- [ ] Aus dem Firmennetz, über einen Hotspot und im gleichen WLAN verbinden und tippen.
- [ ] Claude im Vollbild bedienen: Prompt, Rückfrage, Abbrechen, scrollen mit der Maus.
- [ ] Windows zuhause gesperrt, Fenster minimiert: gleich gut.
- [ ] Notebook zuklappen und nach einer Weile aufklappen: verbindet sich von selbst, aktueller Stand.
- [ ] Steuerung mehrmals hin und zurück, beide Bildschirme nebeneinander.
- [ ] In Claude im Vollbild: Rechtsklick fügt den Text vom Notebook ein, `Ctrl` + Klick öffnet den Link auf dem Notebook.
- [ ] Mehrzeiliger Text in PowerShell; `/copy` in Claude; ein Passwort aus dem Passwortmanager kommt nicht auf dem Notebook an.
- [ ] Hinweis von Zuhause, während das Notebook lokal arbeitet; Klick führt in den Tab.
- [ ] Wachhalten: bleibt über die eingestellte Zeit wach; aussetzen, einschlafen lassen, von Hand wecken, wieder erreichbar und wieder wach gehalten. Ein Notebook ohne Netzteil schläft trotz Freigabe ein.
- [ ] THub zuhause schliessen: Rückfrage.
- [ ] Kopplung entfernen, während das Notebook steuert: sofort getrennt.
- [ ] Einen Arbeitstag lang benutzen; Verbrauch in THub und bei Cloudflare vergleichen.
- [ ] Aussehen hell und dunkel: Titelleiste, Umschalter, Balken, Bereich „Fernsteuerung“.

## Hinweise

- **Der Schlüssel von Cloudflare** kommt nie in den Chat, in eine Datei des Projekts oder in eine Umgebungsvariable, die ein Agent liest. Der Nutzer tippt ihn in THub ein.
- Läuft auf einem der Rechner die Freigabe und gehört er einer Firma, klärt der Nutzer das vorher mit der IT.
- Das Repository ist öffentlich: keine echten Adressen, Rechnernamen oder Kontonamen in Befunden und Bildschirmfotos.
