/**
 * Ein Eingabefeld der Oberfläche (Umbenennen, Suche, die Felder der aufgeklappten Aufgabe; Ticket 46): Seine Tasten
 * gehören ihm, auch Ctrl+C und Ctrl+V. Das Terminal nimmt Tasten über eine versteckte Textarea von xterm.js an; sie
 * zählt nicht, sonst gingen dort keine Tastenkürzel mehr.
 */
export function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLTextAreaElement && !target.classList.contains('xterm-helper-textarea');
}
