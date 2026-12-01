import { describe, expect, it } from 'vitest';
import { samePath } from '../../src/main/workspace/folders';
import { isDriveRoot, projectFolder, type ProjectContext } from '../../src/main/workspace/projectFolder';
import { listNameDistance, similarListName } from '../../src/main/workspace/taskLists';

// Reine Regeln der Listen-Zuordnung (Ticket 43, Spezifikation „Aufgaben“, „Listen-Zuordnung“), ohne Kern: Abstand und
// Anfang für ähnliche Listennamen, Pfadvergleich, Laufwerkswurzel und der Projektordner eines Tabs.

describe('Abstand zweier Listennamen (Damerau-Levenshtein)', () => {
  it.each([
    ['Admin', 'Admin', 0],
    ['Admin', 'Admn', 1],
    ['Admin', 'Admins', 1],
    ['Admin', 'Amdin', 1],
    ['Admin', 'Admni', 1],
    ['Admin', 'Adnim', 2],
    ['Post', 'Po', 2],
    ['Weiterbildung', 'Weiterbldung', 1],
    ['Weiterbildung', 'Wieterbildnug', 2],
    ['ca', 'abc', 2],
    ['', 'Post', 4],
    ['Bildung', 'Weiterbildung', 6],
  ])('%s ↔ %s: %i', (a, b, distance) => {
    expect(listNameDistance(a, b)).toBe(distance);
    expect(listNameDistance(b, a)).toBe(distance);
  });

  it('zählt nach Kleinschreibung, Umlaute als ein Zeichen', () => {
    expect(listNameDistance('ADMIN', 'admin')).toBe(0);
    expect(listNameDistance('Bücher', 'Bucher')).toBe(1);
    expect(listNameDistance('Straße', 'Strasse')).toBe(2);
  });
});

describe('Ähnliche Listennamen', () => {
  it.each([
    ['Admn', 'Admin', 'Abstand 1 bei einem Namen bis 5 Zeichen'],
    ['Amdin', 'Admin', 'vertauschte Buchstaben'],
    ['Admins', 'Admin', 'Anfang'],
    ['Weiterbildung', 'Weiterbldung', 'Abstand 1 bei längeren Namen'],
    ['Wieterbildnug', 'Weiterbildung', 'Abstand 2 bei längeren Namen'],
    ['Pos', 'Post', 'Anfang ab 3 Zeichen'],
    ['  post ', 'Postfach', 'Anfang, nach Kleinschreibung und ohne Leerzeichen am Rand'],
    ['Allgemeines', 'Allgemein', 'Anfang'],
  ])('%s neben %s: ähnlich (%s)', (a, b) => {
    expect(similarListName(a, b)).toBe(true);
    expect(similarListName(b, a)).toBe(true);
  });

  it.each([
    ['admin', 'Admin', 'gleicher Name, also dieselbe Liste'],
    [' ADMIN ', 'Admin', 'gleicher Name, also dieselbe Liste'],
    ['Weiterbildung', 'Bildung', 'Ende statt Anfang'],
    ['Po', 'Post', 'Anfang erst ab 3 Zeichen, Abstand 2'],
    ['Kunde', 'Kinder', 'Abstand 2 bei einem Namen bis 5 Zeichen'],
    ['Garten', 'Karte', 'Abstand 2, der kürzere Name hat 5 Zeichen'],
    ['Steuern', 'Ferien', 'grosser Abstand'],
    ['Post', 'Admin', 'nichts gemeinsam'],
  ])('%s neben %s: nicht ähnlich (%s)', (a, b) => {
    expect(similarListName(a, b)).toBe(false);
    expect(similarListName(b, a)).toBe(false);
  });

  it('ein längerer Anfang ist ähnlich, auch bei grossem Abstand', () => {
    expect(similarListName('Haus', 'Hausrenovation')).toBe(true);
  });
});

describe('Pfadvergleich', () => {
  it.each([
    ['C:\\Users\\anna\\code\\web', 'c:\\users\\anna\\CODE\\WEB'],
    ['C:\\Users\\anna\\code\\web', 'C:\\Users\\anna\\code\\web\\'],
    ['C:\\Users\\anna\\code\\web', 'C:/Users/anna/code/web/'],
    ['D:\\', 'd:\\'],
  ])('%s gleich %s', (a, b) => {
    expect(samePath(a, b)).toBe(true);
  });

  it.each([
    ['C:\\Users\\anna\\code\\web', 'C:\\Users\\anna\\code\\web2'],
    ['C:\\Users\\anna\\code\\web', 'C:\\Users\\anna\\code'],
    ['C:\\', 'D:\\'],
  ])('%s nicht gleich %s', (a, b) => {
    expect(samePath(a, b)).toBe(false);
  });
});

describe('Laufwerkswurzel', () => {
  it.each(['C:\\', 'd:\\', 'D:/', 'E:\\\\', '\\\\server\\freigabe', '\\\\server\\freigabe\\'])('%s ist eine Wurzel', (dir) => {
    expect(isDriveRoot(dir)).toBe(true);
  });

  it.each(['C:\\Users', 'D:\\web', '\\\\server\\freigabe\\web', 'web'])('%s ist keine Wurzel', (dir) => {
    expect(isDriveRoot(dir)).toBe(false);
  });
});

