import { describe, expect, it } from 'vitest'
import {
  isInstallConfigDeepLink,
  shouldDeferInstallConfig
} from '../src/main/utils/deferredInstallConfig'
import {
  isProfileUrlAlreadyImported,
  partitionArgvDeepLinks,
  shouldShowInstallConfigConfirm
} from '../src/main/utils/installConfigDeepLink'

describe('install-config deep links', () => {
  it('detects install-config URLs', () => {
    expect(isInstallConfigDeepLink('koala-clash://install-config?url=https://example.com/sub')).toBe(
      true
    )
    expect(isInstallConfigDeepLink('https://example.com')).toBe(false)
  })

  it('defers import while the admin gate is open', () => {
    expect(shouldDeferInstallConfig(true)).toBe(true)
    expect(shouldDeferInstallConfig(false)).toBe(false)
  })

  it('does not reopen confirm for an already imported URL', () => {
    expect(
      shouldShowInstallConfigConfirm({
        profileUrl: 'https://example.com/sub',
        existingItems: [{ url: 'https://example.com/sub' }]
      })
    ).toBe(false)
    expect(isProfileUrlAlreadyImported('https://example.com/sub', [{ url: ' other ' }])).toBe(false)
  })

  it('keeps protocol links out of launcher args', () => {
    expect(
      partitionArgvDeepLinks(['--flag', 'koala-clash://install-config?url=https://example.com/sub'])
    ).toEqual({
      deepLinks: ['koala-clash://install-config?url=https://example.com/sub'],
      otherArgs: ['--flag']
    })
  })
})
