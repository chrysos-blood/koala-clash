import { spawn, type SpawnOptions } from 'child_process'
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

/**
 * Windows PowerShell exits immediately when spawned with `detached: true` +
 * `stdio: 'ignore'` (no console / DETACHED_PROCESS). Route through `cmd /c start /b`
 * and `-EncodedCommand` so the waiter survives `app.quit()` and can show UAC.
 */
export function buildRestartAsAdminSpawnPlan(script: string): RestartAsAdminSpawnPlan {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  return {
    command: 'cmd.exe',
    args: [
      '/d',
      '/s',
      '/c',
      `start "" /b powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}`
    ],
    options: {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      windowsVerbatimArguments: true
    }
  }
}

/** Spawn detached PowerShell for the elevate-after-exit plan (Windows only). */
export function spawnRestartAsAdminPowerShell(script: string): void {
  const plan = buildRestartAsAdminSpawnPlan(script)
  spawn(plan.command, plan.args, plan.options).unref()
}
