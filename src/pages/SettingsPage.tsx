// 设置页 — 分组折叠布局 + 访问统计

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Settings,
  Key,
  Moon,
  Sun,
  Trash2,
  RefreshCw,
  Eye,
  EyeOff,
  Shield,
  Info,
  Monitor,
  Pencil,
  ExternalLink,
  Loader2,
  Palette,
  ArrowUpCircle,
  Bot,
  CheckCircle2,
  Check,
  BarChart3,
  ChevronDown,
  ChevronRight,
  DollarSign,
  Download,
  Languages,
  TrendingUp,
  Copy,
  Plus,
  RotateCcw,
  Activity,
  Bell,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { viewportTranslator } from '@/lib/auto-translator';
import {
  useTheme,
  type ThemeMode,
  parseColor,
  rgbToHex,
} from '@/contexts/ThemeContext';
import { MONET_PALETTES, toAccentConfig, isPaletteActive } from '@/lib/monetPalettes';
import { updateUserProfile } from '@/services/github';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { MODEL_DEFS, loadProviderKey, saveProviderKey } from '@/components/ai/aiUtils';
import { getProviderStats, getTotalRequestCount, clearAllUsage, type ProviderStats } from '@/components/ai/usageStats';
import AgentDiagnosticsPanel from '@/components/ai/AgentDiagnosticsPanel';
import { formatCostUsd, getModelPrice, SOURCES } from '@/components/ai/modelPricing';
import { fetchVisitStats, formatVisitTime, type DailyStats, type VisitSummary, type VisitStatsSource } from '@/lib/visitStats';
import { VISIT_WINDOW_MINUTES } from '../../shared/visitStatsClock';
import { getSecureItem } from '@/lib/secureStorage';
import {
  clearTranslateCache,
  getBaiduAppId,
  getBaiduSecret,
  getNiutransKey,
  getTranslateCacheLimit,
  getTranslateCacheSize,
  getTranslateEngine,
  setBaiduAppId,
  setBaiduSecret,
  setNiutransKey,
  setTranslateCacheLimit,
  setTranslateEngine,
  testTranslateEngine,
  TRANSLATE_ENGINE_LABELS,
  getTranslateScope,
  setTranslateScope,
  TRANSLATE_SCOPE_LABELS,
  type TranslateEngineId,
  type TranslateScope,
} from '@/lib/api/translation';
import {
  DEFAULT_DOWNLOAD_PROXY_URL,
  addProxyBase,
  downloadGithubFile,
  getHiddenProxyBases,
  hideProxyBase,
  proxyDisplayName,
  restoreHiddenProxyBases,
  testDownloadProxy,
  getCachedFastestDownloadProxy,
  getDownloadProxyCandidates,
  getDownloadProxyUrl,
  isAutoDownloadProxyEnabled,
  isDownloadProxyEnabled,
  setAutoDownloadProxyEnabled,
  setDownloadProxyEnabled,
  setDownloadProxyUrl,
  testFastestDownloadProxy,
  type DownloadProxyTestResult,
  type FastestDownloadProxy,
} from '@/lib/githubDownload';
import {
  getBuildNotifySoundLabel,
  pickBuildNotifySound,
  resetBuildNotifySound,
} from '@/lib/buildNotify';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Bar,
  BarChart,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';

const themeOptions: { value: ThemeMode; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'light', label: '浅色', Icon: Sun },
  { value: 'dark', label: '深色', Icon: Moon },
  { value: 'system', label: '跟随系统', Icon: Monitor },
];

// ── 折叠分组组件 ─────────────────────────────────────────────────────────────
interface SectionGroupProps {
  id: string;
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  collapsed: boolean;
  onToggle: (id: string) => void;
  danger?: boolean;
}

function SectionGroup({ id, title, icon, children, collapsed, onToggle, danger }: SectionGroupProps) {
  return (
    <div className={cn(
      'border rounded-xl overflow-hidden',
      danger ? 'border-destructive/30' : 'border-border'
    )}>
      {/* 分组标题栏 */}
      <button
        type="button"
        onClick={() => onToggle(id)}
        className={cn(
          'w-full flex items-center justify-between px-5 py-4 transition-colors',
          'bg-card hover:bg-secondary/50',
          danger ? 'text-destructive' : 'text-foreground'
        )}
      >
        <div className="flex items-center gap-2.5">
          <span className={cn('shrink-0', danger ? 'text-destructive' : 'text-primary')}>
            {icon}
          </span>
          <span className="text-sm font-semibold">{title}</span>
        </div>
        <ChevronRight
          className={cn(
            'w-4 h-4 shrink-0 transition-transform duration-200',
            danger ? 'text-destructive/60' : 'text-muted-foreground',
            !collapsed && 'rotate-90'
          )}
        />
      </button>

      {/* 内容区 */}
      {!collapsed && (
        <div className="bg-card border-t border-border/60 px-5 py-4 space-y-4">
          {children}
        </div>
      )}
    </div>
  );
}

// ── 编辑资料 Dialog ──────────────────────────────────────────────────────────
interface EditProfileDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

function EditProfileDialog({ open, onOpenChange }: EditProfileDialogProps) {
  const { user, updateUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: user?.name || '',
    bio: user?.bio || '',
    company: user?.company || '',
    location: user?.location || '',
    blog: user?.blog || '',
    twitter_username: user?.twitter_username || '',
    email: user?.email || '',
  });

  const handleChange = (field: keyof typeof form) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, string> = {};
      (Object.keys(form) as (keyof typeof form)[]).forEach((k) => {
        payload[k] = form[k].trim();
      });
      const updated = await updateUserProfile(payload);
      updateUser(updated);
      toast.success('资料已更新');
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '更新失败');
    } finally {
      setSaving(false);
    }
  };

  const fields: { key: keyof typeof form; label: string; placeholder: string; multiline?: boolean }[] = [
    { key: 'name', label: '显示名称', placeholder: '你的名字' },
    { key: 'bio', label: '个人简介', placeholder: '介绍一下自己', multiline: true },
    { key: 'company', label: '公司/组织', placeholder: '@company' },
    { key: 'location', label: '所在地区', placeholder: '城市, 国家' },
    { key: 'blog', label: '个人网站', placeholder: 'https://example.com' },
    { key: 'twitter_username', label: 'X (Twitter)', placeholder: 'username' },
    { key: 'email', label: '公开邮箱', placeholder: 'you@example.com', },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg bg-card border-border max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-foreground">编辑个人资料</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {fields.map(({ key, label, placeholder, multiline }) => (
            <div key={key} className="space-y-1.5">
              <Label className="text-sm font-normal text-foreground">{label}</Label>
              {multiline ? (
                <Textarea
                  value={form[key]}
                  onChange={handleChange(key)}
                  placeholder={placeholder}
                  className="bg-secondary border-border text-foreground placeholder:text-muted-foreground resize-none"
                  rows={3}
                />
              ) : (
                <Input
                  type={key === 'email' ? 'email' : 'text'}
                  value={form[key]}
                  onChange={handleChange(key)}
                  placeholder={placeholder}
                  className="bg-secondary border-border text-foreground placeholder:text-muted-foreground"
                />
              )}
            </div>
          ))}
          <div className="flex gap-3 pt-2">
            <Button
              variant="outline"
              className="flex-1 border-border hover:bg-secondary"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              取消
            </Button>
            <Button
              className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? '保存中…' : '保存'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── 折叠状态持久化 key ────────────────────────────────────────────────────────
const COLLAPSE_KEY = 'settings_collapse';

function loadCollapsed(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '{}');
  } catch { return {}; }
}

function saveCollapsed(data: Record<string, boolean>) {
  try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(data)); } catch { /* ignore */ }
}

