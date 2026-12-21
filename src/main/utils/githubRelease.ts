/** Owner release feed: chrysos-blood/koala-clash, Latest only (not Pre-release). */
export const GITHUB_RELEASE_OWNER = 'chrysos-blood'
export const GITHUB_RELEASE_REPO = 'koala-clash'

export type AppReleaseChannel = 'prerelease' | 'latest' | 'unknown'

export function githubRepoPath(): string {
  return `${GITHUB_RELEASE_OWNER}/${GITHUB_RELEASE_REPO}`
}

export function githubRepoUrl(): string {
  return `https://github.com/${githubRepoPath()}`
}

/** electron-updater style feed for the GitHub Latest release (excludes Pre-release). */
export function latestYmlUrl(): string {
  return `${githubRepoUrl()}/releases/latest/download/latest.yml`
}

export function releaseDownloadBaseUrl(tag: string): string {
  return `${githubRepoUrl()}/releases/download/${encodeURIComponent(tag)}/`
}

export function releaseTagApiUrl(tag: string): string {
  return `https://api.github.com/repos/${githubRepoPath()}/releases/tags/${encodeURIComponent(tag)}`
}

export function releaseTagWebUrl(tag: string): string {
  return `${githubRepoUrl()}/releases/tag/${encodeURIComponent(tag)}`
}

export function releaseIssuesUrl(): string {
  return `${githubRepoUrl()}/issues`
}

/** Strip leading v and any pre-release / build suffix for numeric compare. */
export function parseVersionParts(version: string): number[] {
  const core = version.trim().replace(/^v/i, '').split(/[-+]/, 1)[0] ?? ''
  return core.split('.').map((part) => {
    const n = Number.parseInt(part, 10)
    return Number.isFinite(n) ? n : 0
  })
}

/** True only when remote is strictly newer than current (prevents offering older Latest). */
export function isRemoteVersionNewer(remote: string, current: string): boolean {
  const a = parseVersionParts(remote)
  const b = parseVersionParts(current)
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x > y) return true
    if (x < y) return false
  }
  return false
}

export function releaseChannelFromApi(payload: { prerelease?: boolean } | null | undefined): AppReleaseChannel {
  if (!payload || typeof payload.prerelease !== 'boolean') return 'unknown'
  return payload.prerelease ? 'prerelease' : 'latest'
}
