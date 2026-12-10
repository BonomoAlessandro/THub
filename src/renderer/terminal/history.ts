// Verlauf eines Terminals: serialisieren zum Sichern, ausgegraut wiederherstellen nach einem Neustart.
// Seit Ticket 66 stehen die Texte in src/shared/terminalText.ts, weil der Spiegel im Hauptprozess dieselben schreibt.

export {
  dimmed,
  HISTORY_LINES,
  noticeBeforeStart,
  restoredHistory,
  separator,
  serializeHistory,
  startArea,
} from '../../shared/terminalText';