// ── 主页面 ───────────────────────────────────────────────────────────────────
export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { user, rateLimit, login, token, refreshRateLimit } = useAuth();
  const { theme: currentTheme, setTheme, accent, derived, setAccent, resetAccent } = useTheme();
  // 强调色输入框草稿：允许用户输一半（如 "#16"）而不立即应用
  const [accentInput, setAccentInput] = useState(() => accent.color);
  // 外部改色（重置 / 跨标签页同步）时回填输入框
  useEffect(() => {
    setAccentInput(accent.color);
  }, [accent.color]);
  /** 提交输入：非法值回退到当前生效色，合法值规范化后写入 */
  const commitAccent = useCallback(() => {
    const rgb = parseColor(accentInput);
    if (!rgb) {
      setAccentInput(accent.color);
      return;
    }
    const color = rgbToHex(rgb);
    setAccent({ color });
    setAccentInput(color);
  }, [accentInput, accent.color, setAccent]);

  // 折叠状态：key = 分组 id，value = true 表示折叠
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => loadCollapsed());
  const [downloadProxyEnabled, setDownloadProxyEnabledState] = useState(() => isDownloadProxyEnabled());
  const [downloadProxyUrlDraft, setDownloadProxyUrlDraft] = useState(() => getDownloadProxyUrl());
  const [autoDownloadProxy, setAutoDownloadProxyState] = useState(() => isAutoDownloadProxyEnabled());
  const [proxyTesting, setProxyTesting] = useState(false);
  const [proxyTestResults, setProxyTestResults] = useState<DownloadProxyTestResult[]>([]);
  const [selectedProxy, setSelectedProxy] = useState<FastestDownloadProxy | null>(() => getCachedFastestDownloadProxy());
  const [buildNotifySound, setBuildNotifySound] = useState(() => getBuildNotifySoundLabel());
  const [primaryEngine, setPrimaryEngineState] = useState<TranslateEngineId>(() => getTranslateEngine('primary'));
  const [translateScope, setTranslateScopeState] = useState<TranslateScope>(() => getTranslateScope());
  const [backupEngine, setBackupEngineState] = useState<TranslateEngineId>(() => getTranslateEngine('backup'));
  const [niutransKeyDraft, setNiutransKeyDraft] = useState(() => getNiutransKey());
  const [niutransTesting, setNiutransTesting] = useState(false);
  const [baiduAppidDraft, setBaiduAppidDraft] = useState(() => getBaiduAppId());
  const [baiduSecretDraft, setBaiduSecretDraft] = useState(() => getBaiduSecret());
  const [baiduTesting, setBaiduTesting] = useState(false);
  const [showNiutransKey, setShowNiutransKey] = useState(false);
  const [showBaiduAppid, setShowBaiduAppid] = useState(false);
  const [showBaiduSecret, setShowBaiduSecret] = useState(false);
  const [cacheLimitDraft, setCacheLimitDraft] = useState(() => String(getTranslateCacheLimit()));
  const [cacheSize, setCacheSizeState] = useState(() => getTranslateCacheSize());
  const [proxySheet, setProxySheet] = useState<DownloadProxyTestResult | null>(null);
  const [proxyEditMode, setProxyEditMode] = useState(false);
  const [proxyEditDraft, setProxyEditDraft] = useState('');
  const [proxySheetBusy, setProxySheetBusy] = useState(false);
  const [proxyAddBusy, setProxyAddBusy] = useState(false);
  const [extraProxyDraft, setExtraProxyDraft] = useState('');
  const [hiddenProxyCount, setHiddenProxyCount] = useState(() => getHiddenProxyBases().length);
  const proxyPressTimer = useRef<number | null>(null);
  const proxyPressStart = useRef<{ x: number; y: number } | null>(null);

  const toggleSection = (id: string) => {
    setCollapsed(prev => {
      const next = { ...prev, [id]: !prev[id] };
      saveCollapsed(next);
      return next;
    });
  };

  // ── Token 相关状态 ──────────────────────────────────────────────────────────
  const [showToken, setShowToken] = useState(false);
  const [newToken, setNewToken] = useState('');
  const [showNewToken, setShowNewToken] = useState(false);
  const [updatingToken, setUpdatingToken] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const maskedToken = token
    ? `${token.substring(0, 6)}${'*'.repeat(20)}${token.substring(token.length - 4)}`
    : '';

  const handleUpdateToken = async () => {
    if (!newToken.trim()) { toast.error('请输入新令牌'); return; }
    setUpdatingToken(true);
    try {
      await login(newToken.trim());
      setNewToken('');
      toast.success('令牌已更新');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '令牌无效');
    } finally {
      setUpdatingToken(false);
    }
  };

  // ── AI API Key ──────────────────────────────────────────────────────────────
  const aiKeyProviders = MODEL_DEFS.filter(m => m.needKey && m.type !== 'custom');
  const [aiKeys, setAiKeys] = useState<Record<string, string>>(() =>
    Object.fromEntries(aiKeyProviders.map(m => [m.type, loadProviderKey(m.type as import('@/components/ai/aiUtils').ModelType)]))
  );
  const [savedAiKeys, setSavedAiKeys] = useState<Record<string, boolean>>({});

  const handleSaveAiKey = (type: string, key: string) => {
    saveProviderKey(type as import('@/components/ai/aiUtils').ModelType, key);
    setSavedAiKeys(prev => ({ ...prev, [type]: true }));
    setTimeout(() => setSavedAiKeys(prev => ({ ...prev, [type]: false })), 2000);
    if (key.trim()) {
      toast.success(`${MODEL_DEFS.find(m => m.type === type)?.label ?? type} API Key 已保存`);
    } else {
      toast.info(`${MODEL_DEFS.find(m => m.type === type)?.label ?? type} API Key 已清除`);
    }
  };

  // ── AI 用量统计 ─────────────────────────────────────────────────────────────
  const [usageStats, setUsageStats] = useState<ProviderStats[]>(() => getProviderStats());
  const [totalRequests, setTotalRequests] = useState(() => getTotalRequestCount());
  const [expandedProviders, setExpandedProviders] = useState<Set<string>>(new Set());

  const toggleProviderExpand = (pt: string) =>
    setExpandedProviders(prev => {
      const next = new Set(prev);
      next.has(pt) ? next.delete(pt) : next.add(pt);
      return next;
    });

  const handleClearUsage = () => {
    clearAllUsage();
    setUsageStats([]);
    setTotalRequests(0);
    toast.success('AI 用量统计已清除');
  };

  // ── 访问统计 ────────────────────────────────────────────────────────────────
  const [visitDays, setVisitDays] = useState<DailyStats[]>([]);
  const [visitSummary, setVisitSummary] = useState<VisitSummary>({ todayVisits: 0, periodVisits: 0, allTimeVisits: 0, activeDays: 0 });
  const [visitLoading, setVisitLoading] = useState(false);
  const [visitError, setVisitError] = useState<string | null>(null);
  const [visitSource, setVisitSource] = useState<VisitStatsSource>('local');
  const [visitUpdatedAt, setVisitUpdatedAt] = useState<string | null>(null);

  const loadVisitStats = useCallback(async () => {
    setVisitLoading(true);
    setVisitError(null);
    try {
      const result = await fetchVisitStats(7, token);
      setVisitDays(result.trend);
      setVisitSummary(result.summary);
      setVisitSource(result.source);
      setVisitUpdatedAt(result.updatedAt ?? null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '获取访问统计失败，请重试';
      setVisitError(msg);
    } finally {
      setVisitLoading(false);
    }
  }, [token]);

  useEffect(() => { loadVisitStats(); }, [loadVisitStats]);

  // ── 版本更新检查 ────────────────────────────────────────────────────────────
  const isAndroid = typeof window !== 'undefined' &&
    !!(window as unknown as { AndroidBridge?: unknown }).AndroidBridge;

  useEffect(() => {
    const sync = () => setBuildNotifySound(getBuildNotifySoundLabel());
    const onChanged = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      setBuildNotifySound(detail || getBuildNotifySoundLabel());
    };
    window.addEventListener('buildNotifySoundChanged', onChanged);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('buildNotifySoundChanged', onChanged);
      window.removeEventListener('focus', sync);
    };
  }, []);

  const [updateInfo, setUpdateInfo] = useState<{
    version: string;
    downloadUrl: string;
    releaseNotes: string;
  } | null>(null);

  type UpdateCheckState = 'idle' | 'checking' | 'latest' | 'error';
  const [checkState, setCheckState] = useState<UpdateCheckState>('idle');
  const [checkErrorMsg, setCheckErrorMsg] = useState('');
  const checkTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const ver = import.meta.env.VITE_APP_VERSION;
    if (ver) { try { localStorage.setItem('app_version', ver); } catch { /* ignore */ } }
  }, []);

  useEffect(() => {
    const onAvailable = (e: Event) => {
      const detail = (e as CustomEvent<{ version: string; downloadUrl: string; releaseNotes: string }>).detail;
      if (checkTimeoutRef.current) clearTimeout(checkTimeoutRef.current);
      if (detail?.version) { setUpdateInfo(detail); setCheckState('idle'); }
    };
    const onLatest = () => {
      if (checkTimeoutRef.current) clearTimeout(checkTimeoutRef.current);
      setCheckState('latest');
      checkTimeoutRef.current = setTimeout(() => setCheckState('idle'), 3000);
    };
    const onError = (e: Event) => {
      const msg = (e as CustomEvent<{ message: string }>).detail?.message || '网络异常，请稍后重试';
      if (checkTimeoutRef.current) clearTimeout(checkTimeoutRef.current);
      setCheckErrorMsg(msg);
      setCheckState('error');
      checkTimeoutRef.current = setTimeout(() => setCheckState('idle'), 5000);
    };
    window.addEventListener('appUpdateAvailable', onAvailable);
    window.addEventListener('appUpdateLatest', onLatest);
    window.addEventListener('appUpdateError', onError);
    return () => {
      window.removeEventListener('appUpdateAvailable', onAvailable);
      window.removeEventListener('appUpdateLatest', onLatest);
      window.removeEventListener('appUpdateError', onError);
      if (checkTimeoutRef.current) clearTimeout(checkTimeoutRef.current);
    };
  }, []);

  const handleCheckUpdate = useCallback(() => {
    const bridge = (window as unknown as { AndroidBridge?: { checkUpdate?: () => void } }).AndroidBridge;
    if (!bridge?.checkUpdate) return;
    setUpdateInfo(null);
    setCheckState('checking');
    setCheckErrorMsg('');
    bridge.checkUpdate();
    checkTimeoutRef.current = setTimeout(() => {
      setCheckState('error');
      setCheckErrorMsg('检查超时，请检查网络后重试');
    }, 15_000);
  }, []);

  // ── 访问统计卡片 ─────────────────────────────────────────────────────────────
  const summaryCards = [
    { label: '今日访问量', value: visitSummary.todayVisits, icon: <Activity className="w-4 h-4" />, color: 'text-primary' },
    { label: '近 7 天访问量', value: visitSummary.periodVisits, icon: <TrendingUp className="w-4 h-4" />, color: 'text-primary' },
    { label: '历史总访问量', value: visitSummary.allTimeVisits, icon: <BarChart3 className="w-4 h-4" />, color: 'text-primary' },
  ];

  const visitSourceText =
    visitSource === 'global'
      ? `全网访问量，同一 GitHub 账号 ${VISIT_WINDOW_MINUTES} 分钟内只计一次`
      : visitSource === 'global-cache'
        ? `全网缓存数据${visitUpdatedAt ? `，缓存于 ${formatVisitTime(visitUpdatedAt)}（北京时间）` : ''}`
        : '本机访问量，全网统计服务暂不可用';

  const changeLanguage = (lng: string) => {
    i18n.changeLanguage(lng);
    localStorage.setItem('app_language', lng);
  };

  const handleTestDownloadProxy = async () => {
    setProxyTesting(true);
    try {
      const { results, selected } = await testFastestDownloadProxy();
      const sorted = [...results].sort((a, b) => {
        if (a.ok !== b.ok) return a.ok ? -1 : 1;
        return a.latencyMs - b.latencyMs;
      });
      setProxyTestResults(sorted);
      setSelectedProxy(selected);
      if (selected.latencyMs > 0) {
        toast.success(`最快代理：${selected.name}（${selected.latencyMs} ms）`);
      } else {
        toast.error('代理测速全部失败，已回退直连下载');
      }
    } catch (err) {
      toast.error(err instanceof Error ? `代理测速失败：${err.message}` : '代理测速失败');
    } finally {
      setProxyTesting(false);
    }
  };

  const handleToggleAutoDownloadProxy = (checked: boolean) => {
    setAutoDownloadProxyState(checked);
    setAutoDownloadProxyEnabled(checked);
    toast.success(checked ? '已开启自动选择最快代理' : '已切换为固定代理');
    if (checked) void handleTestDownloadProxy();
  };

  const handleToggleDownloadProxy = (checked: boolean) => {
    setDownloadProxyEnabledState(checked);
    setDownloadProxyEnabled(checked);
    toast.success(checked ? '全局下载代理已开启' : '全局下载代理已关闭');
    if (checked && autoDownloadProxy) void handleTestDownloadProxy();
  };

  const handleSaveDownloadProxy = () => {
    setDownloadProxyUrl(downloadProxyUrlDraft);
    setDownloadProxyUrlDraft(getDownloadProxyUrl());
    toast.success('下载代理地址已保存');
    if (autoDownloadProxy) void handleTestDownloadProxy();
  };

  const handleResetDownloadProxy = () => {
    setDownloadProxyUrl('');
    setDownloadProxyUrlDraft(DEFAULT_DOWNLOAD_PROXY_URL);
    toast.success('已恢复默认下载代理');
    if (autoDownloadProxy) void handleTestDownloadProxy();
  };

  const cleanProxyInput = (value: string): string => {
    const clean = value.trim();
    if (!clean) return '';
    if (clean.includes('{url}') || clean.includes('{url_encoded}') || clean.includes('?')) return clean;
    return `${clean.replace(/\/+$/, '')}/`;
  };

  const syncProxyListState = () => {
    setHiddenProxyCount(getHiddenProxyBases().length);
  };

  const clearProxyPress = () => {
    if (proxyPressTimer.current) {
      window.clearTimeout(proxyPressTimer.current);
      proxyPressTimer.current = null;
    }
  };

  const handleOpenProxySheet = (result: DownloadProxyTestResult) => {
    clearProxyPress();
    setProxySheet(result);
    setProxyEditDraft(result.baseUrl);
    setProxyEditMode(false);
    setProxySheetBusy(false);
    try { navigator.vibrate?.(18); } catch { /* ignore */ }
  };

  const handleCopyProxyBase = async (baseUrl: string) => {
    try {
      await navigator.clipboard.writeText(baseUrl);
      toast.success(`已复制 ${baseUrl}`);
    } catch {
      toast.error('复制失败，可长按文字手动复制');
    }
  };

  const handleDeleteProxyBase = (baseUrl: string) => {
    hideProxyBase(baseUrl);
    setProxyTestResults((prev) => prev.filter((item) => item.baseUrl !== baseUrl));
    if (selectedProxy?.baseUrl === baseUrl) setSelectedProxy(null);
    setProxySheet(null);
    syncProxyListState();
    toast.success('已移除，之后测速会跳过它');
  };

  const handleSaveProxyEdit = () => {
    if (!proxySheet) return;
    const oldBase = proxySheet.baseUrl;
    const nextBase = cleanProxyInput(proxyEditDraft);
    if (!nextBase) {
      toast.error('地址不能为空');
      return;
    }
    if (nextBase !== oldBase) {
      hideProxyBase(oldBase);
      addProxyBase(nextBase);
      if (selectedProxy?.baseUrl === oldBase) setSelectedProxy(null);
      setProxyTestResults((prev) => prev.map((item) => (
        item.baseUrl === oldBase ? { ...item, baseUrl: nextBase, name: proxyDisplayName(nextBase) } : item
      )));
      syncProxyListState();
      toast.success('已改成新地址');
    }
    setProxySheet(null);
    setProxyEditMode(false);
  };

  const handleRetestOneProxy = async (result: DownloadProxyTestResult) => {
    setProxySheetBusy(true);
    const fresh = await testDownloadProxy(result.baseUrl, { kind: 'release', name: result.name });
    setProxyTestResults((prev) => {
      const index = prev.findIndex((item) => item.baseUrl === result.baseUrl);
      if (index === -1) return [...prev, fresh];
      const next = [...prev];
      next[index] = fresh;
      return next;
    });
    setProxySheet(fresh);
    setProxySheetBusy(false);
  };

  const handleAddExtraProxy = async () => {
    const nextBase = cleanProxyInput(extraProxyDraft);
    if (!nextBase) {
      toast.error('先填一个代理地址');
      return;
    }
    if (!addProxyBase(nextBase)) {
      toast.error('列表里已经有这个地址了');
      return;
    }
    setExtraProxyDraft('');
    syncProxyListState();
    setProxyAddBusy(true);
    const fresh = await testDownloadProxy(nextBase, { kind: 'release' });
    setProxyAddBusy(false);
    setProxyTestResults((prev) => [...prev.filter((item) => item.baseUrl !== fresh.baseUrl), fresh]);
    toast.success(fresh.ok
      ? `已添加 ${proxyDisplayName(nextBase)}，现在 ${fresh.latencyMs} ms 能用`
      : `已添加 ${proxyDisplayName(nextBase)}，但这会儿没测通`);
  };

  const handleRestoreHiddenProxies = () => {
    restoreHiddenProxyBases();
    syncProxyListState();
    toast.success('已恢复全部被删除的代理');
  };

  const handlePickTranslateEngine = (which: 'primary' | 'backup', engine: TranslateEngineId) => {
    setTranslateEngine(which, engine);
    if (which === 'primary') setPrimaryEngineState(engine);
    else setBackupEngineState(engine);
    toast.success(`${which === 'primary' ? '默认' : '备用'}引擎已设为${TRANSLATE_ENGINE_LABELS[engine]}`);
  };

  const handlePickTranslateScope = (scope: TranslateScope) => {
    setTranslateScope(scope);
    setTranslateScopeState(scope);
    try {
      viewportTranslator.refreshScope();
    } catch {
      /* 翻译器没起来也不影响设置保存 */
    }
    toast.success(`翻译范围已设为${TRANSLATE_SCOPE_LABELS[scope]}`);
  };

  const handleSaveNiutransKey = () => {
    setNiutransKey(niutransKeyDraft);
    setNiutransKeyDraft(getNiutransKey());
    toast.success(niutransKeyDraft.trim() ? '小牛翻译 API Key 已保存' : '已清空小牛翻译 API Key');
  };

  const handleTestNiutrans = async () => {
    setNiutransKey(niutransKeyDraft);
    if (!getNiutransKey()) {
      toast.error('先填小牛翻译的 API Key');
      return;
    }
    setNiutransTesting(true);
    try {
      const text = await testTranslateEngine('niutrans');
      toast.success(`小牛翻译能用：${text}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '小牛翻译测试失败');
    } finally {
      setNiutransTesting(false);
    }
  };

  const handleSaveBaidu = () => {
    setBaiduAppId(baiduAppidDraft);
    setBaiduSecret(baiduSecretDraft);
    setBaiduAppidDraft(getBaiduAppId());
    setBaiduSecretDraft(getBaiduSecret());
    toast.success(baiduAppidDraft.trim() && baiduSecretDraft.trim()
      ? '百度翻译 APPID 和密钥已保存'
      : '百度翻译配置已保存（APPID 和密钥要填齐才能用）');
  };

  const handleTestBaidu = async () => {
    setBaiduAppId(baiduAppidDraft);
    setBaiduSecret(baiduSecretDraft);
    if (!getBaiduAppId() || !getBaiduSecret()) {
      toast.error('先填齐百度翻译的 APPID 和密钥');
      return;
    }
    setBaiduTesting(true);
    try {
      const text = await testTranslateEngine('baidu');
      toast.success(`百度翻译能用：${text}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '百度翻译测试失败');
    } finally {
      setBaiduTesting(false);
    }
  };

  const handleSaveCacheLimit = () => {
    const next = Number(cacheLimitDraft);
    if (!Number.isFinite(next) || next < 100) {
      toast.error('缓存条数至少 100');
      return;
    }
    setTranslateCacheLimit(next);
    setCacheLimitDraft(String(getTranslateCacheLimit()));
    setCacheSizeState(getTranslateCacheSize());
    toast.success(`翻译缓存上限已设为 ${getTranslateCacheLimit()} 条`);
  };

  const handleClearTranslateCache = () => {
    clearTranslateCache();
    setCacheSizeState(0);
    toast.success('翻译缓存已清空');
  };

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-2xl mx-auto">
      <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
        <Settings className="w-5 h-5 text-primary" />
        {t('settings.title')}
      </h1>

      {/* 用户信息（不折叠，始终显示） */}
      {user && (
        <div className="surface-card rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-foreground">{t('settings.accountInfo')}</h2>
            <Button
              variant="outline"
              size="sm"
              className="border-border hover:bg-secondary text-xs h-8 gap-1.5"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="w-3.5 h-3.5" />
              {t('settings.editProfile')}
            </Button>
          </div>
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <Avatar className="w-16 h-16 ring-2 ring-border">
                <AvatarImage src={user.avatar_url} alt={user.login} />
                <AvatarFallback className="bg-secondary text-lg font-bold">
                  {user.login.substring(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-foreground truncate max-w-[180px] text-base">
                  {user.name || user.login}
                </span>
                <Badge variant="outline" className="border-primary/50 text-primary text-xs shrink-0">
                  {t('settings.verified')}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">@{user.login}</p>
              {user.bio && (
                <p className="text-xs text-muted-foreground mt-1 text-pretty line-clamp-2">{user.bio}</p>
              )}
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 text-xs text-muted-foreground border-t border-border pt-4">
            {user.email && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground/60 w-14 shrink-0">{t('settings.email')}</span>
                <span className="truncate text-foreground/80">{user.email}</span>
              </div>
            )}
            {user.company && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground/60 w-14 shrink-0">{t('settings.company')}</span>
                <span className="truncate text-foreground/80">{user.company}</span>
              </div>
            )}
            {user.location && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground/60 w-14 shrink-0">{t('settings.location')}</span>
                <span className="truncate text-foreground/80">{user.location}</span>
              </div>
            )}
            {user.blog && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground/60 w-14 shrink-0">{t('settings.website')}</span>
                <a
                  href={user.blog.startsWith('http') ? user.blog : `https://${user.blog}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent hover:underline truncate flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  {user.blog}
                </a>
              </div>
            )}
            {user.twitter_username && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground/60 w-14 shrink-0">X</span>
                <span className="text-foreground/80">@{user.twitter_username}</span>
              </div>
            )}
            <div className="flex items-center gap-3 mt-1 pt-2 border-t border-border/60">
              <span>{user.public_repos} {t('settings.publicRepos')}</span>
              <span>·</span>
              <span>{user.followers} followers</span>
              <span>·</span>
              <span>following {user.following}</span>
            </div>
          </div>
          <div className="mt-3">
            <a href={user.html_url} target="_blank" rel="noopener noreferrer">
              <Button
                variant="ghost"
                size="sm"
                className="w-full border border-border text-muted-foreground hover:text-foreground hover:bg-secondary text-xs h-8 gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {t('settings.viewGithub')}
              </Button>
            </a>
          </div>
        </div>
      )}

      {/* ── 分组 1：偏好设置 ─────────────────────────────────────────────────── */}
      <SectionGroup
        id="appearance"
        title={t('settings.preferences')}
        icon={<Settings className="w-4 h-4" />}
        collapsed={collapsed['appearance'] ?? true}
        onToggle={toggleSection}
      >
        {/* 多语言 */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-3 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5" />{t('settings.language')}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => changeLanguage('zh-CN')}
              className={cn(
                'flex flex-col items-center gap-2 p-3 rounded-lg border-2 transition-all',
                i18n.language === 'zh-CN'
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-secondary/50 text-muted-foreground hover:bg-secondary'
              )}
            >
              <span className="text-xs font-medium">{t('settings.langZh')}</span>
            </button>
            <button
              type="button"
              onClick={() => changeLanguage('en')}
              className={cn(
                'flex flex-col items-center gap-2 p-3 rounded-lg border-2 transition-all',
                i18n.language === 'en'
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-secondary/50 text-muted-foreground hover:bg-secondary'
              )}
            >
              <span className="text-xs font-medium">{t('settings.langEn')}</span>
            </button>
          </div>
        </div>

        {/* 分隔线 */}
        <div className="border-t border-border/60 mt-4 mb-2" />

        {/* 外观主题 */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-3 flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5" />{t('settings.theme')}
          </p>
          <div className="grid grid-cols-3 gap-3">
            {[
              { value: 'light', label: t('settings.themeLight'), Icon: Sun },
              { value: 'dark', label: t('settings.themeDark'), Icon: Moon },
              { value: 'system', label: t('settings.themeSystem'), Icon: Monitor }
            ].map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setTheme(value as ThemeMode)}
                className={cn(
                  'flex flex-col items-center gap-2 p-3 rounded-lg border-2 transition-all',
                  currentTheme === value
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-secondary/50 text-muted-foreground hover:bg-secondary'
                )}
              >
                <Icon className="w-5 h-5" />
                <span className="text-xs font-medium">{label}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            {currentTheme === 'system' ? t('settings.themeDescSystem') : (currentTheme === 'dark' ? t('settings.themeDescDark') : t('settings.themeDescLight'))}
          </p>
        </div>

        {/* 分隔线 */}
        <div className="border-t border-border/60" />

        {/* 强调色方案 */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-3 flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5" />{t('settings.accentScheme')}
          </p>
          {/* 自定义强调色：单一 hex 输入，失焦或回车生效 */}
          <div className="grid grid-cols-1 gap-2">
            <label className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-2.5 py-2 focus-within:border-primary/60 transition-colors">
              <span
                className="w-6 h-6 rounded-md shrink-0 ring-1 ring-border/40"
                style={{ background: accent.color }}
              />
              <input
                type="text"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                value={accentInput}
                onChange={(e) => setAccentInput(e.target.value)}
                onBlur={commitAccent}
                onKeyDown={(e) => { if (e.key === 'Enter') commitAccent(); }}
                placeholder="#8461B8"
                className="w-full bg-transparent text-sm font-mono outline-none placeholder:text-muted-foreground/60"
              />
              <span className="text-[10px] text-muted-foreground shrink-0">{t('settings.accentMain')}</span>
            </label>
          </div>
          {/* 预览条 */}
          <div
            className="mt-2 h-9 rounded-lg flex items-center justify-center text-xs font-medium shadow-sm"
            style={{
              background: accent.color,
              color: derived.primaryForeground,
            }}
          >
            {t('settings.accentPreviewSolid')}
          </div>
          {/* 莫奈色板：一键应用预设色，与上方自定义输入互补 */}
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <p className="text-xs font-medium text-muted-foreground">{t('settings.monetTitle')}</p>
              <p className="text-[10px] text-muted-foreground/70">{t('settings.monetHint')}</p>
            </div>
            {/* 12 套色板，6 列正好排成 6/6 两行，无空档 */}
            <div className="grid grid-cols-6 gap-1.5">
              {MONET_PALETTES.map((p) => {
                const active = isPaletteActive(p, accent);
                return (
                  <button
                    key={p.id}
                    type="button"
                    title={t(`settings.monet${p.id.charAt(0).toUpperCase()}${p.id.slice(1)}`)}
                    aria-label={t(`settings.monet${p.id.charAt(0).toUpperCase()}${p.id.slice(1)}`)}
                    aria-pressed={active}
                    onClick={() => {
                      // 写入色板主色，deriveAccent 会自动派生 --primary / --accent 等
                      setAccent(toAccentConfig(p));
                      setAccentInput(p.color);
                    }}
                    className={cn(
                      'relative h-8 rounded-md ring-1 transition-all',
                      active
                        ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                        : 'ring-border/40 hover:scale-105 active:scale-95',
                    )}
                    style={{ background: p.color }}
                  >
                    {active && (
                      <Check className="absolute inset-0 m-auto w-3.5 h-3.5 text-white drop-shadow" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 mt-2">
            <p className="text-xs text-muted-foreground">
              {t('settings.accentHint')}
            </p>
            <button
              type="button"
              onClick={() => { resetAccent(); }}
              className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 shrink-0"
            >
              {t('settings.accentReset')}
            </button>
          </div>
        </div>
      </SectionGroup>

      {/* ── 分组：下载与网络 ─────────────────────────────────────────────── */}
      <SectionGroup
        id="download"
        title="下载与网络"
        icon={<Download className="w-4 h-4" />}
        collapsed={collapsed['download'] ?? false}
        onToggle={toggleSection}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">全局下载代理</p>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              用于公开仓库的文件和 Release 附件。私有资源、目录打包和 Actions 产物使用 GitHub 直连。
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge
              variant="outline"
              className={cn(
                'text-[10px]',
                downloadProxyEnabled
                  ? 'border-success/40 text-success'
                  : 'border-border text-muted-foreground'
              )}
            >
              {downloadProxyEnabled ? '已启用' : '未启用'}
            </Badge>
            <Switch
              checked={downloadProxyEnabled}
              onCheckedChange={handleToggleDownloadProxy}
              aria-label="全局下载代理"
            />
          </div>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-secondary/30 p-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">自动选择最快代理</p>
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
              分别测试 Release 附件和仓库文件。代理下载失败时自动直连，测速结果缓存 10 分钟。
            </p>
          </div>
          <Switch
            checked={autoDownloadProxy}
            onCheckedChange={handleToggleAutoDownloadProxy}
            aria-label="自动选择最快下载代理"
          />
        </div>

        {autoDownloadProxy && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs text-muted-foreground min-w-0">
                当前选择：
                <span className="text-foreground font-medium">
                  {selectedProxy
                    ? `${selectedProxy.name}${selectedProxy.latencyMs > 0 ? ` · ${selectedProxy.latencyMs} ms` : ' · 直连回退'}`
                    : proxyTesting ? '测速中…' : '尚未测速（下载时自动测速）'}
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="border-border hover:bg-secondary h-7 text-xs shrink-0"
                onClick={() => void handleTestDownloadProxy()}
                disabled={proxyTesting}
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${proxyTesting ? 'animate-spin' : ''}`} />
                {proxyTesting ? '测速中…' : '测速'}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              候选：{getDownloadProxyCandidates().map((item) => item.name).join(' / ')}
            </p>
            <p className="text-[11px] text-muted-foreground">长按某一行：复制地址、修改地址、单独重测或删除。</p>
            {proxyTestResults.length > 0 && (
              <div className="space-y-1">
                {proxyTestResults.map((result) => {
                  const isBest = selectedProxy?.baseUrl === result.baseUrl && result.ok;
                  return (
                    <div
                      key={result.baseUrl}
                      className={cn(
                        'flex select-none items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs',
                        isBest ? 'border-success/30 bg-success/10' : 'border-border/60 bg-secondary/20'
                      )}
                      style={{ touchAction: 'pan-y', WebkitTouchCallout: 'none' }}
                      title={result.error}
                      onPointerDown={(event) => {
                        proxyPressStart.current = { x: event.clientX, y: event.clientY };
                        clearProxyPress();
                        proxyPressTimer.current = window.setTimeout(() => {
                          proxyPressTimer.current = null;
                          handleOpenProxySheet(result);
                        }, 480);
                      }}
                      onPointerMove={(event) => {
                        const start = proxyPressStart.current;
                        if (!start || !proxyPressTimer.current) return;
                        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) clearProxyPress();
                      }}
                      onPointerUp={clearProxyPress}
                      onPointerCancel={clearProxyPress}
                      onPointerLeave={clearProxyPress}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        handleOpenProxySheet(result);
                      }}
                    >
                      <span className="font-mono truncate">{result.name}</span>
                      <span className={isBest ? 'text-success font-medium' : result.ok ? 'text-muted-foreground' : 'text-destructive'}>
                        {result.ok ? `${result.latencyMs} ms` : '失败'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="border-t border-border/60" />

        <div className="space-y-2">
          <Label className="text-xs font-medium text-muted-foreground">
            {autoDownloadProxy ? '自定义候选代理（参与自动测速）' : '固定代理地址或模板'}
          </Label>
          <Input
            value={downloadProxyUrlDraft}
            onChange={(e) => setDownloadProxyUrlDraft(e.target.value)}
            placeholder={DEFAULT_DOWNLOAD_PROXY_URL}
            className="bg-secondary border-border text-foreground font-mono text-sm"
            spellCheck={false}
          />
          <div className="text-xs text-muted-foreground space-y-1 leading-relaxed">
            <p>默认前缀：<code className="font-mono text-foreground/80">https://wget.la/</code></p>
            <p>模板模式：<code className="font-mono text-foreground/80">{'https://proxy.example/?url={url}'}</code></p>
            <p>也支持 <code className="font-mono text-foreground/80">{'{url_encoded}'}</code> 占位符；留空恢复默认。</p>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              className="bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={handleSaveDownloadProxy}
            >
              保存代理地址
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-border hover:bg-secondary"
              onClick={handleResetDownloadProxy}
            >
              恢复默认
            </Button>
          </div>
        </div>

        <div className="rounded-lg border border-border/60 bg-secondary/40 p-3 space-y-2">
          <Label className="text-xs font-medium text-foreground">添加代理</Label>
          <div className="flex items-center gap-2">
            <Input
              value={extraProxyDraft}
              onChange={(event) => setExtraProxyDraft(event.target.value)}
              placeholder="https://gh-proxy.example/"
              className="bg-secondary border-border text-foreground font-mono text-sm"
              spellCheck={false}
            />
            <Button
              size="sm"
              className="shrink-0 bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={() => void handleAddExtraProxy()}
              disabled={proxyAddBusy}
            >
              <Plus className="w-3.5 h-3.5 mr-1" />{proxyAddBusy ? '测速中…' : '添加'}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            想加几个都行，加完会一起参与自动测速，记录存在本机。要固定用它下载，把地址填到上面的代理地址框再点保存。
          </p>
          <Button
            size="sm"
            variant="outline"
            className="w-full border-border hover:bg-secondary text-xs"
            onClick={handleRestoreHiddenProxies}
            disabled={hiddenProxyCount === 0}
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            恢复已删除的代理{hiddenProxyCount > 0 ? `（${hiddenProxyCount} 个）` : ''}
          </Button>
        </div>

        <div className="rounded-lg border border-border/60 bg-secondary/40 p-3 text-xs text-muted-foreground space-y-1.5 leading-relaxed">
          <p className="flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            代理只对公开 GitHub 资源生效；私有仓库仍携带 Token 直连，不向代理发送 Token。
          </p>
          <p className="flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            自动测速只请求公开测试文件，不会携带 Token；测速全部失败时自动回退直连。
          </p>
          <p className="flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            文件下载与 Release 附件使用此配置；根目录 ZIP（codeload）、GitHub API 目录打包与 Actions Artifacts 仍走直连。
          </p>
        </div>
      </SectionGroup>

      {/* ── 分组：构建通知 ──────────────────────────────────────────────── */}
      <SectionGroup
        id="buildNotify"
        title="构建通知"
        icon={<Bell className="w-4 h-4" />}
        collapsed={collapsed['buildNotify'] ?? true}
        onToggle={toggleSection}
      >
        <div className="rounded-lg border border-border/60 bg-secondary/30 p-3 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">构建结束系统提示音</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                构建完成和构建失败共用同一个提示音。不选择时使用系统默认通知音。
              </p>
            </div>
          </div>
          <div className="rounded-md border border-border/60 bg-background/50 px-3 py-2">
            <p className="text-[11px] text-muted-foreground">当前提示音</p>
            <p className="text-sm font-medium text-foreground mt-0.5 break-all">{buildNotifySound}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={() => pickBuildNotifySound()}
              disabled={!isAndroid}
            >
              选择系统提示音
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-border hover:bg-secondary"
              onClick={() => resetBuildNotifySound()}
              disabled={!isAndroid}
            >
              恢复系统默认
            </Button>
          </div>
          {!isAndroid && (
            <p className="text-[11px] text-muted-foreground">仅安卓 App 内可以选择系统提示音。</p>
          )}
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            构建进行中会由 App 后台监听；切到后台或锁屏时只要 App 还在运行，构建结束会发系统通知并响这个声音。
            不会显示常驻通知；把 App 关掉或被系统清理后不再提醒。
          </p>
        </div>
        <div className="rounded-lg border border-border/60 bg-secondary/40 p-3 text-xs text-muted-foreground leading-relaxed">
          <p className="flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            提示音走系统通知渠道，也可以在系统设置 → 应用 → GitHubM → 通知里查看或修改。
          </p>
        </div>
      </SectionGroup>

      {/* ── 分组：翻译 ──────────────────────────────────────────────────── */}
      <SectionGroup
        id="translate"
        title="翻译"
        icon={<Languages className="w-4 h-4" />}
        collapsed={collapsed['translate'] ?? true}
        onToggle={toggleSection}
      >
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">默认引擎</p>
          <div className="flex flex-wrap gap-2">
            {(['niutrans', 'microsoft', 'baidu'] as const).map((engine) => (
              <Button
                key={engine}
                size="sm"
                variant={primaryEngine === engine ? 'default' : 'outline'}
                className={primaryEngine === engine ? 'bg-primary text-primary-foreground' : 'border-border hover:bg-secondary'}
                onClick={() => handlePickTranslateEngine('primary', engine)}
              >
                {TRANSLATE_ENGINE_LABELS[engine]}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            先用默认引擎；它翻不出来的句子自动交给备用引擎，两边都挂才保留原文。
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">备用引擎</p>
          <div className="flex flex-wrap gap-2">
            {(['microsoft', 'niutrans', 'baidu', 'off'] as const).map((engine) => (
              <Button
                key={engine}
                size="sm"
                variant={backupEngine === engine ? 'default' : 'outline'}
                className={backupEngine === engine ? 'bg-primary text-primary-foreground' : 'border-border hover:bg-secondary'}
                onClick={() => handlePickTranslateEngine('backup', engine)}
              >
                {TRANSLATE_ENGINE_LABELS[engine]}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">翻译范围</p>
          <div className="flex flex-wrap gap-2">
            {(['full', 'viewport'] as const).map((scope) => (
              <Button
                key={scope}
                size="sm"
                variant={translateScope === scope ? 'default' : 'outline'}
                className={translateScope === scope ? 'bg-primary text-primary-foreground' : 'border-border hover:bg-secondary'}
                onClick={() => handlePickTranslateScope(scope)}
              >
                {TRANSLATE_SCOPE_LABELS[scope]}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            整页翻译：进页面就把整个文档翻完，翻完会弹一下提示；只翻当前屏：滚到哪翻到哪。
          </p>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium text-muted-foreground">小牛翻译 API Key</Label>
          <div className="relative">
            <Input
              type={showNiutransKey ? 'text' : 'password'}
              value={niutransKeyDraft}
              onChange={(event) => setNiutransKeyDraft(event.target.value)}
              placeholder="在小牛控制台复制 API-KEY 填这里"
              className="bg-secondary border-border text-foreground pr-10 font-mono text-sm"
              spellCheck={false}
              autoComplete="off"
            />
            <button
              type="button"
              aria-label={showNiutransKey ? '隐藏小牛翻译 API Key' : '显示小牛翻译 API Key'}
              onClick={() => setShowNiutransKey((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showNiutransKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            只存在本机，不上传。免费接口单次 2000 字符、每秒 5 次；没填 Key 时默认引擎会自动跳过小牛。
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={handleSaveNiutransKey}
            >
              保存 Key
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-border hover:bg-secondary"
              onClick={() => void handleTestNiutrans()}
              disabled={niutransTesting}
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${niutransTesting ? 'animate-spin' : ''}`} />
              {niutransTesting ? '测试中…' : '测试'}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium text-muted-foreground">百度翻译 APPID</Label>
          <div className="relative">
            <Input
              type={showBaiduAppid ? 'text' : 'password'}
              value={baiduAppidDraft}
              onChange={(event) => setBaiduAppidDraft(event.target.value)}
              placeholder="在百度翻译开放平台复制 APPID 填这里"
              className="bg-secondary border-border text-foreground pr-10 font-mono text-sm"
              spellCheck={false}
              autoComplete="off"
            />
            <button
              type="button"
              aria-label={showBaiduAppid ? '隐藏百度翻译 APPID' : '显示百度翻译 APPID'}
              onClick={() => setShowBaiduAppid((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showBaiduAppid ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <Label className="text-xs font-medium text-muted-foreground">百度翻译密钥</Label>
          <div className="relative">
            <Input
              type={showBaiduSecret ? 'text' : 'password'}
              value={baiduSecretDraft}
              onChange={(event) => setBaiduSecretDraft(event.target.value)}
              placeholder="在百度翻译开放平台复制密钥填这里"
              className="bg-secondary border-border text-foreground pr-10 font-mono text-sm"
              spellCheck={false}
              autoComplete="off"
            />
            <button
              type="button"
              aria-label={showBaiduSecret ? '隐藏百度翻译密钥' : '显示百度翻译密钥'}
              onClick={() => setShowBaiduSecret((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showBaiduSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            只存在本机，不上传。APPID 和密钥要填齐才生效；没填齐时自动跳过百度。标准版免费接口每秒约 1 次，会按批合并请求。
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={handleSaveBaidu}
            >
              保存百度配置
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-border hover:bg-secondary"
              onClick={() => void handleTestBaidu()}
              disabled={baiduTesting}
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${baiduTesting ? 'animate-spin' : ''}`} />
              {baiduTesting ? '测试中…' : '测试'}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">翻译缓存</p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            翻过的句子存在本机，各引擎共用同一份，重复内容不再消耗额度。现在有 {cacheSize} 条。
          </p>
          <div className="flex items-center gap-2">
            <Input
              value={cacheLimitDraft}
              onChange={(event) => setCacheLimitDraft(event.target.value)}
              inputMode="numeric"
              placeholder="10000"
              className="bg-secondary border-border text-foreground font-mono text-sm"
              spellCheck={false}
            />
            <Button
              size="sm"
              variant="outline"
              className="shrink-0 border-border hover:bg-secondary"
              onClick={handleSaveCacheLimit}
            >
              保存上限
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="w-full border-destructive/40 text-destructive hover:bg-destructive/10"
            onClick={handleClearTranslateCache}
          >
            <Trash2 className="w-3.5 h-3.5 mr-1.5" />清空翻译缓存
          </Button>
        </div>

        <div className="rounded-lg border border-border/60 bg-secondary/40 p-3 text-xs text-muted-foreground space-y-1.5 leading-relaxed">
          <p className="flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            微软引擎不用填 Key，但官方随时可能停用；小牛需要自己申请 Key；百度需要自己申请 APPID 和密钥。
          </p>
        </div>
      </SectionGroup>

      {/* ── 分组 2：账户与令牌 ──────────────────────────────────────────── */}
      <SectionGroup
        id="account"
        title={t('settings.accountToken')}
        icon={<Key className="w-4 h-4" />}
        collapsed={collapsed['account'] ?? true}
        onToggle={toggleSection}
      >
        {/* API 速率限制 */}
        {rateLimit && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" />API 速率限制
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:bg-secondary h-7 text-xs"
                onClick={refreshRateLimit}
              >
                <RefreshCw className="w-3 h-3 mr-1" />刷新
              </Button>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">剩余请求</span>
                <span className={cn(
                  'font-mono font-medium',
                  rateLimit.remaining > 1000 ? 'text-success' :
                  rateLimit.remaining > 100 ? 'text-warning' : 'text-destructive'
                )}>
                  {rateLimit.remaining} / {rateLimit.limit}
                </span>
              </div>
              <div className="w-full h-2 bg-secondary rounded-full overflow-hidden">
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    rateLimit.remaining > 1000 ? 'bg-success' :
                    rateLimit.remaining > 100 ? 'bg-warning' : 'bg-destructive'
                  )}
                  style={{ width: `${(rateLimit.remaining / rateLimit.limit) * 100}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                重置时间：{new Date(rateLimit.reset * 1000).toLocaleTimeString('zh-CN')}
              </p>
            </div>
          </div>
        )}

        {rateLimit && <div className="border-t border-border/60" />}

        {/* 当前令牌 */}
        {token && (
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5" />当前 Token
            </p>
            <div className="relative">
              <Input
                type={showToken ? 'text' : 'password'}
                value={showToken ? token : maskedToken}
                readOnly
                className="bg-secondary border-border text-foreground pr-10 font-mono text-sm"
              />
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1">
              <Info className="w-3 h-3" />令牌仅保存在本地浏览器中
            </p>
          </div>
        )}

        {token && <div className="border-t border-border/60" />}

        {/* 更新令牌 */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">更新 Token</p>
          <div className="space-y-2">
            <div className="space-y-1">
              <Label className="text-sm font-normal text-foreground">新 Personal Access Token</Label>
              <div className="relative">
                <Input
                  type={showNewToken ? 'text' : 'password'}
                  value={newToken}
                  onChange={(e) => setNewToken(e.target.value)}
                  placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                  className="bg-secondary border-border text-foreground placeholder:text-muted-foreground pr-10 font-mono text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNewToken(!showNewToken)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showNewToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <Button
              className="bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={handleUpdateToken}
              disabled={updatingToken || !newToken.trim()}
            >
              {updatingToken ? '验证中...' : '更新令牌'}
            </Button>
          </div>
        </div>
      </SectionGroup>

      {/* ── 分组 3：访问统计 ────────────────────────────────────────────── */}
      <SectionGroup
        id="visit"
        title={t('settings.visitStats')}
        icon={<TrendingUp className="w-4 h-4" />}
        collapsed={collapsed['visit'] ?? true}
        onToggle={toggleSection}
      >
        {/* 刷新按钮 + 标注 */}
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Activity className="w-3 h-3" />
            {visitSourceText}
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs gap-1"
            onClick={loadVisitStats}
            disabled={visitLoading}
          >
            <RefreshCw className={cn('w-3 h-3', visitLoading && 'animate-spin')} />
            刷新
          </Button>
        </div>

        {/* 错误提示 */}
        {visitError && (
          <div className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
            {visitError}
          </div>
        )}

        {/* 汇总卡片 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {summaryCards.map(card => (
            <div key={card.label} className="bg-secondary/50 rounded-lg p-3 flex items-center gap-3">
              <div className={cn('shrink-0', card.color)}>{card.icon}</div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{card.label}</p>
                {visitLoading ? (
                  <div className="h-7 w-12 bg-muted animate-pulse rounded mt-0.5" />
                ) : (
                  <p className="text-xl font-bold font-mono text-foreground leading-tight">{card.value}</p>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* 趋势图表 */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-3 flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5" />近 7 天访问趋势
          </p>
          {visitLoading ? (
            <div className="h-[180px] bg-secondary/30 rounded-lg flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : !visitDays.some(d => d.visits > 0) ? (
            <div className="flex flex-col items-center justify-center py-8 gap-2 bg-secondary/30 rounded-lg">
              <TrendingUp className="w-8 h-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">暂无访问数据</p>
              <p className="text-xs text-muted-foreground/70">浏览应用页面后将自动记录</p>
            </div>
          ) : (
            <div className="w-full min-w-0 overflow-hidden">
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={visitDays} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px',
                      fontSize: 12,
                    }}
                    labelStyle={{ color: 'hsl(var(--foreground))' }}
                    cursor={{ fill: 'hsl(var(--secondary))' }}
                  />
                  <Bar dataKey="visits" name="访问量" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          同一 GitHub 账号 {VISIT_WINDOW_MINUTES} 分钟内只计一次。统计按北京时间分日。
        </p>
      </SectionGroup>

      {/* ── 分组 5：关于 ─────────────────────────────────────────────── */}
      <SectionGroup
        id="danger"
        title={t('settings.about')}
        icon={<Info className="w-4 h-4" />}
        collapsed={collapsed['danger'] ?? true}
        onToggle={toggleSection}
      >
        {/* 关于 */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">{t('settings.about')}</p>
          <div className="space-y-3">
            <div className="space-y-1.5 text-xs text-muted-foreground">
              <p>GitHub 管理器 v{import.meta.env.VITE_APP_VERSION || '1.0.local'}</p>
              <p>基于 GitHub REST API v2022-11-28</p>
              <p>使用 React + TypeScript + Tailwind CSS 构建</p>
            </div>
            {updateInfo && (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-primary/10 border border-primary/20">
                <ArrowUpCircle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-xs font-medium text-primary">新版本 {updateInfo.version} 可用</p>
                  {updateInfo.releaseNotes && (
                    <p className="text-xs text-muted-foreground line-clamp-2 text-pretty">{updateInfo.releaseNotes}</p>
                  )}
                </div>
                {updateInfo.downloadUrl && (
                  <Button
                    size="sm"
                    className="h-7 text-xs px-2 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0"
                    onClick={async (e) => {
                      e.preventDefault();
                      const filename = updateInfo.downloadUrl.split('/').pop() || 'update.apk';
                      const token = getSecureItem('github_manager_token') || '';
                      try {
                        await downloadGithubFile(updateInfo.downloadUrl, filename, token, { browserUrl: updateInfo.downloadUrl });
                        toast.success('开始下载更新');
                      } catch (err) {
                        toast.error(err instanceof Error ? `更新下载失败：${err.message}` : '更新下载失败');
                      }
                    }}
                  >
                    下载
                  </Button>
                )}
              </div>
            )}
            {checkState === 'latest' && !updateInfo && (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-green-500/10 border border-green-500/20">
                <svg className="w-4 h-4 text-green-500 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
                <p className="text-xs text-green-700 dark:text-green-400 font-medium">已是最新版本</p>
              </div>
            )}
            {checkState === 'error' && (
              <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-destructive/10 border border-destructive/20">
                <svg className="w-4 h-4 text-destructive shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <p className="text-xs text-destructive text-pretty">{checkErrorMsg}</p>
              </div>
            )}
            {isAndroid && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs border-border"
                onClick={handleCheckUpdate}
                disabled={checkState === 'checking'}
              >
                {checkState === 'checking' ? (
                  <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />检查中…</>
                ) : (
                  <><RefreshCw className="w-3.5 h-3.5 mr-1.5" />检查更新</>
                )}
              </Button>
            )}
          </div>
        </div>

        <div className="border-t border-border/60" />

        {/* 作者 */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full border border-border shrink-0 overflow-hidden">
            <img
              src="https://miaoda-conversation-file.cdn.bcebos.com/user-a7uyohzdep6o/app-bgc5z86utjwh/20260513/头像.png"
              alt="作者头像"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1 min-w-0 space-y-0.5">
            <p className="text-sm text-foreground truncate">作者：MT 论坛练习时长两年半的水怪</p>
            <p className="text-xs text-muted-foreground">
              反馈邮箱：
              <a
                href="mailto:3214931827@qq.com"
                className="hover:text-primary transition-colors underline underline-offset-2 decoration-border hover:decoration-primary"
              >
                3214931827@qq.com
              </a>
            </p>
          </div>
        </div>
      </SectionGroup>

      {/* 代理操作弹窗 */}
      {proxySheet && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60"
          onClick={() => { setProxySheet(null); setProxyEditMode(false); }}
        >
          <div
            className="w-full max-w-md space-y-3 rounded-t-2xl border-t border-border bg-card p-4 pb-6"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-sm font-medium text-foreground break-all font-mono">{proxySheet.baseUrl}</p>
            <div className="text-xs">
              {proxySheetBusy ? (
                <span className="text-muted-foreground">正在重测…</span>
              ) : proxySheet.ok ? (
                <span className="text-success">可用 · {proxySheet.latencyMs} ms</span>
              ) : (
                <span className="text-destructive">失败原因：{proxySheet.error ?? '没返回可用内容'}</span>
              )}
            </div>
            {proxyEditMode ? (
              <div className="space-y-2">
                <Input
                  value={proxyEditDraft}
                  onChange={(event) => setProxyEditDraft(event.target.value)}
                  className="bg-secondary border-border text-foreground font-mono text-sm"
                  spellCheck={false}
                  autoFocus
                />
                <div className="flex gap-2">
                  <Button size="sm" className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90" onClick={handleSaveProxyEdit}>保存</Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 border-border hover:bg-secondary"
                    onClick={() => { setProxyEditMode(false); setProxyEditDraft(proxySheet.baseUrl); }}
                  >
                    取消
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full justify-start border-border hover:bg-secondary"
                  onClick={() => void handleCopyProxyBase(proxySheet.baseUrl)}
                >
                  <Copy className="w-3.5 h-3.5 mr-2" />复制地址
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full justify-start border-border hover:bg-secondary"
                  onClick={() => setProxyEditMode(true)}
                >
                  <Pencil className="w-3.5 h-3.5 mr-2" />修改地址
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full justify-start border-border hover:bg-secondary"
                  disabled={proxySheetBusy}
                  onClick={() => void handleRetestOneProxy(proxySheet)}
                >
                  <RefreshCw className={`w-3.5 h-3.5 mr-2 ${proxySheetBusy ? 'animate-spin' : ''}`} />单独重测
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full justify-start border-destructive/40 text-destructive hover:bg-destructive/10"
                  onClick={() => handleDeleteProxyBase(proxySheet.baseUrl)}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-2" />删除（以后测速跳过它）
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 编辑资料 Dialog */}
      {user && <EditProfileDialog open={editOpen} onOpenChange={setEditOpen} />}
    </div>
  );
}
