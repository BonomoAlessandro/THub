import { useEffect, useState } from 'react';

/**
 * Die Uhr der Oberfläche: jetzt, neu zu Beginn jeder Minute. Damit folgen Uhrzeiten im Fuss der Seitenleiste (Ticket 77) sowie
 * Zeitleiste und Zahl der Aufgaben (Ticket 45) der Uhr, ohne Meldungen des Kerns.
 */
export function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      // Kurz nach dem Minutenwechsel, damit „15:40“ und der Reset um 15:40 zusammen kommen.
      timer = setTimeout(tick, 60_000 - (current % 60_000) + 50);
    };
    timer = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    return () => clearTimeout(timer);
  }, []);
  return now;
}
