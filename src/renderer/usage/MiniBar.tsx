import { SEGMENTS } from './usageItems';

/**
 * Mini-Balken mit 12 Segmenten (Ticket 38), die gefüllten in der Farbe des Werts: im Verbrauchsbalken der Tab-Leiste
 * (`usage-mini`) und im Fuss der Seitenleiste (`foot-mini`, Ticket 77; dort werden die Segmente in einer schmalen
 * Seitenleiste schmaler).
 */
export function MiniBar({ filled, className }: { filled: number; className: 'usage-mini' | 'foot-mini' }) {
  return (
    <span className={className} aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span key={i} className={i < filled ? 'on' : undefined} />
      ))}
    </span>
  );
}
