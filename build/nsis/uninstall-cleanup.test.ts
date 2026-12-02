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
    assert.match(nsh, /RMDir \/r "\$APPDATA\\koala-clash"/)
    assert.match(nsh, /RMDir \/r "\$LOCALAPPDATA\\koala-clash-updater"/)
    assert.match(nsh, /RMDir \/r "\$APPDATA\\io\.github\.koala-clash"/)
    assert.match(nsh, /RMDir \/r "\$LOCALAPPDATA\\io\.github\.koala-clash"/)
    assert.match(nsh, /Delete "\$TEMP\\koala-clash-migration-profiles\.yaml"/)
    assert.match(nsh, /SetShellVarContext current/)
  })

  it('skips AppData wipe when electron-builder passes --updated on upgrade', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    assert.match(nsh, /\$\{ifNot\} \$\{isUpdated\}/)
    assert.match(nsh, /uninstallOldVersion/i)
    assert.match(nsh, /--updated/)
    const wipeBlock = nsh.slice(nsh.indexOf('!macro customUnInstall'))
    assert.match(wipeBlock, /\$\{ifNot\} \$\{isUpdated\}[\s\S]*RMDir \/r "\$APPDATA\\Koala-Clash"[\s\S]*\$\{endif\}/)
  })
})

describe('NSIS customInit upgrade safety', () => {
  it('backs up Tauri profiles without running any uninstaller', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    const initStart = nsh.indexOf('!macro customInit')
    const initEnd = nsh.indexOf('!macroend', initStart)
    const initBlock = nsh.slice(initStart, initEnd)
    assert.match(initBlock, /!macro customInit/)
    assert.match(initBlock, /io\.github\.koala-clash\\profiles\.yaml/)
    assert.match(initBlock, /koala-clash-migration-profiles\.yaml/)
    assert.doesNotMatch(initBlock, /ExecWait/)
    assert.doesNotMatch(initBlock, /uninstall\.exe/i)
  })

  it('documents that Electron upgrade must not invoke customUnInstall wipe', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    assert.match(nsh, /wiped profiles/i)
    assert.match(nsh, /customUnInstall is inserted BEFORE that check/i)
  })
})
