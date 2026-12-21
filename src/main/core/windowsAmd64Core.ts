import { execFile } from 'child_process'
import { createHash } from 'crypto'
import { copyFile, mkdir, readFile, writeFile } from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'
import { promisify } from 'util'
import { bundledCorePath, dataDir, downloadedCoreDir, mihomoCoreDir } from '../utils/dirs'

export const WINDOWS_AMD64_LEVELS = ['v3', 'v2', 'v1'] as const
export type WindowsAmd64Level = (typeof WINDOWS_AMD64_LEVELS)[number]
export const WINDOWS_AMD64_DEFAULT_LEVEL: WindowsAmd64Level = 'v2'

const execFilePromise = promisify(execFile)

export function windowsAmd64AssetName(level: WindowsAmd64Level): string {
  return `mihomo-windows-amd64-${level}`
}

export function windowsAmd64VariantFile(
  core: 'mihomo' | 'mihomo-alpha',
  level: WindowsAmd64Level
): string {
  return `${core}-amd64-${level}.exe`
}

export function isWindowsAmd64(platform = process.platform, arch = process.arch): boolean {
  return platform === 'win32' && arch === 'x64'
}

export function chooseWindowsAmd64Level(
  runnable: Partial<Record<WindowsAmd64Level, boolean>>
): WindowsAmd64Level | undefined {
  return WINDOWS_AMD64_LEVELS.find((level) => runnable[level] === true)
}

export function shouldReplaceActiveCore(options: {
  activeRunnable: boolean
  activeHash?: string
  variantHashes: string[]
}): boolean {
  if (!options.activeRunnable) return true
  if (!options.activeHash) return true
  return options.variantHashes.includes(options.activeHash)
}

async function fileHash(file: string): Promise<string | undefined> {
  try {
    return createHash('sha256').update(await readFile(file)).digest('hex')
  } catch {
    return undefined
  }
}

const WINDOWS_ILLEGAL_INSTRUCTION = 0xc000001d

export function isIllegalInstructionFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const failure = error as { code?: unknown; status?: unknown; signal?: unknown }
  if (failure.signal === 'SIGILL') return true
  const codes = [failure.code, failure.status]
  return codes.some((code) => {
    if (code === WINDOWS_ILLEGAL_INSTRUCTION || code === -1073741795) return true
    if (typeof code === 'string') {
      return code === 'SIGILL' || /c000001d/i.test(code) || code === String(WINDOWS_ILLEGAL_INSTRUCTION)
    }
    return false
  })
}

export async function probeCoreBinary(file: string): Promise<boolean> {
  if (!existsSync(file)) return false
  try {
    const { stdout, stderr } = await execFilePromise(file, ['-v'], {
      timeout: 5000,
      windowsHide: true
    })
    return /Mihomo/i.test(`${stdout}\n${stderr}`)
  } catch (error) {
    // A non-zero exit and a Windows illegal-instruction crash (0xC000001D) both mean this
    // binary must not become the active core. The caller then tries the next level.
    void isIllegalInstructionFailure(error)
    return false
  }
}

async function safeProbe(
  probe: (file: string) => Promise<boolean>,
  file: string
): Promise<boolean> {
  try {
    return await probe(file)
  } catch {
    return false
  }
}

function variantCandidates(core: 'mihomo' | 'mihomo-alpha', level: WindowsAmd64Level): string[] {
  const name = windowsAmd64VariantFile(core, level)
  return [path.join(mihomoCoreDir(), name), path.join(downloadedCoreDir(), name)]
}

function markerPath(core: 'mihomo' | 'mihomo-alpha'): string {
  return path.join(dataDir(), 'sidecar', `${core}.amd64-level`)
}

export function isWindowsAmd64Level(value: string): value is WindowsAmd64Level {
  return (WINDOWS_AMD64_LEVELS as readonly string[]).includes(value)
}

function activeCorePath(core: 'mihomo' | 'mihomo-alpha'): string {
  const active = bundledCorePath(core)
  const downloadedActive = path.join(downloadedCoreDir(), path.basename(active))
  return core === 'mihomo-alpha' && !existsSync(active) && existsSync(downloadedActive)
    ? downloadedActive
    : active
}

// The level of the binary the selector installed. A matching variant hash is the
// same file the selector copied; the marker is what the selector wrote afterwards.
export async function selectedWindowsAmd64Level(
  core: 'mihomo' | 'mihomo-alpha',
  deps: {
    hash?: (file: string) => Promise<string | undefined>
  } = {}
): Promise<WindowsAmd64Level | undefined> {
  if (!isWindowsAmd64()) return undefined

  const hash = deps.hash ?? fileHash
  const activeHash = await hash(activeCorePath(core))
  if (activeHash) {
    for (const level of WINDOWS_AMD64_LEVELS) {
      const candidate = variantCandidates(core, level).find((file) => existsSync(file))
      if (!candidate) continue
      if ((await hash(candidate)) === activeHash) return level
    }
  }

  try {
    const marked = (await readFile(markerPath(core), 'utf8')).trim()
    if (isWindowsAmd64Level(marked)) return marked
  } catch {
    // The selector has not recorded a level yet.
  }
  return undefined
}

export async function ensureWindowsAmd64Core(
  core: 'mihomo' | 'mihomo-alpha',
  deps: {
    probe?: (file: string) => Promise<boolean>
    hash?: (file: string) => Promise<string | undefined>
  } = {}
): Promise<void> {
  if (!isWindowsAmd64()) return

  const probe = deps.probe ?? probeCoreBinary
  const hash = deps.hash ?? fileHash
  const activePath = activeCorePath(core)

  const runnable: Partial<Record<WindowsAmd64Level, boolean>> = {}
  const variantPaths: Partial<Record<WindowsAmd64Level, string>> = {}
  const variantHashes: string[] = []

  for (const level of WINDOWS_AMD64_LEVELS) {
    const candidate = variantCandidates(core, level).find((file) => existsSync(file))
    if (!candidate) continue
    variantPaths[level] = candidate
    runnable[level] = await safeProbe(probe, candidate)
    const digest = await hash(candidate)
    if (digest) variantHashes.push(digest)
  }

  const chosen = chooseWindowsAmd64Level(runnable)
  if (!chosen || !variantPaths[chosen]) {
    await safeProbe(probe, activePath)
    return
  }

  const activeRunnable = await safeProbe(probe, activePath)
  const activeHash = await hash(activePath)
  if (
    !shouldReplaceActiveCore({
      activeRunnable,
      activeHash,
      variantHashes
    })
  ) {
    return
  }

  const fallbacks = WINDOWS_AMD64_LEVELS.filter((level) => runnable[level] && variantPaths[level])
  for (const level of fallbacks) {
    const source = variantPaths[level]
    if (!source) continue
    try {
      if (path.resolve(source) !== path.resolve(activePath)) {
        await mkdir(path.dirname(activePath), { recursive: true })
        await copyFile(source, activePath)
      }
      if (!(await safeProbe(probe, activePath))) continue
      await mkdir(path.dirname(markerPath(core)), { recursive: true })
      await writeFile(markerPath(core), level)
      return
    } catch {
      // Keep the previous mihomo.exe if this copy fails, then try the next runnable level.
    }
  }
}
