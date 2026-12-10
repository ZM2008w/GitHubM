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
