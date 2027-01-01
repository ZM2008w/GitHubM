/**
 * 安卓 App 构建结果系统通知桥接。
 *
 * 网页端不能后台响铃；构建监听、系统通知和提示音选择都由原生 AndroidBridge 完成。
 * 非安卓环境这些方法会安全地什么都不做。
 */

export const BUILD_NOTIFY_DEFAULT_LABEL = '系统默认通知音';

export type AndroidBuildNotifyBridge = {
  startBuildWatch?: (owner: string, repo: string, runId: string, token: string) => void;
  stopBuildWatch?: () => void;
  notifyBuildResult?: (owner: string, repo: string, runId: string, conclusion: string) => void;
  pickBuildNotifySound?: () => void;
  resetBuildNotifySound?: () => void;
  getBuildNotifySoundLabel?: () => string;
};

export function getBuildNotifyBridge(): AndroidBuildNotifyBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { AndroidBridge?: AndroidBuildNotifyBridge }).AndroidBridge;
}

export function startNativeBuildWatch(
  owner: string,
  repo: string,
  runId: number,
  token: string | null,
): void {
  const bridge = getBuildNotifyBridge();
  if (!bridge?.startBuildWatch) return;
  try {
    bridge.startBuildWatch(owner, repo, String(runId), token ?? '');
  } catch {
    /* ignore */
  }
}

export function stopNativeBuildWatch(): void {
  const bridge = getBuildNotifyBridge();
  if (!bridge?.stopBuildWatch) return;
  try {
    bridge.stopBuildWatch();
  } catch {
    /* ignore */
  }
}

export function notifyNativeBuildResult(
  owner: string,
  repo: string,
  runId: number,
  conclusion: string | null,
): void {
  const bridge = getBuildNotifyBridge();
  if (!bridge?.notifyBuildResult) return;
  try {
    bridge.notifyBuildResult(owner, repo, String(runId), conclusion ?? 'unknown');
  } catch {
    /* ignore */
  }
}

export function getBuildNotifySoundLabel(): string {
  const bridge = getBuildNotifyBridge();
  if (!bridge?.getBuildNotifySoundLabel) return BUILD_NOTIFY_DEFAULT_LABEL;
  try {
    return bridge.getBuildNotifySoundLabel() || BUILD_NOTIFY_DEFAULT_LABEL;
  } catch {
    return BUILD_NOTIFY_DEFAULT_LABEL;
  }
}

export function pickBuildNotifySound(): void {
  const bridge = getBuildNotifyBridge();
  if (!bridge?.pickBuildNotifySound) return;
  try {
    bridge.pickBuildNotifySound();
  } catch {
    /* ignore */
  }
}

export function resetBuildNotifySound(): void {
  const bridge = getBuildNotifyBridge();
  if (!bridge?.resetBuildNotifySound) return;
  try {
    bridge.resetBuildNotifySound();
  } catch {
    /* ignore */
  }
}
