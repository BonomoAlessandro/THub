import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { dataFolders } from '../../src/main/dataFolder';
import { REMOTE_FILE_NAME } from '../../src/main/remoteStore';

// Deinstaller: auf Wunsch alle Daten löschen (Ticket 55). Geprüft wird das eigene Skript des Installers, das
// electron-builder über `build.nsis.include` einbindet: das Häkchen auf der ersten Seite des Deinstallers, anfangs aus,
// und das Löschen nur bei einer echten Deinstallation mit Oberfläche und nur im Datenordner der installierten THub.
// Eine echte Deinstallation führen die Tests nie aus (sie entfernte die THub des Nutzers); sie steht in der Abnahme.
// Seit Ticket 72 nennt der Text des Häkchens auch die Kopplungen der Fernsteuerung.

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const include: string = pkg.build.nsis.include;
const script = readFileSync(new URL(`../../${include}`, import.meta.url), 'utf8');

// Seit Ticket 72 nennt der Text auch die Kopplungen der Fernsteuerung.
const CHECKBOX_TEXT =
  'Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben, die weiteren Claude-Konten und die Kopplungen der Fernsteuerung)';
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

/**
 * Befehle, die Dateien oder Ordner löschen oder verschieben oder ein Programm starten. Aufrufe über das System-Plugin
 * prüft ein eigener Test gegen eine feste Liste.
 */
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

    it('nennt die Kopplungen der Fernsteuerung, deren Datei im Datenordner liegt, und hat Platz für drei Zeilen (Ticket 72)', () => {
      const lines = functionLines(page, show);
      const checkbox = lines.find((line) => line.startsWith('${NSD_CreateCheckbox}')) ?? '';
      const label = lines.find((line) => line.startsWith('${NSD_CreateLabel}')) ?? '';

      expect(checkbox).toContain('die Kopplungen der Fernsteuerung');
      // Die Kopplungen samt Schlüsseln stehen in `fernsteuerung.json` im Datenordner der THub (userData), den das
      // Häkchen ganz löscht (siehe „Datenordner der Person, die deinstalliert“).
      expect(REMOTE_FILE_NAME).toBe('fernsteuerung.json');
      const main = readFileSync(new URL('../../src/main/main.ts', import.meta.url), 'utf8');
      expect(main).toContain("new RemoteFileStore(path.join(app.getPath('userData'), REMOTE_FILE_NAME))");
      // Der längere Text braucht drei Zeilen (je rund 10 Dialog-Einheiten); der Hinweis darunter beginnt erst danach.
      const height = Number(/^\$\{NSD_CreateCheckbox\} 0u 0u 100% (\d+)u /.exec(checkbox)?.[1]);
      const labelTop = Number(/^\$\{NSD_CreateLabel\} \d+u (\d+)u /.exec(label)?.[1]);
      expect(height).toBeGreaterThanOrEqual(30);
      expect(labelTop).toBeGreaterThan(height);
    });

    it('anfangs aus: angehakt wird es nur, wenn es vorher schon mit „Deinstallieren“ bestätigt war', () => {
      const lines = functionLines(page, show);
      const checks = lines.flatMap((line, i) => (/^\$\{NSD_(Check|SetState)\}/.test(line) ? [i] : []));

      expect(checks).toHaveLength(1);
      expect(lines[checks[0]]).toBe(`\${NSD_Check} ${CHECKBOX_VAR}`);
      expect(enclosingConditions(lines, checks[0])).toEqual([[`\${if} ${CHECKED_VAR} == \${BST_CHECKED}`]]);
    });

    it('die Wahl gilt erst beim Verlassen der Seite und kommt nur aus dem Häkchen', () => {
      expect(functionLines(page, leave)[0]).toBe(`\${NSD_GetState} ${CHECKBOX_VAR} ${CHECKED_VAR}`);

      // Sonst setzt nichts im Skript die Wahl, etwa auf einen Wert von der Befehlszeile.
      const writes = codeLines(script).filter(
        (line) => line.includes(CHECKED_VAR) && !/^\$\{(if|andIf)\} /.test(line),
      );
      expect(writes).toEqual([`\${NSD_GetState} ${CHECKBOX_VAR} ${CHECKED_VAR}`]);
    });
  });

  describe('Datenordner der Person, die deinstalliert', () => {
    const page = macroLines('customUnWelcomePage');
    const [, , leave] = /^UninstPage custom (\S+) (\S+)$/.exec(page[0]) ?? [];
    const leaving = functionLines(page, leave);
    const own = functionLines(page, 'un.thubDatenordnerDesBenutzers');

    it('ist `%APPDATA%\\THub` des Kontos, unter dem der Prozess läuft, nie `THub-dev`, sonst leer', () => {
      const folder = path.basename(dataFolders('C:\\Users\\ich\\AppData\\Roaming', true).current);

      expect(folder).toBe('THub');
      const writes = own.filter((line) => /^StrCpy \$0 /.test(line));
      expect(writes).toEqual(['StrCpy $0 ""', `StrCpy $0 "$APPDATA\\${folder}"`]);
      const at = own.indexOf(writes[1]);
      expect(enclosingConditions(own, at)).toEqual([['${if} $APPDATA != ""']]);
      // Electron legt die Daten beim Benutzer ab, auch bei einer Installation für alle.
      expect(own.indexOf('SetShellVarContext current')).toBeGreaterThanOrEqual(0);
      expect(own.indexOf('SetShellVarContext current')).toBeLessThan(at);
      expect(own.slice(0, at).some((line) => line.startsWith('SetShellVarContext all'))).toBe(false);

      const devFolder = path.basename(dataFolders('C:\\Users\\ich\\AppData\\Roaming', false).current);
      expect(script).not.toContain(devFolder);
    });

    it('im erhöhten Deinstaller liefert ihn der nicht erhöhte über `UAC_AsUser_Call`', () => {
      const asUser = leaving.indexOf(
        '!insertmacro UAC_AsUser_Call Function un.thubDatenordnerDesBenutzers ${UAC_SYNCREGISTERS}',
      );

      expect(enclosingConditions(leaving, asUser).at(-1)).toEqual(['${if} ${UAC_IsInnerInstance}']);
      // Liefert der nicht erhöhte nichts, bleibt der Ordner leer.
      expect(leaving[asUser - 2]).toBe('StrCpy $0 ""');
      // Bestimmt wird er nur mit Häkchen.
      expect(enclosingConditions(leaving, asUser)[0]).toEqual([`\${if} ${CHECKED_VAR} == \${BST_CHECKED}`]);
    });

    it('sonst aus dem eigenen Prozess, aber nur, wenn er unter dem Konto der Sitzung läuft', () => {
      const check = leaving.indexOf('Call un.thubKontoIstSitzungskonto');
      const local = leaving.indexOf('Call un.thubDatenordnerDesBenutzers');
      const reset = leaving.indexOf('StrCpy $0 ""', check);

      expect(enclosingConditions(leaving, check).at(-1)).toEqual(['${else}', '${if} ${UAC_IsInnerInstance}']);
      expect(local).toBeGreaterThan(check);
      expect(enclosingConditions(leaving, local).at(-1)).toEqual(['${if} $0 == 1']);
      expect(enclosingConditions(leaving, reset).at(-1)).toEqual(['${else}', '${if} $0 == 1']);
    });

    it('der Vergleich: Konto des Prozesses (`GetUserNameExW`) gegen Domäne und Name der Sitzung, sonst 0', () => {
      const account = functionLines(page, 'un.thubKontoIstSitzungskonto');
      const yes = account.indexOf('StrCpy $0 1');

      expect(account.filter((line) => /^StrCpy \$0 /.test(line))).toEqual(['StrCpy $0 0', 'StrCpy $0 1']);
      expect(account.indexOf('StrCpy $0 0')).toBeLessThan(yes);
      expect(enclosingConditions(account, yes)).toEqual([
        ['${if} $2 != 0'],
        ['${if} $2 != 0'],
        ['${if} $2 != 0'],
        ['${if} $6 != ""', '${andIf} $1 == "$5\\$6"'],
      ]);
      expect(account).toContain(`System::Call 'secur32::GetUserNameExW(i 2, w .r1, *i \${NSIS_MAX_STRLEN})i .r2'`);
      // GetUserNameExW gibt ein BOOLEAN zurück; nur das unterste Byte zählt, sonst wäre `$2 != 0` immer wahr.
      const userName = account.findIndex((line) => line.includes('GetUserNameExW'));
      expect(account[userName + 1]).toBe('IntOp $2 $2 & 0xFF');
      expect(account).toContain(`System::Call 'wtsapi32::WTSQuerySessionInformationW(p 0, i -1, i 7, *p .r3, *i .r4)i .r2'`);
      expect(account).toContain(`System::Call 'wtsapi32::WTSQuerySessionInformationW(p 0, i -1, i 5, *p .r3, *i .r4)i .r2'`);
    });

    it('übernommen wird er erst nach der Prüfung auf einen absoluten Pfad, der auf `\\THub` endet', () => {
      const take = leaving.indexOf('StrCpy $thubDatenordner $0');
      expect(leaving[take - 1]).toBe('Call un.thubDatenordnerPruefen');

      const check = functionLines(page, 'un.thubDatenordnerPruefen');
      // Jede Prüfung leert $0, wenn sie nicht besteht; gesetzt wird $0 dort nie anders.
      expect(check.filter((line) => /^StrCpy \$0 /.test(line)).every((line) => line === 'StrCpy $0 ""')).toBe(true);
      for (const condition of [
        '${if} $1 S!= "\\THub"',
        '${andIf} $2 != "\\\\"',
        `\${if} $1 == '"'`,
        // Windows liest / wie \; `C:\x/..\THub` wäre sonst `C:\THub`.
        '${orIf} $1 == "/"',
        '${if} $1 == "\\..\\"',
      ]) {
        expect(check).toContain(condition);
      }

      // Sonst setzt nichts im Skript den Ordner.
      const writes = codeLines(script).filter((line) => /^StrCpy \$thubDatenordner /.test(line));
      expect(writes).toEqual(['StrCpy $thubDatenordner ""', 'StrCpy $thubDatenordner $0']);
    });
  });

  describe('Löschen', () => {
    const lines = codeLines(script);
    const deleting = lines.flatMap((line, i) => (DELETING.test(line) ? [i] : []));
    const setEnv = lines.findIndex((line) => line.includes('SetEnvironmentVariable(t "THUB_DATENORDNER_LOESCHEN", t r0)'));

    it('das ganze Skript löscht nur an einer Stelle, mit `rmdir /s` statt `RMDir /r`, den Ordner über eine Umgebungsvariable', () => {
      expect(deleting.map((i) => lines[i])).toEqual([
        `nsExec::Exec '"$SYSDIR\\cmd.exe" /d /v:off /c rmdir /s /q "%THUB_DATENORDNER_LOESCHEN%"'`,
      ]);
      // Der Wert der Variablen ist der Ordner, den die erste Seite bestimmt hat; in der Befehlszeile von cmd steht er
      // nie, sonst ersetzte cmd darin %NAME% und !NAME!.
      expect(lines[setEnv - 1]).toBe('StrCpy $0 $thubDatenordner');
      // `.claude` steht nur im Hinweis auf der Seite.
      const mentions = lines.filter((line) => line.includes('.claude'));
      expect(mentions).toHaveLength(1);
      expect(mentions[0]).toMatch(/^\$\{NSD_CreateLabel\} /);
    });

    it('das System-Plugin ruft nur das Konto, die Sitzung und die Umgebungsvariable auf', () => {
      expect(lines.filter((line) => line.startsWith('System::'))).toEqual([
        `System::Call 'secur32::GetUserNameExW(i 2, w .r1, *i \${NSIS_MAX_STRLEN})i .r2'`,
        `System::Call 'wtsapi32::WTSQuerySessionInformationW(p 0, i -1, i 7, *p .r3, *i .r4)i .r2'`,
        `System::Call 'kernel32::lstrcpynW(w .r5, p r3, i \${NSIS_MAX_STRLEN})p'`,
        `System::Call 'wtsapi32::WTSFreeMemory(p r3)'`,
        `System::Call 'wtsapi32::WTSQuerySessionInformationW(p 0, i -1, i 5, *p .r3, *i .r4)i .r2'`,
        `System::Call 'kernel32::lstrcpynW(w .r6, p r3, i \${NSIS_MAX_STRLEN})p'`,
        `System::Call 'wtsapi32::WTSFreeMemory(p r3)'`,
        `System::Call 'kernel32::SetEnvironmentVariable(t "THUB_DATENORDNER_LOESCHEN", t r0)i .r1'`,
        `System::Call 'kernel32::SetEnvironmentVariable(t "THUB_DATENORDNER_LOESCHEN", p 0)'`,
      ]);
    });

    it('nur bei einer echten Deinstallation, nicht bei einem Update, nicht ohne Oberfläche und nur mit Häkchen', () => {
      for (const at of [...deleting, setEnv]) {
        const conditions = enclosingConditions(lines, at);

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
        expect(macroLines('customUnInstall')).toContain(lines[at]);
      }
    });

    it('nur wenn der Ordner bestimmt ist und existiert und die Variable sicher genau ihn enthält', () => {
      const step = macroLines('customUnInstall');
      expect(step[step.indexOf('Push $1') + 1]).toBe('StrCpy $1 0');
      expect(lines[setEnv + 1]).toBe('ReadEnvStr $0 THUB_DATENORDNER_LOESCHEN');
      expect(enclosingConditions(lines, deleting[0])[1]).toEqual([
        '${if} $thubDatenordner != ""',
        '${andIf} ${FileExists} "$thubDatenordner\\*.*"',
        '${andIf} $1 != 0',
        '${andIf} $0 S== $thubDatenordner',
      ]);
    });

    it('was nicht gelöscht wurde, sagt eine MessageBox (die Details zeigt der Deinstaller nie), nie ohne Oberfläche', () => {
      const boxes = lines.flatMap((line, i) => (line.startsWith('MessageBox ') ? [i] : []));

      expect(boxes.map((i) => lines[i])).toEqual([
        'MessageBox MB_ICONEXCLAMATION|MB_OK "Die Daten von THub wurden nicht gelöscht: Der Datenordner des angemeldeten Benutzers liess sich nicht bestimmen." /SD IDOK',
        'MessageBox MB_ICONEXCLAMATION|MB_OK "Die Daten von THub wurden nicht gelöscht. Sie liegen weiter in:$\\r$\\n$thubDatenordner" /SD IDOK',
        'MessageBox MB_ICONEXCLAMATION|MB_OK "Nicht alle Daten von THub liessen sich löschen. Der Rest liegt in:$\\r$\\n$thubDatenordner" /SD IDOK',
      ]);
      expect(enclosingConditions(lines, boxes[0]).at(-1)).toEqual(['${if} $thubDatenordner == ""']);
      expect(enclosingConditions(lines, boxes[1]).at(-1)).toEqual(['${if} $1 == 0', '${orIf} $0 S!= $thubDatenordner']);
      expect(enclosingConditions(lines, boxes[2]).at(-1)).toEqual(['${if} $1 >= 3']);
      for (const at of boxes) {
        expect(enclosingConditions(lines, at)[0]).toEqual([
          '${ifNot} ${isUpdated}',
          '${andIfNot} ${Silent}',
          `\${andIf} ${CHECKED_VAR} == \${BST_CHECKED}`,
        ]);
      }
      // Keine Meldung nur in den Details, die niemand sieht.
      expect(lines.some((line) => line.startsWith('DetailPrint') && /nicht/i.test(line))).toBe(false);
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

    it.runIf(present)('für alle installiert, erhöht sich der Deinstaller über das UAC-Plugin, schon beim Start', () => {
      const multiUser = template('multiUser.nsh');
      const perMachine = multiUser.slice(multiUser.indexOf('!macro setInstallModePerAllUsers'));

      expect(perMachine).toMatch(
        /!ifdef BUILD_UNINSTALLER\s+\$\{IfNot\} \$\{UAC_IsAdmin\}\s+ShowWindow \$HWNDPARENT \$\{SW_HIDE\}\s+!insertmacro UAC_RunElevated/,
      );
      expect(template('include/UAC.nsh')).toMatch(/!macro UAC_AsUser_Call type name flags/);
      expect(template('assistedInstaller.nsh')).toMatch(/^!include UAC\.nsh/);
    });

    it.runIf(present)('die Details des Deinstallers sind nie zu sehen', () => {
      expect(template('common.nsh')).toMatch(/ShowUninstDetails nevershow/);
    });
  });
});
