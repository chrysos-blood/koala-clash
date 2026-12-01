import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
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
} from './githubRelease'

describe('github release feed URLs', () => {
  it('points updater assets at chrysos-blood/koala-clash Latest', () => {
    assert.equal(GITHUB_RELEASE_OWNER, 'chrysos-blood')
    assert.equal(GITHUB_RELEASE_REPO, 'koala-clash')
    assert.equal(githubRepoPath(), 'chrysos-blood/koala-clash')
    assert.equal(githubRepoUrl(), 'https://github.com/chrysos-blood/koala-clash')
    assert.equal(
      latestYmlUrl(),
      'https://github.com/chrysos-blood/koala-clash/releases/latest/download/latest.yml'
    )
    assert.equal(
      releaseDownloadBaseUrl('1.6.2'),
      'https://github.com/chrysos-blood/koala-clash/releases/download/1.6.2/'
    )
    assert.equal(
      releaseTagApiUrl('1.6.2'),
      'https://api.github.com/repos/chrysos-blood/koala-clash/releases/tags/1.6.2'
    )
    assert.equal(
      releaseTagWebUrl('1.6.2'),
      'https://github.com/chrysos-blood/koala-clash/releases/tag/1.6.2'
    )
    assert.equal(releaseIssuesUrl(), 'https://github.com/chrysos-blood/koala-clash/issues')
  })

  it('does not use upstream coolcoala feed paths', () => {
    const urls = [
      latestYmlUrl(),
      releaseDownloadBaseUrl('1.6.1'),
      releaseTagApiUrl('1.6.1'),
      releaseTagWebUrl('1.6.1'),
      githubRepoUrl(),
      releaseIssuesUrl()
    ]
    for (const url of urls) {
      assert.equal(url.includes('coolcoala'), false, url)
      assert.match(url, /chrysos-blood\/koala-clash/)
    }
  })
})

describe('isRemoteVersionNewer', () => {
  it('offers update only when remote is strictly newer', () => {
    assert.equal(isRemoteVersionNewer('1.6.2', '1.6.1'), true)
    assert.equal(isRemoteVersionNewer('1.6.1', '1.6.2'), false)
    assert.equal(isRemoteVersionNewer('1.6.2', '1.6.2'), false)
    assert.equal(isRemoteVersionNewer('v1.7.0', '1.6.2'), true)
    assert.equal(isRemoteVersionNewer('1.6.1', '1.6.2-pre'), false)
  })

  it('parses dotted numeric cores', () => {
    assert.deepEqual(parseVersionParts('v1.6.2'), [1, 6, 2])
    assert.deepEqual(parseVersionParts('1.6.2-beta'), [1, 6, 2])
  })
})

describe('releaseChannelFromApi', () => {
  it('maps GitHub prerelease flag to channel labels', () => {
    assert.equal(releaseChannelFromApi({ prerelease: true }), 'prerelease')
    assert.equal(releaseChannelFromApi({ prerelease: false }), 'latest')
    assert.equal(releaseChannelFromApi({}), 'unknown')
    assert.equal(releaseChannelFromApi(null), 'unknown')
    assert.equal(releaseChannelFromApi(undefined), 'unknown')
  })
})
