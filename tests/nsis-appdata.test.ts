import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nsh = readFileSync(join(root, 'build/nsis/installer.nsh'), 'utf8')
const builder = readFileSync(join(root, 'electron-builder.yml'), 'utf8')

function macroBlock(name: string): string {
  const start = nsh.indexOf(`!macro ${name}`)
  expect(start).toBeGreaterThanOrEqual(0)
  const end = nsh.indexOf('!macroend', start)
  expect(end).toBeGreaterThan(start)
  return nsh.slice(start, end)
}

describe('NSIS AppData preservation', () => {
  it('never deletes AppData on uninstall', () => {
    expect(builder).toMatch(/deleteAppDataOnUninstall:\s*false/)
    const uninstall = macroBlock('customUnInstall')
    expect(uninstall).toMatch(/\$\{ifNot\} \$\{isUpdated\}/)
    expect(uninstall).not.toMatch(/\$APPDATA\\koala-clash/)
    expect(uninstall).not.toMatch(/\$APPDATA\\Koala-Clash/)
  })

  it('does not run the previous uninstall.exe from customInit', () => {
    const init = macroBlock('customInit')
    expect(init).not.toMatch(/ExecWait[^\n]*uninstall\.exe/)
    expect(init).toMatch(/koala-clash-userdata-migrate/)
  })
})
