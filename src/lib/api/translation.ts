/**
 * 翻译 API（纯前端直连，无需 Key 以外的后端）
 *
 * 引擎：
 *   小牛翻译  POST https://free.niutrans.com/NiuTransServer/translation
 *            参数 from / to / apikey / src_text；响应取 tgt_text；带 CORS 头，可直接 fetch
 *   微软翻译  POST https://edge.microsoft.com/translate/translatetext
 *            免 Key；body: ["文本1","文本2"] → [{"translations":[{"text":"译文"}]}, ...]
 *   百度翻译  POST https://fanyi-api.baidu.com/api/trans/vip/translate
 *            需要 APPID + 密钥；form: q/from/to/appid/salt/sign，sign=md5(appid+q+salt+密钥)
 *            Android App 的 WebView 可直接请求；纯网页版受百度跨域限制，需要代理
 *
 * 默认引擎与备用引擎在设置页选择；前一个引擎翻不出来的句子自动交给下一个。
 * 术语表：Fork 系列在译成中文前先换成固定说法，避免出现“分叉/叉子/派生”。
 */

export type TranslateLang = 'auto' | 'zh' | 'en' | 'jp' | 'kor' | 'fra' | 'de' | 'spa' | 'ru';

/** 可选的翻译引擎；off 表示这一档不用 */
export type TranslateEngineId = 'niutrans' | 'microsoft' | 'baidu' | 'off';

export const TRANSLATE_ENGINE_LABELS: Record<TranslateEngineId, string> = {
  niutrans: '小牛翻译',
  microsoft: '微软翻译',
  baidu: '百度翻译',
  off: '不用',
};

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

/** 语言代码映射：前端代码 → 小牛代码 */
const NIUTRANS_LANG: Record<string, string> = {
  zh: 'zh',
  en: 'en',
  jp: 'ja',
  kor: 'ko',
  fra: 'fr',
  de: 'de',
  spa: 'es',
  ru: 'ru',
};

/** 语言代码映射：前端代码 → 百度代码（auto 直接传 auto） */
const BAIDU_LANG: Record<string, string> = {
  zh: 'zh',
  en: 'en',
  jp: 'jp',
  kor: 'kor',
  fra: 'fra',
  de: 'de',
  spa: 'spa',
  ru: 'ru',
};

const ENGINE_PRIMARY_KEY = 'githubm_translate_engine_primary';
const ENGINE_BACKUP_KEY = 'githubm_translate_engine_backup';
const NIUTRANS_KEY = 'githubm_translate_niutrans_apikey';
const BAIDU_APPID_KEY = 'githubm_translate_baidu_appid';
const BAIDU_SECRET_KEY = 'githubm_translate_baidu_secret';
/** 翻译范围：full=整页翻完，viewport=只翻滚动到的地方 */
const SCOPE_KEY = 'githubm_translate_scope';

const NIUTRANS_ENDPOINT = 'https://free.niutrans.com/NiuTransServer/translation';
const MICROSOFT_ENDPOINT = 'https://edge.microsoft.com/translate/translatetext';
const BAIDU_ENDPOINT = 'https://fanyi-api.baidu.com/api/trans/vip/translate';

/** 默认：默认引擎走小牛，备用走微软；没填小牛 Key 时自动跳过小牛 */
export function getTranslateEngine(which: 'primary' | 'backup'): TranslateEngineId {
  try {
    const raw = localStorage.getItem(which === 'primary' ? ENGINE_PRIMARY_KEY : ENGINE_BACKUP_KEY);
    if (raw === 'niutrans' || raw === 'microsoft' || raw === 'baidu' || raw === 'off') return raw;
  } catch {
    /* ignore */
  }
  return which === 'primary' ? 'niutrans' : 'microsoft';
}

export function setTranslateEngine(which: 'primary' | 'backup', engine: TranslateEngineId): void {
  try {
    localStorage.setItem(which === 'primary' ? ENGINE_PRIMARY_KEY : ENGINE_BACKUP_KEY, engine);
  } catch {
    /* ignore */
  }
}

