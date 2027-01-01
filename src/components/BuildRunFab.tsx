import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Hammer, Loader2, XCircle } from 'lucide-react';
import { getToken, getWorkflowRun } from '@/services/github';
import {
  notifyNativeBuildResult,
  startNativeBuildWatch,
  stopNativeBuildWatch,
} from '@/lib/buildNotify';
import {
  clearTrackedBuildRun,
  getTrackedBuildRun,
  isBuildActive,
  onTrackedBuildRunChange,
  trackBuildRun,
  type TrackedBuildRun,
} from '@/lib/buildRunStore';

const POS_KEY = 'ghm:build-fab-pos';
const STALE_MS = 12 * 60 * 60 * 1000; // 完成超过 12 小时的记录不再显示

type Pos = { x: number; y: number };

function readPos(): Pos | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(POS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Pos>;
    if (typeof p?.x !== 'number' || typeof p?.y !== 'number') return null;
    return { x: p.x, y: p.y };
  } catch {
    return null;
  }
}

function savePos(p: Pos): void {
  try {
    window.localStorage.setItem(POS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

/**
 * 「构建中 / 构建完成」悬浮按钮。
 * - 进行中：转圈 + 「构建中」，点一下回到运行详情
 * - 已完成：显示「构建完成 / 构建失败」，不会自己消失，点进去之后才清除
 * - 可拖动，位置记在本地，下次还在原地
 * - 进行中每 5 秒查一次状态（与 Actions 页面内部刷新节奏一致），完成后不再轮询
 */
export default function BuildRunFab() {
  const [tracked, setTracked] = useState<TrackedBuildRun | null>(() => getTrackedBuildRun());
  const [pos, setPos] = useState<Pos | null>(() => readPos());
  const posRef = useRef<Pos | null>(pos);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    posRef.current = pos;
  }, [pos]);

  useEffect(() => onTrackedBuildRunChange(() => setTracked(getTrackedBuildRun())), []);

  const active = tracked ? isBuildActive(tracked.status, tracked.conclusion) : false;

  /** 只在构建进行中时轮询；完成后不再查询，按钮原地等用户点 */
  const refresh = useCallback(async () => {
    const current = getTrackedBuildRun();
    if (!current || !isBuildActive(current.status, current.conclusion)) return;
    try {
      const run = await getWorkflowRun(current.owner, current.repo, current.runId);
      const wasActive = isBuildActive(current.status, current.conclusion);
      const nowActive = isBuildActive(run.status, run.conclusion);
      if (wasActive && !nowActive) {
        // 统一走安卓系统通知和系统提示音；原生端按 runId + conclusion 去重
        notifyNativeBuildResult(current.owner, current.repo, current.runId, run.conclusion);
      }
      trackBuildRun({
        owner: current.owner,
        repo: current.repo,
        runId: current.runId,
        status: run.status,
        conclusion: run.conclusion,
      });
    } catch {
      // 网络抖动时保留按钮
    }
  }, []);

  // 构建进行中时同步给安卓原生后台监听；完成/清掉后停止监听
  useEffect(() => {
    if (!tracked || !active) {
      stopNativeBuildWatch();
      return;
    }
    startNativeBuildWatch(tracked.owner, tracked.repo, tracked.runId, getToken());
  }, [tracked, active]);

  useEffect(() => {
    if (!tracked || !active) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [tracked, active, refresh]);

  // 切回前台时重新同步原生监听（后台服务可能被系统停掉），并立刻查一次状态
  useEffect(() => {
    const resync = () => {
      if (document.visibilityState === 'hidden') return;
      const current = getTrackedBuildRun();
      if (current && isBuildActive(current.status, current.conclusion)) {
        startNativeBuildWatch(current.owner, current.repo, current.runId, getToken());
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
    };
  }, [refresh]);

  // 屏幕尺寸变化后把位置收回可视区
  useEffect(() => {
    const onResize = () => {
      const p = posRef.current;
      if (!p) return;
      const next = {
        x: clamp(p.x, 4, Math.max(4, window.innerWidth - 100)),
        y: clamp(p.y, 4, Math.max(4, window.innerHeight - 60)),
      };
      setPos(next);
      savePos(next);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!tracked) return null;

  const target = `/repos/${tracked.owner}/${tracked.repo}/actions/runs/${tracked.runId}`;
  if (location.pathname === target) return null;

  const finished = !active;
  const success = tracked.conclusion === 'success';
  const failed =
    tracked.conclusion === 'failure' ||
    tracked.conclusion === 'timed_out' ||
    tracked.conclusion === 'cancelled' ||
    tracked.conclusion === 'startup_failure';

  if (finished && Date.now() - (tracked.updatedAt || 0) > STALE_MS) return null;

  const label = active ? '构建中' : success ? '构建完成' : failed ? '构建失败' : '构建结束';

  const activate = () => {
    navigate(target);
    // 已结束的构建：点进去之后才把这条记录清掉，按钮随之消失
    if (finished) clearTrackedBuildRun(tracked.runId);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    const next: Pos = {
      x: clamp(d.origX + dx, 4, Math.max(4, window.innerWidth - 100)),
      y: clamp(d.origY + dy, 4, Math.max(4, window.innerHeight - 60)),
    };
    posRef.current = next;
    setPos(next);
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (d.moved) {
      const p = posRef.current;
      if (p) savePos(p);
      return;
    }
    activate();
  };

  const tone = active
    ? 'bg-zinc-700/65 text-white'
    : success
      ? 'bg-emerald-700/80 text-white'
      : failed
        ? 'bg-red-800/80 text-white'
        : 'bg-zinc-600/70 text-white';

  const style: CSSProperties = pos
    ? { left: pos.x, top: pos.y }
    : { right: 16, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 76px)' };

  return (
    <button
      ref={buttonRef}
      type="button"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { dragRef.current = null; }}
      onClick={(e) => e.preventDefault()}
      className={`fixed z-50 flex touch-none select-none items-center gap-1 rounded-full px-3 py-2 text-xs font-medium shadow-md shadow-black/15 backdrop-blur-sm transition-transform active:scale-95 ${tone}`}
      style={style}
      title={active ? '回到正在进行的构建' : '点一下查看这次构建'}
    >
      {active ? <Loader2 className="w-4 h-4 animate-spin" /> : success ? <CheckCircle2 className="w-4 h-4" /> : failed ? <XCircle className="w-4 h-4" /> : <Hammer className="w-4 h-4" />}
      <span>{label}</span>
    </button>
  );
}
