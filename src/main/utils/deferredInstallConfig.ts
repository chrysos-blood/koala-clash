/**
 * Queue for `koala-clash://install-config` (and clash/mihomo aliases) while the
 * first-run admin gate is open. Showing import + admin confirm together deadlocks
 * both modals.
 */

let deferredDeepLink: string | null = null

export function shouldDeferInstallConfig(adminGateActive: boolean): boolean {
  return adminGateActive
}

export function isInstallConfigDeepLink(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (
      parsed.protocol !== 'clash:' &&
      parsed.protocol !== 'mihomo:' &&
      parsed.protocol !== 'koala-clash:'
    ) {
      return false
    }
    return parsed.host === 'install-config'
  } catch {
    return false
  }
}

/** Keep the latest install-config deep link (newer replaces older). */
export function deferInstallConfigDeepLink(url: string): void {
  deferredDeepLink = url
}

export function peekDeferredInstallConfigDeepLink(): string | null {
  return deferredDeepLink
}

export function takeDeferredInstallConfigDeepLink(): string | null {
  const url = deferredDeepLink
  deferredDeepLink = null
  return url
}

/** Merge a deferred install-config URL into relaunch argv if missing. */
export function mergeDeferredDeepLinkIntoArgv(
  argv: readonly string[],
  deferredUrl: string | null | undefined
): string[] {
  const next = [...argv]
  if (deferredUrl && !next.includes(deferredUrl)) {
    next.push(deferredUrl)
  }
  return next
}
