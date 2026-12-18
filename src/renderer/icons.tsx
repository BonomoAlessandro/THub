// Symbole aus dem Prototyp (Strichzeichnungen im 24er-Raster).

export function PlusIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function ChevronIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function GearIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export function FolderIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
    </svg>
  );
}

export function FolderPlusIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 10v6M9 13h6" />
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
    </svg>
  );
}

export function FolderOpenIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

/** Lupe im Suchfeld der Befehlspalette. */
export function SearchIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

export function PencilIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z" />
    </svg>
  );
}

/** Uhr mit Pfeil zurück, für „Zuletzt geschlossen“. */
export function HistoryIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  );
}

/** Kasten mit ×, für „Andere Tabs schliessen“. */
export function CloseOthersIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="m15 9-6 6M9 9l6 6" />
    </svg>
  );
}

/** Schieberegler, für „Einstellungen“ in der Befehlspalette. */
export function SlidersIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 7h-9M14 17H5" />
      <circle cx="17" cy="17" r="3" />
      <circle cx="7" cy="7" r="3" />
    </svg>
  );
}

/** Tastatur, für „Tastenkürzel anzeigen“. */
export function KeyboardIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10" />
    </svg>
  );
}

/** Eine Shell im Pfeil-Menü. */
export function TerminalIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m4 17 6-6-6-6" />
      <path d="M12 19h8" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

/** „Duplizieren“ im Rechtsklick-Menü. */
export function DuplicateIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="14" height="14" x="8" y="8" rx="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      <path d="M15 12v6M12 15h6" />
    </svg>
  );
}

/** „Pfad kopieren“ im Rechtsklick-Menü. */
export function CopyIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="14" height="14" x="8" y="8" rx="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

/** Pfeil nach rechts, etwa in „Zum Tab wechseln →“ auf den Hinweisen. */
export function ArrowRightIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

/** Aufzählung: Symbol des Hinweises mit offenen Punkten aus Claudes Antwort. */
export function ListIcon() {
  return (
    <svg className="ls" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 6h.01M4 12h.01M4 18h.01" />
      <path d="M9 6h11M9 12h11M9 18h11" />
    </svg>
  );
}

/** Typ-Symbol eines normalen Terminals: `>_`. */
export function TerminalTypeIcon() {
  return (
    <svg className="ty" viewBox="0 0 24 24" aria-hidden="true">
      <path d="m5 16 5-4-5-4" />
      <path d="M12 17h7" />
    </svg>
  );
}

/** Pause-Symbol für „pausiert“: zwei gefüllte, abgerundete Balken im 10er-Raster. */
export function PauseIcon() {
  return (
    <svg className="pause" viewBox="0 0 10 10" aria-hidden="true">
      <rect x="1.5" y="1" width="2.6" height="8" rx="0.8" />
      <rect x="5.9" y="1" width="2.6" height="8" rx="0.8" />
    </svg>
  );
}

/** Claude-Stern: ruhend als Typ-Symbol eines Claude-Tabs, rotierend und pulsierend für „arbeitet“. */
export function SparkIcon() {
  return (
    <svg className="spark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" />
    </svg>
  );
}

/** Kaffeetasse: Rechner wach halten, Stufe „nur Rechner“ (Ticket 28). */
export function CoffeeIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10 2v2M14 2v2M6 2v2" />
      <path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" />
    </svg>
  );
}

/** Bildschirm: Rechner wach halten, Stufe „Rechner und Bildschirm“ (Ticket 28). */
export function MonitorIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="20" height="14" x="2" y="3" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

/** Häkchen am gewählten Eintrag eines Menüs. */
export function CheckIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/** Fehler: Kreis mit Ausrufezeichen, etwa am Fehler-Hinweis beim Wachhalten (Ticket 31). */
export function AlertIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4M12 16h.01" />
    </svg>
  );
}

/** Typ-Symbol einer Gruppe (Ticket 36): ein Ordner im Stil von `>_`, gedämpft, solange keiner ihrer Tabs etwas meldet. */
export function GroupTypeIcon() {
  return (
    <svg className="ty" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 19a2 2 0 0 0 2-2V8.5a2 2 0 0 0-2-2h-7.4a2 2 0 0 1-1.66-.9l-.88-1.3A2 2 0 0 0 8.4 3.5H4a2 2 0 0 0-2 2V17a2 2 0 0 0 2 2Z" />
    </svg>
  );
}

/** Ordner mit Pfeil hinein: „In Gruppe „…““ (Ticket 36). */
export function FolderInputIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1" />
      <path d="M2 13h10" />
      <path d="m9 16 3-3-3-3" />
    </svg>
  );
}

