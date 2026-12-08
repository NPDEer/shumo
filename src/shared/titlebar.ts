/** What double-clicking a window's frame does. */
export type TitleBarAction = 'zoom' | 'minimize' | 'none'

/**
 * macOS lets the user choose, in Desktop & Dock settings, whether
 * double-clicking a title bar zooms, minimizes or does nothing; it is stored
 * as AppleActionOnDoubleClick ("Maximize", "Minimize", "None"; older systems
 * used AppleMiniaturizeOnDoubleClick instead). Elsewhere it zooms.
 */
export function titleBarAction(platform: string, actionSetting: string, legacyMinimize = false): TitleBarAction {
  if (platform !== 'darwin') return 'zoom'
  if (actionSetting === 'Minimize') return 'minimize'
  if (actionSetting === 'None') return 'none'
  if (actionSetting === 'Maximize' || actionSetting === 'Fill') return 'zoom'
  return legacyMinimize ? 'minimize' : 'zoom'
}
