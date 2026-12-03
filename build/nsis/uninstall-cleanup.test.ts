import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const nshPath = join(dirname(fileURLToPath(import.meta.url)), 'installer.nsh')
const builderYmlPath = join(dirname(fileURLToPath(import.meta.url)), '../../electron-builder.yml')

function macroBlock(nsh: string, name: string): string {
  const start = nsh.indexOf(`!macro ${name}`)
  assert.ok(start >= 0, `missing !macro ${name}`)
  const end = nsh.indexOf('!macroend', start)
  assert.ok(end > start, `missing !macroend for ${name}`)
  return nsh.slice(start, end)
}

describe('NSIS customUnInstall — no AppData wipe', () => {
  it('defines customUnInstall and deletes scheduled tasks only on deliberate uninstall', () => {
    const wipeBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customUnInstall')
    assert.match(wipeBlock, /\$\{ifNot\} \$\{isUpdated\}/)
    assert.match(wipeBlock, /schtasks\.exe \/Delete \/TN "koala-clash" \/F/)
    assert.match(wipeBlock, /schtasks\.exe \/Delete \/TN "koala-clash-run" \/F/)
  })

  it('never RMDirs AppData, updater, or Tauri leftovers from customUnInstall', () => {
    const wipeBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customUnInstall')
    assert.doesNotMatch(wipeBlock, /RMDir/)
    assert.doesNotMatch(wipeBlock, /\$APPDATA\\Koala-Clash/)
    assert.doesNotMatch(wipeBlock, /\$APPDATA\\koala-clash/)
    assert.doesNotMatch(wipeBlock, /koala-clash-updater/)
    assert.doesNotMatch(wipeBlock, /io\.github\.koala-clash/)
  })

  it('documents that user data clearing is in-app reset only', () => {
    const nsh = readFileSync(nshPath, 'utf8')
    assert.match(nsh, /resetAppConfig/)
    assert.match(nsh, /Do NOT RMDir AppData/i)
  })

  it('keeps deleteAppDataOnUninstall false in electron-builder.yml', () => {
    const yml = readFileSync(builderYmlPath, 'utf8')
    assert.match(yml, /deleteAppDataOnUninstall:\s*false/)
  })
})

describe('NSIS customInit upgrade safety', () => {
  it('backs up Tauri profiles without running any uninstaller', () => {
    const initBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customInit')
    assert.match(initBlock, /io\.github\.koala-clash\\profiles\.yaml/)
    assert.match(initBlock, /koala-clash-migration-profiles\.yaml/)
    assert.doesNotMatch(initBlock, /ExecWait/)
    assert.doesNotMatch(initBlock, /ExecWait[^\n]*uninstall\.exe/i)
    assert.doesNotMatch(initBlock, /nsExec::[^\n]*uninstall\.exe/i)
  })

  it('moves Electron AppData aside (C1 rename) before uninstallOldVersion can wipe it', () => {
    const initBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customInit')
    assert.match(initBlock, /koala-clash-userdata-migrate/)
    assert.match(initBlock, /Rename "\$APPDATA\\koala-clash" "\$TEMP\\koala-clash-userdata-migrate"/)
    assert.match(initBlock, /Rename "\$APPDATA\\Koala-Clash" "\$TEMP\\koala-clash-userdata-migrate"/)
    assert.match(initBlock, /uninstallOldVersion/)
    assert.doesNotMatch(initBlock, /CopyFiles \/SILENT "\$APPDATA\\koala-clash/)
  })

  it('exports scheduled task XML before old uninstaller deletes them', () => {
    const initBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customInit')
    assert.match(initBlock, /schtasks\.exe" \/Query \/TN "koala-clash" \/XML/)
    assert.match(initBlock, /schtasks\.exe" \/Query \/TN "koala-clash-run" \/XML/)
  })
})

describe('NSIS customInstall one-hop restore', () => {
  it('renames migrated AppData back and recreates elevate tasks', () => {
    const installBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customInstall')
    assert.match(
      installBlock,
      /Rename "\$TEMP\\koala-clash-userdata-migrate" "\$APPDATA\\koala-clash"/
    )
    assert.match(installBlock, /schtasks\.exe" \/Create \/TN "koala-clash"/)
    assert.match(installBlock, /schtasks\.exe" \/Create \/TN "koala-clash-run"/)
  })

  it('keeps Tauri migration restore after the userdata migrate', () => {
    const installBlock = macroBlock(readFileSync(nshPath, 'utf8'), 'customInstall')
    const migrateBack = installBlock.indexOf('koala-clash-userdata-migrate')
    const migrationRestore = installBlock.indexOf('koala-clash-migration-profiles.yaml')
    assert.ok(migrateBack >= 0)
    assert.ok(migrationRestore > migrateBack)
  })
})

describe('in-app reset remains the AppData wipe path', () => {
  it('resetAppConfig still deletes dataDir on Windows', () => {
    const misc = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../src/main/sys/misc.ts'),
      'utf8'
    )
    assert.match(misc, /export function resetAppConfig/)
    assert.match(misc, /rmdir \/s \/q "\$\{dataDir\(\)\}"/)
  })
})
