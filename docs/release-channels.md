# Release channels

Koala Clash publishes two GitHub Release channels from the **Build** workflow (Actions → Build → Run workflow). Tag style matches recent upstream releases: **`1.6.2`** (no `v` prefix).

| Channel | Workflow inputs | GitHub tag | Flags | URL |
|---------|-----------------|------------|-------|-----|
| **Pre-release** (test / candidate) | `channel=pre` + `version=1.6.2` | `1.6.2` | `prerelease: true`, `make_latest: false` | `/releases/tag/1.6.2` |
| **Pre-release** (rolling ad-hoc) | `channel=pre`, version empty | fixed `pre-release` | same | `/releases/tag/pre-release` |
| **Latest** (stable) | `channel=stable` + `version=1.6.2` | `1.6.2` | `prerelease: false`, `make_latest: true` | `/releases/latest` |

## In-app updater

The app update check always uses **this** repository’s **Latest** feed (never Pre-release, never upstream `coolcoala`):

- Feed: `https://github.com/chrysos-blood/koala-clash/releases/latest/download/latest.yml`
- Comparison: offer an update only when the Latest version is **strictly newer** than the installed build (so a Pre-release ahead of Latest does not show a false “older version available” banner).
- Settings → App Version shows whether the installed tag is marked **Pre-release** or **Latest** on GitHub.

Until a stable Latest exists, `/releases/latest` is empty and the updater correctly reports no update.

## Versioned Pre-release → promote to Latest

Typical flow for a candidate (e.g. **1.6.2**):

1. Publish Pre-release: Build with `channel=pre`, `version=1.6.2` (or Windows CI artifacts + `gh release create` — see below).
2. Testers download from the Pre-release (not Latest).
3. After testing, promote the **same tag** to Latest:

```bash
gh release edit 1.6.2 \
  --repo chrysos-blood/koala-clash \
  --prerelease=false \
  --latest
```

No new tag is required when promoting.

## Further test builds

- **Ad-hoc / convenience:** Build with `channel=pre` and empty version → updates rolling tag `pre-release`.
- **Named candidates:** Build with `channel=pre` + a new version (e.g. `1.6.3`) → new Pre-release tag.

AUR publish skips prereleases (`aur-publish.yml` checks `!prerelease`).

## Windows-only CI (artifacts, no release by default)

`Build Windows` (`.github/workflows/build-windows.yml`) builds NSIS/7z and uploads **workflow artifacts** only. Use it for PR/branch smoke tests, or as the artifact source for a manual Pre-release:

```bash
gh release create 1.6.2 \
  --repo chrysos-blood/koala-clash \
  --target <commit-sha> \
  --prerelease \
  --latest=false \
  --title "1.6.2" \
  --notes "Pre-release for testing. Promote to Latest after validation." \
  path/to/Koala\ Clash_x64-setup.exe \
  path/to/Koala\ Clash_x64-portable.7z
```

Do not create releases or push tags without explicit owner consent.
