import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dataFolders } from '../../src/main/dataFolder';

// Deinstaller: auf Wunsch alle Daten löschen (Ticket 55). Geprüft wird das eigene Skript des Installers, das
// electron-builder über `build.nsis.include` einbindet: das Häkchen auf der ersten Seite des Deinstallers, anfangs aus,
// und das Löschen nur bei einer echten Deinstallation mit Oberfläche und nur im Datenordner der installierten THub.
// Eine echte Deinstallation führen die Tests nie aus (sie entfernte die THub des Nutzers); sie steht in der Abnahme.

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const include: string = pkg.build.nsis.include;
const script = readFileSync(new URL(`../../${include}`, import.meta.url), 'utf8');

const CHECKBOX_TEXT = 'Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und die weiteren Claude-Konten)';
const CHECKED_VAR = '$thubAlleDatenLoeschen';
const CHECKBOX_VAR = '$thubAlleDatenHaekchen';

/** Die Zeilen eines NSIS-Skripts ohne Einrückung und ohne Kommentarzeilen. */
function codeLines(source: string): string[] {
  return source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith(';') && !line.startsWith('#'));
}

/** Der Inhalt eines Makros als Zeilen. */
function macroLines(name: string): string[] {
  const body = new RegExp(`!macro ${name}\\b([\\s\\S]*?)!macroend`).exec(script)?.[1];
  if (body === undefined) throw new Error(`Makro ${name} fehlt`);
  return codeLines(body);
}

/** Der Inhalt einer Funktion als Zeilen. */
function functionLines(lines: string[], name: string): string[] {
  const start = lines.indexOf(`Function ${name}`);
  const end = lines.indexOf('FunctionEnd', start);
  if (start < 0 || end < 0) throw new Error(`Funktion ${name} fehlt`);
  return lines.slice(start + 1, end);
}

const IF = /^\$\{(if|ifNot|unless)\}/i;
const AND_OR = /^\$\{(andIf|andIfNot|andUnless|orIf|orIfNot|orUnless)\}/i;
const ELSE = /^\$\{(else|elseIf|elseIfNot|elseUnless)\}/i;
const END_IF = /^\$\{endIf\}/i;

/**
 * Die Bedingungen der LogicLib-Blöcke (`${if}` … `${endIf}`), in denen die Zeile `at` steht, von aussen nach innen; je
 * Block die Zeile mit `${if}` bzw. `${ifNot}` und die folgenden `${andIf}`/`${orIf}`. Steht die Zeile in einem
 * `${else}`-Zweig, beginnt die Liste des Blocks mit `${else}`.
 */
function enclosingConditions(lines: string[], at: number): string[][] {
  const stack: string[][] = [];
  for (let i = 0; i < at; i++) {
    const line = lines[i];
    if (IF.test(line)) stack.push([line]);
    else if (AND_OR.test(line)) stack[stack.length - 1].push(line);
    else if (ELSE.test(line)) stack[stack.length - 1] = ['${else}', ...stack[stack.length - 1]];
    else if (END_IF.test(line)) stack.pop();
  }
  return stack;
}

/** Befehle, die Dateien oder Ordner löschen oder verschieben oder ein Programm starten. */
const DELETING = /^(RMDir|Delete|Rename|CopyFiles|nsExec::|ExecWait|Exec|ExecShell|ExecShellWait)\b/i;

