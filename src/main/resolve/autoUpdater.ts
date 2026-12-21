import axios, { AxiosRequestConfig, CancelTokenSource } from 'axios'
import { parseYaml } from '../utils/yaml'
import { app, shell } from 'electron'
import { getRuntimeConfig } from '../core/runtimeConfig'
import { dataDir, exeDir, exePath, isPortable, logPath, resourcesFilesDir } from '../utils/dirs'
import { copyFile, rm, writeFile, readFile } from 'fs/promises'
import path from 'path'
import { existsSync } from 'fs'
import { exec, spawn } from 'child_process'
import { promisify } from 'util'
import { createHash } from 'crypto'
import { setNotQuitDialog, mainWindow } from '../windowState'
import { disableSysProxy } from '../sys/sysproxy'
import { t } from '../utils/i18n'
import { getAppConfig } from '../config/app'
import { installAppUpdate } from '../service/api'
import { ElevationCancelledError, startElevated } from '../utils/elevation'
import {
  AppReleaseChannel,
  isRemoteVersionNewer,
  latestYmlUrl,
  releaseChannelFromApi,
  releaseDownloadBaseUrl,
  releaseTagApiUrl
} from '../utils/githubRelease'

let downloadCancelToken: CancelTokenSource | null = null

export async function checkUpdate(): Promise<AppVersion | undefined> {
  const { 'mixed-port': mixedPort = 0 } = (await getRuntimeConfig()) ?? {}
  let res
  try {
    res = await axios.get(latestYmlUrl(), {
      headers: { 'Content-Type': 'application/octet-stream' },
      ...(mixedPort != 0 && {
        proxy: {
          protocol: 'http',
          host: '127.0.0.1',
          port: mixedPort
        }
      }),
      responseType: 'text',
      // No Latest yet → 404; treat as "no update" rather than a hard failure
      validateStatus: (status) => status === 200 || status === 404
    })
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 404) return undefined
    throw e
  }
  if (res.status === 404 || !res.data) return undefined
  const latest = parseYaml<AppVersion>(res.data)
  if (!latest?.version) return undefined
  return isRemoteVersionNewer(latest.version, app.getVersion()) ? latest : undefined
}

export async function getAppReleaseChannel(): Promise<AppReleaseChannel> {
  const version = app.getVersion()
  const { 'mixed-port': mixedPort = 0 } = (await getRuntimeConfig()) ?? {}
  try {
    const res = await axios.get(releaseTagApiUrl(version), {
      headers: { Accept: 'application/vnd.github.v3+json' },
      ...(mixedPort != 0 && {
        proxy: {
          protocol: 'http',
          host: '127.0.0.1',
          port: mixedPort
        }
      }),
      validateStatus: (status) => status === 200 || status === 404
    })
    if (res.status === 404) return 'unknown'
    return releaseChannelFromApi(res.data)
  } catch {
    return 'unknown'
  }
}

