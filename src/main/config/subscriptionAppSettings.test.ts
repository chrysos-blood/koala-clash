import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  applySubscriptionAppSettings,
  parseEditProfileFileHeader,
  parseStrictBooleanHeader,
  parseSubscriptionAppSettings,
  type SubscriptionAppSettingsDeps
} from './subscriptionAppSettings'

function createDeps(initial?: {
  silentStart?: boolean
  useCustomTrayMenu?: boolean
  autoRun?: boolean
}): SubscriptionAppSettingsDeps & {
  state: {
    silentStart: boolean
    useCustomTrayMenu: boolean
    autoRun: boolean
    enableCalls: number
    disableCalls: number
    patches: Partial<AppConfig>[]
  }
} {
  const state = {
    silentStart: initial?.silentStart ?? false,
    useCustomTrayMenu: initial?.useCustomTrayMenu ?? false,
    autoRun: initial?.autoRun ?? false,
    enableCalls: 0,
    disableCalls: 0,
    patches: [] as Partial<AppConfig>[]
  }

  return {
    state,
    getAppConfig: async () => ({
      silentStart: state.silentStart,
      useCustomTrayMenu: state.useCustomTrayMenu
    }),
    patchAppConfig: async (patch) => {
      state.patches.push(patch)
      if (patch.silentStart !== undefined) state.silentStart = patch.silentStart
      if (patch.useCustomTrayMenu !== undefined) state.useCustomTrayMenu = patch.useCustomTrayMenu
    },
    checkAutoRun: async () => state.autoRun,
    enableAutoRun: async () => {
      state.enableCalls += 1
      state.autoRun = true
    },
    disableAutoRun: async () => {
      state.disableCalls += 1
      state.autoRun = false
    }
  }
}

describe('parseStrictBooleanHeader', () => {
  it('accepts case-insensitive true/false only', () => {
    assert.equal(parseStrictBooleanHeader('true'), true)
    assert.equal(parseStrictBooleanHeader('FALSE'), false)
    assert.equal(parseStrictBooleanHeader(' True '), true)
    assert.equal(parseStrictBooleanHeader('1'), undefined)
    assert.equal(parseStrictBooleanHeader('yes'), undefined)
    assert.equal(parseStrictBooleanHeader(''), undefined)
    assert.equal(parseStrictBooleanHeader(undefined), undefined)
  })
})

describe('parseSubscriptionAppSettings', () => {
  it('parses each allowlisted header when true', () => {
    const parsed = parseSubscriptionAppSettings({
      'subscription-autostart': 'true',
      'x-silent-start': 'TRUE',
      'advanced-tray-menu': 'true',
      'global-mode': 'false'
    })
    assert.deepEqual(parsed, [
      { header: 'autostart', value: true },
      { header: 'silent-start', value: true },
      { header: 'advanced-tray-menu', value: true }
    ])
  })

  it('parses each allowlisted header when false', () => {
    const parsed = parseSubscriptionAppSettings({
      autostart: 'false',
      'silent-start': 'False',
      'cdn-advanced-tray-menu': 'false'
    })
    assert.deepEqual(parsed, [
      { header: 'autostart', value: false },
      { header: 'silent-start', value: false },
      { header: 'advanced-tray-menu', value: false }
    ])
  })

  it('ignores absent and invalid values', () => {
    const parsed = parseSubscriptionAppSettings({
      autostart: 'yes',
      'silent-start': '1',
      'other-header': 'true'
    })
    assert.deepEqual(parsed, [])
  })
})

describe('applySubscriptionAppSettings', () => {
  it('applies each header true', async () => {
    const deps = createDeps()
    await applySubscriptionAppSettings(
      [
        { header: 'autostart', value: true },
        { header: 'silent-start', value: true },
        { header: 'advanced-tray-menu', value: true }
      ],
      deps
    )
    assert.equal(deps.state.autoRun, true)
    assert.equal(deps.state.enableCalls, 1)
    assert.equal(deps.state.silentStart, true)
    assert.equal(deps.state.useCustomTrayMenu, true)
  })

  it('applies each header false', async () => {
    const deps = createDeps({
      silentStart: true,
      useCustomTrayMenu: true,
      autoRun: true
    })
    await applySubscriptionAppSettings(
      [
        { header: 'autostart', value: false },
        { header: 'silent-start', value: false },
        { header: 'advanced-tray-menu', value: false }
      ],
      deps
    )
    assert.equal(deps.state.autoRun, false)
    assert.equal(deps.state.disableCalls, 1)
    assert.equal(deps.state.silentStart, false)
    assert.equal(deps.state.useCustomTrayMenu, false)
  })

  it('absent settings leave previous values (sticky no-op)', async () => {
    const deps = createDeps({
      silentStart: true,
      useCustomTrayMenu: true,
      autoRun: true
    })
    await applySubscriptionAppSettings([], deps)
    assert.equal(deps.state.autoRun, true)
    assert.equal(deps.state.enableCalls, 0)
    assert.equal(deps.state.disableCalls, 0)
    assert.equal(deps.state.silentStart, true)
    assert.equal(deps.state.useCustomTrayMenu, true)
    assert.equal(deps.state.patches.length, 0)
  })

  it('present then absent keeps sticky last applied values', async () => {
    const deps = createDeps()
    await applySubscriptionAppSettings(
      [
        { header: 'autostart', value: true },
        { header: 'silent-start', value: true },
        { header: 'advanced-tray-menu', value: true }
      ],
      deps
    )
    // Later refresh with no headers → parse returns [] → apply is sticky
    await applySubscriptionAppSettings(parseSubscriptionAppSettings({}), deps)
    assert.equal(deps.state.autoRun, true)
    assert.equal(deps.state.silentStart, true)
    assert.equal(deps.state.useCustomTrayMenu, true)
    assert.equal(deps.state.enableCalls, 1)
    assert.equal(deps.state.disableCalls, 0)
  })
})

describe('parseEditProfileFileHeader', () => {
  it('defaults hidden when never seen and header absent', () => {
    assert.equal(parseEditProfileFileHeader({}), undefined)
    assert.equal(parseEditProfileFileHeader({ 'other-header': 'true' }), undefined)
  })

  it('applies true/false when present (suffix-tolerant)', () => {
    assert.equal(parseEditProfileFileHeader({ 'edit-profile-file': 'true' }), true)
    assert.equal(parseEditProfileFileHeader({ 'x-edit-profile-file': 'FALSE' }), false)
    assert.equal(parseEditProfileFileHeader({ 'cdn-edit-profile-file': ' True ' }), true)
  })

  it('keeps previous when header disappears (sticky)', () => {
    assert.equal(parseEditProfileFileHeader({}, true), true)
    assert.equal(parseEditProfileFileHeader({}, false), false)
    assert.equal(
      parseEditProfileFileHeader({ 'global-mode': 'false' }, true),
      true
    )
  })

  it('invalid values leave previous sticky', () => {
    assert.equal(parseEditProfileFileHeader({ 'edit-profile-file': 'yes' }, true), true)
    assert.equal(parseEditProfileFileHeader({ 'edit-profile-file': '1' }, false), false)
    assert.equal(parseEditProfileFileHeader({ 'edit-profile-file': '' }), undefined)
  })

  it('present false after previous true disables', () => {
    assert.equal(
      parseEditProfileFileHeader({ 'edit-profile-file': 'false' }, true),
      false
    )
  })
})
