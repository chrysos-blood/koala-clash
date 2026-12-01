import { spawn } from 'child_process'
import { ELEVATION_DECLINED_ARG } from './elevationArgs'

export type RestartAsAdminPlan = {
  /** PowerShell script run after this process exits */
  script: string
}

function quotePowerShell(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/**
 * Build the PowerShell that relaunches the app elevated after this PID exits.
 *
 * Important: `try` / `catch` must NOT be separated by `;` — that is a PowerShell
 * parse error, so RunAs never runs and the app simply closes (the observed bug).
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

/** Spawn detached PowerShell for the elevate-after-exit plan (Windows only). */
export function spawnRestartAsAdminPowerShell(script: string): void {
  spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true
  }).unref()
}
