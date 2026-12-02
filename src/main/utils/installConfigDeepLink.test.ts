import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { afterEach, describe, it } from 'node:test'
import {
  extractInstallConfigProfileUrl,
  isProfileUrlAlreadyImported,
  parkInstallConfigWhenYieldingLock,
  partitionArgvDeepLinks,
  prepareElevateTaskHandoffArgs,
  resolveInstallConfigDeepLinkForPrimary,
  shouldShowInstallConfigConfirm,
  takePendingInstallConfigDeepLink,
  writePendingInstallConfigDeepLink
} from './installConfigDeepLink'

describe('installConfigDeepLink', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    while (tempDirs.length) {
      const dir = tempDirs.pop()
      if (dir) rmSync(dir, { recursive: true, force: true })
    }
  })

  function tempTaskDir(): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'koala-pending-'))
    tempDirs.push(dir)
    return dir
  }

  it('extracts profile URL from install-config deep links', () => {
    assert.equal(
      extractInstallConfigProfileUrl(
        'koala-clash://install-config?url=https%3A%2F%2Fnothing-important.top%2FnGU3VZfpCnCtaUN8'
      ),
      'https://nothing-important.top/nGU3VZfpCnCtaUN8'
    )
    assert.equal(extractInstallConfigProfileUrl('koala-clash://other?url=https://x'), null)
    assert.equal(extractInstallConfigProfileUrl('koala-clash://install-config'), null)
  })

  it('skips import confirm when the subscription URL is already imported', () => {
    const url = 'https://nothing-important.top/nGU3VZfpCnCtaUN8'
    const items = [{ id: '1', name: 'Morningstar', url }]

    assert.equal(isProfileUrlAlreadyImported(url, items), true)
    assert.equal(shouldShowInstallConfigConfirm({ profileUrl: url, existingItems: items }), false)
    assert.equal(
      shouldShowInstallConfigConfirm({
        profileUrl: 'https://example.com/new',
        existingItems: items
      }),
      true
    )
    assert.equal(isProfileUrlAlreadyImported(url, []), false)
  })

  it('keeps protocol deep links out of elevate param.txt handoff', () => {
    const taskDir = tempTaskDir()
    const deepLink =
      'koala-clash://install-config?url=https%3A%2F%2Fnothing-important.top%2FnGU3VZfpCnCtaUN8'
    const param = prepareElevateTaskHandoffArgs(taskDir, ['--flag', deepLink, 'noadmin'])

    assert.equal(param, '--flag noadmin')
    assert.equal(takePendingInstallConfigDeepLink(taskDir), deepLink)
    assert.equal(takePendingInstallConfigDeepLink(taskDir), null)
  })

  it('writes empty param and still parks install-config for one-shot consume', () => {
    const taskDir = tempTaskDir()
    const deepLink = 'clash://install-config?url=https://example.com/a'
    assert.equal(prepareElevateTaskHandoffArgs(taskDir, [deepLink]), 'empty')

    const pendingPath = path.join(taskDir, 'pending-install-config.txt')
    assert.equal(readFileSync(pendingPath, 'utf8'), deepLink)

    writePendingInstallConfigDeepLink(taskDir, null)
    assert.equal(existsSync(pendingPath), false)
  })

  it('does not treat a stale non-deep-link pending file as install-config', () => {
    const taskDir = tempTaskDir()
    writeFileSync(path.join(taskDir, 'pending-install-config.txt'), 'empty', 'utf8')
    assert.equal(takePendingInstallConfigDeepLink(taskDir), null)
  })

  it('partitions argv into deep links vs other args', () => {
    assert.deepEqual(
      partitionArgvDeepLinks([
        'noadmin',
        'koala-clash://install-config?url=https://a',
        '--trace',
        'mihomo://install-config?url=https://b'
      ]),
      {
        deepLinks: [
          'koala-clash://install-config?url=https://a',
          'mihomo://install-config?url=https://b'
        ],
        otherArgs: ['noadmin', '--trace']
      }
    )
  })

  it('parks argv install-config when yielding the single-instance lock', () => {
    const taskDir = tempTaskDir()
    const deepLink = 'koala-clash://install-config?url=https://example.com/sub'
    parkInstallConfigWhenYieldingLock(taskDir, ['empty', deepLink])
    assert.equal(takePendingInstallConfigDeepLink(taskDir), deepLink)
  })

  it('primary second-instance prefers argv and otherwise consumes pending file', () => {
    const taskDir = tempTaskDir()
    const pending = 'koala-clash://install-config?url=https://pending.example/a'
    const argvLink = 'koala-clash://install-config?url=https://argv.example/b'
    writePendingInstallConfigDeepLink(taskDir, pending)

    assert.equal(
      resolveInstallConfigDeepLinkForPrimary({ argv: ['empty'], taskDirectory: taskDir }),
      pending
    )
    assert.equal(existsSync(path.join(taskDir, 'pending-install-config.txt')), false)

    writePendingInstallConfigDeepLink(taskDir, pending)
    assert.equal(
      resolveInstallConfigDeepLinkForPrimary({
        argv: [argvLink],
        taskDirectory: taskDir
      }),
      argvLink
    )
    assert.equal(existsSync(path.join(taskDir, 'pending-install-config.txt')), false)
  })
})
