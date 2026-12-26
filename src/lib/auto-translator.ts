import {
  translateText,
  TranslateLang,
  getTranslateScope,
  type TranslateScope,
} from './api/translation';

function shouldTranslate(text: string, targetLang: TranslateLang): boolean {
  if (!text || text.length < 2) return false;
  // 跳过纯数字/符号
  if (!/[a-zA-Z\u4e00-\u9fa5\u0800-\u4e00]/.test(text)) return false;

  if (targetLang === 'zh') {
    // 翻译为中文：如果已经包含中文字符，则跳过
    if (/[\u4e00-\u9fa5]/.test(text)) return false;
    return true;
  }

  if (targetLang === 'en') {
    // 翻译为英文：如果包含中日韩字符，说明需要翻译为英文
    if (/[\u4e00-\u9fa5\u0800-\u4e00]/.test(text)) return true;
    return false;
  }

  return false;
}

/** 连续失败后允许的最大重试轮数（超过后放弃本批，等待新内容触发） */
const MAX_FAIL_ROUNDS = 4;
/** 单批最大节点数 */
const MAX_BATCH = 50;
/** 初始退避延迟（ms），指数增长：500 → 1000 → 2000 → 4000 → 8000 */
const BASE_BACKOFF_MS = 500;
/** 最大退避延迟（ms） */
const MAX_BACKOFF_MS = 8000;
/** 新内容累积到这个条数才认为"换了一页"，允许再弹一次完成提示 */
const RENOTIFY_THRESHOLD = 6;

/** 对外暴露的翻译状态（朗读按钮据此上锁） */
export interface TranslateStatus {
  /** 翻译是否处于开启状态 */
  active: boolean;
  /** 还剩多少条没翻 */
  pending: number;
  /** 整页是否已经翻完（关闭翻译时视为 true，不阻塞朗读） */
  done: boolean;
}

class ViewportTranslator {
  private targetLang: TranslateLang | 'off' = 'off';
  private scope: TranslateScope = 'full';
  private observer: IntersectionObserver | null = null;
  private mutationObserver: MutationObserver | null = null;

  private pendingNodes: Set<Text> = new Set();
  private translating: boolean = false;
  /** 原文保存（WeakMap 防泄漏；还原时依赖 translatedNodes 强引用集合） */
  private originalTextMap: WeakMap<Text, string> = new WeakMap();
  /** 已翻译节点强引用集合：用于关闭翻译时还原 + 防循环 */
  private translatedNodes: Set<Text> = new Set();
  private timer: number | null = null;

  /** 本轮是否已经弹过"翻译完成"提示 */
  private notified = false;
  /** 上次弹提示之后又新出现了多少条待翻文本（够多就认为换了一页，允许再弹一次） */
  private sinceNotify = 0;
  /** 是否已经做过一次全量扫描 */
  private scanned = false;

  private listeners: Set<(status: TranslateStatus) => void> = new Set();

  /**
   * 翻译结果缓存（原文 → 译文）。
   * React 重渲染会重建文本节点，命中缓存即可秒级还原，避免重复调用上游 API，
   * 显著降低配额消耗与限流概率（翻译"失效"的主要诱因之一）。
   */
  private translationCache: Map<string, string> = new Map();

  /** 连续失败轮数（指数退避用；成功一次即归零） */
  private failRounds = 0;

  constructor() {
    this.observer = new IntersectionObserver(this.handleIntersection.bind(this), {
      rootMargin: '100px', // 提前 100px 触发
    });

    this.mutationObserver = new MutationObserver(this.handleMutations.bind(this));
  }

  // ── 状态订阅（React 侧用）──────────────────────────────────────────────
  public getStatus(): TranslateStatus {
    const active = this.targetLang !== 'off';
    const pending = this.pendingNodes.size + (this.translating ? 1 : 0);
    // 只翻当前屏时不存在"翻完"这一刻，不锁朗读；整页模式必须等翻完
    const done = !active || this.scope !== 'full' || (this.scanned && pending === 0);
    return { active, pending, done };
  }

  public subscribe(cb: (status: TranslateStatus) => void): () => void {
    this.listeners.add(cb);
    cb(this.getStatus());
    return () => {
      this.listeners.delete(cb);
    };
  }

  private notify() {
    const status = this.getStatus();
    this.listeners.forEach((cb) => {
      try {
        cb(status);
      } catch {
        /* ignore */
      }
    });
  }

