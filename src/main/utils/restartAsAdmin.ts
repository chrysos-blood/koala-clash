import { spawn, type SpawnOptions } from 'child_process'
import { writeFileSync } from 'fs'
import os from 'os'
import path from 'path'
import { ELEVATION_DECLINED_ARG } from './elevationArgs'

export type RestartAsAdminPlan = {
  /** PowerShell script run after this process exits */
  script: string
}

export type RestartAsAdminSpawnPlan = {
  command: string
  args: string[]
  options: SpawnOptions
}

function quotePowerShell(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/**
 * Build the PowerShell that relaunches the app elevated after this PID exits.
 *
 * Important: `try` / `catch` must NOT be separated by `;` — that is a PowerShell
 * parse error, so RunAs never runs and the app simply closes.
 */
export function buildRestartAsAdminPlan(options: {
  pid: number
  exePath: string
  argv: readonly string[]
  waitTimeoutSeconds?: number
}): RestartAsAdminPlan {
  const waitTimeoutSeconds = options.waitTimeoutSeconds ?? 30
  const exe = quotePowerShell(options.exePath)
  const args = options.argv.filter((arg) => arg !== ELEVATION_DECLINED_ARG)
  const elevatedArgList =
    args.length > 0 ? ` -ArgumentList @(${args.map(quotePowerShell).join(',')})` : ''
  const declinedArg = quotePowerShell(ELEVATION_DECLINED_ARG)

  // Newlines keep try/catch as one statement; do not join try/catch with ';'.
  const script = [
    `Wait-Process -Id ${options.pid} -Timeout ${waitTimeoutSeconds} -ErrorAction SilentlyContinue`,
    `try {`,
    `  Start-Process -FilePath ${exe}${elevatedArgList} -Verb RunAs -ErrorAction Stop`,
    `} catch {`,
    `  Start-Process -FilePath ${exe} -ArgumentList @(${declinedArg})`,
    `}`
  ].join('\n')

  return { script }
}

/** UTF-16LE base64 payload for powershell.exe -EncodedCommand */
export function encodeRestartAsAdminScript(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64')
}

/**
 * Hidden PowerShell argv (no console flash). Kept as a pure helper for tests.
 * -WindowStyle Hidden alone is not enough when started via `cmd start` on some hosts;
 * the VBS Run style-0 trampoline is what actually suppresses the window.
 */
export function buildHiddenPowerShellArgs(encodedCommand: string): string[] {
  return [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-WindowStyle',
    'Hidden',
    '-EncodedCommand',
    encodedCommand
  ]
}

/**
 * VBScript that starts the elevate waiter with WScript.Shell.Run style 0 (completely
 * hidden). Avoids the blank console that `cmd /c start /b powershell` still shows.
 */
export function buildRestartAsAdminVbsContent(encodedCommand: string): string {
  const args = buildHiddenPowerShellArgs(encodedCommand)
  // EncodedCommand is base64 ([A-Za-z0-9+/=]) so this command line needs no extra quoting.
  const commandLine = ['powershell.exe', ...args].join(' ')
  const vbsStringLiteral = `"${commandLine.replace(/"/g, '""')}"`
  return `CreateObject("WScript.Shell").Run ${vbsStringLiteral}, 0, False\r\n`
}

/**
 * Spawn plan for the VBS trampoline. `wscript` is a GUI subsystem process, so
 * `detached` + `stdio: 'ignore'` does not self-exit the way console PowerShell did.
 */
export function buildRestartAsAdminSpawnPlan(vbsPath: string): RestartAsAdminSpawnPlan {
  return {
    command: 'wscript.exe',
    args: ['//B', '//Nologo', vbsPath],
    options: {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    }
  }
}

/** Write the VBS trampoline and spawn it detached (Windows only). */
export function spawnRestartAsAdminPowerShell(script: string): void {
  const encoded = encodeRestartAsAdminScript(script)
  const vbs = buildRestartAsAdminVbsContent(encoded)
  const vbsPath = path.join(os.tmpdir(), `koala-clash-elevate-${process.pid}.vbs`)
  writeFileSync(vbsPath, vbs, 'ascii')
  const plan = buildRestartAsAdminSpawnPlan(vbsPath)
  spawn(plan.command, plan.args, plan.options).unref()
}
