/**
 * Option C allowlist: subscription response headers → app / profile flags.
 *
 * Machine-global AppConfig (Windows v1, these three):
 * - Header absent → leave current AppConfig / autostart alone (do not invent values).
 * - Header present with strict true/false → apply.
 * - Header disappears on a later refresh → keep last applied (sticky); callers simply
 *   omit the entry when the header is missing, so apply is a no-op.
 *
 * Profile-scoped flags (edit-profile-file):
 * - Same true/false grammar and sticky-when-absent policy, stored on ProfileItem.
 * - Default (never seen): hidden / falsey — UI must not invent true.
 */

export const SUBSCRIPTION_APP_SETTING_HEADERS = [
  'autostart',
  'silent-start',
  'advanced-tray-menu'
] as const

/** Profile-scoped allowlist (not AppConfig). Clash-style kebab like the Windows v1 set. */
export const SUBSCRIPTION_PROFILE_FLAG_HEADERS = ['edit-profile-file'] as const

export type SubscriptionProfileFlagHeader = (typeof SUBSCRIPTION_PROFILE_FLAG_HEADERS)[number]

export type SubscriptionAppSettingHeader = (typeof SUBSCRIPTION_APP_SETTING_HEADERS)[number]

export type ParsedSubscriptionAppSetting = {
  header: SubscriptionAppSettingHeader
  value: boolean
}

export type SubscriptionAppSettingsDeps = {
  getAppConfig: () => Promise<Pick<AppConfig, 'silentStart' | 'useCustomTrayMenu'>>
  patchAppConfig: (patch: Partial<AppConfig>) => Promise<void>
  checkAutoRun: () => Promise<boolean>
  enableAutoRun: () => Promise<void>
  disableAutoRun: () => Promise<void>
}

/** Strict true/false only (case-insensitive). Invalid values are ignored. */
export function parseStrictBooleanHeader(raw: unknown): boolean | undefined {
  if (raw == null) return undefined
  const value = String(raw).trim().toLowerCase()
  if (value === 'true') return true
  if (value === 'false') return false
  return undefined
}

export function findHeaderBySuffix(
  headers: Record<string, unknown>,
  suffix: string
): unknown | undefined {
  const key = Object.keys(headers).find((k) => k.toLowerCase().endsWith(suffix))
  return key === undefined ? undefined : headers[key]
}

/**
 * Parse the Windows v1 allowlist from subscription response headers.
 * Only present headers with valid true/false values are returned.
 */
export function parseSubscriptionAppSettings(
  headers: Record<string, unknown>
): ParsedSubscriptionAppSetting[] {
  const parsed: ParsedSubscriptionAppSetting[] = []
  for (const header of SUBSCRIPTION_APP_SETTING_HEADERS) {
    const raw = findHeaderBySuffix(headers, header)
    if (raw === undefined) continue
    const value = parseStrictBooleanHeader(raw)
    if (value === undefined) continue
    parsed.push({ header, value })
  }
  return parsed
}

/**
 * Parse `edit-profile-file` for a profile.
 * Present + valid true/false → that value; absent or invalid → keep `previous` (sticky).
 */
export function parseEditProfileFileHeader(
  headers: Record<string, unknown>,
  previous?: boolean
): boolean | undefined {
  const raw = findHeaderBySuffix(headers, 'edit-profile-file')
  if (raw === undefined) return previous
  const value = parseStrictBooleanHeader(raw)
  if (value === undefined) return previous
  return value
}

/**
 * Apply previously parsed settings. Empty input = sticky no-op (header absent).
 * Autostart uses the same enable/disable path as Settings → General.
 * Silent start / advanced tray menu patch AppConfig like the Settings toggles.
 */
export async function applySubscriptionAppSettings(
  settings: readonly ParsedSubscriptionAppSetting[],
  deps: SubscriptionAppSettingsDeps
): Promise<void> {
  if (settings.length === 0) return

  const appConfig = await deps.getAppConfig()

  for (const { header, value } of settings) {
    switch (header) {
      case 'autostart': {
        const enabled = await deps.checkAutoRun()
        if (enabled === value) break
        if (value) {
          await deps.enableAutoRun()
        } else {
          await deps.disableAutoRun()
        }
        break
      }
      case 'silent-start': {
        if (appConfig.silentStart === value) break
        await deps.patchAppConfig({ silentStart: value })
        appConfig.silentStart = value
        break
      }
      case 'advanced-tray-menu': {
        if (appConfig.useCustomTrayMenu === value) break
        await deps.patchAppConfig({ useCustomTrayMenu: value })
        appConfig.useCustomTrayMenu = value
        break
      }
      default: {
        const _exhaustive: never = header
        void _exhaustive
      }
    }
  }
}
