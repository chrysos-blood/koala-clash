import { describe, expect, it } from 'vitest'
import {
  GITHUB_RELEASE_OWNER,
  GITHUB_RELEASE_REPO,
  githubRepoPath,
  githubRepoUrl,
  isRemoteVersionNewer,
  latestYmlUrl,
  parseVersionParts,
  releaseChannelFromApi,
  releaseDownloadBaseUrl,
  releaseIssuesUrl,
  releaseTagApiUrl,
  releaseTagWebUrl
} from '../src/main/utils/githubRelease'

describe('github release feed URLs', () => {
  it('points updater assets at chrysos-blood/koala-clash Latest', () => {
    expect(GITHUB_RELEASE_OWNER).toBe('chrysos-blood')
    expect(GITHUB_RELEASE_REPO).toBe('koala-clash')
    expect(githubRepoPath()).toBe('chrysos-blood/koala-clash')
    expect(githubRepoUrl()).toBe('https://github.com/chrysos-blood/koala-clash')
    expect(latestYmlUrl()).toBe(
      'https://github.com/chrysos-blood/koala-clash/releases/latest/download/latest.yml'
    )
    expect(releaseDownloadBaseUrl('1.7.5')).toBe(
      'https://github.com/chrysos-blood/koala-clash/releases/download/1.7.5/'
    )
    expect(releaseTagApiUrl('1.7.5')).toBe(
      'https://api.github.com/repos/chrysos-blood/koala-clash/releases/tags/1.7.5'
    )
    expect(releaseTagWebUrl('1.7.5')).toBe(
      'https://github.com/chrysos-blood/koala-clash/releases/tag/1.7.5'
    )
    expect(releaseIssuesUrl()).toBe('https://github.com/chrysos-blood/koala-clash/issues')
  })

  it('does not use upstream coolcoala feed paths', () => {
    const urls = [
      latestYmlUrl(),
      releaseDownloadBaseUrl('1.7.5'),
      releaseTagApiUrl('1.7.5'),
      releaseTagWebUrl('1.7.5'),
      githubRepoUrl(),
      releaseIssuesUrl()
    ]
    for (const url of urls) {
      expect(url.includes('coolcoala')).toBe(false)
      expect(url).toMatch(/chrysos-blood\/koala-clash/)
    }
  })
})

describe('isRemoteVersionNewer', () => {
  it('offers update only when remote is strictly newer', () => {
    expect(isRemoteVersionNewer('1.7.5', '1.7.4')).toBe(true)
    expect(isRemoteVersionNewer('1.7.4', '1.7.5')).toBe(false)
    expect(isRemoteVersionNewer('1.7.5', '1.7.5')).toBe(false)
  })

  it('parses dotted numeric cores', () => {
    expect(parseVersionParts('v1.7.5')).toEqual([1, 7, 5])
    expect(parseVersionParts('1.7.5-beta')).toEqual([1, 7, 5])
  })
})

describe('releaseChannelFromApi', () => {
  it('maps GitHub prerelease flag to channel labels', () => {
    expect(releaseChannelFromApi({ prerelease: true })).toBe('prerelease')
    expect(releaseChannelFromApi({ prerelease: false })).toBe('latest')
    expect(releaseChannelFromApi({})).toBe('unknown')
    expect(releaseChannelFromApi(null)).toBe('unknown')
  })
})
