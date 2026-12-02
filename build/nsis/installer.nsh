!macro customInit
  ; --- Migration from old Koala Clash (Tauri) app ---
  ;
  ; Backup Tauri profiles only. Do NOT run the existing "Koala Clash" uninstaller
  ; here: Electron shares the same product name / install folder, and after KC-4
  ; customUnInstall RMDir's %APPDATA%\Koala-Clash. Running uninstall on every
  ; setup wiped profiles, elevate tasks, and forced first-run admin on in-place
  ; Electron upgrades (including custom install directories). Tauri AppData remains
  ; readable by migrateFromOldApp() if the user never removed it.

  ; Force current user context to resolve $APPDATA correctly
  ; (perMachine installers may default to all-users context)
  SetShellVarContext current

  ; Check if old profiles.yaml exists and back it up
  ; Try Roaming AppData first, then Local AppData as fallback
  IfFileExists "$APPDATA\io.github.koala-clash\profiles.yaml" 0 check_localappdata
    CopyFiles /SILENT "$APPDATA\io.github.koala-clash\profiles.yaml" "$TEMP\koala-clash-migration-profiles.yaml"
    Goto backup_done
  check_localappdata:
  IfFileExists "$LOCALAPPDATA\io.github.koala-clash\profiles.yaml" 0 backup_done
    CopyFiles /SILENT "$LOCALAPPDATA\io.github.koala-clash\profiles.yaml" "$TEMP\koala-clash-migration-profiles.yaml"
  backup_done:

  ; Restore context for the rest of the installer
  SetShellVarContext all
!macroend

!macro customInstall
  ; --- Copy migration file to new app data directory ---
  SetShellVarContext current
  IfFileExists "$TEMP\koala-clash-migration-profiles.yaml" 0 no_migration_file
    CreateDirectory "$APPDATA\Koala-Clash"
    CopyFiles /SILENT "$TEMP\koala-clash-migration-profiles.yaml" "$APPDATA\Koala-Clash\.migration-profiles.yaml"
    Delete "$TEMP\koala-clash-migration-profiles.yaml"
  no_migration_file:
  SetShellVarContext all
!macroend

; Full cleanup so users do not need a manual wipe after uninstall.
; perMachine uninstall already runs elevated, so schtasks /Delete works without a second UAC.
;
; electron-builder's installSection always runs uninstallOldVersion on in-place upgrades and
; passes --updated (/KEEP_APP_DATA). Built-in AppData deletion honors that flag, but
; customUnInstall is inserted BEFORE that check — so this wipe must skip when ${isUpdated}.
; customInit must also never invoke uninstall.exe (see above). Real Add/Remove uninstall
; has no --updated and still wipes AppData + elevate tasks here.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; Autostart + elevation helper tasks (ignore failures if already absent)
    nsExec::ExecToLog 'schtasks.exe /Delete /TN "koala-clash" /F'
    nsExec::ExecToLog 'schtasks.exe /Delete /TN "koala-clash-run" /F'

    ; User-scoped app data / caches / old Tauri leftovers / updater staging.
    ; Electron userData is %APPDATA%\koala-clash (package.json name); historical NSIS
    ; scripts used Koala-Clash — same folder on Windows case-insensitive volumes.
    SetShellVarContext current
    RMDir /r "$APPDATA\Koala-Clash"
    RMDir /r "$APPDATA\koala-clash"
    RMDir /r "$LOCALAPPDATA\koala-clash-updater"
    RMDir /r "$APPDATA\io.github.koala-clash"
    RMDir /r "$LOCALAPPDATA\io.github.koala-clash"
    Delete "$TEMP\koala-clash-migration-profiles.yaml"
    SetShellVarContext all
  ${endif}
!macroend
