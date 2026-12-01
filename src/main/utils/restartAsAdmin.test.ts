import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ELEVATION_DECLINED_ARG } from './elevationArgs'
import {
  buildHiddenPowerShellArgs,
  buildRestartAsAdminPlan,
  buildRestartAsAdminSpawnPlan,
  buildRestartAsAdminVbsContent,
  encodeRestartAsAdminScript
} from './restartAsAdmin'

describe('buildRestartAsAdminPlan', () => {
  it('keeps try/catch as one statement (no semicolon between them)', () => {
    const { script } = buildRestartAsAdminPlan({
      pid: 4242,
      exePath: String.raw`C:\Program Files\Koala Clash\Koala Clash.exe`,
      argv: []
    })
    assert.match(script, /try \{[\s\S]*\} catch \{/)
    assert.doesNotMatch(script, /\}\s*;\s*catch/)
    assert.match(script, /Wait-Process -Id 4242/)
    assert.match(script, /-Verb RunAs/)
    assert.match(script, new RegExp(ELEVATION_DECLINED_ARG))
  })

  it('quotes paths with spaces and strips a prior elevation-declined arg', () => {
    const { script } = buildRestartAsAdminPlan({
      pid: 7,
      exePath: String.raw`C:\Program Files\Koala Clash\Koala Clash.exe`,
      argv: ['--some-flag', ELEVATION_DECLINED_ARG]
    })
    assert.match(script, /'C:\\Program Files\\Koala Clash\\Koala Clash\.exe'/)
    assert.match(script, /-ArgumentList @\('--some-flag'\)/)
    // Declined arg must not be passed into the elevated relaunch ArgumentList
    assert.doesNotMatch(
      script,
      new RegExp(`-ArgumentList @\\([^)]*${ELEVATION_DECLINED_ARG}[^)]*\\)\\s*-Verb RunAs`)
    )
  })

  it('escapes single quotes inside the exe path for PowerShell', () => {
    const { script } = buildRestartAsAdminPlan({
      pid: 1,
      exePath: String.raw`C:\O'Brien\app.exe`,
      argv: []
    })
    assert.match(script, /'C:\\O''Brien\\app\.exe'/)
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
    assert.deepEqual(args.slice(0, 5), [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden'
    ])
    assert.equal(args[5], '-EncodedCommand')
    assert.equal(args[6], encoded)

    const decoded = Buffer.from(encoded, 'base64').toString('utf16le')
    assert.match(decoded, /Wait-Process -Id 99/)
    assert.match(decoded, /-Verb RunAs/)
  })

  it('builds VBS Run style 0 (no console) wrapping the hidden PowerShell command', () => {
    const { script } = buildRestartAsAdminPlan({
      pid: 42,
      exePath: String.raw`C:\Program Files\Koala Clash\Koala Clash.exe`,
      argv: ['koala-clash://install-config?url=https://example.com']
    })
    const encoded = encodeRestartAsAdminScript(script)
    const vbs = buildRestartAsAdminVbsContent(encoded)

    assert.match(vbs, /CreateObject\("WScript\.Shell"\)\.Run /)
    assert.match(vbs, /, 0, False/)
    assert.match(vbs, /-WindowStyle/)
    assert.match(vbs, /Hidden/)
    assert.match(vbs, /-EncodedCommand/)
    assert.ok(vbs.includes(encoded))

    const decoded = Buffer.from(encoded, 'base64').toString('utf16le')
    assert.match(decoded, /Wait-Process -Id 42/)
    assert.match(decoded, /-Verb RunAs/)
    assert.match(decoded, /install-config/)
  })

  it('spawns wscript //B //Nologo with detached hidden options (not cmd/powershell)', () => {
    const plan = buildRestartAsAdminSpawnPlan(String.raw`C:\Users\Ruslan\AppData\Local\Temp\elevate.vbs`)
    assert.equal(plan.command, 'wscript.exe')
    assert.deepEqual(plan.args, [
      '//B',
      '//Nologo',
      String.raw`C:\Users\Ruslan\AppData\Local\Temp\elevate.vbs`
    ])
    assert.equal(plan.options.detached, true)
    assert.equal(plan.options.stdio, 'ignore')
    assert.equal(plan.options.windowsHide, true)
  })
})
