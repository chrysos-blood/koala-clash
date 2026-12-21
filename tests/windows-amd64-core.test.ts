import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const dirs = vi.hoisted(() => ({
  root: ''
}))

vi.mock('../src/main/utils/dirs', () => ({
  bundledCorePath: (core: string) => join(dirs.root, 'sidecar', `${core}.exe`),
  dataDir: () => dirs.root,
  downloadedCoreDir: () => join(dirs.root, 'downloaded'),
  mihomoCoreDir: () => join(dirs.root, 'sidecar')
}))

import {
  WINDOWS_AMD64_DEFAULT_LEVEL,
  chooseWindowsAmd64Level,
  ensureWindowsAmd64Core,
  isIllegalInstructionFailure,
  isWindowsAmd64,
  isWindowsAmd64Level,
  selectedWindowsAmd64Level,
  probeCoreBinary,
  shouldReplaceActiveCore,
  windowsAmd64AssetName,
  windowsAmd64VariantFile
} from '../src/main/core/windowsAmd64Core'

function writeIllegalInstructionExe(file: string): Promise<void> {
  const dos = Buffer.alloc(0x80, 0)
  dos.write('MZ', 0)
  dos.writeUInt32LE(0x80, 0x3c)

  const pe = Buffer.alloc(0x18 + 0xf0, 0)
  pe.write('PE\0\0', 0)
  pe.writeUInt16LE(0x8664, 4)
  pe.writeUInt16LE(1, 6)
  pe.writeUInt16LE(0xf0, 20)
  pe.writeUInt16LE(0x22, 22)
  const opt = 24
  pe.writeUInt16LE(0x20b, opt)
  pe.writeUInt32LE(0x1000, opt + 16)
  pe.writeBigUInt64LE(0x140000000n, opt + 24)
  pe.writeUInt32LE(0x1000, opt + 32)
  pe.writeUInt32LE(0x200, opt + 36)
  pe.writeUInt16LE(6, opt + 40)
  pe.writeUInt16LE(6, opt + 48)
  pe.writeUInt32LE(0x2000, opt + 56)
  pe.writeUInt32LE(0x200, opt + 60)
  pe.writeUInt16LE(3, opt + 68)
  pe.writeUInt32LE(16, opt + 108)

  const sect = Buffer.alloc(40, 0)
  sect.write('.text', 0)
  sect.writeUInt32LE(0x200, 8)
  sect.writeUInt32LE(0x1000, 12)
  sect.writeUInt32LE(0x200, 16)
  sect.writeUInt32LE(0x200, 20)
  sect.writeUInt32LE(0x60000020, 36)

  const image = Buffer.alloc(0x400, 0)
  Buffer.concat([dos, pe, sect]).copy(image, 0)
  image[0x200] = 0x0f
  image[0x201] = 0x0b
  return writeFile(file, image)
}