export function getNiutransKey(): string {
  try {
    return (localStorage.getItem(NIUTRANS_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function setNiutransKey(key: string): void {
  try {
    const clean = key.trim();
    if (!clean) localStorage.removeItem(NIUTRANS_KEY);
    else localStorage.setItem(NIUTRANS_KEY, clean);
  } catch {
    /* ignore */
  }
}

/** 小牛是否可用（填了 Key 才算） */
export function isNiutransReady(): boolean {
  return getNiutransKey().length > 0;
}

export function getBaiduAppId(): string {
  try {
    return (localStorage.getItem(BAIDU_APPID_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function setBaiduAppId(appid: string): void {
  try {
    const clean = appid.trim();
    if (!clean) localStorage.removeItem(BAIDU_APPID_KEY);
    else localStorage.setItem(BAIDU_APPID_KEY, clean);
  } catch {
    /* ignore */
  }
}

export function getBaiduSecret(): string {
  try {
    return (localStorage.getItem(BAIDU_SECRET_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function setBaiduSecret(secret: string): void {
  try {
    const clean = secret.trim();
    if (!clean) localStorage.removeItem(BAIDU_SECRET_KEY);
    else localStorage.setItem(BAIDU_SECRET_KEY, clean);
  } catch {
    /* ignore */
  }
}

/** 百度是否可用（APPID 和密钥都填了才算） */
export function isBaiduReady(): boolean {
  return getBaiduAppId().length > 0 && getBaiduSecret().length > 0;
}

/** 翻译范围类型 */
export type TranslateScope = 'full' | 'viewport';
export const TRANSLATE_SCOPE_LABELS: Record<TranslateScope, string> = {
  full: '整页翻译',
  viewport: '只翻当前屏',
};

/** 读翻译范围（默认整页） */
export function getTranslateScope(): TranslateScope {
  try {
    const v = localStorage.getItem(SCOPE_KEY);
    if (v === 'viewport' || v === 'full') return v;
  } catch {
    /* ignore */
  }
  return 'full';
}

/** 写翻译范围 */
export function setTranslateScope(scope: TranslateScope): void {
  try {
    localStorage.setItem(SCOPE_KEY, scope);
  } catch {
    /* ignore */
  }
}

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

/* ───────────── 译文持久缓存（存本机，两个引擎共用同一份） ───────────── */

const CACHE_KEY = 'githubm_translate_cache_v1';
const CACHE_LIMIT_KEY = 'githubm_translate_cache_limit';
const DEFAULT_CACHE_LIMIT = 10000;

let cacheStore: Map<string, string> | null = null;
let cacheSaveTimer: number | null = null;

/** 缓存条数上限，默认 1 万条，可在设置页改（100 ~ 100000） */
export function getTranslateCacheLimit(): number {
  try {
    const raw = Number(localStorage.getItem(CACHE_LIMIT_KEY));
    if (Number.isFinite(raw) && raw >= 100) return Math.min(100000, Math.floor(raw));
  } catch {
    /* ignore */
  }
  return DEFAULT_CACHE_LIMIT;
}

export function setTranslateCacheLimit(limit: number): void {
  const clean = Math.max(100, Math.min(100000, Math.floor(limit || DEFAULT_CACHE_LIMIT)));
  try {
    localStorage.setItem(CACHE_LIMIT_KEY, String(clean));
  } catch {
    /* ignore */
  }
  trimCache(loadCache());
  scheduleCacheSave();
}

function loadCache(): Map<string, string> {
  if (cacheStore) return cacheStore;
  cacheStore = new Map<string, string>();
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const rows = JSON.parse(raw) as unknown;
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (Array.isArray(row) && row.length === 2 && typeof row[0] === 'string' && typeof row[1] === 'string') {
            cacheStore.set(row[0], row[1]);
          }
        }
      }
    }
  } catch {
    /* ignore */
  }
  return cacheStore;
}

/** 超上限时按写入顺序淘汰最早的 */
function trimCache(store: Map<string, string>): void {
  const limit = getTranslateCacheLimit();
  while (store.size > limit) {
    const first = store.keys().next();
    if (first.done) break;
    store.delete(first.value);
  }
}

function persistCache(): void {
  const store = loadCache();
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Array.from(store.entries())));
  } catch {
    // 空间不够：先丢一半最旧的再试一次
    const keys = Array.from(store.keys());
    keys.slice(0, Math.ceil(keys.length / 2)).forEach((key) => store.delete(key));
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(Array.from(store.entries())));
    } catch {
      /* 还是写不进去就先留在内存里 */
    }
  }
}

/** 攒一下再落盘，避免每翻一句就写一次 localStorage */
function scheduleCacheSave(): void {
  const store = loadCache();
  trimCache(store);
  if (cacheSaveTimer !== null) clearTimeout(cacheSaveTimer);
  cacheSaveTimer = setTimeout(() => {
    cacheSaveTimer = null;
    persistCache();
  }, 1200) as unknown as number;
}

export function getTranslateCacheSize(): number {
  return loadCache().size;
}

export function clearTranslateCache(): void {
  loadCache().clear();
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignore */
  }
}

/** 单批上限：条数与字符数（微软单条约 900 字符，整批约 4 万） */
const MAX_LINES_PER_BATCH = 40;
const MAX_CHARS_PER_BATCH = 3000;
/** 并发批次数：微软单批 40 行已够快，并发 2 稳妥 */
const MS_CONCURRENCY = 2;
/** 小牛是一条一条发，并发 4 逼近免费接口 QPS 5 但留余量 */
const NIUTRANS_CONCURRENCY = 4;

/** 单次请求最长等待：5 秒不回来就换下一个引擎 */
const REQUEST_TIMEOUT_MS = 5000;

/** 带超时的 fetch（手机上网络一抖，裸 fetch 会一直挂着不返回） */
async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** 检测文本主语言（auto 时用于挑源语言）：含中日韩字符视为中文 */
function detectSource(text: string): string {
  return /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text) ? 'zh-Hans' : 'en';
}

/** 微软单批请求；返回与入参等长的译文数组 */
async function requestMicrosoftBatch(items: string[], src: string | null, dst: string): Promise<string[]> {
  const params = new URLSearchParams();
  if (src && src !== 'auto') params.set('from', src);
  params.set('to', dst);
  params.set('isEnterpriseClient', 'false');

  const resp = await fetchWithTimeout(`${MICROSOFT_ENDPOINT}?${params.toString()}`, {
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

/** 小牛单条请求 */
async function requestNiutransOne(text: string, src: string | null, dst: string): Promise<string> {
  const key = getNiutransKey();
  if (!key) throw new Error('还没填小牛翻译的 API Key');
  const params = new URLSearchParams();
  params.set('from', src && src !== 'auto' ? src : 'auto');
  params.set('to', dst);
  params.set('apikey', key);
  params.set('src_text', text);

  const resp = await fetchWithTimeout(NIUTRANS_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: params.toString(),
  });
  if (!resp.ok) {
    throw new Error(`小牛翻译返回 HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    tgt_text?: string;
    error_code?: string;
    error_msg?: string;
  };
  if (data?.error_code) {
    throw new Error(`小牛翻译：${data.error_msg || data.error_code}`);
  }
  const text2 = data?.tgt_text;
  if (typeof text2 !== 'string' || !text2) {
    throw new Error('小牛翻译没返回译文');
  }
  return text2;
}

/* ───────────── 百度翻译（MD5 签名） ───────────── */

/** 纯 JS MD5（UTF-8 输入 → 小写十六进制）；百度签名需要，Web Crypto 不支持 MD5 */
function md5Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const paddedLength = (((bytes.length + 8) >> 6) + 1) << 6;
  const buffer = new Uint8Array(paddedLength);
  buffer.set(bytes);
  buffer[bytes.length] = 0x80;
  const view = new DataView(buffer.buffer);
  const bitLength = bytes.length * 8;
  view.setUint32(paddedLength - 8, bitLength >>> 0, true);
  view.setUint32(paddedLength - 4, Math.floor(bitLength / 0x100000000), true);

  const shifts = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const constants = Array.from({ length: 64 }, (_, i) =>
    Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) | 0,
  );
  let a0 = 0x67452301;
  let b0 = 0xefcdab89 | 0;
  let c0 = 0x98badcfe | 0;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLength; offset += 64) {
    const words = new Array<number>(16);
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4, true);
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f = 0;
      let g = 0;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const sum = (a + f + constants[i] + words[g]) | 0;
      const rotate = shifts[i];
      const rotated = (sum << rotate) | (sum >>> (32 - rotate));
      a = d;
      d = c;
      c = b;
      b = (b + rotated) | 0;
    }
    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }

  return [a0, b0, c0, d0]
    .map((word) => {
      let hex = '';
      for (let i = 0; i < 4; i++) {
        hex += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
      }
      return hex;
    })
    .join('');
}

/** 百度标准版免费接口 QPS 限制较严：请求起点之间至少间隔 1 秒 */
const BAIDU_MIN_INTERVAL_MS = 1000;
let baiduNextSlot = 0;

function waitBaiduSlot(): Promise<void> {
  const now = Date.now();
  const slot = Math.max(now, baiduNextSlot);
  baiduNextSlot = slot + BAIDU_MIN_INTERVAL_MS;
  if (slot <= now) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, slot - now));
}

interface BaiduResponse {
  error_code?: string | number;
  error_msg?: string;
  trans_result?: Array<{ src?: string; dst?: string }>;
}

/** 百度单批请求：多行用 \n 拼成一个 q，响应 trans_result 按行返回 */
async function requestBaiduBatch(items: string[], src: string, dst: string): Promise<string[]> {
  const appid = getBaiduAppId();
  const secret = getBaiduSecret();
  if (!appid || !secret) throw new Error('还没填百度翻译的 APPID 或密钥');

  const q = items.join('\n');
  const salt = String(Date.now());
  const sign = md5Hex(appid + q + salt + secret);
  const params = new URLSearchParams();
  params.set('q', q);
  params.set('from', src);
  params.set('to', dst);
  params.set('appid', appid);
  params.set('salt', salt);
  params.set('sign', sign);

  await waitBaiduSlot();
  const resp = await fetchWithTimeout(BAIDU_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
    body: params.toString(),
  });
  if (!resp.ok) {
    throw new Error(`百度翻译返回 HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as BaiduResponse;
  const errorCode = data?.error_code === undefined ? '' : String(data.error_code);
  if (errorCode && errorCode !== '52000') {
    throw new Error(`百度翻译：${data.error_msg || errorCode}`);
  }
  const rows = data?.trans_result;
  if (!Array.isArray(rows)) {
    throw new Error('百度翻译没返回译文');
  }
  if (items.length === 1) {
    const text = rows.map((row) => (typeof row?.dst === 'string' ? row.dst : '')).join('\n');
    if (!text) throw new Error('百度翻译没返回译文');
    return [text];
  }
  if (rows.length !== items.length) {
    throw new Error('百度翻译返回条数对不上');
  }
  return rows.map((row) => (typeof row?.dst === 'string' ? row.dst : ''));
}

/** 按下标分组，控制每批条数与字符数 */
function chunkIndices(
  texts: string[],
  maxLines = MAX_LINES_PER_BATCH,
  maxChars = MAX_CHARS_PER_BATCH,
): number[][] {
  const chunks: number[][] = [];
  let current: number[] = [];
  let chars = 0;
  texts.forEach((text, i) => {
    const len = text.length;
    if (current.length > 0 && (current.length >= maxLines || chars + len > maxChars)) {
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

/** 微软：整批翻译，失败逐条重试；返回与入参对齐的译文（失败的为 null） */
async function runMicrosoft(lines: string[], src: string | null, dst: string): Promise<Array<string | null>> {
  const out: Array<string | null> = lines.map(() => null);
  const chunks = chunkIndices(lines);
  let cursor = 0;
  let lastError: Error | null = null;

  const workers = Array.from({ length: Math.min(MS_CONCURRENCY, chunks.length) }, async () => {
    while (cursor < chunks.length) {
      const chunk = chunks[cursor++];
      try {
        const result = await requestMicrosoftBatch(chunk.map((i) => lines[i]), src, dst);
        chunk.forEach((idx, k) => {
          if (result[k]) out[idx] = result[k];
        });
      } catch (err) {
        lastError = err instanceof Error ? err : new Error('微软翻译失败');
        for (const idx of chunk) {
          try {
            const [raw] = await requestMicrosoftBatch([lines[idx]], src, dst);
            if (raw) out[idx] = raw;
          } catch {
            /* 单条也失败就留给下一个引擎 */
          }
        }
      }
    }
  });

  await Promise.all(workers);
  if (out.every((item) => !item) && lastError) throw lastError;
  return out;
}

/** 小牛：逐条翻译（接口本身一次只吃一条），并发 2 避免撞 QPS 上限 */
async function runNiutrans(lines: string[], src: string | null, dst: string): Promise<Array<string | null>> {
  const out: Array<string | null> = lines.map(() => null);
  let cursor = 0;
  let lastError: Error | null = null;

  const workers = Array.from({ length: Math.min(NIUTRANS_CONCURRENCY, lines.length) }, async () => {
    while (cursor < lines.length) {
      const i = cursor++;
      try {
        out[i] = await requestNiutransOne(lines[i], src, dst);
      } catch (err) {
        lastError = err instanceof Error ? err : new Error('小牛翻译失败');
        out[i] = null;
      }
    }
  });

  await Promise.all(workers);
  if (out.every((item) => !item) && lastError) throw lastError;
  return out;
}

/** 百度：按行打包成批，顺序请求（免费版 QPS 1）；整批失败再逐条补一次 */
async function runBaidu(lines: string[], src: string, dst: string): Promise<Array<string | null>> {
  const out: Array<string | null> = lines.map(() => null);
  const chunks = chunkIndices(lines, 30, 1500);
  let lastError: Error | null = null;

  for (const chunk of chunks) {
    try {
      const result = await requestBaiduBatch(chunk.map((i) => lines[i]), src, dst);
      chunk.forEach((idx, k) => {
        if (result[k]) out[idx] = result[k];
      });
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('百度翻译失败');
      for (const idx of chunk) {
        try {
          const [raw] = await requestBaiduBatch([lines[idx]], src, dst);
          if (raw) out[idx] = raw;
        } catch (singleErr) {
          lastError = singleErr instanceof Error ? singleErr : lastError;
        }
      }
    }
  }

  if (out.every((item) => !item) && lastError) throw lastError;
  return out;
}

/** 按设置排出实际尝试顺序：默认引擎 → 备用引擎；小牛没 Key 就跳过 */
function resolveEngineOrder(): TranslateEngineId[] {
  const order: TranslateEngineId[] = [];
  for (const engine of [getTranslateEngine('primary'), getTranslateEngine('backup')]) {
    if (engine === 'off' || order.includes(engine)) continue;
    if (engine === 'niutrans' && !isNiutransReady()) continue;
    if (engine === 'baidu' && !isBaiduReady()) continue;
    order.push(engine);
  }
  if (order.length === 0) order.push('microsoft');
  return order;
}

/** 给设置页的测试按钮用：翻一句固定文本，返回译文或抛错 */
export async function testTranslateEngine(engine: TranslateEngineId): Promise<string> {
  if (engine === 'niutrans') {
    return requestNiutransOne('Hello, world', 'en', 'zh');
  }
  if (engine === 'baidu') {
    const [text] = await requestBaiduBatch(['Hello, world'], 'en', 'zh');
    if (!text) throw new Error('百度翻译没返回译文');
    return text;
  }
  const [text] = await requestMicrosoftBatch(['Hello, world'], 'en', 'zh-Hans');
  if (!text) throw new Error('微软翻译没返回译文');
  return text;
}

/**
 * 翻译文本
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

  const lines = q
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (lines.length === 0) {
    return { from, to, trans_result: [] };
  }

  const payload = lines.map((line) => applyGlossary(line, to));
  /** 下标 → 译文 */
  const results = new Map<number, string>();
  const errors: string[] = [];

  // 先查本机缓存：两个引擎共用一份，命中就不再消耗额度
  const store = loadCache();
  const cacheKeyOf = (line: string) => `${from}\u0001${to}\u0001${line}`;
  lines.forEach((line, i) => {
    const hit = store.get(cacheKeyOf(line));
    if (hit) results.set(i, hit);
  });
  let cacheDirty = false;

  for (const engine of resolveEngineOrder()) {
    const missing = payload.map((_, i) => i).filter((i) => !results.has(i));
    if (missing.length === 0) break;

    const isNiutrans = engine === 'niutrans';
    const isBaidu = engine === 'baidu';
    const srcForEngine = isBaidu
      ? (from === 'auto' ? 'auto' : BAIDU_LANG[from] ?? from)
      : from === 'auto'
        ? (isNiutrans ? 'auto' : (detectSource(lines[0]) === 'zh-Hans' ? 'auto' : 'en'))
        : (isNiutrans ? NIUTRANS_LANG[from] ?? from : LANG_MAP[from] ?? from);
    const dstForEngine = isBaidu
      ? (BAIDU_LANG[to] ?? to)
      : isNiutrans
        ? (NIUTRANS_LANG[to] ?? to)
        : (LANG_MAP[to] ?? to);

    try {
      const output = isNiutrans
        ? await runNiutrans(missing.map((i) => payload[i]), srcForEngine, dstForEngine)
        : isBaidu
          ? await runBaidu(missing.map((i) => payload[i]), srcForEngine, dstForEngine)
          : await runMicrosoft(missing.map((i) => payload[i]), srcForEngine, dstForEngine);

      output.forEach((text, k) => {
        if (!text) return;
        const dst = restoreGlossary(text, to);
        if (!dst) return;
        results.set(missing[k], dst);
        store.set(cacheKeyOf(lines[missing[k]]), dst);
        cacheDirty = true;
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : '翻译失败');
    }
  }

  if (cacheDirty) scheduleCacheSave();

  if (results.size === 0) {
    throw new Error(errors.length > 0 ? errors.join('；') : '翻译失败，请检查网络或翻译引擎设置');
  }

  return {
    from: from === 'auto' ? 'auto' : from,
    to,
    trans_result: lines
      .map((line, i) => ({ src: line, dst: results.get(i) ?? '' }))
      .filter((row) => row.dst),
  };
}
