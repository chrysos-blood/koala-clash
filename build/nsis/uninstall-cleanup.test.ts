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