describe('Projektordner eines Tabs', () => {
  const HOME = 'C:\\Users\\anna';
  const TASKS = `${HOME}\\AppData\\Roaming\\THub\\aufgaben`;

  /** Ein Kontext, in dem genau diese Ordner `.git` enthalten. */
  function context(...repos: string[]): ProjectContext & { asked: string[] } {
    const asked: string[] = [];
    return {
      homeDir: HOME,
      tasksFolder: TASKS,
      hasDotGit: (dir) => {
        asked.push(dir);
        return repos.some((repo) => samePath(repo, dir));
      },
      asked,
    };
  }

  /** Ein Tab in diesem Ordner, ohne Claude-Session. */
  const tab = (dir: string) => ({ startCwd: dir });

  it('im Repository und in einem Unterordner davon: das Repository', () => {
    const ctx = context(`${HOME}\\code\\web`);

    expect(projectFolder(tab(`${HOME}\\code\\web`), ctx)).toBe(`${HOME}\\code\\web`);
    expect(projectFolder(tab(`${HOME}\\code\\web\\src\\app`), ctx)).toBe(`${HOME}\\code\\web`);
  });

  it('ohne Repository: der Ordner selbst, ohne abschliessenden Trenner', () => {
    expect(projectFolder(tab(`${HOME}\\Notizen\\`), context())).toBe(`${HOME}\\Notizen`);
    expect(projectFolder(tab('D:\\Kunden\\Acme'), context())).toBe('D:\\Kunden\\Acme');
  });

  it('das nächste Repository nach oben gilt, auch ein Worktree in einem Repository', () => {
    const ctx = context(`${HOME}\\code\\web`, `${HOME}\\code\\web\\.claude\\worktrees\\agent-1`);

    expect(projectFolder(tab(`${HOME}\\code\\web\\.claude\\worktrees\\agent-1\\src`), ctx)).toBe(
      `${HOME}\\code\\web\\.claude\\worktrees\\agent-1`,
    );
  });

  it('die Claude-Session geht dem letzten Ordner des Tabs vor, der letzte Ordner dem Startordner', () => {
    const ctx = context('D:\\api', 'D:\\web');

    expect(projectFolder({ startCwd: HOME, lastCwd: 'D:\\web', claude: { cwd: 'D:\\api' } }, ctx)).toBe('D:\\api');
    expect(projectFolder({ startCwd: HOME, lastCwd: 'D:\\web' }, ctx)).toBe('D:\\web');
    expect(projectFolder({ startCwd: HOME, lastCwd: 'D:\\web', claude: { cwd: '' } }, ctx)).toBe('D:\\web');
  });

  it.each([
    ['Benutzerordner', HOME],
    ['Benutzerordner in anderer Schreibweise', 'c:\\users\\ANNA\\'],
    ['Laufwerkswurzel', 'D:\\'],
    ['Aufgaben-Ordner', TASKS],
  ])('„Allgemein“ im %s', (_name, dir) => {
    expect(projectFolder(tab(dir), context(HOME, 'D:\\'))).toBeNull();
  });

  it('„Allgemein“ bei einem unbekannten Tab', () => {
    expect(projectFolder(undefined, context())).toBeNull();
  });

  it('„Allgemein“ beim Aufgaben-Tab, auch wenn Claude darin in einem Repository läuft (Ticket 44)', () => {
    const ctx = context('D:\\web');

    expect(projectFolder({ startCwd: TASKS, claude: { cwd: 'D:\\web' }, special: 'tasks' }, ctx)).toBeNull();
    expect(projectFolder({ startCwd: TASKS, claude: { cwd: 'D:\\web' } }, ctx)).toBe('D:\\web');
  });

  it('die Suche endet am Benutzerordner: ein Repository darüber zählt nicht', () => {
    const ctx = context('C:\\Users', 'C:\\');

    expect(projectFolder(tab(`${HOME}\\Downloads`), ctx)).toBe(`${HOME}\\Downloads`);
    expect(ctx.asked).toEqual([`${HOME}\\Downloads`, HOME]);
  });

  it('ein Repository im Benutzerordner ergibt „Allgemein“ für Ordner ohne eigenes Repository darin', () => {
    const ctx = context(HOME, `${HOME}\\code\\web`);

    expect(projectFolder(tab(`${HOME}\\Downloads`), ctx)).toBeNull();
    expect(projectFolder(tab(`${HOME}\\code\\web\\src`), ctx)).toBe(`${HOME}\\code\\web`);
  });

  it('ein Repository auf der Laufwerkswurzel ergibt „Allgemein“; ausserhalb des Benutzerordners geht die Suche bis dorthin', () => {
    const ctx = context('D:\\');

    expect(projectFolder(tab('D:\\Kunden\\Acme'), ctx)).toBeNull();
    expect(ctx.asked).toEqual(['D:\\Kunden\\Acme', 'D:\\Kunden', 'D:\\']);
  });
});
