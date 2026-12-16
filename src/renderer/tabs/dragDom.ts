// Ziehen im DOM, was Tab-Leiste (`useTabDrag.ts`) und Seitenleiste (`sidebar/useSideDrag.ts`) gleich brauchen
// (Ticket 80): das Abbild, das der Maus folgt, und den Klick, den der Browser nach dem Loslassen noch schickt. Die
// Rechnungen dazu stehen ohne DOM in `tabDrag.ts` und `sidebar/sideDrag.ts`.

/**
 * Ein Abbild des gezogenen Elements, das der Maus folgt, wie das Ziehbild im Prototyp: eine Kopie ohne Kennungen,
 * Rollen und Auswahl, für Bildschirmleser stumm, am Ende von `body`, mit `transform` an die Lage des Elements
 * geschoben. Was nur am Original gilt, fehlt der Kopie: die Tastaturmarke (`focus`), das Blasse des gezogenen Elements
 * (`dragging`) und die Hervorhebung als Ziel (`drop-into`). Die übrigen Klassen bleiben, etwa `active`. Gezogen werden
 * ein Tab oder Gruppen-Tab der Leiste, ein Eintrag der Liste einer Gruppe (Ticket 76) oder eine Zeile der Seitenleiste
 * (Ticket 77). Das Abbild trägt `.tab-ghost`, eines der Seitenleiste dazu `variant` (`.side-ghost`). Die Regeln stehen
 * getrennt und haben je zwei Klassen, damit die mitgebrachten sie nicht überstimmen: `.tab.tab-ghost` und
 * `.mi.tab-ghost` in app.css (Ticket 80), `.tab-ghost.side-ghost` in sidebar.css (Ticket 79).
 */
export function createGhost(el: HTMLElement, rect: DOMRect, variant?: string): HTMLElement {
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const attr of [
    'id',
    'data-tab-id',
    'data-group-id',
    'data-entry-id',
    'data-drag-id',
    'role',
    'aria-selected',
    'aria-checked',
  ]) {
    ghost.removeAttribute(attr);
  }
  ghost.classList.remove('focus', 'dragging', 'drop-into');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.classList.add('tab-ghost', ...(variant ? [variant] : []));
  ghost.style.width = `${rect.width}px`;
  ghost.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
  document.body.appendChild(ghost);
  return ghost;
}

/**
 * Der Klick, den der Browser nach dem Loslassen noch schickt, gehört zum Ziehen: Er zeigt keinen Tab an, wählt keinen
 * Eintrag der Liste und klappt keine Gruppe. Er kommt gleich nach dem pointerup, noch vor dem nächsten Zeitgeber.
 */
export function swallowNextClick(): void {
  const swallow = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}
