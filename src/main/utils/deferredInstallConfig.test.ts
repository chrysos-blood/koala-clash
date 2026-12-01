import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'
import {
  deferInstallConfigDeepLink,
  isInstallConfigDeepLink,
  mergeDeferredDeepLinkIntoArgv,
  peekDeferredInstallConfigDeepLink,
  shouldDeferInstallConfig,
  takeDeferredInstallConfigDeepLink
} from './deferredInstallConfig'

describe('deferredInstallConfig', () => {
  beforeEach(() => {
    takeDeferredInstallConfigDeepLink()
  })

  it('defers only while the admin gate is active', () => {
    assert.equal(shouldDeferInstallConfig(true), true)
    assert.equal(shouldDeferInstallConfig(false), false)
  })

  it('recognizes install-config deep links across protocol aliases', () => {
    assert.equal(
      isInstallConfigDeepLink('koala-clash://install-config?url=https%3A%2F%2Fexample.com%2Fa'),
      true
    )
    assert.equal(isInstallConfigDeepLink('clash://install-config?url=https://x'), true)
    assert.equal(isInstallConfigDeepLink('mihomo://install-config?url=https://x'), true)
    assert.equal(isInstallConfigDeepLink('koala-clash://other?url=https://x'), false)
    assert.equal(isInstallConfigDeepLink('https://example.com'), false)
  })

  it('queues latest URL and merges into relaunch argv once', () => {
    const first = 'koala-clash://install-config?url=https%3A%2F%2Fa.example%2F1'
    const second = 'koala-clash://install-config?url=https%3A%2F%2Fb.example%2F2'
    deferInstallConfigDeepLink(first)
    deferInstallConfigDeepLink(second)
    assert.equal(peekDeferredInstallConfigDeepLink(), second)

    const merged = mergeDeferredDeepLinkIntoArgv(['--flag'], peekDeferredInstallConfigDeepLink())
    assert.deepEqual(merged, ['--flag', second])
    assert.deepEqual(mergeDeferredDeepLinkIntoArgv(merged, second), merged)

    assert.equal(takeDeferredInstallConfigDeepLink(), second)
    assert.equal(takeDeferredInstallConfigDeepLink(), null)
  })
})
