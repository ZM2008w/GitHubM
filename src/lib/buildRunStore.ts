/**
 * 「正在跑的构建」记录。
 *
 * 用途：在 Actions 页面点了 Run workflow 之后，即使切到别的 Tab，
 * 也能靠这个小记录在右下角保留一个「构建」悬浮按钮，一键跳回运行详情页。
 * 构建结束（status=completed）就清掉，按钮自动消失。
 *
 * 存 localStorage：切 Tab 会重挂载页面组件，内存状态留不住；刷新也能恢复。
 */

export type TrackedBuildRun = {
  owner: string;
  repo: string;
  runId: number;
  status: string | null;
  conclusion: string | null;
  updatedAt: number;
};

const STORAGE_KEY = 'ghm:tracked-build-run';
const CHANGE_EVENT = 'ghm:tracked-build-run-change';

/** 这些状态算「还在跑」，需要保留悬浮按钮 */
export function isBuildActive(
  status: string | null | undefined,
  conclusion: string | null | undefined
): boolean {
  if (conclusion === 'action_required') return true;
  return status === 'queued' || status === 'in_progress' || status === 'waiting' || status === 'requested';
}

export function getTrackedBuildRun(): TrackedBuildRun | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TrackedBuildRun>;
    if (!parsed?.owner || !parsed?.repo || !parsed?.runId) return null;
    return {
      owner: parsed.owner,
      repo: parsed.repo,
      runId: Number(parsed.runId),
      status: parsed.status ?? null,
      conclusion: parsed.conclusion ?? null,
      updatedAt: parsed.updatedAt ?? 0,
    };
  } catch {
    return null;
  }
}

/** 记录（或更新）当前构建；内容没变就不写，避免事件风暴 */
export function trackBuildRun(run: {
  owner: string;
  repo: string;
  runId: number;
  status?: string | null;
  conclusion?: string | null;
}): void {
  if (typeof window === 'undefined') return;
  const next: TrackedBuildRun = {
    owner: run.owner,
    repo: run.repo,
    runId: Number(run.runId),
    status: run.status ?? null,
    conclusion: run.conclusion ?? null,
    updatedAt: Date.now(),
  };
  const current = getTrackedBuildRun();
  if (
    current &&
    current.owner === next.owner &&
    current.repo === next.repo &&
    current.runId === next.runId &&
    current.status === next.status &&
    current.conclusion === next.conclusion
  ) {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** 清掉记录；传了 runId 就只在匹配时清，避免误删别的仓库的构建 */
export function clearTrackedBuildRun(runId?: number): void {
  if (typeof window === 'undefined') return;
  const current = getTrackedBuildRun();
  if (!current) return;
  if (runId != null && current.runId !== Number(runId)) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** 订阅变化（本页事件 + 跨标签页 storage 事件） */
export function onTrackedBuildRunChange(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}
