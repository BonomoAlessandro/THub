import { useEffect, useState } from 'react';
import { onDenied, type ControlBarContent } from './controlText';

/** So lange leuchtet der Balken nach einem Versuch beim Zuschauen. */
const FLASH_MS = 700;

interface ControlBarProps {
  content: ControlBarContent;
  /** „Steuerung zurückholen“ bzw. „Steuerung übernehmen“. */
  onClick(): void;
}

/**
 * Der Balken über dem Terminal beim Zuschauen (Ticket 67): „Wird von Notebook gesteuert“ mit „Steuerung zurückholen“ am
 * eigenen Rechner, „Zuhause steuert“ mit „Steuerung übernehmen“ bei einem entfernten. Ein Versuch, beim Zuschauen etwas zu
 * ändern, lässt ihn kurz aufleuchten.
 */
export function ControlBar({ content, onClick }: ControlBarProps) {
  const [flash, setFlash] = useState(0);
  useEffect(() => onDenied(() => setFlash((n) => n + 1)), []);
  useEffect(() => {
    if (flash === 0) return;
    const timer = setTimeout(() => setFlash(0), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flash]);
  return (
    <div className={flash > 0 ? 'control-bar flash' : 'control-bar'} role="status">
      {/* Neu bei jedem Versuch, damit das Aufleuchten von vorne beginnt. */}
      <span key={flash} className="control-bar-text">
        {content.text}
      </span>
      <button type="button" className="btn primary" onClick={onClick}>
        {content.button}
      </button>
    </div>
  );
}
