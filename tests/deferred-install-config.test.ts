import { beforeEach, describe, expect, it } from 'vitest'
import {
  deferInstallConfigDeepLink,
  isInstallConfigDeepLink,
  mergeDeferredDeepLinkIntoArgv,
  peekDeferredInstallConfigDeepLink,
  shouldDeferInstallConfig,
  takeDeferredInstallConfigDeepLink
} from '../src/main/utils/deferredInstallConfig'

describe('deferredInstallConfig', () => {
  beforeEach(() => {
    takeDeferredInstallConfigDeepLink()
  })

  it('defers only while the admin gate is active', () => {
    expect(shouldDeferInstallConfig(true)).toBe(true)
    expect(shouldDeferInstallConfig(false)).toBe(false)
  })

  it('recognizes install-config deep links across protocol aliases', () => {
    expect(
      isInstallConfigDeepLink('koala-clash://install-config?url=https%3A%2F%2Fexample.com%2Fa')
    ).toBe(true)
    expect(isInstallConfigDeepLink('clash://install-config?url=https://x')).toBe(true)
    expect(isInstallConfigDeepLink('mihomo://install-config?url=https://x')).toBe(true)
    expect(isInstallConfigDeepLink('koala-clash://other?url=https://x')).toBe(false)
  })

  it('queues latest URL and merges into relaunch argv once', () => {
    const first = 'koala-clash://install-config?url=https%3A%2F%2Fa.example%2F1'
    const second = 'koala-clash://install-config?url=https%3A%2F%2Fb.example%2F2'
    deferInstallConfigDeepLink(first)
    deferInstallConfigDeepLink(second)
    expect(peekDeferredInstallConfigDeepLink()).toBe(second)

    const merged = mergeDeferredDeepLinkIntoArgv(['--flag'], peekDeferredInstallConfigDeepLink())
    expect(merged).toEqual(['--flag', second])
    expect(mergeDeferredDeepLinkIntoArgv(merged, second)).toEqual(merged)

    expect(takeDeferredInstallConfigDeepLink()).toBe(second)
    expect(takeDeferredInstallConfigDeepLink()).toBeNull()
  })
})
