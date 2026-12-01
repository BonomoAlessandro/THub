import { describe, expect, it } from 'vitest';
import { tasksLoadErrorText } from '../../src/renderer/toasts/tasksLoadErrorText';

// Wortlaut des Fehler-Hinweises zur unlesbaren Aufgaben-Datei (Ticket 42): kurzer Titel, wo die Datei liegt, was das heisst.

describe('Fehler-Hinweis: Aufgaben nicht lesbar', () => {
  it('nennt die beiseitegelegte Datei und dass THub mit leeren Aufgaben begonnen hat', () => {
    expect(tasksLoadErrorText('C:\\Daten\\THub\\aufgaben.json.corrupt-1796112000000')).toEqual({
      title: 'Aufgaben nicht lesbar',
      reason: 'Die Aufgaben konnten nicht gelesen werden; die Datei liegt unter C:\\Daten\\THub\\aufgaben.json.corrupt-1796112000000.',
      consequence: 'THub hat mit leeren Aufgaben begonnen.',
    });
  });
});
