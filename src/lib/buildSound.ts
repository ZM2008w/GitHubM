/**
 * 构建结束提示音（成功 / 失败）。
 *
 * 不引入音频文件，直接用 Web Audio 合成两段短提示音：
 * - 成功：上扬的「叮—咚—叮」
 * - 失败：下行的「嘟—嘟」
 *
 * 浏览器/Android WebView 可能要求先有一次用户操作才能出声，
 * 所以在用户首次点按屏幕时提前解锁 AudioContext。
 */

type AudioContextCtor = typeof AudioContext;

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioCtx) return audioCtx;
  const Ctor = (window.AudioContext ||
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext);
  if (!Ctor) return null;
  try {
    audioCtx = new Ctor();
  } catch {
    audioCtx = null;
  }
  return audioCtx;
}

function resumeIfNeeded(ctx: AudioContext): Promise<void> {
  if (ctx.state === 'suspended') {
    return ctx.resume().catch(() => {});
  }
  return Promise.resolve();
}

/** 用户首次触摸/点击/按键时调用，提前解锁音频，避免构建结束时被静音策略拦住 */
export function unlockBuildSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  void resumeIfNeeded(ctx);
}

/** 在 App 里挂一次即可：监听首次交互来解锁音频 */
export function installBuildSoundUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  const unlock = () => unlockBuildSound();
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('touchstart', unlock);
    window.removeEventListener('keydown', unlock);
  };
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startAt: number,
  duration: number,
  peak: number,
  type: OscillatorType = 'sine',
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.03);
}

/** 播放构建结果提示音：成功上扬，失败下行 */
export function playBuildResultSound(result: 'success' | 'failure'): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const play = () => {
    const t = ctx.currentTime + 0.02;
    if (result === 'success') {
      playTone(ctx, 523.25, t, 0.20, 0.16);        // C5
      playTone(ctx, 659.25, t + 0.14, 0.20, 0.16);  // E5
      playTone(ctx, 783.99, t + 0.28, 0.36, 0.18);  // G5
    } else {
      playTone(ctx, 349.23, t, 0.24, 0.15, 'triangle');       // F4
      playTone(ctx, 261.63, t + 0.22, 0.42, 0.17, 'triangle'); // C4
    }
  };

  if (ctx.state === 'suspended') {
    void ctx.resume().then(play).catch(() => {});
  } else {
    play();
  }
}
