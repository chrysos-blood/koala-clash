/**
 * Argument the app is relaunched with when the user dismisses the UAC prompt.
 * Kept in a dependency-free module so unit tests can import it without Electron.
 */
export const ELEVATION_DECLINED_ARG = 'elevation-declined'
