/**
 * 翻译 API（纯前端直连，无需 Key、无需后端代理）
 *
 * 使用微软翻译的网页端接口（与 Edge 浏览器、Via 浏览器同一路）：
 *   POST https://edge.microsoft.com/translate/translatetext?[from=..&]to=..&isEnterpriseClient=false
 *   body: ["文本1","文本2"]  →  [{"translations":[{"text":"译文"}]}, ...]
 *   响应头带 access-control-allow-origin: *，WebView 内可直接 fetch
 *
 * 术语表：Fork 系列在译成中文前先换成固定说法，避免出现“分叉/叉子/派生”。
 * 批量发送；整批失败时逐条重试；仍失败才抛错（界面保留原文）。
 */

export type TranslateLang = 'auto' | 'zh' | 'en' | 'jp' | 'kor' | 'fra' | 'de' | 'spa' | 'ru';

/** 语言代码映射：前端代码 → 微软代码 */
const LANG_MAP: Record<string, string> = {
  zh: 'zh-Hans',
  en: 'en',
  jp: 'ja',
  kor: 'ko',
  fra: 'fr',
  de: 'de',
  spa: 'es',
  ru: 'ru',
};

/**
 * Fork 术语保护（仅目标语言为中文时生效）
 * 先把英文词换成占位符送出，翻译完再把占位符换回固定中文，
 * 避免出现“分叉 / 叉子 / 派生 / 分支此仓库”这类译法。
 * 顺序有意义：长词在前，复数在单数前。
 */
const ZH_GLOSSARY: Array<[RegExp, string, string]> = [
  [/\bforked from\b/gi, '\u27e6F0\u27e7', '复制自'],
  [/\bforks\b/gi, '\u27e6F1\u27e7', '复制'],
  [/\bforking\b/gi, '\u27e6F2\u27e7', '复制'],
  [/\bforked\b/gi, '\u27e6F3\u27e7', '已复制'],
  [/\bfork\b/gi, '\u27e6F4\u27e7', '复制'],
];

/** 送翻译前：英文词 → 占位符 */
function applyGlossary(text: string, to: TranslateLang): string {
  if (to !== 'zh') return text;
  return ZH_GLOSSARY.reduce((acc, [re, token]) => acc.replace(re, token), text);
}

/** 拿到译文后：占位符 → 固定中文，并收掉多余空格 */
function restoreGlossary(text: string, to: TranslateLang): string {
  if (to !== 'zh') return text;
  const restored = ZH_GLOSSARY.reduce((acc, [, token, zh]) => acc.split(token).join(zh), text);
  return restored.replace(/\s{2,}/g, ' ').trim();
}

const ENDPOINT = 'https://edge.microsoft.com/translate/translatetext';

/** 单批上限：条数与字符数（微软单条约 900 字符，整批约 4 万） */
const MAX_LINES_PER_BATCH = 40;
const MAX_CHARS_PER_BATCH = 3000;
/** 并发批次数 */
const CONCURRENCY = 2;

/** 检测文本主语言（auto 时用于挑源语言）：含中日韩字符视为中文 */
function detectSource(text: string): string {
  return /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text) ? 'zh-Hans' : 'en';
}

/** 单批请求；返回与入参等长的译文数组 */
async function requestBatch(items: string[], src: string | null, dst: string): Promise<string[]> {
  const params = new URLSearchParams();
  if (src && src !== 'auto') params.set('from', src);
  params.set('to', dst);
  params.set('isEnterpriseClient', 'false');

  const resp = await fetch(`${ENDPOINT}?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(items),
  });
  if (!resp.ok) {
    throw new Error(`微软翻译返回 HTTP ${resp.status}`);
  }
  const data: unknown = await resp.json();
  if (!Array.isArray(data) || data.length !== items.length) {
    throw new Error('微软翻译响应格式异常');
  }
  return data.map((row) => {
    const text = (row as { translations?: Array<{ text?: string }> })?.translations?.[0]?.text;
    return typeof text === 'string' ? text : '';
  });
}

/** 按下标分组，控制每批条数与字符数 */
function chunkIndices(texts: string[]): number[][] {
  const chunks: number[][] = [];
  let current: number[] = [];
  let chars = 0;
  texts.forEach((text, i) => {
    const len = text.length;
    if (current.length > 0 && (current.length >= MAX_LINES_PER_BATCH || chars + len > MAX_CHARS_PER_BATCH)) {
      chunks.push(current);
      current = [];
      chars = 0;
    }
    current.push(i);
    chars += len;
  });
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/**
 * 翻译文本（微软翻译）
 * @param q 待翻译文本（可含换行，按行拆分后批量请求）
 * @param from 源语言代码（默认 auto 自动检测）
 * @param to 目标语言代码
 */
export async function translateText(
  q: string,
  from: TranslateLang = 'auto',
  to: TranslateLang
): Promise<{ from: string; to: string; trans_result: Array<{ src: string; dst: string }> }> {
  if (!q.trim()) {
    return { from, to, trans_result: [] };
  }

  const target = LANG_MAP[to] ?? to;
  const lines = q
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (lines.length === 0) {
    return { from, to, trans_result: [] };
  }

  // 源语言：显式指定优先；auto 时按首条内容猜，同批共用
  const src = from === 'auto' ? (detectSource(lines[0]) === 'zh-Hans' ? 'auto' : 'en') : LANG_MAP[from] ?? from;

  const payload = lines.map((line) => applyGlossary(line, to));
  const chunks = chunkIndices(payload);
  /** 下标 → 译文 */
  const results = new Map<number, string>();
  let cursor = 0;

  const workers = Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, async () => {
    while (cursor < chunks.length) {
      const chunk = chunks[cursor++];
      try {
        const out = await requestBatch(chunk.map((i) => payload[i]), src, target);
        chunk.forEach((idx, k) => {
          const dst = restoreGlossary(out[k] ?? '', to);
          if (dst) results.set(idx, dst);
        });
      } catch {
        // 整批失败时逐条重试，尽量救回能译的部分
        for (const idx of chunk) {
          try {
            const [raw] = await requestBatch([payload[idx]], src, target);
            const dst = restoreGlossary(raw ?? '', to);
            if (dst) results.set(idx, dst);
          } catch {
            /* 单条也失败就跳过，界面保留原文 */
          }
        }
      }
    }
  });

  await Promise.all(workers);

  if (results.size === 0) {
    throw new Error('翻译失败（微软翻译直连不通），请检查网络后重试');
  }

  return {
    from: from === 'auto' ? 'auto' : from,
    to,
    trans_result: lines
      .map((line, i) => ({ src: line, dst: results.get(i) ?? '' }))
      .filter((row) => row.dst),
  };
}
