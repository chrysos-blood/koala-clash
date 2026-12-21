import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { safeWriteTextFile } from '../src/main/utils/safeWriteFile'

const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('safeWriteTextFile', () => {
  it('writes through a temp file and keeps the previous content as backup', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'koala-safe-write-'))
    dirs.push(dir)
    const file = join(dir, 'mihomo.yaml')
    await safeWriteTextFile(file, 'tun:\n  enable: false\n')
    await safeWriteTextFile(file, 'tun:\n  enable: true\n')
    expect(await readFile(file, 'utf8')).toContain('enable: true')
    expect(await readFile(`${file}.backup`, 'utf8')).toContain('enable: false')
  })
})
