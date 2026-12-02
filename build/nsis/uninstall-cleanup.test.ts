import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const nshPath = join(dirname(fileURLToPath(import.meta.url)), 'installer.nsh')

function macroBlock(nsh: string, name: string): string {
  const start = nsh.indexOf(`!macro ${name}`)
  assert.ok(start >= 0, `missing !macro ${name}`)
  const end = nsh.indexOf('!macroend', start)
  assert.ok(end > start, `missing !macroend for ${name}`)
  return nsh.slice(start, end)
}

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
    const wipeBlock = macroBlock(nsh, 'customUnInstall')
    assert.match(
      wipeBlock,
      /\$\{ifNot\} \$\{isUpdated\}[\s\S]*RMDir \/r "\$APPDATA\\Koala-Clash"[\s\S]*\$\{endif\}/
    )
  })

  it('documents chicken-egg: isUpdated only helps after this uninstall.exe is installed', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    assert.match(nsh, /Chicken-egg/i)
    assert.match(nsh, /OLD wiping uninstaller/i)
    assert.match(nsh, /upgrade shield/i)
  })
})

describe('NSIS customInit upgrade safety', () => {
  it('backs up Tauri profiles without running any uninstaller', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    const initBlock = macroBlock(nsh, 'customInit')
    assert.match(initBlock, /io\.github\.koala-clash\\profiles\.yaml/)
    assert.match(initBlock, /koala-clash-migration-profiles\.yaml/)
    assert.doesNotMatch(initBlock, /ExecWait/)
    // Comments may mention uninstall.exe (chicken-egg); customInit must not invoke it.
    assert.doesNotMatch(initBlock, /ExecWait[^\n]*uninstall\.exe/i)
    assert.doesNotMatch(initBlock, /nsExec::[^\n]*uninstall\.exe/i)
  })

  it('documents that Electron upgrade must not invoke customUnInstall wipe', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    assert.match(nsh, /wiped profiles/i)
    assert.match(nsh, /customUnInstall is inserted BEFORE that check/i)
  })

  it('backs up Electron AppData before uninstallOldVersion can wipe it', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    const initBlock = macroBlock(nsh, 'customInit')
    assert.match(initBlock, /koala-clash-upgrade-shield/)
    assert.match(initBlock, /HAS_APPDATA/)
    assert.match(initBlock, /CopyFiles \/SILENT "\$APPDATA\\koala-clash\\\*\.\*"/)
    assert.match(initBlock, /CopyFiles \/SILENT "\$APPDATA\\Koala-Clash\\\*\.\*"/)
    assert.match(initBlock, /uninstallOldVersion/)
    assert.match(initBlock, /pre-#13/i)
  })

  it('exports scheduled task XML before old uninstaller deletes them', () => {
    const initBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customInit')
    assert.match(initBlock, /schtasks\.exe" \/Query \/TN "koala-clash" \/XML/)
    assert.match(initBlock, /schtasks\.exe" \/Query \/TN "koala-clash-run" \/XML/)
  })
})

describe('NSIS customInstall upgrade shield restore', () => {
  it('restores AppData and scheduled tasks after possible old-uninstaller wipe', () => {
    const installBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customInstall')
    assert.match(installBlock, /HAS_APPDATA/)
    assert.match(
      installBlock,
      /CopyFiles \/SILENT "\$TEMP\\koala-clash-upgrade-shield\\appdata\\\*\.\*" "\$APPDATA\\koala-clash"/
    )
    assert.match(installBlock, /schtasks\.exe" \/Create \/TN "koala-clash"/)
    assert.match(installBlock, /schtasks\.exe" \/Create \/TN "koala-clash-run"/)
    assert.match(installBlock, /RMDir \/r "\$TEMP\\koala-clash-upgrade-shield"/)
  })

  it('keeps Tauri migration restore after the upgrade shield', () => {
    const installBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customInstall')
    const shieldRestore = installBlock.indexOf('HAS_APPDATA')
    const migrationRestore = installBlock.indexOf('koala-clash-migration-profiles.yaml')
    assert.ok(shieldRestore >= 0)
    assert.ok(migrationRestore > shieldRestore)
  })
})
