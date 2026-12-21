import { describe, expect, it } from 'vitest'
import { ELEVATION_DECLINED_ARG } from '../src/main/utils/elevationArgs'
import {
  buildHiddenPowerShellArgs,
  buildRestartAsAdminPlan,
  buildRestartAsAdminSpawnPlan,
  buildRestartAsAdminVbsContent,
  encodeRestartAsAdminScript
} from '../src/main/utils/restartAsAdmin'

describe('buildRestartAsAdminPlan', () => {
  it('keeps try/catch as one statement (no semicolon between them)', () => {
    const { script } = buildRestartAsAdminPlan({
      pid: 4242,
      exePath: String.raw`C:\Program Files\Koala Clash\Koala Clash.exe`,
      argv: []
    })
    expect(script).toMatch(/try \{[\s\S]*\} catch \{/)
    expect(script).not.toMatch(/\}\s*;\s*catch/)
    expect(script).toMatch(/Wait-Process -Id 4242/)
    expect(script).toMatch(/-Verb RunAs/)
    expect(script).toMatch(new RegExp(ELEVATION_DECLINED_ARG))
  })

  it('quotes paths with spaces and strips a prior elevation-declined arg', () => {
    const { script } = buildRestartAsAdminPlan({
      pid: 7,
      exePath: String.raw`C:\Program Files\Koala Clash\Koala Clash.exe`,
      argv: ['--some-flag', ELEVATION_DECLINED_ARG]
    })
    expect(script).toMatch(/'C:\\Program Files\\Koala Clash\\Koala Clash\.exe'/)
    expect(script).toMatch(/-ArgumentList @\('--some-flag'\)/)
    expect(script).not.toMatch(
      new RegExp(`-ArgumentList @\\([^)]*${ELEVATION_DECLINED_ARG}[^)]*\\)\\s*-Verb RunAs`)
    )
  })
})

describe('hidden elevate trampoline', () => {
  it('builds PowerShell args with WindowStyle Hidden and EncodedCommand', () => {
    const { script } = buildRestartAsAdminPlan({
      pid: 99,
      exePath: String.raw`C:\Program Files\Koala Clash\Koala Clash.exe`,
      argv: []
    })
    const encoded = encodeRestartAsAdminScript(script)
    const args = buildHiddenPowerShellArgs(encoded)
    expect(args.slice(0, 5)).toEqual([
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden'
    ])
    expect(args[5]).toBe('-EncodedCommand')
    expect(args[6]).toBe(encoded)
  })

  it('spawns wscript //B //Nologo with detached hidden options', () => {
    const plan = buildRestartAsAdminSpawnPlan(String.raw`C:\Temp\elevate.vbs`)
    expect(plan.command).toBe('wscript.exe')
    expect(plan.args).toEqual(['//B', '//Nologo', String.raw`C:\Temp\elevate.vbs`])
    expect(plan.options.detached).toBe(true)
    expect(plan.options.stdio).toBe('ignore')
    expect(plan.options.windowsHide).toBe(true)
    expect(buildRestartAsAdminVbsContent('abc')).toMatch(/, 0, False/)
  })
})
