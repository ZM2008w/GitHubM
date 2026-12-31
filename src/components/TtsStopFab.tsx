import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { isTtsLongActive, subscribeTtsActive, ttsStopLong } from '@/lib/tts';

const POS_KEY = 'ghm:tts-stop-fab-pos';
const SIZE = 44;
const EDGE_GAP = 8;
const SNAP_DISTANCE = 48;
const DRAG_THRESHOLD = 6;

type Pos = { x: number; y: number };

function clamp(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), Math.max(min, max));
}

function maxX(): number {
  return Math.max(EDGE_GAP, window.innerWidth - SIZE - EDGE_GAP);
}

function maxY(): number {
  return Math.max(EDGE_GAP, window.innerHeight - SIZE - EDGE_GAP);
}

function clampPos(p: Pos): Pos {
  return { x: clamp(p.x, EDGE_GAP, maxX()), y: clamp(p.y, EDGE_GAP, maxY()) };
}

function defaultPos(): Pos {
  return {
    x: maxX(),
    y: Math.round(Math.min(window.innerHeight * 0.64, maxY())),
  };
}

/** 靠近某条边就吸过去；同时靠近两条边（角落）就两个方向都吸 */
function snapToEdge(p: Pos): Pos {
  const next = clampPos(p);
  if (next.x - EDGE_GAP <= SNAP_DISTANCE) next.x = EDGE_GAP;
  else if (maxX() - next.x <= SNAP_DISTANCE) next.x = maxX();
  if (next.y - EDGE_GAP <= SNAP_DISTANCE) next.y = EDGE_GAP;
  else if (maxY() - next.y <= SNAP_DISTANCE) next.y = maxY();
  return next;
}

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

/**
 * 朗读时的「停」小悬浮按钮。
 * - 只在长文朗读进行中出现，停止或读完后消失
 * - 支持上下左右拖动，松手时靠近屏幕边缘自动吸附
 * - 点一下停止朗读并隐藏（位置会记住，下次朗读还在上次贴边的位置）
 */
export default function TtsStopFab() {
  const [active, setActive] = useState(() => isTtsLongActive());
  const [pos, setPos] = useState<Pos | null>(() => readPos());
  const posRef = useRef<Pos | null>(pos);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => subscribeTtsActive(setActive), []);

  useEffect(() => {
    posRef.current = pos;
  }, [pos]);

  // 每次开始朗读时把记住的位置收进当前屏幕范围
  useEffect(() => {
    if (!active) return;
    if (posRef.current) {
      const next = clampPos(posRef.current);
      posRef.current = next;
      setPos(next);
    }
  }, [active]);

  // 屏幕尺寸变化后保持按钮在可视区内
  useEffect(() => {
    const onResize = () => {
      const base = posRef.current ?? defaultPos();
      const next = clampPos(base);
      posRef.current = next;
      setPos(next);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!active) return null;

  const shownPos = pos ?? defaultPos();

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
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    d.moved = true;
    const next = clampPos({ x: d.origX + dx, y: d.origY + dy });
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
      const next = snapToEdge(posRef.current ?? defaultPos());
      posRef.current = next;
      setPos(next);
      savePos(next);
      return;
    }
    ttsStopLong();
  };

  const style: CSSProperties = { left: shownPos.x, top: shownPos.y };

  return (
    <button
      type="button"
      aria-label="停止朗读"
      title="停止朗读"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { dragRef.current = null; }}
      onClick={(e) => e.preventDefault()}
      className="fixed z-[60] flex h-11 w-11 touch-none select-none items-center justify-center rounded-full bg-red-600/90 text-sm font-semibold text-white shadow-lg shadow-black/25 ring-1 ring-white/40 backdrop-blur-sm transition-transform active:scale-95"
      style={style}
    >
      停
    </button>
  );
}
