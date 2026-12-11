; Eigene Schritte im Installer von electron-builder, eingebunden über `build.nsis.include` in package.json.
; electron-builder setzt diese Datei vor sein eigenes Skript; BUILD_UNINSTALLER ist nur beim Bau des Deinstallers gesetzt.

; Alle Daten löschen (Ticket 55): Häkchen auf der ersten Seite des Deinstallers, anfangs aus. Leer oder 0 heisst aus.
!ifdef BUILD_UNINSTALLER
  !include nsDialogs.nsh
  Var thubAlleDatenLoeschen
  Var thubAlleDatenHaekchen
  ; Der Ordner, den der Deinstaller mit Häkchen löscht; leer, wenn er sich nicht bestimmen liess.
  Var thubDatenordner
!endif

; Erste Seite des Deinstallers (Ticket 55). Sie ersetzt die Willkommensseite von electron-builder, die sonst an dieser
; Stelle stünde. Der Knopf heisst „Deinstallieren“; danach prüft electron-builder, ob THub läuft, und entfernt es.
!macro customUnWelcomePage
  UninstPage custom un.thubSeiteDaten un.thubSeiteDatenVerlassen

  Function un.thubSeiteDaten
    !insertmacro MUI_HEADER_TEXT "THub deinstallieren" "THub wird von diesem Computer entfernt."
    nsDialogs::Create 1018
    Pop $0
    ${if} $0 == error
      Abort
    ${endIf}

    ; Seit Ticket 72 nennt der Text auch die Kopplungen der Fernsteuerung (fernsteuerung.json im Datenordner); dafür ist
    ; das Häkchen drei Zeilen hoch.
    ${NSD_CreateCheckbox} 0u 0u 100% 32u "Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben, die weiteren Claude-Konten und die Kopplungen der Fernsteuerung)"
    Pop $thubAlleDatenHaekchen
    ; Anfangs aus. Zurück auf dieser Seite gilt, was zuletzt mit „Deinstallieren“ bestätigt wurde.
    ${if} $thubAlleDatenLoeschen == ${BST_CHECKED}
      ${NSD_Check} $thubAlleDatenHaekchen
    ${endIf}

    ${NSD_CreateLabel} 12u 40u 288u 32u "Ohne Häkchen bleiben die Daten erhalten, und eine neue Installation findet sie wieder. Der Ordner .claude von Claude Code bleibt in jedem Fall unberührt."
    Pop $0

    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^UninstallBtn)"

    nsDialogs::Show
  FunctionEnd

  Function un.thubSeiteDatenVerlassen
    ${NSD_GetState} $thubAlleDatenHaekchen $thubAlleDatenLoeschen
    StrCpy $thubDatenordner ""
    ${if} $thubAlleDatenLoeschen == ${BST_CHECKED}
      Push $0
      StrCpy $0 ""
      ; Für alle Benutzer installiert, läuft diese Seite im erhöhten Deinstaller, womöglich unter einem anderen Konto
      ; (Administrator). Den Ordner liefert dann der nicht erhöhte Deinstaller der Person, die deinstalliert; er
      ; wartet, solange der erhöhte läuft. Scheitert das, bleibt $0 leer, und gelöscht wird nichts.
      ${if} ${UAC_IsInnerInstance}
        !insertmacro UAC_AsUser_Call Function un.thubDatenordnerDesBenutzers ${UAC_SYNCREGISTERS}
      ${else}
        ; Sonst nur, wenn dieser Prozess unter dem Konto läuft, das an der Sitzung angemeldet ist. Hat ihn jemand mit
        ; einem anderen Konto gestartet („Als Administrator ausführen“, Erhöhung durch Windows), wäre %APPDATA% das
        ; dieses Kontos, nicht das der Person, die deinstalliert.
        Call un.thubKontoIstSitzungskonto
        ${if} $0 == 1
          Call un.thubDatenordnerDesBenutzers
        ${else}
          StrCpy $0 ""
        ${endIf}
      ${endIf}
      Call un.thubDatenordnerPruefen
      StrCpy $thubDatenordner $0
      Pop $0
    ${endIf}
  FunctionEnd

  ; $0 = 1, wenn dieser Prozess unter dem Konto läuft, das an der Windows-Sitzung angemeldet ist (Domäne und Name);
  ; sonst 0, auch wenn sich eines davon nicht lesen lässt.
  Function un.thubKontoIstSitzungskonto
    Push $1
    Push $2
    Push $3
    Push $4
    Push $5
    Push $6
    StrCpy $0 0
    ; Konto dieses Prozesses als DOMÄNE\Name (NameSamCompatible).
    System::Call 'secur32::GetUserNameExW(i 2, w .r1, *i ${NSIS_MAX_STRLEN})i .r2'
    ; GetUserNameExW gibt ein BOOLEAN (1 Byte) zurück; der Rest des Registers ist zufällig.
    IntOp $2 $2 & 0xFF
    ${if} $2 != 0
      ; Konto der Sitzung: WTSDomainName (7) und WTSUserName (5) der eigenen Sitzung.
      System::Call 'wtsapi32::WTSQuerySessionInformationW(p 0, i -1, i 7, *p .r3, *i .r4)i .r2'
      ${if} $2 != 0
        System::Call 'kernel32::lstrcpynW(w .r5, p r3, i ${NSIS_MAX_STRLEN})p'
        System::Call 'wtsapi32::WTSFreeMemory(p r3)'
        System::Call 'wtsapi32::WTSQuerySessionInformationW(p 0, i -1, i 5, *p .r3, *i .r4)i .r2'
        ${if} $2 != 0
          System::Call 'kernel32::lstrcpynW(w .r6, p r3, i ${NSIS_MAX_STRLEN})p'
          System::Call 'wtsapi32::WTSFreeMemory(p r3)'
          ${if} $6 != ""
          ${andIf} $1 == "$5\$6"
            StrCpy $0 1
          ${endIf}
        ${endIf}
      ${endIf}
    ${endIf}
    Pop $6
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
  FunctionEnd

  ; Lässt in $0 nur einen absoluten Pfad stehen (X:\… oder \\Server\…), der auf \THub endet, nicht die Wurzel eines
  ; Laufwerks ist und weder in Pfaden unzulässige Zeichen noch / (Windows liest / wie \, etwa in C:\x/..\THub) noch \..\
  ; enthält; sonst leert es $0. So führt auch ein unerwarteter Wert, etwa aus UAC_AsUser_Call, nie zu einem Löschen.
  Function un.thubDatenordnerPruefen
    Push $1
    Push $2
    Push $3
    StrCpy $1 $0 "" -5
    ${if} $1 S!= "\THub"
      StrCpy $0 ""
    ${endIf}
    StrCpy $1 $0 2 1
    StrCpy $2 $0 2
    ${if} $1 != ":\"
    ${andIf} $2 != "\\"
      StrCpy $0 ""
    ${endIf}
    StrLen $2 $0
    IntOp $2 $2 - 6
    StrCpy $1 $0 1 $2
    ${if} $1 == ":"
      StrCpy $0 ""
    ${endIf}
    StrLen $2 $0
    StrCpy $3 0
    ${while} $3 < $2
      StrCpy $1 $0 1 $3
      ${if} $1 == '"'
      ${orIf} $1 == "<"
      ${orIf} $1 == ">"
      ${orIf} $1 == "|"
      ${orIf} $1 == "*"
      ${orIf} $1 == "?"
      ${orIf} $1 == "/"
        StrCpy $0 ""
        ${break}
      ${endIf}
      ${if} $1 == ":"
      ${andIf} $3 != 1
        StrCpy $0 ""
        ${break}
      ${endIf}
      StrCpy $1 $0 4 $3
      ${if} $1 == "\..\"
        StrCpy $0 ""
        ${break}
      ${endIf}
      IntOp $3 $3 + 1
    ${endWhile}
    Pop $3
    Pop $2
    Pop $1
  FunctionEnd

  ; $0 = Datenordner der installierten THub (%APPDATA%\THub) des Kontos, unter dem dieser Prozess läuft; leer, wenn
  ; %APPDATA% unbekannt ist. Electron legt die Daten immer beim Benutzer ab, auch bei einer Installation für alle.
  Function un.thubDatenordnerDesBenutzers
    SetShellVarContext current
    StrCpy $0 ""
    ${if} $APPDATA != ""
      StrCpy $0 "$APPDATA\THub"
    ${endIf}
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
  FunctionEnd
