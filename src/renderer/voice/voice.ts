// Die Seite des kleinen Anzeigefensters (Ticket 83). Sie hat keine Brücke zum Hauptprozess: Was sie zeigt, steht im Anker
// ihrer Adresse (src/main/voiceOverlay.ts), und sie setzt es nur als Text.

import './voice.css';

function show(): void {
  const bar = document.querySelector<HTMLElement>('.bar');
  const text = document.querySelector('.text');
  const tab = document.querySelector('.tab');
  if (!bar || !text || !tab) return;
  try {
    const content: unknown = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    const read = (name: string): string => String((content as Record<string, unknown>)[name] ?? '');
    document.documentElement.dataset.theme = read('theme') === 'light' ? 'light' : 'dark';
    bar.dataset.kind = read('kind');
    text.textContent = read('text');
    tab.textContent = read('tab');
    bar.hidden = false;
  } catch {
    bar.hidden = true;
  }
}

window.addEventListener('hashchange', show);
show();
