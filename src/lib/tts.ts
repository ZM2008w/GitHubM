/**
 * 朗读工具。
 * - Android APK：走 MainActivity 暴露的 AndroidBridge.ttsSpeak / ttsStop / ttsSpeaking，
 *   底层是系统 TextToSpeech（Android WebView 不支持 Web Speech API，必须走原生）。
 * - 浏览器 / 桌面：回退到 Web Speech API 的 speechSynthesis。
 */

type AndroidTtsBridge = {
  ttsSpeak?: (text: string) => void;
  ttsStop?: () => void;
  ttsSpeaking?: () => boolean;
};

function getBridge(): AndroidTtsBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { AndroidBridge?: AndroidTtsBridge }).AndroidBridge;
}

/** 当前环境是否支持朗读 */
export function ttsSupported(): boolean {
  if (getBridge()?.ttsSpeak) return true;
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** 开始朗读，返回是否成功发起 */
export function ttsSpeak(text: string): boolean {
  const content = (text || '').trim();
  if (!content) return false;
  const bridge = getBridge();
  if (bridge?.ttsSpeak) {
    try {
      bridge.ttsStop?.();
      bridge.ttsSpeak(content);
      return true;
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(content);
      utterance.lang = 'zh-CN';
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/** 停止朗读 */
export function ttsStop(): void {
  const bridge = getBridge();
  if (bridge?.ttsStop) {
    try {
      bridge.ttsStop();
    } catch {
      /* ignore */
    }
    return;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/** 是否正在朗读 */
export function ttsIsSpeaking(): boolean {
  const bridge = getBridge();
  if (bridge?.ttsSpeaking) {
    try {
      return Boolean(bridge.ttsSpeaking());
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    return window.speechSynthesis.speaking;
  }
  return false;
}

/**
 * Markdown 转纯文本，供朗读用。
 * 去掉代码块、HTML 标签、图片、链接语法、标题井号、引用符号、列表符号、表格竖线、强调符号。
 */
export function markdownToPlain(markdown: string): string {
  let text = markdown || '';
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/~~~[\s\S]*?~~~/g, ' ');
  text = text.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  text = text.replace(/<[^>]+>/g, ' ');
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/^\s{0,3}#{1,6}\s*/gm, '');
  text = text.replace(/^\s{0,3}>\s?/gm, '');
  text = text.replace(/^\s*[-*+]\s+/gm, '');
  text = text.replace(/^\s*\d+[.)]\s+/gm, '');
  text = text.replace(/^\s*\|?[\s:|-]{3,}\|?\s*$/gm, ' ');
  text = text.replace(/\|/g, ' ');
  text = text.replace(/^\s*[-*_]{3,}\s*$/gm, ' ');
  text = text.replace(/`([^`]*)`/g, '$1');
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2');
  text = text.replace(/[ \t]{2,}/g, ' ');
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

/**
 * 取元素里"屏幕上实际显示的文字"，用于朗读。
 *
 * 为什么这么做：页面被翻译成中文后，变的是 DOM 里的文本节点，
 * 源 Markdown 还是英文。读 DOM 就能读到译文（Via 浏览器就是这个思路：念你看到的字）。
 * 代码块、行内代码、按钮、图标跳过，念出来没意义还很长。
 */
export function extractVisibleText(root: HTMLElement | null | undefined): string {
  if (!root || typeof document === 'undefined') return '';
  const skip = new Set([
    'PRE', 'CODE', 'BUTTON', 'SVG', 'STYLE', 'SCRIPT',
    'TEXTAREA', 'INPUT', 'NOSCRIPT', 'KBD', 'IMG',
  ]);
  const parts: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node: Node) {
      let parent: Node | null = node.parentNode;
      while (parent && parent !== root) {
        if (parent.nodeType === 1 && skip.has((parent as Element).tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
        parent = parent.parentNode;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let current: Node | null = walker.nextNode();
  while (current) {
    const text = (current.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) parts.push(text);
    current = walker.nextNode();
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

// ─────────────────────────────────────────────────────────────────────────────
// 长文分段朗读
// 安卓系统 TTS 单次能念的文本有上限（约 4000 字符，TextToSpeech.getMaxSpeechInputLength），
// 超了会被截断或直接不出声。这里按句子切成若干小段，一段念完自动接下一段。
// ─────────────────────────────────────────────────────────────────────────────

/** 每段最大字符数：留足余量，分段更顺 */
const TTS_CHUNK_MAX = 800;

let ttsQueue: string[] = [];
let ttsIndex = 0;
let ttsPollTimer: number | null = null;
let ttsEndCallback: (() => void) | null = null;
let ttsActive = false;
const ttsActiveListeners = new Set<(active: boolean) => void>();

function setTtsActive(active: boolean): void {
  if (ttsActive === active) return;
  ttsActive = active;
  ttsActiveListeners.forEach((listener) => {
    try {
      listener(active);
    } catch {
      /* ignore */
    }
  });
}

/** 当前是否正在进行长文朗读（全局状态，供悬浮停止按钮订阅） */
export function isTtsLongActive(): boolean {
  return ttsActive;
}

/** 订阅长文朗读开始/结束状态；返回取消订阅函数 */
export function subscribeTtsActive(listener: (active: boolean) => void): () => void {
  ttsActiveListeners.add(listener);
  listener(ttsActive);
  return () => {
    ttsActiveListeners.delete(listener);
  };
}

/** 按句读切段：优先在句末标点处断开，单句过长时硬切 */
export function splitForTts(text: string, max = TTS_CHUNK_MAX): string[] {
  const src = (text || '').replace(/\s+/g, ' ').trim();
  if (!src) return [];

  const sentences = src.match(/[^。！？；.!?;]+[。！？；.!?;]?/g) || [src];
  const chunks: string[] = [];
  let buf = '';

  const flush = () => {
    const t = buf.trim();
    if (t) chunks.push(t);
    buf = '';
  };

  sentences.forEach((raw) => {
    const s = raw.trim();
    if (!s) return;
    if (s.length > max) {
      flush();
      for (let i = 0; i < s.length; i += max) {
        chunks.push(s.slice(i, i + max));
      }
      return;
    }
    if ((buf + s).length > max) flush();
    buf += s;
  });
  flush();

  return chunks;
}

function clearTtsPoll() {
  if (ttsPollTimer !== null) {
    window.clearInterval(ttsPollTimer);
    ttsPollTimer = null;
  }
}

function finishTtsQueue() {
  clearTtsPoll();
  ttsQueue = [];
  ttsIndex = 0;
  setTtsActive(false);
  const cb = ttsEndCallback;
  ttsEndCallback = null;
  if (cb) {
    try {
      cb();
    } catch {
      /* ignore */
    }
  }
}

function pumpTtsQueue() {
  if (ttsIndex >= ttsQueue.length) {
    finishTtsQueue();
    return;
  }
  const segment = ttsQueue[ttsIndex++];
  if (!ttsSpeak(segment)) {
    // 这段发不出去，直接下一段
    pumpTtsQueue();
    return;
  }
  waitSegmentDone();
}

/** 轮询等待当前段念完（安卓 bridge 没有回调，只能问"还在念吗"） */
function waitSegmentDone() {
  clearTtsPoll();
  let started = false;
  let ticks = 0;
  ttsPollTimer = window.setInterval(() => {
    ticks += 1;
    let speaking = false;
    try {
      speaking = ttsIsSpeaking();
    } catch {
      speaking = false;
    }
    if (speaking) {
      started = true;
      return;
    }
    // 念完了（先响过、现在静了）
    if (started) {
      clearTtsPoll();
      pumpTtsQueue();
      return;
    }
    // 迟迟没启动（短段可能在两次轮询之间就读完了），约 4.8 秒后跳过
    if (ticks > 16) {
      clearTtsPoll();
      pumpTtsQueue();
    }
  }, 300);
}

/**
 * 长文分段朗读。
 * @param text 要念的全文
 * @param onEnd 全部念完时回调（可用来把按钮切回"朗读"）
 * @returns 是否成功开始
 */
export function ttsSpeakLong(text: string, onEnd?: () => void): boolean {
  ttsStopLong();
  const chunks = splitForTts(text);
  if (chunks.length === 0) return false;

  ttsQueue = chunks;
  ttsIndex = 0;
  ttsEndCallback = onEnd || null;
  setTtsActive(true);
  pumpTtsQueue();
  return true;
}

/** 停止分段朗读（并清空队列） */
export function ttsStopLong(): void {
  clearTtsPoll();
  ttsQueue = [];
  ttsIndex = 0;
  ttsEndCallback = null;
  setTtsActive(false);
  ttsStop();
}

/** 分段朗读是否还在进行（队列非空） */
export function ttsLongSpeaking(): boolean {
  return ttsIndex < ttsQueue.length || ttsIsSpeaking();
}
