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
