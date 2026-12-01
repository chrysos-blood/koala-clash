import { copyFile, rename, unlink, writeFile } from 'fs/promises'
import { existsSync } from 'fs'

/**
 * Write text via tmp → (backup) → rename so a crash mid-write cannot leave a
 * truncated config. Mirrors the app-config writer; kept tiny on purpose.
 */
export async function safeWriteTextFile(filePath: string, content: string): Promise<void> {
  const tmpPath = `${filePath}.tmp`
  const backupPath = `${filePath}.backup`

  try {
    await writeFile(tmpPath, content, 'utf-8')
    if (existsSync(filePath)) {
      await copyFile(filePath, backupPath)
      if (process.platform === 'win32') {
        await unlink(filePath)
      }
    }
    if (existsSync(tmpPath)) {
      await rename(tmpPath, filePath)
    }
  } catch (e) {
    if (existsSync(tmpPath)) {
      try {
        await unlink(tmpPath)
      } catch {
        // ignore cleanup failure
      }
    }
    throw e
  }
}
