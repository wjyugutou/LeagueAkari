/**
 * 本 fork 不走官方 Akari API/CDN 的应用内更新。
 * 恢复官方更新时将此开关改回 true。
 */
export const OFFICIAL_SELF_UPDATE_ENABLED = false

export function shouldRunSelfUpdateLifecycle(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
) {
  // return platform === 'win32' && arch === 'x64'
  return OFFICIAL_SELF_UPDATE_ENABLED && platform === 'win32' && arch === 'x64'
}

export function shouldDownloadUpdateArchive(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
) {
  return shouldRunSelfUpdateLifecycle(platform, arch)
}

export function shouldApplyDownloadedUpdate(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
) {
  return shouldRunSelfUpdateLifecycle(platform, arch)
}

export function shouldLaunchUpdaterOnQuit(
  isPackaged: boolean,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
) {
  return isPackaged && shouldApplyDownloadedUpdate(platform, arch)
}

export function shouldUninstallWithUpdater(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
) {
  // 卸载仍走本机更新器，与官方发版检查无关
  return platform === 'win32' && arch === 'x64'
}
