import { describe, expect, it } from 'vitest'
import {
  parseEditProfileFileHeader,
  parseStrictBooleanHeader,
  parseSubscriptionAppSettings
} from '../src/main/config/subscriptionAppSettings'

describe('subscription app settings headers', () => {
  it('parses strict true/false only', () => {
    expect(parseStrictBooleanHeader('true')).toBe(true)
    expect(parseStrictBooleanHeader('FALSE')).toBe(false)
    expect(parseStrictBooleanHeader('1')).toBeUndefined()
    expect(parseStrictBooleanHeader('yes')).toBeUndefined()
  })

  it('reads allowlisted headers by suffix', () => {
    expect(
      parseSubscriptionAppSettings({
        'subscription-autostart': 'true',
        'x-silent-start': 'TRUE',
        'advanced-tray-menu': 'false'
      })
    ).toEqual([
      { header: 'autostart', value: true },
      { header: 'silent-start', value: true },
      { header: 'advanced-tray-menu', value: false }
    ])
  })

  it('keeps edit-profile-file sticky when the header is absent', () => {
    expect(parseEditProfileFileHeader({ 'edit-profile-file': 'true' })).toBe(true)
    expect(parseEditProfileFileHeader({}, true)).toBe(true)
    expect(parseEditProfileFileHeader({ 'edit-profile-file': 'yes' }, false)).toBe(false)
  })
})
