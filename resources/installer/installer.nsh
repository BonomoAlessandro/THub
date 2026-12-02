; Eigene Schritte im Installer von electron-builder, eingebunden über `build.nsis.include` in package.json.

; Deinstallation (Ticket 48): Der Deinstaller von electron-builder lässt den Eintrag „Mit Windows starten“ stehen. Electron
; schreibt ihn als Wert „THub“ unter Run des Benutzers und, im Task-Manager deaktiviert, unter StartupApproved\Run;
; dorthin schreibt auch der Task-Manager. Beide Werte verschwinden nur bei einer echten Deinstallation: Bei einem Update
; ruft der neue Installer den alten Deinstaller mit --updated auf, und der Autostart soll bleiben.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "THub"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "THub"
  ${endIf}
!macroend
