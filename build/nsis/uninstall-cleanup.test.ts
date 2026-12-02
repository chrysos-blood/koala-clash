import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const nshPath = join(dirname(fileURLToPath(import.meta.url)), 'installer.nsh')

describe('NSIS customUnInstall cleanup', () => {
  it('defines customUnInstall and deletes scheduled tasks', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    assert.match(nsh, /!macro customUnInstall/)
    assert.match(nsh, /schtasks\.exe \/Delete \/TN "koala-clash" \/F/)
    assert.match(nsh, /schtasks\.exe \/Delete \/TN "koala-clash-run" \/F/)
  })

  it('removes AppData, updater, Tauri leftovers, and migration temp', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    assert.match(nsh, /RMDir \/r "\$APPDATA\\Koala-Clash"/)
    assert.match(nsh, /RMDir \/r "\$LOCALAPPDATA\\koala-clash-updater"/)
    assert.match(nsh, /RMDir \/r "\$APPDATA\\io\.github\.koala-clash"/)
    assert.match(nsh, /RMDir \/r "\$LOCALAPPDATA\\io\.github\.koala-clash"/)
    assert.match(nsh, /Delete "\$TEMP\\koala-clash-migration-profiles\.yaml"/)
    assert.match(nsh, /SetShellVarContext current/)
  })
})

describe('NSIS customInit upgrade safety', () => {
  it('backs up Tauri profiles without running any uninstaller', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    assert.match(nsh, /!macro customInit/)
    assert.match(nsh, /io\.github\.koala-clash\\profiles\.yaml/)
    assert.match(nsh, /koala-clash-migration-profiles\.yaml/)
    assert.doesNotMatch(nsh, /ExecWait/)
    assert.doesNotMatch(nsh, /uninstall\.exe/i)
  })

  it('documents that Electron upgrade must not invoke customUnInstall wipe', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    assert.match(nsh, /wiped profiles/i)
    assert.match(nsh, /customInit must not invoke this for Electron upgrades/i)
  })
})
