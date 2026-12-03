; Eigene Schritte im Installer von electron-builder, eingebunden über `build.nsis.include` in package.json.
; electron-builder setzt diese Datei vor sein eigenes Skript; BUILD_UNINSTALLER ist nur beim Bau des Deinstallers gesetzt.

; Alle Daten löschen (Ticket 55): Häkchen auf der ersten Seite des Deinstallers, anfangs aus. Leer oder 0 heisst aus.
!ifdef BUILD_UNINSTALLER
  !include nsDialogs.nsh
  Var thubAlleDatenLoeschen
  Var thubAlleDatenHaekchen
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

    ${NSD_CreateCheckbox} 0u 0u 100% 24u "Auch alle Daten von THub löschen (Tabs, Verlauf, Aufgaben und die weiteren Claude-Konten)"
    Pop $thubAlleDatenHaekchen
    ; Anfangs aus. Zurück auf dieser Seite gilt, was zuletzt mit „Deinstallieren“ bestätigt wurde.
    ${if} $thubAlleDatenLoeschen == ${BST_CHECKED}
      ${NSD_Check} $thubAlleDatenHaekchen
    ${endIf}

    ${NSD_CreateLabel} 12u 32u 288u 32u "Ohne Häkchen bleiben die Daten erhalten, und eine neue Installation findet sie wieder. Der Ordner .claude von Claude Code bleibt in jedem Fall unberührt."
    Pop $0

    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$(^UninstallBtn)"

    nsDialogs::Show
  FunctionEnd

  Function un.thubSeiteDatenVerlassen
    ${NSD_GetState} $thubAlleDatenHaekchen $thubAlleDatenLoeschen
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
    ; Electron legt die Daten immer beim Benutzer ab, auch bei einer Installation für alle Benutzer.
    ${if} $installMode == "all"
      SetShellVarContext current
    ${endIf}
    ${if} $APPDATA != ""
    ${andIf} ${FileExists} "$APPDATA\THub\*.*"
      DetailPrint "Lösche alle Daten von THub: $APPDATA\THub"
      StrCpy $1 0
      ${do}
        IntOp $1 $1 + 1
        ; rmdir /s von cmd statt RMDir /r: RMDir /r von NSIS 3.0.4.1 folgt Junctions und löscht den Inhalt ihres
        ; Ziels mit, auch ausserhalb des Datenordners. rmdir /s entfernt nur die Junction selbst. Was sich nicht
        ; löschen lässt (etwa eine gesperrte Datei), bleibt liegen, ohne dass die Deinstallation scheitert.
        nsExec::Exec '"$SYSDIR\cmd.exe" /d /c rmdir /s /q "$APPDATA\THub"'
        Pop $0
        ${ifNot} ${FileExists} "$APPDATA\THub\*.*"
          ${exitDo}
        ${endIf}
        ${if} $1 >= 3
          DetailPrint "Nicht alle Daten von THub liessen sich löschen; der Rest bleibt in $APPDATA\THub."
          ${exitDo}
        ${endIf}
        ; Eben beendete Prozesse von THub (etwa die Shells der Tabs) halten womöglich noch Dateien: kurz warten.
        Sleep 1000
      ${loop}
    ${endIf}
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
    Pop $1
    Pop $0
  ${endIf}
!macroend
