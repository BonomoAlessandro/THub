// Anmelden eines Claude-Kontos (Ticket 53): der Startbefehl des Anmelde-Tabs „Anmeldung · <Name>“.
//
// `claude auth login` ohne Option meldet direkt ein Abo (claude.ai) im Browser an und endet danach von selbst (Befund aus
// Ticket 52). Der Starter reicht Unterbefehle wie `auth` ohne `/claude/launch` durch, setzt also kein
// `CLAUDE_CONFIG_DIR`. Darum startet der Startbefehl ein eigenes Windows PowerShell als Kindprozess der Shell: Es setzt
// die Variable nur für sich und `claude`, sucht `claude` wie der Starter (claude.exe vor claude.cmd, nie .ps1) und meldet
// THub danach das Ende (`/claude/login-exit`), damit der Kern den Anmeldestand neu holt. Die Shell des Tabs bekommt die
// Variable nie. Das Skript geht als `-EncodedCommand` mit; so braucht kein Pfad und kein Name in der Befehlszeile der
// Shell Anführungszeichen, und eine Execution Policy blockiert es nicht.

import type { ShellIntegration } from './ports';

/** Der Name des Anmelde-Tabs für ein Konto. */
export function loginTabName(accountName: string): string {
  return `Anmeldung · ${accountName}`;
}

/**
 * Das Skript für Windows PowerShell 5.1: kündigt die Anmeldung an, setzt `CLAUDE_CONFIG_DIR` nur bei einem weiteren
 * Konto, ruft `claude auth login` auf, meldet das Ende an THub (ohne Proxy, 1 s Zeitlimit, Fehler zählen nicht) und
 * endet mit Claudes Exit-Code. Ohne THUB_API oder THUB_TAB_ID meldet es nichts.
 * @param configDir der Ordner eines weiteren Kontos; fehlt beim heutigen Konto, dessen Umgebung unverändert bleibt
 */
export function loginScript(accountName: string, configDir: string | undefined): string {
  const lines = [
    "$ErrorActionPreference = 'Continue'",
    `Write-Host ${psQuote(`THub: Anmeldung für das Claude-Konto „${accountName}“`)}`,
    '$claude = $null',
    "foreach ($d in ($env:PATH -split ';')) {",
    "  $d = $d.Trim().Trim('\"'); if ($d -eq '') { continue }",
    "  foreach ($n in @('claude.exe', 'claude.cmd')) {",
    '    try { $c = [IO.Path]::Combine([Environment]::ExpandEnvironmentVariables($d), $n) } catch { continue }',
    '    if ([IO.File]::Exists($c)) { $claude = $c; break }',
    '  }',
    '  if ($claude) { break }',
    '}',
    '$code = 1',
    'try {',
    "  if ($claude -eq $null) { [Console]::Error.WriteLine('claude wurde nicht gefunden') } else {",
    ...(configDir === undefined ? [] : [`    $env:CLAUDE_CONFIG_DIR = ${psQuote(configDir)}`]),
    '    & $claude auth login',
    '    $code = [int]$LASTEXITCODE',
    '  }',
    '} finally {',
    '  if ($env:THUB_API -and $env:THUB_TAB_ID) {',
    '    try {',
    "      $r = [Net.HttpWebRequest]::Create($env:THUB_API.TrimEnd('/') + '/claude/login-exit')",
    "      $r.Method = 'POST'; $r.Proxy = $null; $r.Timeout = 1000; $r.ReadWriteTimeout = 1000; $r.KeepAlive = $false",
    "      $r.ContentType = 'application/json; charset=utf-8'",
    "      $r.Headers.Add('X-THub-Token', [string]$env:THUB_TOKEN)",
    `      $b = [Text.Encoding]::UTF8.GetBytes('{"tabId":"' + ($env:THUB_TAB_ID -replace '["\\\\]', '') + '","exitCode":' + [int]$code + '}')`,
    '      $r.ContentLength = $b.Length; $s = $r.GetRequestStream(); $s.Write($b, 0, $b.Length); $s.Close()',
    '      $r.GetResponse().Close()',
    '    } catch { }',
    '  }',
    '}',
    'exit $code',
  ];
  return lines.join('\n');
}

/**
 * Der Startbefehl des Anmelde-Tabs in der Sprache der Shell: Windows PowerShell mit dem Skript als `-EncodedCommand`
 * (UTF-16LE, Base64). Wie der Starter immer das Windows PowerShell aus `System32`, auch in einer PowerShell 7.
 */
export function loginCommand(integration: ShellIntegration, accountName: string, configDir: string | undefined): string {
  const encoded = Buffer.from(loginScript(accountName, configDir), 'utf16le').toString('base64');
  const args = `-NoProfile -NoLogo -ExecutionPolicy Bypass -EncodedCommand ${encoded}`;
  switch (integration) {
    case 'powershell':
      return `& "$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" ${args}`;
    case 'cmd':
      return `"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" ${args}`;
    case 'bash':
      // MSYS wandelt Argumente, die wie Pfade aussehen, für Windows-Programme um; das Skript bleibt so unverändert.
      return (
        `MSYS2_ARG_CONV_EXCL='*' "$(cygpath -u "\${SYSTEMROOT:-C:\\\\Windows}")/System32/WindowsPowerShell/v1.0/powershell.exe" ` +
        args
      );
  }
}

/** Ein Text als PowerShell-Zeichenkette in einfachen Anführungszeichen. */
function psQuote(text: string): string {
  return `'${text.replace(/['‘’‚‛]/g, (c) => c + c)}'`;
}
