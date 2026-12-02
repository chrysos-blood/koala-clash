!macro customInit
  ; --- Upgrade shield (chicken-egg with pre-#13 uninstall.exe) ---
  ;
  ; electron-builder's installSection always runs uninstallOldVersion, which copies and
  ; executes the PREVIOUS uninstall.exe with /S /KEEP_APP_DATA --updated. Built-in
  ; AppData deletion honors --updated, but customUnInstall is compiled into that old
  ; binary. Builds before #13 wipe AppData + delete elevate tasks unconditionally, so
  ; installing a fixed setup OVER a pre-#13 install still wipes once. Backup here;
  ; customInstall restores after uninstallOldVersion finishes.
  ;
  ; Do NOT run any existing "Koala Clash" uninstaller from customInit (see below).

  ; Force current user context to resolve $APPDATA correctly
  ; (perMachine installers may default to all-users context)
  SetShellVarContext current

  RMDir /r "$TEMP\koala-clash-upgrade-shield"
  CreateDirectory "$TEMP\koala-clash-upgrade-shield"

  ; Electron userData lives under %APPDATA%\koala-clash (package.json name). Historical
  ; NSIS used Koala-Clash — same folder on Windows case-insensitive volumes.
  IfFileExists "$APPDATA\koala-clash\*.*" 0 shield_appdata_alt
    CreateDirectory "$TEMP\koala-clash-upgrade-shield\appdata"
    CopyFiles /SILENT "$APPDATA\koala-clash\*.*" "$TEMP\koala-clash-upgrade-shield\appdata"
    FileOpen $0 "$TEMP\koala-clash-upgrade-shield\HAS_APPDATA" w
    FileClose $0
    Goto shield_tasks
  shield_appdata_alt:
  IfFileExists "$APPDATA\Koala-Clash\*.*" 0 shield_tasks
    CreateDirectory "$TEMP\koala-clash-upgrade-shield\appdata"
    CopyFiles /SILENT "$APPDATA\Koala-Clash\*.*" "$TEMP\koala-clash-upgrade-shield\appdata"
    FileOpen $0 "$TEMP\koala-clash-upgrade-shield\HAS_APPDATA" w
    FileClose $0
  shield_tasks:

  ; Pre-#13 customUnInstall also deletes these on upgrade; export XML for restore.
  nsExec::ExecToLog 'cmd /c "%SystemRoot%\System32\schtasks.exe" /Query /TN "koala-clash" /XML > "$TEMP\koala-clash-upgrade-shield\task-koala-clash.xml"'
  nsExec::ExecToLog 'cmd /c "%SystemRoot%\System32\schtasks.exe" /Query /TN "koala-clash-run" /XML > "$TEMP\koala-clash-upgrade-shield\task-koala-clash-run.xml"'

  ; --- Migration from old Koala Clash (Tauri) app ---
  ;
  ; Backup Tauri profiles only. Do NOT run the existing "Koala Clash" uninstaller
  ; here: Electron shares the same product name / install folder, and after KC-4
  ; customUnInstall RMDir's %APPDATA%\Koala-Clash. Running uninstall on every
  ; setup wiped profiles, elevate tasks, and forced first-run admin on in-place
  ; Electron upgrades (including custom install directories). Tauri AppData remains
  ; readable by migrateFromOldApp() if the user never removed it.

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
  ; --- Restore upgrade shield after uninstallOldVersion (may have wiped via old exe) ---
  SetShellVarContext current
  IfFileExists "$TEMP\koala-clash-upgrade-shield\HAS_APPDATA" 0 restore_tasks
    CreateDirectory "$APPDATA\koala-clash"
    CopyFiles /SILENT "$TEMP\koala-clash-upgrade-shield\appdata\*.*" "$APPDATA\koala-clash"
  restore_tasks:
  ; Recreate scheduled tasks only when XML export looks like Task Scheduler XML
  ; (failed /Query still creates a small error text file).
  IfFileExists "$TEMP\koala-clash-upgrade-shield\task-koala-clash.xml" 0 restore_task_run
    nsExec::ExecToLog 'cmd /c findstr /C:"<Task" "$TEMP\koala-clash-upgrade-shield\task-koala-clash.xml" >nul && "%SystemRoot%\System32\schtasks.exe" /Create /TN "koala-clash" /XML "$TEMP\koala-clash-upgrade-shield\task-koala-clash.xml" /F'
  restore_task_run:
  IfFileExists "$TEMP\koala-clash-upgrade-shield\task-koala-clash-run.xml" 0 shield_cleanup
    nsExec::ExecToLog 'cmd /c findstr /C:"<Task" "$TEMP\koala-clash-upgrade-shield\task-koala-clash-run.xml" >nul && "%SystemRoot%\System32\schtasks.exe" /Create /TN "koala-clash-run" /XML "$TEMP\koala-clash-upgrade-shield\task-koala-clash-run.xml" /F'
  shield_cleanup:
  RMDir /r "$TEMP\koala-clash-upgrade-shield"

  ; --- Copy migration file to new app data directory ---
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
;
; Chicken-egg: the ${isUpdated} gate only helps AFTER this build's uninstall.exe is on disk.
; Installing this build over a pre-#13 install still runs the OLD wiping uninstaller once;
; the upgrade shield in customInit/customInstall is what preserves data for that hop.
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
