# 81 – Claude per Sprache bedienen

Status: `ready-for-human` · Typ: HITL
Blockiert durch: –
Herkunft: Wunsch des Nutzers vom 2026-12-16: „Ich will einbauen, dass Claude per Sprache verwendet werden kann.“
Spezifikation: noch keine. Je nach Umfang Präzisierungen in [termhub-v2.md](../specs/termhub-v2.md) oder eine eigene Spezifikation wie bei den Aufgaben.

## Ziel

In einem Claude-Tab sprichst du mit Claude, statt zu tippen, ohne weitere Software zu installieren. Claude hört nur zu; THub liest nichts vor.

## Bekannt (Stand 2026-12-16)

Aus der Dokumentation von Claude Code: [Voice dictation](https://code.claude.com/docs/en/voice-dictation.md).

- **Claude Code kann diktieren.** Eingeschaltet wird es mit `/voice` oder dauerhaft in `settings.json` (`"voice": {"enabled": true, "mode": "hold"}`). Es gibt zwei Arten:
  - `hold` (Standard): Leertaste halten, sprechen, loslassen.
  - `tap`: einmal tippen zum Starten, noch einmal zum Senden.

  Die Taste lässt sich in `keybindings.json` ändern (Aktion `voice:pushToTalk`).
- **Windows** wird unterstützt. Die Aufnahme läuft in Claude Code selbst über ein eingebautes Modul, nicht im Terminal. Unter Windows braucht es kein SoX und keine andere Software.
- **Voraussetzung:** Anmeldung mit einem claude.ai-Konto (`/login`). Mit API-Schlüssel, Bedrock oder Vertex geht es nicht. Die Umwandlung in Text läuft über Anthropic und zählt nicht gegen die Limits.
- **Sprache:** Es gilt die Einstellung `language` von Claude Code; leer heisst Englisch. Deutsch (`de`) wird unterstützt.
- **Terminal:** `hold` erkennt das Halten an der Tastenwiederholung, die das Terminal schickt. Ob das in THub (xterm.js über node-pty) zuverlässig klappt, ist ungeprüft; sonst bleibt `tap`.
- **Vorlesen:** Claude Code liest Antworten nicht vor. Windows hat eine eingebaute Sprachausgabe (SAPI bzw. `Windows.Media.SpeechSynthesis`), die THub ohne weitere Software nutzen könnte, auch auf Deutsch, sofern die Stimme installiert ist.
- **THub-spezifisch:**
  - Jedes Claude-Konto in THub hat seinen eigenen Konfigurationsordner. `voice` und `language` gelten deshalb pro Konto, auch für den Claude im Aufgaben-Tab.
  - Agenten können das nicht echt prüfen: kein echtes Claude, kein echtes Mikrofon, keine echte Anmeldung (Spielregeln). Der erste Versuch ist deshalb Sache des Nutzers.

## Vorschläge

| | Vorschlag | Aufwand |
|---|---|---|
| A | **Nur ausprobieren:** In einem Claude-Tab in THub `/voice` einschalten und mit `hold` und `tap` sprechen. Klappt es, braucht THub vielleicht gar nichts. | keiner |
| B | **Einstellung in THub:** In den Einstellungen „Diktat in Claude“ an/aus, Art (`hold`/`tap`) und Sprache (Deutsch). THub schreibt das in die `settings.json` aller Konten, auch neuer, statt dass du es pro Konto mit `/voice` und `/config` einstellst. | klein |
| C | **Sichtbar machen:** Ein Mikrofon-Knopf im Fuss der Seitenleiste bzw. im Verbrauchsbalken startet das Diktat im angezeigten Claude-Tab (wie `tap`). Am Tab steht, solange Claude zuhört. | mittel; wie THub das Zuhören erkennt, ist offen |
| D | ~~**Vorlesen:** THub liest Claudes Antwort mit der Sprachausgabe von Windows vor, wenn Claude fertig ist, abschaltbar pro Tab oder ganz, mit einem Knopf zum Anhalten. Mit „Offene Punkte“ etwa nur die Zusammenfassung und die Fragen.~~ Entfällt (Entscheidung vom 2026-12-16). | – |
| E | **Eigenes Diktat in THub,** unabhängig von Claude Code, etwa für normale Terminals oder ohne claude.ai-Konto, über die Spracherkennung von Windows. | gross; Qualität und Deutsch ungewiss |

Empfehlung: zuerst A, dann B. C je nach Ergebnis und Wunsch. E nur, wenn A nicht reicht.

## Offene Fragen

- Ergibt A, dass `hold` in THub nicht geht? Dann klärt ein Folgeticket, ob THub die Tastenwiederholung anders weitergeben muss, oder es bleibt bei `tap`.
- Welche Vorschläge kommen, und in welcher Reihenfolge? Daraus werden eigene AFK-Tickets, wie bei Ticket 74.

## Entscheidungen

- **2026-12-16: Claude hört nur zu.** Es geht um das Diktat; THub liest Antworten nicht vor. Vorschlag D entfällt.
