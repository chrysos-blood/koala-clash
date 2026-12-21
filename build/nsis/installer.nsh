; The service the app ships in resources\files; its other names are in src/main/utils/dirs.ts
!define KOALA_SERVICE_NAME "KoalaClashService"

!macro customInit
  ; --- One-hop shield vs pre-fix wiping uninstall.exe (C1: move aside) ---
  ;
  ; electron-builder installSection always runs uninstallOldVersion: it copies and
  ; executes the PREVIOUS uninstall.exe with /S /KEEP_APP_DATA --updated. Built-in
  ; AppData deletion honors --updated, but customUnInstall is compiled into that old
  ; binary. Builds that still RMDir AppData will wipe once when this setup upgrades
  ; over them. Move userData out of the wipe path here; customInstall moves it back.
  ;
  ; Do NOT run any existing "Koala Clash" uninstaller from customInit.

  ; Force current user context to resolve $APPDATA correctly
  ; (perMachine installers may default to all-users context)
  SetShellVarContext current

  RMDir /r "$TEMP\koala-clash-userdata-migrate"
  Delete "$TEMP\koala-clash-upgrade-tasks\task-koala-clash.xml"
  Delete "$TEMP\koala-clash-upgrade-tasks\task-koala-clash-run.xml"
  RMDir /r "$TEMP\koala-clash-upgrade-tasks"
  CreateDirectory "$TEMP\koala-clash-upgrade-tasks"

  ; Electron userData: %APPDATA%\koala-clash (package.json name). Historical NSIS used
  ; Koala-Clash — same folder on Windows case-insensitive volumes. Rename (not copy).
  IfFileExists "$APPDATA\koala-clash\*.*" 0 shield_appdata_alt
    Rename "$APPDATA\koala-clash" "$TEMP\koala-clash-userdata-migrate"
    Goto shield_tasks
  shield_appdata_alt:
  IfFileExists "$APPDATA\Koala-Clash\*.*" 0 shield_tasks
    Rename "$APPDATA\Koala-Clash" "$TEMP\koala-clash-userdata-migrate"
  shield_tasks:

  ; Old wiping uninstall.exe also deletes elevate/autostart tasks on upgrade; export XML.
  nsExec::ExecToLog 'cmd /c "%SystemRoot%\System32\schtasks.exe" /Query /TN "koala-clash" /XML > "$TEMP\koala-clash-upgrade-tasks\task-koala-clash.xml"'
  nsExec::ExecToLog 'cmd /c "%SystemRoot%\System32\schtasks.exe" /Query /TN "koala-clash-run" /XML > "$TEMP\koala-clash-upgrade-tasks\task-koala-clash-run.xml"'

  ; --- Migration from old Koala Clash (Tauri) app ---
  ;
  ; Backup Tauri profiles only. Do NOT run the existing "Koala Clash" uninstaller
  ; here: Electron shares the same product name / install folder. Older builds'
  ; customUnInstall RMDir'd %APPDATA%\Koala-Clash and wiped profiles on every setup.
  ; Tauri AppData remains readable by migrateFromOldApp() if the user never removed it.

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

  ; Stop leftover Sparkle / Koala services so files can be replaced. Do not delete
  ; the service here: this fork keeps elevation as the default, and service mode
  ; stays opt-in from Settings.
  nsExec::ExecToStack '"$SYSDIR\net.exe" stop SparkleService'
  Pop $R8
  Pop $R9
  nsExec::ExecToStack '"$SYSDIR\net.exe" stop ${KOALA_SERVICE_NAME}'
  Pop $R8
  Pop $R9
!macroend

!macro customInstall
  ; --- Move userData back after uninstallOldVersion (old exe may have wiped the path) ---
  SetShellVarContext current
  IfFileExists "$TEMP\koala-clash-userdata-migrate\*.*" 0 restore_tasks
    ; Path may be empty/recreated; clear only if we have the migrated tree to restore.
    RMDir /r "$APPDATA\koala-clash"
    Rename "$TEMP\koala-clash-userdata-migrate" "$APPDATA\koala-clash"
  restore_tasks:
  ; Recreate scheduled tasks only when XML export looks like Task Scheduler XML.
  IfFileExists "$TEMP\koala-clash-upgrade-tasks\task-koala-clash.xml" 0 restore_task_run
    nsExec::ExecToLog 'cmd /c findstr /C:"<Task" "$TEMP\koala-clash-upgrade-tasks\task-koala-clash.xml" >nul && "%SystemRoot%\System32\schtasks.exe" /Create /TN "koala-clash" /XML "$TEMP\koala-clash-upgrade-tasks\task-koala-clash.xml" /F'
  restore_task_run:
  IfFileExists "$TEMP\koala-clash-upgrade-tasks\task-koala-clash-run.xml" 0 shield_cleanup
    nsExec::ExecToLog 'cmd /c findstr /C:"<Task" "$TEMP\koala-clash-upgrade-tasks\task-koala-clash-run.xml" >nul && "%SystemRoot%\System32\schtasks.exe" /Create /TN "koala-clash-run" /XML "$TEMP\koala-clash-upgrade-tasks\task-koala-clash-run.xml" /F'
  shield_cleanup:
  RMDir /r "$TEMP\koala-clash-upgrade-tasks"
  RMDir /r "$TEMP\koala-clash-userdata-migrate"

  ; --- Copy migration file to new app data directory ---
  IfFileExists "$TEMP\koala-clash-migration-profiles.yaml" 0 no_migration_file
    CreateDirectory "$APPDATA\koala-clash"
    CopyFiles /SILENT "$TEMP\koala-clash-migration-profiles.yaml" "$APPDATA\koala-clash\.migration-profiles.yaml"
    Delete "$TEMP\koala-clash-migration-profiles.yaml"
  no_migration_file:
  SetShellVarContext all
!macroend

; Deliberate Add/Remove uninstall: remove elevate/autostart tasks and the optional
; service. Do NOT RMDir AppData / profiles here — clearing user data is in-app reset only.
; Skip cleanup when electron-builder passes --updated (uninstallOldVersion upgrade path).
!macro customUnInstall
  ${ifNot} ${isUpdated}
    nsExec::ExecToLog 'schtasks.exe /Delete /TN "koala-clash" /F'
    nsExec::ExecToLog 'schtasks.exe /Delete /TN "koala-clash-run" /F'
    nsExec::ExecToStack '"$SYSDIR\net.exe" stop ${KOALA_SERVICE_NAME}'
    Pop $R8
    Pop $R9
    nsExec::ExecToStack '"$SYSDIR\sc.exe" delete ${KOALA_SERVICE_NAME}'
    Pop $R8
    Pop $R9
    RMDir /r "C:\ProgramData\koala-clash\app"
  ${endIf}
!macroend
