/**
 * install-config deep-link helpers: detect already-imported subscription URLs,
 * and keep elevate-task handoff out of `param.txt` (which the Windows launcher
 * re-injects on every logon until cleared).
 */

import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import path from 'path'
import { isInstallConfigDeepLink } from './deferredInstallConfig'

const PENDING_INSTALL_CONFIG_FILE = 'pending-install-config.txt'

export function extractInstallConfigProfileUrl(deepLink: string): string | null {
  if (!isInstallConfigDeepLink(deepLink)) return null
  try {
    const profileUrl = new URL(deepLink).searchParams.get('url')
    return profileUrl?.trim() ? profileUrl : null
  } catch {
    return null
  }
}

export function normalizeProfileUrl(url: string): string {
  return url.trim()
}

export function isProfileUrlAlreadyImported(
  profileUrl: string,
  items: ReadonlyArray<{ url?: string | null }> | null | undefined
): boolean {
  const target = normalizeProfileUrl(profileUrl)
  if (!target || !items?.length) return false
  return items.some((item) => typeof item.url === 'string' && normalizeProfileUrl(item.url) === target)
}

/** Whether the import confirm UI should open for this deep link. */
export function shouldShowInstallConfigConfirm(options: {
  profileUrl: string
  existingItems: ReadonlyArray<{ url?: string | null }> | null | undefined
}): boolean {
  return !isProfileUrlAlreadyImported(options.profileUrl, options.existingItems)
}

export function isProtocolDeepLinkArg(arg: string): boolean {
  return (
    arg.startsWith('clash://') || arg.startsWith('mihomo://') || arg.startsWith('koala-clash://')
  )
}

/** Split argv so protocol deep links are not persisted into launcher `param.txt`. */
export function partitionArgvDeepLinks(argv: readonly string[]): {
  deepLinks: string[]
  otherArgs: string[]
} {
  const deepLinks: string[] = []
  const otherArgs: string[] = []
  for (const arg of argv) {
    if (isProtocolDeepLinkArg(arg)) {
      deepLinks.push(arg)
    } else {
      otherArgs.push(arg)
    }
  }
  return { deepLinks, otherArgs }
}

export function pendingInstallConfigPath(taskDirectory: string): string {
  return path.join(taskDirectory, PENDING_INSTALL_CONFIG_FILE)
}

/** Persist the latest install-config deep link for the next process (elevate handoff). */
export function writePendingInstallConfigDeepLink(
  taskDirectory: string,
  deepLink: string | null | undefined
): void {
  const file = pendingInstallConfigPath(taskDirectory)
  if (!deepLink || !isInstallConfigDeepLink(deepLink)) {
    if (existsSync(file)) {
      unlinkSync(file)
    }
    return
  }
  writeFileSync(file, deepLink, 'utf8')
}

/** Read and delete a one-shot pending install-config deep link, if any. */
export function takePendingInstallConfigDeepLink(taskDirectory: string): string | null {
  const file = pendingInstallConfigPath(taskDirectory)
  if (!existsSync(file)) return null
  try {
    const raw = readFileSync(file, 'utf8').trim()
    return raw && isInstallConfigDeepLink(raw) ? raw : null
  } finally {
    try {
      unlinkSync(file)
    } catch {
      // ignore
    }
  }
}

/**
 * Build elevate-task `param.txt` contents without protocol deep links.
 * Deep links go to the pending file instead so logon autostart cannot replay them.
 */
export function prepareElevateTaskHandoffArgs(
  taskDirectory: string,
  argv: readonly string[]
): string {
  const { deepLinks, otherArgs } = partitionArgvDeepLinks(argv)
  const installConfig = [...deepLinks].reverse().find((url) => isInstallConfigDeepLink(url))
  writePendingInstallConfigDeepLink(taskDirectory, installConfig ?? null)
  if (otherArgs.length === 0) return 'empty'
  return otherArgs.join(' ')
}
