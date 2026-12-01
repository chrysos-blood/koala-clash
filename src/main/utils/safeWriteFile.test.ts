import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mkdtemp, readFile, writeFile, rm } from 'fs/promises'
import { existsSync } from 'fs'
import os from 'os'
import path from 'path'
import { safeWriteTextFile } from './safeWriteFile'

describe('safeWriteTextFile', () => {
  it('writes content and leaves a backup of the previous file', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'koala-safe-write-'))
    const filePath = path.join(dir, 'mihomo.yaml')
    try {
      await writeFile(filePath, 'tun:\n  enable: false\n', 'utf-8')
      await safeWriteTextFile(filePath, 'tun:\n  enable: true\n')

      assert.equal(await readFile(filePath, 'utf-8'), 'tun:\n  enable: true\n')
      assert.equal(await readFile(`${filePath}.backup`, 'utf-8'), 'tun:\n  enable: false\n')
      assert.equal(existsSync(`${filePath}.tmp`), false)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('creates the target when it did not exist yet', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'koala-safe-write-'))
    const filePath = path.join(dir, 'fresh.yaml')
    try {
      await safeWriteTextFile(filePath, 'proxyMode: true\n')
      assert.equal(await readFile(filePath, 'utf-8'), 'proxyMode: true\n')
      assert.equal(existsSync(`${filePath}.tmp`), false)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