!macroend

; Deinstallation. electron-builder fügt das Makro am Anfang seines Abschnitts ein, nachdem es geprüft hat, dass THub
; nicht mehr läuft (sonst fragt es nach dem Beenden), und bevor es die Programmdateien entfernt.
!macro customUnInstall
  ; Ticket 48: Der Deinstaller von electron-builder lässt den Eintrag „Mit Windows starten“ stehen. Electron schreibt
  ; ihn als Wert „THub“ unter Run des Benutzers und, im Task-Manager deaktiviert, unter StartupApproved\Run; dorthin
  ; schreibt auch der Task-Manager. Beide Werte verschwinden nur bei einer echten Deinstallation: Bei einem Update ruft
  ; der neue Installer den alten Deinstaller mit --updated auf, und der Autostart soll bleiben.
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "THub"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "THub"
  ${endIf}

  ; Ticket 55: Mit dem Häkchen löscht der Deinstaller den Datenordner der installierten THub ganz, sonst nichts. Nie bei
  ; einem Update (--updated) und nie ohne Oberfläche (/S; der neue Installer ruft den alten Deinstaller auch so auf).
  ${ifNot} ${isUpdated}
  ${andIfNot} ${Silent}
  ${andIf} $thubAlleDatenLoeschen == ${BST_CHECKED}
    Push $0
    Push $1
    ; $1 ist erst ungleich 0, wenn die Umgebungsvariable für cmd gesetzt ist; vorher löscht nichts.
    StrCpy $1 0
    ; Den Ordner hat die erste Seite bestimmt (un.thubSeiteDatenVerlassen). Die Details des Deinstallers zeigt
    ; electron-builder nie (ShowUninstDetails nevershow); was der Nutzer wissen muss, sagt deshalb eine MessageBox.
    ${if} $thubDatenordner == ""
      MessageBox MB_ICONEXCLAMATION|MB_OK "Die Daten von THub wurden nicht gelöscht: Der Datenordner des angemeldeten Benutzers liess sich nicht bestimmen." /SD IDOK
    ${endIf}
    ${if} $thubDatenordner != ""
    ${andIf} ${FileExists} "$thubDatenordner\*.*"
      DetailPrint "Lösche alle Daten von THub: $thubDatenordner"
      ; Den Ordner bekommt cmd über eine Umgebungsvariable und ohne verzögerte Erweiterung (/v:off, auch gegen
      ; DelayedExpansion in der Registry): Stünde er in der Befehlszeile, ersetzte cmd darin %NAME% und !NAME!, und
      ; beides darf in einem Benutzernamen vorkommen. Den Wert einer Variablen wertet cmd nicht nochmals aus.
      StrCpy $0 $thubDatenordner
      System::Call 'kernel32::SetEnvironmentVariable(t "THUB_DATENORDNER_LOESCHEN", t r0)i .r1'
      ; Gelöscht wird nur, wenn die Variable sicher genau diesen Ordner enthält, nie ein älterer Wert.
      ReadEnvStr $0 THUB_DATENORDNER_LOESCHEN
      ${if} $1 == 0
      ${orIf} $0 S!= $thubDatenordner
        MessageBox MB_ICONEXCLAMATION|MB_OK "Die Daten von THub wurden nicht gelöscht. Sie liegen weiter in:$\r$\n$thubDatenordner" /SD IDOK
      ${endIf}
    ${endIf}
    ${if} $thubDatenordner != ""
    ${andIf} ${FileExists} "$thubDatenordner\*.*"
    ${andIf} $1 != 0
    ${andIf} $0 S== $thubDatenordner
      StrCpy $1 0
      ${do}
        IntOp $1 $1 + 1
        ; rmdir /s von cmd statt RMDir /r: RMDir /r von NSIS 3.0.4.1 folgt Junctions und löscht den Inhalt ihres
        ; Ziels mit, auch ausserhalb des Datenordners. rmdir /s entfernt nur die Junction selbst. Was sich nicht
        ; löschen lässt (etwa eine gesperrte Datei), bleibt liegen, ohne dass die Deinstallation scheitert.
        nsExec::Exec '"$SYSDIR\cmd.exe" /d /v:off /c rmdir /s /q "%THUB_DATENORDNER_LOESCHEN%"'
        Pop $0
        ${ifNot} ${FileExists} "$thubDatenordner\*.*"
          ${exitDo}
        ${endIf}
        ${if} $1 >= 3
          MessageBox MB_ICONEXCLAMATION|MB_OK "Nicht alle Daten von THub liessen sich löschen. Der Rest liegt in:$\r$\n$thubDatenordner" /SD IDOK
          ${exitDo}
        ${endIf}
        ; Eben beendete Prozesse von THub (etwa die Shells der Tabs) halten womöglich noch Dateien: kurz warten.
        Sleep 1000
      ${loop}
      System::Call 'kernel32::SetEnvironmentVariable(t "THUB_DATENORDNER_LOESCHEN", p 0)'
    ${endIf}
    Pop $1
    Pop $0
  ${endIf}
!macroend