describe('Windows amd64 Mihomo asset selection', () => {
  afterEach(async () => {
    if (dirs.root) {
      await rm(dirs.root, { recursive: true, force: true })
      dirs.root = ''
    }
  })

  it('names official MetaCubeX v2 and v3 assets', () => {
    expect(windowsAmd64AssetName('v2')).toBe('mihomo-windows-amd64-v2')
    expect(windowsAmd64AssetName('v3')).toBe('mihomo-windows-amd64-v3')
    expect(windowsAmd64AssetName('v1')).toBe('mihomo-windows-amd64-v1')
    expect(WINDOWS_AMD64_DEFAULT_LEVEL).toBe('v2')
    expect(windowsAmd64VariantFile('mihomo', 'v2')).toBe('mihomo-amd64-v2.exe')
    expect(windowsAmd64VariantFile('mihomo-alpha', 'v3')).toBe('mihomo-alpha-amd64-v3.exe')
  })

  it('prefers v3, then default v2, then v1 fallback', () => {
    expect(chooseWindowsAmd64Level({ v3: true, v2: true, v1: true })).toBe('v3')
    expect(chooseWindowsAmd64Level({ v3: false, v2: true, v1: true })).toBe('v2')
    expect(chooseWindowsAmd64Level({ v3: false, v2: false, v1: true })).toBe('v1')
    expect(chooseWindowsAmd64Level({ v3: false, v2: false, v1: false })).toBeUndefined()
  })

  it('treats a Windows illegal-instruction crash as an unusable core', () => {
    expect(isIllegalInstructionFailure({ code: 3221225501, signal: null })).toBe(true)
    expect(isIllegalInstructionFailure({ signal: 'SIGILL' })).toBe(true)
    expect(isIllegalInstructionFailure({ code: 1 })).toBe(false)
  })

  it('replaces a packaged core and keeps a self-upgraded binary', () => {
    expect(
      shouldReplaceActiveCore({
        activeRunnable: true,
        activeHash: 'packaged-v2',
        variantHashes: ['packaged-v3', 'packaged-v2', 'packaged-v1']
      })
    ).toBe(true)
    expect(
      shouldReplaceActiveCore({
        activeRunnable: true,
        activeHash: 'self-upgraded',
        variantHashes: ['packaged-v3', 'packaged-v2', 'packaged-v1']
      })
    ).toBe(false)
    expect(
      shouldReplaceActiveCore({
        activeRunnable: false,
        activeHash: 'broken-v3',
        variantHashes: ['packaged-v3', 'packaged-v2']
      })
    ).toBe(true)
  })

  it('only applies the Windows x64 path', () => {
    expect(isWindowsAmd64('win32', 'x64')).toBe(true)
    expect(isWindowsAmd64('win32', 'arm64')).toBe(false)
    expect(isWindowsAmd64('linux', 'x64')).toBe(false)
  })

  it('falls back to v2 when the v3 binary dies with an illegal-instruction crash', async () => {
    if (process.platform !== 'win32' || process.arch !== 'x64') return

    dirs.root = await mkdtemp(join(tmpdir(), 'koala-amd64-'))
    const sidecar = join(dirs.root, 'sidecar')
    await mkdir(sidecar, { recursive: true })
    const v3 = join(sidecar, 'mihomo-amd64-v3.exe')
    const v2 = join(sidecar, 'mihomo-amd64-v2.exe')
    const active = join(sidecar, 'mihomo.exe')
    await writeIllegalInstructionExe(v3)
    await writeFile(v2, 'packaged-v2-core')
    await writeIllegalInstructionExe(active)

    expect(await probeCoreBinary(v3)).toBe(false)
    expect(await probeCoreBinary(active)).toBe(false)

    await ensureWindowsAmd64Core('mihomo', {
      probe: async (file) => {
        if (file === v3) return probeCoreBinary(file)
        if (file === v2) return true
        const crashed = await probeCoreBinary(file)
        if (!crashed) {
          const contents = await readFile(file, 'utf8').catch(() => '')
          return contents === 'packaged-v2-core'
        }
        return crashed
      },
      hash: async (file) => (await readFile(file)).toString('hex')
    })

    expect(await readFile(active, 'utf8')).toBe('packaged-v2-core')
    expect(await readFile(join(dirs.root, 'sidecar', 'mihomo.amd64-level'), 'utf8')).toBe('v2')
  })

  it('reads the selected level from the same variant the selector installed', async () => {
    if (!isWindowsAmd64()) return

    dirs.root = await mkdtemp(join(tmpdir(), 'koala-amd64-level-'))
    const sidecar = join(dirs.root, 'sidecar')
    await mkdir(sidecar, { recursive: true })
    await writeFile(join(sidecar, 'mihomo-amd64-v3.exe'), 'packaged-v3-core')
    await writeFile(join(sidecar, 'mihomo-amd64-v2.exe'), 'packaged-v2-core')
    await writeFile(join(sidecar, 'mihomo.exe'), 'packaged-v3-core')
    await writeFile(join(sidecar, 'mihomo.amd64-level'), 'v2')

    expect(
      await selectedWindowsAmd64Level('mihomo', {
        hash: async (file) => (await readFile(file)).toString('hex')
      })
    ).toBe('v3')
  })

  it('falls back to the selector marker when the active core was upgraded', async () => {
    if (!isWindowsAmd64()) return

    dirs.root = await mkdtemp(join(tmpdir(), 'koala-amd64-marker-'))
    const sidecar = join(dirs.root, 'sidecar')
    await mkdir(sidecar, { recursive: true })
    await writeFile(join(sidecar, 'mihomo-amd64-v3.exe'), 'packaged-v3-core')
    await writeFile(join(sidecar, 'mihomo-amd64-v2.exe'), 'packaged-v2-core')
    await writeFile(join(sidecar, 'mihomo.exe'), 'self-upgraded-core')
    await writeFile(join(sidecar, 'mihomo.amd64-level'), 'v3')

    expect(isWindowsAmd64Level('v3')).toBe(true)
    expect(isWindowsAmd64Level('amd64')).toBe(false)
    expect(
      await selectedWindowsAmd64Level('mihomo', {
        hash: async (file) => (await readFile(file)).toString('hex')
      })
    ).toBe('v3')
  })
})