/** Ordner mit Pfeil hinaus: „Aus Gruppe nehmen“ (Ticket 36). */
export function FolderOutputIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 7.5V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-1.5" />
      <path d="M2 13h10" />
      <path d="m5 10-3 3 3 3" />
    </svg>
  );
}

/** Zwei getrennte Flächen: „Gruppe auflösen“ (Ticket 36). */
export function UngroupIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="8" height="6" x="5" y="4" rx="1" />
      <rect width="8" height="6" x="11" y="14" rx="1" />
    </svg>
  );
}

/**
 * Haken im Kreis (Ticket 44): der Knopf „Aufgaben“ in der Titelleiste und, als Typ-Symbol (`type`), der ruhende
 * Aufgaben-Tab.
 */
export function TasksIcon({ type = false }: { type?: boolean }) {
  return (
    <svg className={type ? 'ty' : 'i'} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5.5" />
    </svg>
  );
}

/** Fenster mit Bereich rechts, Pfeil hinein: das Claude-Fenster im Aufgaben-Tab einklappen (Ticket 44). */
export function PanelCloseIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M15 3v18" />
      <path d="m8 9 3 3-3 3" />
    </svg>
  );
}

/** Fenster mit Bereich rechts, Pfeil heraus: das Claude-Fenster im Aufgaben-Tab aufklappen (Ticket 44). */
export function PanelOpenIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M15 3v18" />
      <path d="m10 15-3-3 3-3" />
    </svg>
  );
}

/** Fenster mit Bereich links, Pfeil hinein: die Seitenleiste auf Symbolbreite zuklappen (Ticket 77). */
export function SidebarCloseIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
      <path d="m16 15-3-3 3-3" />
    </svg>
  );
}

/** Fenster mit Bereich links, Pfeil heraus: die Seitenleiste aufklappen (Ticket 77). */
export function SidebarOpenIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
      <path d="m14 9 3 3-3 3" />
    </svg>
  );
}

/** Fenster mit Leiste oben: die Tabs in der Tab-Leiste oben zeigen (Ticket 80, Befehlspalette). */
export function TabBarLayoutIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M3 9h18" />
    </svg>
  );
}

/** Fenster mit Leiste links: die Tabs in der Seitenleiste zeigen (Ticket 80, Befehlspalette). */
export function SidebarLayoutIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
    </svg>
  );
}

/** Papierkorb: eine Aufgabe löschen (Ticket 46), auch im Hinweis „gelöscht“. */
export function TrashIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

/** Drei Punkte: das Menü am Kopf einer Liste (Ticket 46). */
export function MoreIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </svg>
  );
}

/** Glocke: eine Erinnerung an eine Aufgabe (Ticket 47). */
export function BellIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
/** Fähnchen vor der Frist einer Aufgabe; die Glocke steht vor dem Termin. */
export function FlagIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 22V4s1-1 4-1 5 2 8 2 4-1 4-1v11s-1 1-4 1-5-2-8-2-4 1-4 1" />
    </svg>
  );
}

/** Freigabe der Fernsteuerung (Ticket 64): Bildschirm mit Wellen wie beim Übertragen auf einen anderen Bildschirm. */
export function ShareIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" />
      <path d="M2 12a9 9 0 0 1 8 8M2 16a5 5 0 0 1 4 4M2 20h.01" />
    </svg>
  );
}

/** Notebook: zu einem anderen Rechner wechseln (Ticket 65, Befehlspalette). */
export function LaptopIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect width="16" height="11" x="4" y="4" rx="1.5" />
      <path d="M2 19h20" />
    </svg>
  );
}

/** Mikrofon: Sprach-Knopf neben Claudes Eingabe (Ticket 81). Kapsel, Bügel und ein kurzer Fuss ohne Standplatte. */
export function MicIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="8.25" y="2.5" width="7.5" height="12" rx="3.75" />
      <path d="M4.75 11.25c0 4.1 3.05 7 7.25 7s7.25-2.9 7.25-7" />
      <path d="M12 18.25v3.25" />
    </svg>
  );
}

/** Ablage mit Pfeil hinaus: „Exportieren …“ (Ticket 82, Befehlspalette). */
export function ExportIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m17 8-5-5-5 5" />
      <path d="M12 3v12" />
    </svg>
  );
}

/** Ablage mit Pfeil hinein: „Importieren …“ (Ticket 82, Befehlspalette). */
export function ImportIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
      <path d="M12 15V3" />
    </svg>
  );
}