export async function downloadAndInstallUpdate(version: string): Promise<void> {
  const { 'mixed-port': mixedPort = 0 } = (await getRuntimeConfig()) ?? {}
  const releaseTag = version
  const baseUrl = releaseDownloadBaseUrl(releaseTag)
  const fileMap = {
    'win32-x64': `Koala.Clash_x64-setup.exe`,
    'win32-arm64': `Koala.Clash_arm64-setup.exe`,
    'darwin-x64': `Koala.Clash_x64.pkg`,
    'darwin-arm64': `Koala.Clash_arm64.pkg`
  }
  let file = fileMap[`${process.platform}-${process.arch}`]
  if (isPortable()) {
    file = file.replace('-setup.exe', '-portable.7z')
  }
  if (!file) {
    throw new Error(t('error.autoUpdateNotSupported'))
  }
  downloadCancelToken = axios.CancelToken.source()

  const apiUrl = releaseTagApiUrl(releaseTag)
  const apiRequestConfig: AxiosRequestConfig = {
    headers: { Accept: 'application/vnd.github.v3+json' },
    ...(mixedPort != 0 && {
      proxy: {
        protocol: 'http',
        host: '127.0.0.1',
        port: mixedPort
      }
    }),
    cancelToken: downloadCancelToken.token
  }

  try {
    mainWindow?.webContents.send('update-status', {
      downloading: true,
      progress: 0
    })
    mainWindow?.setProgressBar(0)

    const releaseRes = await axios.get(apiUrl, apiRequestConfig)
    const assets: Array<{ name: string; digest?: string }> = releaseRes.data.assets || []
    const matchedAsset = assets.find((a) => a.name === file)
    if (!matchedAsset || !matchedAsset.digest) {
      throw new Error(`${t('error.sha256NotFound')}: "${file}"`)
    }
    // Refuse installing a Pre-release through the auto-updater (Latest channel only)
    if (releaseRes.data.prerelease === true) {
      throw new Error(t('error.autoUpdateNotSupported'))
    }
    const expectedHash = matchedAsset.digest.split(':')[1].toLowerCase()

    if (!existsSync(path.join(dataDir(), file))) {
      const res = await axios.get(`${baseUrl}${file}`, {
        responseType: 'arraybuffer',
        ...(mixedPort != 0 && {
          proxy: {
            protocol: 'http',
            host: '127.0.0.1',
            port: mixedPort
          }
        }),
        headers: {
          'Content-Type': 'application/octet-stream'
        },
        cancelToken: downloadCancelToken.token,
        onDownloadProgress: (progressEvent) => {
          const percentCompleted = Math.round(
            (progressEvent.loaded * 100) / (progressEvent.total || 1)
          )
          mainWindow?.webContents.send('update-status', {
            downloading: true,
            progress: percentCompleted
          })
          mainWindow?.setProgressBar(percentCompleted / 100)
        }
      })
      await writeFile(path.join(dataDir(), file), res.data)
    }

    const fileBuffer = await readFile(path.join(dataDir(), file))
    const hashSum = createHash('sha256')
    hashSum.update(fileBuffer)
    const localHash = hashSum.digest('hex').toLowerCase()
    if (localHash !== expectedHash) {
      await rm(path.join(dataDir(), file), { force: true })
      throw new Error(
        t('error.updateChecksumMismatch', { local: localHash, expected: expectedHash })
      )
    }

    mainWindow?.webContents.send('update-status', {
      downloading: false,
      progress: 100
    })
    mainWindow?.setProgressBar(-1)

    disableSysProxy(false)
    if (await installThroughService(path.join(dataDir(), file), mixedPort)) {
      setNotQuitDialog()
      app.quit()
      return
    }
    if (file.endsWith('.exe')) {
      await startInstaller(path.join(dataDir(), file), ['/S', '--force-run'])
    }
    if (file.endsWith('.7z')) {
      await copyFile(path.join(resourcesFilesDir(), '7za.exe'), path.join(dataDir(), '7za.exe'))
      spawn(
        'cmd',
        [
          '/C',
          `"timeout /t 2 /nobreak >nul && "${path.join(dataDir(), '7za.exe')}" x -o"${exeDir()}" -y "${path.join(dataDir(), file)}" & start "" "${exePath()}""`
        ],
        {
          shell: true,
          detached: true
        }
      ).unref()
      setNotQuitDialog()
      app.quit()
    }
    if (file.endsWith('.pkg')) {
      try {
        const execPromise = promisify(exec)
        const shell = `installer -pkg ${path.join(dataDir(), file).replace(' ', '\\\\ ')} -target /`
        const command = `do shell script "${shell}" with administrator privileges`
        await execPromise(`osascript -e '${command}'`)
        app.relaunch()
        setNotQuitDialog()
        app.quit()
      } catch {
        shell.openPath(path.join(dataDir(), file))
      }
    }
  } catch (caught) {
    // A dismissed UAC prompt fails the update like other errors: the dialog shows why and unlocks
    const e =
      caught instanceof ElevationCancelledError
        ? new Error(t('error.updateElevationDeclined'), { cause: caught })
        : caught
    await rm(path.join(dataDir(), file), { force: true })
    mainWindow?.setProgressBar(-1)
    if (axios.isCancel(e)) {
      mainWindow?.webContents.send('update-status', {
        downloading: false,
        progress: 0,
        error: t('error.downloadCancelled')
      })
      return
    } else {
      mainWindow?.webContents.send('update-status', {
        downloading: false,
        progress: 0,
        error: e instanceof Error ? e.message : t('error.downloadFailed')
      })
    }
    throw e
  } finally {
    downloadCancelToken = null
  }
}

export async function cancelUpdate(): Promise<void> {
  if (downloadCancelToken) {
    downloadCancelToken.cancel(t('error.userCancelledDownload'))
    downloadCancelToken = null
  }
}

// The installer asks for administrator rights (perMachine). An elevated app starts it directly.
// From an unelevated one, as in service mode, Windows refuses with ERROR_ELEVATION_REQUIRED, which
// Node reports as EACCES; the installer then goes through the UAC prompt.
async function startInstaller(installer: string, args: string[]): Promise<void> {
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(installer, args, { detached: true, stdio: 'ignore' })
      child.once('error', reject)
      child.once('spawn', () => {
        child.unref()
        resolve()
      })
    })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EACCES') throw e
    await startElevated(installer, args)
  }
}

// With the service the installer runs without a prompt, and the service starts the app again
// once it is done. Not for the portable build, which unpacks over itself. Falls back to the
// installer's own prompt when the service is not there or will not run it.
async function installThroughService(installer: string, mixedPort: number): Promise<boolean> {
  const { corePermissionMode = 'elevated' } = await getAppConfig()
  if (corePermissionMode !== 'service' || isPortable()) return false
  if (process.platform !== 'win32' && process.platform !== 'darwin') return false
  try {
    await installAppUpdate(installer, mixedPort)
    return true
  } catch (e) {
    await writeFile(logPath(), `[Updater]: install through the service failed, ${e}\n`, {
      flag: 'a'
    }).catch(() => {})
    return false
  }
}