describe('Deinstaller: alle Daten löschen', () => {
  it('package.json bindet das Skript über `build.nsis.include` ein, mit eigener erster Seite und eigenem Schritt', () => {
    expect(include).toBe('resources/installer/installer.nsh');
    expect(script).toMatch(/!macro customUnWelcomePage\b/);
    expect(script).toMatch(/!macro customUnInstall\b/);
  });

  describe('Häkchen auf der ersten Seite des Deinstallers', () => {
    const page = macroLines('customUnWelcomePage');
    const [, show, leave] = /^UninstPage custom (\S+) (\S+)$/.exec(page[0]) ?? [];

    it('die Seite steht im Makro für die erste Seite und hat eine Funktion zum Anzeigen und eine zum Verlassen', () => {
      expect(page[0]).toMatch(/^UninstPage custom un\.\S+ un\.\S+$/);
      expect(functionLines(page, show).length).toBeGreaterThan(0);
      expect(functionLines(page, leave).length).toBeGreaterThan(0);
    });

    it('zeigt das Häkchen mit dem Text aus der Spezifikation, Titel „THub deinstallieren“ und Knopf „Deinstallieren“', () => {
      const lines = functionLines(page, show);
      const checkbox = lines.findIndex((line) => line.startsWith('${NSD_CreateCheckbox}'));

      expect(lines[checkbox]).toMatch(new RegExp(`"${CHECKBOX_TEXT.replace(/[()]/g, '\\$&')}"$`));
      expect(lines[checkbox + 1]).toBe(`Pop ${CHECKBOX_VAR}`);
      expect(lines).toContain('!insertmacro MUI_HEADER_TEXT "THub deinstallieren" "THub wird von diesem Computer entfernt."');
      expect(lines).toContain('SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^UninstallBtn)"');
      // Der Hinweis unter dem Häkchen nennt `.claude` als unberührt.
      expect(lines.some((line) => line.startsWith('${NSD_CreateLabel}') && line.includes('.claude'))).toBe(true);
    });

    it('anfangs aus: angehakt wird es nur, wenn es vorher schon mit „Deinstallieren“ bestätigt war', () => {
      const lines = functionLines(page, show);
      const checks = lines.flatMap((line, i) => (/^\$\{NSD_(Check|SetState)\}/.test(line) ? [i] : []));

      expect(checks).toHaveLength(1);
      expect(lines[checks[0]]).toBe(`\${NSD_Check} ${CHECKBOX_VAR}`);
      expect(enclosingConditions(lines, checks[0])).toEqual([[`\${if} ${CHECKED_VAR} == \${BST_CHECKED}`]]);
    });

    it('die Wahl gilt erst beim Verlassen der Seite und kommt nur aus dem Häkchen', () => {
      expect(functionLines(page, leave)).toEqual([`\${NSD_GetState} ${CHECKBOX_VAR} ${CHECKED_VAR}`]);

      // Sonst setzt nichts im Skript die Wahl, etwa auf einen Wert von der Befehlszeile.
      const writes = codeLines(script).filter(
        (line) => line.includes(CHECKED_VAR) && !/^\$\{(if|andIf)\} /.test(line),
      );
      expect(writes).toEqual([`\${NSD_GetState} ${CHECKBOX_VAR} ${CHECKED_VAR}`]);
    });
  });

  describe('Löschen', () => {
    const lines = codeLines(script);
    const deleting = lines.flatMap((line, i) => (DELETING.test(line) ? [i] : []));

    it('das ganze Skript löscht nur an einer Stelle: den Datenordner der installierten THub, ohne `RMDir /r`', () => {
      const folder = path.basename(dataFolders('C:\\Users\\ich\\AppData\\Roaming', true).current);

      expect(folder).toBe('THub');
      expect(deleting.map((i) => lines[i])).toEqual([
        `nsExec::Exec '"$SYSDIR\\cmd.exe" /d /c rmdir /s /q "$APPDATA\\${folder}"'`,
      ]);
      // Nie der Ordner der Entwicklungs-THub; `.claude` steht nur im Hinweis auf der Seite.
      const devFolder = path.basename(dataFolders('C:\\Users\\ich\\AppData\\Roaming', false).current);
      expect(script).not.toContain(devFolder);
      const mentions = lines.filter((line) => line.includes('.claude'));
      expect(mentions).toHaveLength(1);
      expect(mentions[0]).toMatch(/^\$\{NSD_CreateLabel\} /);
    });

    it('nur bei einer echten Deinstallation, nicht bei einem Update, nicht ohne Oberfläche und nur mit Häkchen', () => {
      const conditions = enclosingConditions(lines, deleting[0]);

      expect(conditions[0]).toEqual([
        '${ifNot} ${isUpdated}',
        '${andIfNot} ${Silent}',
        `\${andIf} ${CHECKED_VAR} == \${BST_CHECKED}`,
      ]);
      // Kein Zweig weicht die Bedingung auf.
      for (const block of conditions) {
        expect(block[0]).not.toBe('${else}');
        expect(block.some((line) => /^\$\{or/i.test(line))).toBe(false);
      }
      // Der Schritt steht im Makro, das electron-builder in den Abschnitt des Deinstallers einsetzt.
      expect(macroLines('customUnInstall')).toContain(lines[deleting[0]]);
    });

    it('nur wenn der Ordner existiert, und im `%APPDATA%` des Benutzers, auch bei einer Installation für alle', () => {
      const conditions = enclosingConditions(lines, deleting[0]).flat();
      expect(conditions).toContain('${if} $APPDATA != ""');
      expect(conditions).toContain('${andIf} ${FileExists} "$APPDATA\\THub\\*.*"');

      const step = macroLines('customUnInstall');
      const at = step.indexOf(lines[deleting[0]]);
      const current = step.indexOf('SetShellVarContext current');
      const all = step.indexOf('SetShellVarContext all');
      expect(current).toBeGreaterThanOrEqual(0);
      expect(current).toBeLessThan(at);
      expect(all).toBeGreaterThan(at);
      expect(enclosingConditions(step, current).at(-1)).toEqual(['${if} $installMode == "all"']);
      expect(enclosingConditions(step, all).at(-1)).toEqual(['${if} $installMode == "all"']);
    });
  });

  // Das Skript verlässt sich auf den Ablauf von electron-builder (Version im Projekt). Ändert ein Update von
  // electron-builder ihn, sollen diese Tests es zeigen, bevor ein Installer entsteht.
  describe('Annahmen über electron-builder', () => {
    const templates = new URL('../../node_modules/app-builder-lib/templates/nsis/', import.meta.url);
    const template = (file: string) => readFileSync(new URL(file, templates), 'utf8');
    const present = existsSync(templates);

    it.runIf(present)('die eigene erste Seite steht im Deinstaller anstelle der Willkommensseite, vor dem Fortschritt', () => {
      const assisted = template('assistedInstaller.nsh');

      expect(assisted).toMatch(
        /!ifndef removeDefaultUninstallWelcomePage\s+!ifmacrodef customUnWelcomePage\s+!insertmacro customUnWelcomePage\s+!else\s+!insertmacro MUI_UNPAGE_WELCOME/,
      );
      expect(assisted.indexOf('!insertmacro MUI_UNPAGE_INSTFILES')).toBeGreaterThan(
        assisted.indexOf('!insertmacro customUnWelcomePage'),
      );
    });

    it.runIf(present)('der Schritt läuft, nachdem geprüft ist, dass THub nicht mehr läuft', () => {
      const uninstaller = template('uninstaller.nsh');
      const section = uninstaller.slice(uninstaller.indexOf('Section "un.${UNINSTALL_SECTION_NAME}"'));

      expect(section.indexOf('call un.checkAppRunning')).toBeGreaterThan(0);
      expect(section.indexOf('!insertmacro customUnInstall')).toBeGreaterThan(section.indexOf('call un.checkAppRunning'));
    });

    it.runIf(present)('ein Update ruft den alten Deinstaller ohne Oberfläche und mit `--updated` auf', () => {
      const installUtil = template('include/installUtil.nsh');

      expect(installUtil).toMatch(/StrCpy \$0 "\$0 --updated"/);
      expect(installUtil).toMatch(/ExecWait '"\$uninstallerFileNameTemp" \/S /);
      expect(installUtil).toMatch(/ExecWait '"\$uninstallerFileName" \/S /);
    });
  });
});
