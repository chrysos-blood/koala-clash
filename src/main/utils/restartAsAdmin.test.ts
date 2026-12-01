import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ELEVATION_DECLINED_ARG } from './elevationArgs'
import { buildRestartAsAdminPlan } from './restartAsAdmin'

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