  public setConfig(targetLang: TranslateLang | 'off') {
    if (this.targetLang === targetLang) return;
    this.targetLang = targetLang;

    if (targetLang === 'off') {
      this.stop();
      this.restoreAll();
      this.scanned = false;
      this.notify();
    } else {
      this.failRounds = 0;
      this.notified = false;
      this.start();
    }
  }

  /** 切换翻译范围后重新开始（整页 ↔ 当前屏） */
  public refreshScope() {
    this.scope = getTranslateScope();
    if (this.targetLang === 'off') return;
    this.stop();
    this.pendingNodes.clear();
    this.scanned = false;
    this.notified = false;
    this.start();
  }

  private start() {
    if (!this.observer || !this.mutationObserver) return;
    this.scope = getTranslateScope();

    // 观察整个文档的变化
    this.mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    // 初始扫描
    if (this.scope === 'full') {
      this.scanAllAndEnqueue();
    } else {
      this.scanAndObserve(document.body);
    }
    this.notify();
  }

  private stop() {
    this.observer?.disconnect();
    this.mutationObserver?.disconnect();
    this.pendingNodes.clear();
    if (this.timer) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** 关闭翻译时把已翻译节点的文本还原为原文（修复：此前关闭后无法还原） */
  private restoreAll() {
    this.translatedNodes.forEach((node) => {
      const original = this.originalTextMap.get(node);
      if (original !== undefined) {
        node.nodeValue = original;
      }
    });
    this.translatedNodes.clear();
    this.pendingNodes.clear();
  }

  /** 定期清理已脱离 DOM 的节点，防止 translatedNodes 无限增长 */
  private pruneDetachedNodes() {
    if (this.translatedNodes.size < 200) return;
    let pruned = 0;
    this.translatedNodes.forEach((node) => {
      if (!node.isConnected) {
        this.translatedNodes.delete(node);
        pruned++;
      }
    });
    if (pruned > 0) {
      console.debug('[Translator] pruned', pruned, 'detached nodes');
    }
  }

  /** 收集 root 下所有待翻文本节点（不区分是否在视口内） */
  private collectNodes(root: Node, out: Text[]) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        // 排除 script, style, code, pre 等标签内的文本
        const parent = node.parentElement;
        if (parent && ['SCRIPT', 'STYLE', 'CODE', 'PRE', 'NOSCRIPT'].includes(parent.tagName)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (!node.nodeValue?.trim()) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let node;
    while ((node = walker.nextNode())) {
      const textNode = node as Text;
      if (this.translatedNodes.has(textNode)) continue;
      const text = textNode.nodeValue || '';
      if (shouldTranslate(text, this.targetLang as TranslateLang)) {
        out.push(textNode);
      }
    }
  }

  /**
   * 整页模式：把整个文档的待翻文本一次性入队。
   * 先放进视口内的（用户马上能看到中文），其余按 DOM 顺序排在后面。
   */
  private scanAllAndEnqueue() {
    if (this.targetLang === 'off') return;

    const candidates: Text[] = [];
    this.collectNodes(document.body, candidates);

    const vh = window.innerHeight || document.documentElement.clientHeight;
    const inView: Text[] = [];
    const rest: Text[] = [];

    candidates.forEach((node) => {
      if (!this.originalTextMap.has(node)) {
        this.originalTextMap.set(node, node.nodeValue || '');
      }
      const el = node.parentElement;
      let visible = false;
      if (el) {
        const rect = el.getBoundingClientRect();
        visible = rect.bottom > -100 && rect.top < vh + 100;
      }
      (visible ? inView : rest).push(node);
    });

    [...inView, ...rest].forEach((node) => this.pendingNodes.add(node));
    this.scanned = true;

    if (this.pendingNodes.size > 0) {
      this.scheduleTranslation();
    } else {
      this.notify();
    }
  }

  /** 新增待翻文本计数：攒够一定量说明换页了，允许再弹一次完成提示 */
  private bumpSinceNotify(count: number) {
    if (this.notified === false) return;
    this.sinceNotify += count;
    if (this.sinceNotify >= RENOTIFY_THRESHOLD) {
      this.notified = false;
      this.sinceNotify = 0;
    }
  }

  private scanAndObserve(root: Node) {
    if (this.targetLang === 'off') return;

    const candidates: Text[] = [];
    this.collectNodes(root, candidates);

    candidates.forEach((textNode) => {
      const text = textNode.nodeValue || '';
      if (!this.originalTextMap.has(textNode)) {
        this.originalTextMap.set(textNode, text);
      }
      if (this.scope === 'full') {
        // 整页模式：新出现的节点直接入队，不再等滚动
        this.pendingNodes.add(textNode);
      } else if (textNode.parentElement) {
        this.observer?.observe(textNode.parentElement);
      }
    });

    if (this.scope === 'full' && candidates.length > 0) {
      this.bumpSinceNotify(candidates.length);
      this.scheduleTranslation();
    }
  }

  private handleMutations(mutations: MutationRecord[]) {
    if (this.targetLang === 'off') return;

    mutations.forEach((m) => {
      if (m.type === 'childList') {
        m.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            this.scanAndObserve(node);
          } else if (node.nodeType === Node.TEXT_NODE) {
            const textNode = node as Text;
            const parent = textNode.parentElement;
            if (parent && !['SCRIPT', 'STYLE', 'CODE', 'PRE'].includes(parent.tagName)) {
              const text = textNode.nodeValue || '';
              if (text.trim() && shouldTranslate(text, this.targetLang as TranslateLang)) {
                this.originalTextMap.set(textNode, text);
                if (this.scope === 'full') {
                  this.pendingNodes.add(textNode);
                  this.bumpSinceNotify(1);
                  this.scheduleTranslation();
                } else {
                  this.observer?.observe(parent);
                }
              }
            }
          }
        });
      } else if (m.type === 'characterData') {
        const textNode = m.target as Text;
        if (this.translatedNodes.has(textNode)) return; // 忽略自己修改的

        const text = textNode.nodeValue || '';
        if (text.trim() && shouldTranslate(text, this.targetLang as TranslateLang)) {
          this.originalTextMap.set(textNode, text);
          if (this.scope === 'full') {
            this.pendingNodes.add(textNode);
            this.bumpSinceNotify(1);
            this.notify();
            this.scheduleTranslation();
          } else if (textNode.parentElement) {
            this.observer?.observe(textNode.parentElement);
          }
        }
      }
    });
  }

  private handleIntersection(entries: IntersectionObserverEntry[]) {
    let hasNew = false;
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        const el = entry.target as HTMLElement;
        // 查找其子文本节点
        Array.from(el.childNodes).forEach((child) => {
          if (child.nodeType === Node.TEXT_NODE) {
            const textNode = child as Text;
            if (this.originalTextMap.has(textNode) && !this.translatedNodes.has(textNode)) {
              this.pendingNodes.add(textNode);
              hasNew = true;
            }
          }
        });
        this.observer?.unobserve(el);
      }
    });

    if (hasNew) {
      this.scheduleTranslation();
    }
  }

  private scheduleTranslation() {
    if (this.translating || this.pendingNodes.size === 0) {
      if (!this.translating && this.pendingNodes.size > 0 && this.timer === null) {
        this.timer = window.setTimeout(() => this.processPending(), 500);
      }
      return;
    }

    if (this.timer) {
      window.clearTimeout(this.timer);
    }

    // 指数退避：连续失败时放慢重试节奏，避免打爆上游 API 触发限流
    const delay = this.failRounds > 0
      ? Math.min(BASE_BACKOFF_MS * Math.pow(2, this.failRounds - 1), MAX_BACKOFF_MS)
      : 500;
    this.timer = window.setTimeout(() => this.processPending(), delay);
  }

  private async processPending() {
    this.timer = null;
    if (this.pendingNodes.size === 0 || this.targetLang === 'off') {
      this.notify();
      this.maybeAnnounceDone();
      return;
    }

    this.translating = true;
    this.pruneDetachedNodes();

    // 取出最多 50 个节点进行翻译，防止超限
    const batch = Array.from(this.pendingNodes).slice(0, MAX_BATCH);
    batch.forEach(n => this.pendingNodes.delete(n));
    this.notify();

    // 提取纯文本（去除换行，因为翻译 API 遇到换行可能拆分导致不匹配）
    const nodeTextList = batch.map(n => ({
      node: n,
      original: this.originalTextMap.get(n) || '',
      clean: (this.originalTextMap.get(n) || '').replace(/\n/g, ' ')
    })).filter(item => item.clean.trim().length > 0);

    if (nodeTextList.length === 0) {
      this.translating = false;
      this.scheduleTranslation();
      this.maybeAnnounceDone();
      return;
    }

    // ── 第一步：优先命中本地缓存（React 重渲染重建节点时秒级还原）──
    const cacheHits: Array<{ node: Text; dst: string }> = [];
    const uncached = nodeTextList.filter(item => {
      const dst = this.translationCache.get(item.clean.trim());
      if (dst !== undefined) {
        cacheHits.push({ node: item.node, dst });
        return false;
      }
      return true;
    });

    cacheHits.forEach(({ node, dst }) => {
      if (node.isConnected) {
        this.translatedNodes.add(node);
        node.nodeValue = dst;
      }
    });

    if (uncached.length === 0) {
      this.failRounds = 0;
      this.translating = false;
      this.scheduleTranslation();
      this.maybeAnnounceDone();
      return;
    }

    const q = uncached.map(item => item.clean).join('\n');

    try {
      const result = await translateText(q, 'auto', this.targetLang as TranslateLang);

      // 建立翻译字典
      const dict = new Map<string, string>();
      result.trans_result.forEach(r => {
        dict.set(r.src.trim(), r.dst);
      });

      // 写入缓存 + 应用翻译
      uncached.forEach(item => {
        const dst = dict.get(item.clean.trim());
        if (dst) {
          const key = item.clean.trim();
          this.translationCache.set(key, dst);
          if (item.node.isConnected) {
            // 标记为已翻译，避免循环
            this.translatedNodes.add(item.node);
            item.node.nodeValue = dst;
          }
        }
      });

      // 缓存上限保护：超过 2000 条时清空最旧的一半
      if (this.translationCache.size > 2000) {
        let i = 0;
        const keysToDrop = Math.floor(this.translationCache.size / 2);
        for (const key of this.translationCache.keys()) {
          this.translationCache.delete(key);
          if (++i >= keysToDrop) break;
        }
      }

      this.failRounds = 0;
    } catch (e) {
      console.warn('Auto translation failed:', e);

      // 指数退避 + 最大重试：超过上限则放弃本批节点（保持原文显示），
      // 等待用户滚动到新内容时自然恢复，避免无限重试把上游 API 打爆
      if (this.failRounds < MAX_FAIL_ROUNDS) {
        this.failRounds++;
        batch.forEach(n => this.pendingNodes.add(n));
      } else {
        console.warn('[Translator] 放弃重试，等待新内容触发翻译');
      }
    } finally {
      this.translating = false;
      this.scheduleTranslation();
      this.notify();
      this.maybeAnnounceDone();
    }
  }

  /** 整页翻完时弹一次居中的"翻译完成"，并通知订阅者解锁朗读 */
  private maybeAnnounceDone() {
    if (this.targetLang === 'off') return;
    if (this.scope !== 'full') return;
    if (!this.scanned) return;
    if (this.translating || this.pendingNodes.size > 0 || this.timer !== null) return;

    if (this.notified) return;
    this.notified = true;
    this.sinceNotify = 0;
    this.showDoneToast();
    this.notify();
  }

  /** 居中提示：大字、1.5 秒后自动淡出，不拦截点击 */
  private showDoneToast() {
    if (typeof document === 'undefined') return;
    const old = document.getElementById('ghm-translate-done');
    if (old) old.remove();

    const el = document.createElement('div');
    el.id = 'ghm-translate-done';
    el.textContent = '翻译完成';
    el.style.cssText = [
      'position:fixed',
      'left:50%',
      'top:50%',
      'transform:translate(-50%,-50%) scale(.92)',
      'z-index:2147483000',
      'padding:18px 36px',
      'border-radius:16px',
      'background:rgba(28,28,30,.9)',
      'color:#fff',
      'font-size:21px',
      'font-weight:600',
      'letter-spacing:3px',
      'box-shadow:0 12px 40px rgba(0,0,0,.4)',
      'backdrop-filter:blur(6px)',
      'opacity:0',
      'transition:opacity .18s ease,transform .18s ease',
      'pointer-events:none',
      'user-select:none',
    ].join(';');
    document.body.appendChild(el);

    window.requestAnimationFrame(() => {
      el.style.opacity = '1';
      el.style.transform = 'translate(-50%,-50%) scale(1)';
    });

    window.setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translate(-50%,-50%) scale(.96)';
      window.setTimeout(() => el.remove(), 320);
    }, 1500);
  }
}

export const viewportTranslator = new ViewportTranslator();
