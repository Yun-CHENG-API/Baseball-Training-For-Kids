import { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ExternalLink,
  Heart,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MlbStarProfile, ProBreakdown, SyncIntervalDays } from '../types';
import { MLB_STAR_CATALOG, MLB_TEAM_FILTERS } from '../data/mlbStars';
import { ResilientImage } from './ResilientImage';

interface ProPlayersViewProps {
  breakdowns: ProBreakdown[];
  onOpenBreakdown: (item: ProBreakdown) => void;
  savedIds: string[];
  onToggleSaved: (id: string) => void;
  followedStarIds: string[];
  customMlbStars: MlbStarProfile[];
  onToggleFollowStar: (starId: string) => void;
  onAddCustomStar: (star: MlbStarProfile) => void;
  onRemoveCustomStar: (starId: string) => void;
  onFetchStarVideos: (star: MlbStarProfile) => Promise<{ count: number; error?: string }>;
  lastSyncAt: number;
  syncIntervalDays: SyncIntervalDays;
  onChangeSyncInterval: (days: SyncIntervalDays) => void;
  isSyncing: boolean;
  syncNotice: { tone: 'success' | 'error'; text: string } | null;
  onSyncNow: () => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function formatLastSync(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} 小时前`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} 天前`;
}

function formatNextSync(lastSyncAt: number, intervalDays: SyncIntervalDays): string {
  if (intervalDays === 0) return '仅手动更新';
  const nextAt = lastSyncAt + intervalDays * DAY_MS;
  const remainingMs = nextAt - Date.now();
  if (remainingMs <= 0) return '即将自动更新';
  const remainingDays = Math.ceil(remainingMs / DAY_MS);
  return `${remainingDays} 天后自动更新`;
}

function doesBreakdownMatchStar(item: ProBreakdown, star: MlbStarProfile): boolean {
  if (item.starId && item.starId === star.id) return true;
  const hay = `${item.player} ${item.title} ${item.team}`.toLowerCase();
  const cn = star.nameCn.toLowerCase();
  const en = star.nameEn.toLowerCase();
  const lastNameEn = en.split(/\s+/).pop() ?? en;
  const lastNameCn = cn.split('·').pop() ?? cn;
  return (
    hay.includes(cn) ||
    hay.includes(en) ||
    (lastNameCn.length >= 2 && hay.includes(lastNameCn)) ||
    (lastNameEn.length >= 4 && hay.includes(lastNameEn))
  );
}

export function ProPlayersView({
  breakdowns,
  onOpenBreakdown,
  savedIds,
  onToggleSaved,
  followedStarIds,
  customMlbStars,
  onToggleFollowStar,
  onAddCustomStar,
  onRemoveCustomStar,
  onFetchStarVideos,
  lastSyncAt,
  syncIntervalDays,
  onChangeSyncInterval,
  isSyncing,
  syncNotice,
  onSyncNow,
}: ProPlayersViewProps) {
  const [filter, setFilter] = useState<'all' | 'saved' | 'hitting' | 'pitching'>('all');
  const [selectedStarId, setSelectedStarId] = useState<string | null>(null);
  const [showSyncSettings, setShowSyncSettings] = useState(false);
  const [showExplorer, setShowExplorer] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [fetchingStarId, setFetchingStarId] = useState<string | null>(null);
  const [starNotice, setStarNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  // Custom MLB Star creation form
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customNameCn, setCustomNameCn] = useState('');
  const [customNameEn, setCustomNameEn] = useState('');
  const [customTeam, setCustomTeam] = useState('圣地亚哥教士');
  const [customJersey, setCustomJersey] = useState('13');
  const [customCategory, setCustomCategory] = useState<'hitting' | 'pitching'>('hitting');

  const allStars = useMemo(
    () => [...customMlbStars, ...MLB_STAR_CATALOG],
    [customMlbStars],
  );

  const followedStars = useMemo(() => {
    const idSet = new Set(followedStarIds);
    return allStars.filter((s) => idSet.has(s.id));
  }, [allStars, followedStarIds]);

  const activeStar = useMemo(
    () => allStars.find((s) => s.id === selectedStarId) ?? null,
    [allStars, selectedStarId],
  );

  const explorerStars = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allStars.filter((star) => {
      if (teamFilter !== 'ALL' && star.teamAbbr !== teamFilter) return false;
      if (!q) return true;
      const haystack = `${star.nameCn} ${star.nameEn} ${star.teamCn} ${star.teamAbbr} ${star.position} ${star.signatureSkill}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [allStars, searchQuery, teamFilter]);

  const savedCount = breakdowns.filter((i) => savedIds.includes(i.id)).length;
  const hittingCount = breakdowns.filter((i) => i.category === 'hitting').length;
  const pitchingCount = breakdowns.filter((i) => i.category === 'pitching').length;

  const items = useMemo(() => {
    let list = breakdowns;
    if (activeStar) {
      list = list.filter((item) => doesBreakdownMatchStar(item, activeStar));
    }
    return list.filter((item) => {
      if (filter === 'saved') return savedIds.includes(item.id);
      if (filter === 'hitting') return item.category === 'hitting';
      if (filter === 'pitching') return item.category === 'pitching';
      return true;
    });
  }, [breakdowns, activeStar, filter, savedIds]);

  const handleLoadStarVideos = async (star: MlbStarProfile) => {
    setFetchingStarId(star.id);
    setStarNotice(null);
    try {
      const res = await onFetchStarVideos(star);
      if (res.error) {
        setStarNotice({ tone: 'error', text: res.error });
      } else if (res.count > 0) {
        setStarNotice({
          tone: 'success',
          text: `已为「${star.nameCn}」找到并加入 ${res.count} 个 MLB 动作视频！`,
        });
      } else {
        setStarNotice({
          tone: 'error',
          text: `暂未抓到 ${star.nameCn} 的新视频，可直接点击下方去 YouTube 观看。`,
        });
      }
    } finally {
      setFetchingStarId(null);
    }
  };

  const handleCreateCustomStar = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCn = customNameCn.trim();
    const cleanEn = customNameEn.trim() || cleanCn;
    if (!cleanCn) return;

    const cleanTeam = customTeam.trim() || 'MLB 球队';
    const abbr = cleanTeam.includes('圣地亚哥') || cleanTeam.includes('教士')
      ? 'SD'
      : cleanTeam.includes('道奇')
        ? 'LAD'
        : cleanTeam.includes('洋基')
          ? 'NYY'
          : 'MLB';

    const newStar: MlbStarProfile = {
      id: `custom-mlb-${Date.now()}`,
      nameCn: cleanCn.slice(0, 24),
      nameEn: cleanEn.slice(0, 36),
      teamCn: cleanTeam.slice(0, 20),
      teamAbbr: abbr,
      jerseyNumber: Math.max(0, Math.min(99, Number(customJersey) || 0)),
      position: customCategory === 'pitching' ? 'P 投手' : '打者 / 野手',
      category: customCategory,
      batsThrows: 'MLB 职业球员',
      signatureSkill: '自选关注 MLB 偶像',
      kidTip: `观察 ${cleanCn} 比赛时的重心节奏、准备姿态与专注眼神，把好习惯带到每天的训练中！`,
      accentHex: abbr === 'SD' ? '#2F241D' : '#1C2D4A',
      isCustom: true,
    };

    onAddCustomStar(newStar);
    setSelectedStarId(newStar.id);
    setShowCustomForm(false);
    setShowExplorer(false);
    setCustomNameCn('');
    setCustomNameEn('');
    await handleLoadStarVideos(newStar);
  };

  const intervalOptions: { value: SyncIntervalDays; label: string }[] = [
    { value: 7, label: '每周一次' },
    { value: 14, label: '每两周' },
    { value: 0, label: '仅手动' },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Compact Header with Settings Toggle & Add MLB Star Action */}
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5 min-w-0">
            <h2 className="font-headline text-[26px] leading-[28px] font-extrabold text-light-on-surface">
              MLB 球星动作拆解
            </h2>
            <p className="text-xs text-light-on-surface-variant">
              自由关注你喜欢的 MLB 球星，随时搜 Ta 的挥棒与投球视频
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSyncSettings((v) => !v)}
            aria-label="YouTube 同步设置"
            aria-expanded={showSyncSettings}
            className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 active:scale-95 transition-colors ${
              showSyncSettings
                ? 'bg-light-primary text-light-on-primary border-light-primary'
                : 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface'
            }`}
          >
            <Settings2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Collapsible YouTube Periodic Sync Settings (kept out of kids' way by default) */}
        {showSyncSettings ? (
          <section
            aria-label="YouTube 定期更新设置"
            className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col">
                <span className="font-title text-[14px] text-light-on-surface">
                  YouTube 自动更新设置
                </span>
                <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                  上次同步：{formatLastSync(lastSyncAt)} · {formatNextSync(lastSyncAt, syncIntervalDays)}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-light-primary shrink-0 tabular-nums">
                <Lock className="w-3 h-3" aria-hidden="true" />
                锁定 {savedCount} 个收藏
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="自动更新频率"
              className="grid grid-cols-3 p-1 rounded-xl bg-light-surface-container-high gap-1"
            >
              {intervalOptions.map((opt) => {
                const active = syncIntervalDays === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeSyncInterval(opt.value)}
                    className={`min-h-[34px] rounded-lg text-xs font-medium transition-colors ${
                      active
                        ? 'bg-light-surface-container-lowest text-light-on-surface shadow-xs'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isSyncing}
              onClick={onSyncNow}
              className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-light-primary text-light-on-primary text-xs font-medium active:scale-[0.98] disabled:opacity-60 transition-all"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {isSyncing
                  ? '正在从 YouTube 获取最新视频...'
                  : '立即从 YouTube 更新（保留已收藏）'}
              </span>
            </button>

            {syncNotice ? (
              <p
                role="status"
                className={`text-xs leading-relaxed px-3 py-2 rounded-xl border ${
                  syncNotice.tone === 'success'
                    ? 'bg-[#EDF8F1] border-[#BBE5CB] text-[#115E30]'
                    : 'bg-[#FFF2F0] border-[#F5C2C0] text-[#931F0E]'
                }`}
              >
                {syncNotice.text}
              </p>
            ) : null}
          </section>
        ) : null}

        {/* My Favorite MLB Stars Ribbon */}
        <section aria-label="我关注的 MLB 球星" className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-title text-sm text-light-on-surface">
              我的 MLB 球星墙 ({followedStars.length})
            </span>
            <button
              type="button"
              onClick={() => setShowExplorer((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary text-xs font-semibold active:scale-95 transition-transform"
            >
              {showExplorer ? (
                <>
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>收起球星库</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>添加 / 找球星</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto ios-scroll -mx-4 px-4 pb-1">
            <button
              type="button"
              onClick={() => setSelectedStarId(null)}
              className={`shrink-0 min-h-[54px] px-3.5 py-2 rounded-2xl border flex items-center gap-2 transition-all active:scale-95 ${
                selectedStarId === null
                  ? 'bg-light-primary text-light-on-primary border-light-primary'
                  : 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <div className="text-left">
                <div className="text-xs font-bold leading-tight whitespace-nowrap">全部球星</div>
                <div className="text-[10px] opacity-75 whitespace-nowrap">
                  {breakdowns.length} 个视频
                </div>
              </div>
            </button>

            {followedStars.map((star) => {
              const isSelected = selectedStarId === star.id;
              return (
                <button
                  key={star.id}
                  type="button"
                  onClick={() =>
                    setSelectedStarId(isSelected ? null : star.id)
                  }
                  className={`shrink-0 min-h-[54px] px-3 py-2 rounded-2xl border flex items-center gap-2.5 transition-all active:scale-95 ${
                    isSelected
                      ? 'bg-light-primary text-light-on-primary border-light-primary shadow-xs'
                      : 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface'
                  }`}
                >
                  <span
                    className="w-8 h-8 rounded-xl text-white font-mono text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums"
                    style={{ backgroundColor: star.accentHex }}
                  >
                    #{star.jerseyNumber}
                  </span>
                  <div className="text-left min-w-0">
                    <div className="text-xs font-bold leading-tight whitespace-nowrap">
                      {star.nameCn}
                    </div>
                    <div
                      className={`text-[10px] leading-tight mt-0.5 whitespace-nowrap ${
                        isSelected ? 'text-white/80' : 'text-light-on-surface-variant'
                      }`}
                    >
                      {star.teamAbbr} · {star.position.split(' ')[0]}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* MLB Star Explorer & Custom Add Drawer */}
        {showExplorer ? (
          <section
            aria-label="探索与添加 MLB 球星"
            className="rounded-2xl bg-light-surface-container-lowest border border-light-primary/35 p-3.5 flex flex-col gap-3 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-title text-sm text-light-on-surface">
                  MLB 球星自由探索库
                </h3>
                <p className="text-[11px] text-light-on-surface-variant">
                  按球队或名字搜索点亮 ❤️ 关注，也可以自己添加任意 MLB 球员
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomForm((v) => !v)}
                className="px-2.5 py-1.5 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-[11px] font-semibold shrink-0 active:scale-95"
              >
                {showCustomForm ? '返回搜索' : '+ 自建球星'}
              </button>
            </div>

            {showCustomForm ? (
              <form
                onSubmit={(e) => void handleCreateCustomStar(e)}
                className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col gap-2.5"
              >
                <div className="text-xs font-semibold text-light-on-surface">
                  添加任意 MLB 球星到我的偶像墙
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={customNameCn}
                    onChange={(e) => setCustomNameCn(e.target.value)}
                    placeholder="中文名（如：马查多 / 理查德）"
                    className="min-h-[38px] px-2.5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-xs"
                  />
                  <input
                    type="text"
                    value={customNameEn}
                    onChange={(e) => setCustomNameEn(e.target.value)}
                    placeholder="英文名（搜视频更准，选填）"
                    className="min-h-[38px] px-2.5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-xs"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={customTeam}
                    onChange={(e) => setCustomTeam(e.target.value)}
                    placeholder="球队（如：圣地亚哥教士）"
                    className="col-span-2 min-h-[38px] px-2.5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-xs"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    maxLength={2}
                    value={customJersey}
                    onFocus={(e) => {
                      const el = e.currentTarget;
                      window.requestAnimationFrame(() => {
                        try {
                          el.setSelectionRange(0, el.value.length);
                        } catch {
                          // Ignore
                        }
                      });
                    }}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      if (digits === '') {
                        setCustomJersey('');
                        return;
                      }
                      const stripped = digits.replace(/^0+/, '');
                      setCustomJersey((stripped === '' ? '0' : stripped).slice(0, 2));
                    }}
                    placeholder="背号"
                    className="min-h-[38px] px-2.5 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant font-mono text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'hitting', label: '打击 / 守备球星' },
                      { id: 'pitching', label: '投手球星' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCustomCategory(opt.id)}
                      className={`min-h-[36px] rounded-lg text-xs font-medium ${
                        customCategory === opt.id
                          ? 'bg-light-primary text-light-on-primary'
                          : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[40px] rounded-full bg-light-primary text-light-on-primary text-xs font-bold active:scale-95"
                >
                  加入我的球星墙并搜索动作视频
                </button>
              </form>
            ) : (
              <>
                {/* Search Input */}
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜球星或球队：圣地亚哥、理查德、马查多、大谷..."
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant text-xs text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                </div>

                {/* Team Filter Ribbon */}
                <div className="flex items-center gap-1.5 overflow-x-auto ios-scroll pb-0.5">
                  {MLB_TEAM_FILTERS.map((team) => {
                    const active = teamFilter === team.abbr;
                    return (
                      <button
                        key={team.abbr}
                        type="button"
                        onClick={() => setTeamFilter(team.abbr)}
                        className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-light-primary text-light-on-primary'
                            : 'bg-light-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {team.label}
                      </button>
                    );
                  })}
                </div>

                {/* Filtered MLB Star List */}
                <div className="max-h-[290px] overflow-y-auto ios-scroll flex flex-col gap-2 pr-0.5">
                  {explorerStars.length === 0 ? (
                    <div className="rounded-xl bg-light-surface-container-low p-4 text-center flex flex-col items-center gap-2">
                      <p className="text-xs text-light-on-surface-variant">
                        图鉴里暂未找到「{searchQuery}」
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomNameCn(searchQuery.trim());
                          setShowCustomForm(true);
                        }}
                        className="px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary text-xs font-medium"
                      >
                        直接把「{searchQuery.trim()}」加入我的球星墙
                      </button>
                    </div>
                  ) : (
                    explorerStars.map((star) => {
                      const isFollowed = followedStarIds.includes(star.id);
                      return (
                        <div
                          key={star.id}
                          className="rounded-xl bg-light-surface-container-low/70 border border-light-outline-variant/70 p-2.5 flex items-center justify-between gap-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedStarId(star.id);
                              if (!isFollowed) onToggleFollowStar(star.id);
                              setShowExplorer(false);
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                          >
                            <span
                              className="w-9 h-9 rounded-xl text-white font-mono text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums"
                              style={{ backgroundColor: star.accentHex }}
                            >
                              #{star.jerseyNumber}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-title text-xs text-light-on-surface truncate">
                                  {star.nameCn}
                                </span>
                                <span className="font-mono text-[10px] text-light-on-surface-variant shrink-0">
                                  {star.teamCn}
                                </span>
                              </div>
                              <p className="text-[11px] text-light-on-surface-variant truncate">
                                {star.position} · {star.signatureSkill}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {star.isCustom ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (selectedStarId === star.id) setSelectedStarId(null);
                                  onRemoveCustomStar(star.id);
                                }}
                                aria-label={`移除自建球星 ${star.nameCn}`}
                                className="w-8 h-8 rounded-full bg-light-surface-container text-light-on-surface-variant flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => onToggleFollowStar(star.id)}
                              aria-pressed={isFollowed}
                              className={`min-h-[34px] px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 active:scale-95 transition-all ${
                                isFollowed
                                  ? 'bg-[#FFE4E6] text-[#BE123C]'
                                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
                              }`}
                            >
                              <Heart
                                className={`w-3.5 h-3.5 ${isFollowed ? 'fill-current' : ''}`}
                                aria-hidden="true"
                              />
                              <span>{isFollowed ? '已关注' : '关注'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </section>
        ) : null}

        {/* Selected Star Spotlight Banner */}
        {activeStar ? (
          <section
            aria-label={`${activeStar.nameCn} 球星名片`}
            className="rounded-2xl text-white p-4 flex flex-col gap-3 shadow-sm"
            style={{
              background: `linear-gradient(135deg, ${activeStar.accentHex} 0%, #101A2D 100%)`,
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 font-mono text-lg font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                  #{activeStar.jerseyNumber}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-white/75 font-mono">
                    {activeStar.teamCn} ({activeStar.teamAbbr}) · {activeStar.position}
                  </div>
                  <h3 className="font-headline text-xl font-extrabold leading-tight truncate">
                    {activeStar.nameCn}
                  </h3>
                  <div className="text-[11px] text-white/70 truncate">
                    {activeStar.nameEn} · {activeStar.batsThrows}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleFollowStar(activeStar.id)}
                className="px-2.5 py-1.5 rounded-full bg-white/15 text-xs font-semibold inline-flex items-center gap-1 shrink-0 active:scale-95"
              >
                {followedStarIds.includes(activeStar.id) ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                    <span>已关注</span>
                  </>
                ) : (
                  <>
                    <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>关注</span>
                  </>
                )}
              </button>
            </div>

            <p className="text-xs text-white/90 leading-relaxed">
              <strong className="text-[#FDE08D]">小球员学习要点：</strong>
              {activeStar.kidTip}
            </p>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={fetchingStarId === activeStar.id}
                onClick={() => void handleLoadStarVideos(activeStar)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white text-[#0F1C34] text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 disabled:opacity-65"
              >
                {fetchingStarId === activeStar.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {fetchingStarId === activeStar.id
                    ? '正在搜索 YouTube 视频...'
                    : `搜 ${activeStar.nameCn} 的 MLB 动作视频`}
                </span>
              </button>

              <a
                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
                  `${activeStar.nameEn} MLB ${activeStar.category === 'pitching' ? 'pitching mechanics highlights' : 'swing mechanics highlights'}`,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3 py-1.5 rounded-full bg-white/12 border border-white/25 text-white text-xs font-medium inline-flex items-center gap-1"
              >
                <span>YouTube 更多集锦</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          </section>
        ) : null}

        {starNotice ? (
          <p
            role="status"
            className={`text-xs leading-relaxed px-3 py-2 rounded-xl border ${
              starNotice.tone === 'success'
                ? 'bg-[#EDF8F1] border-[#BBE5CB] text-[#115E30]'
                : 'bg-[#FFF2F0] border-[#F5C2C0] text-[#931F0E]'
            }`}
          >
            {starNotice.text}
          </p>
        ) : null}

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="球星视频分类"
          className="flex items-center gap-1.5 overflow-x-auto ios-scroll -mx-4 px-4 pb-0.5"
        >
          {[
            { id: 'all', label: `全部 ${activeStar ? items.length : breakdowns.length}` },
            { id: 'saved', label: `已收藏 ${savedCount}` },
            { id: 'hitting', label: `打击动作 ${hittingCount}` },
            { id: 'pitching', label: `投球护臂 ${pitchingCount}` },
          ].map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() =>
                  setFilter(tab.id as 'all' | 'saved' | 'hitting' | 'pitching')
                }
                className={`min-h-[36px] shrink-0 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-high text-light-on-surface-variant'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Video Breakdown Feed */}
      {items.length === 0 ? (
        <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 text-center flex flex-col items-center gap-2.5">
          <Bookmark className="w-6 h-6 text-light-outline" aria-hidden="true" />
          <p className="text-sm font-medium text-light-on-surface">
            {activeStar
              ? `还没有加载 ${activeStar.nameCn} 的动作视频`
              : '还没有收藏的动作视频'}
          </p>
          <p className="text-xs text-light-on-surface-variant">
            {activeStar
              ? `点击上方「搜 ${activeStar.nameCn} 的 MLB 动作视频」，立刻从 YouTube 抓取高清比赛与动作视频！`
              : '点击任意视频右下角的“收藏”，即可永久锁定保留，不会被自动更新替换。'}
          </p>
          {activeStar ? (
            <button
              type="button"
              disabled={fetchingStarId === activeStar.id}
              onClick={() => void handleLoadStarVideos(activeStar)}
              className="mt-1 px-4 py-2 rounded-full bg-light-primary text-light-on-primary text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95"
            >
              {fetchingStarId === activeStar.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>立刻搜索 {activeStar.nameCn} 视频</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          {items.map((item) => {
            const isSaved = savedIds.includes(item.id);
            return (
              <article
                key={item.id}
                className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => onOpenBreakdown(item)}
                  className="text-left flex flex-col active:bg-light-surface-container-low transition-colors"
                >
                  <div className="relative w-full h-44">
                    <ResilientImage
                      src={item.image}
                      fallbackSrc={item.fallbackImage}
                      alt={item.title}
                      fallbackTitle={item.player}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                    <div className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-light-primary-container/90 text-light-on-primary font-mono text-xs tabular-nums">
                      {item.duration}
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="w-12 h-12 rounded-full bg-light-surface-container-lowest/90 text-light-on-surface flex items-center justify-center shadow-sm">
                        <Play className="w-6 h-6 fill-current ml-0.5" aria-hidden="true" />
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5 flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 text-xs text-light-on-surface-variant flex-wrap">
                      <span className="font-medium text-light-secondary">{item.player}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.team}</span>
                      {item.source === 'youtube-sync' ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-light-on-tertiary-container font-medium tabular-nums">
                            YouTube 新同步
                            {item.publishedAt ? ` ${item.publishedAt}` : ''}
                          </span>
                        </>
                      ) : item.isNew ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-light-on-tertiary-container font-medium">
                            精选拆解
                          </span>
                        </>
                      ) : null}
                    </div>
                    <h3 className="font-title text-[15px] text-light-on-surface line-clamp-2">
                      {item.title}
                    </h3>
                    <p className="text-xs text-light-on-surface-variant text-pretty leading-relaxed line-clamp-2">
                      {item.subtitle}
                    </p>
                  </div>
                </button>

                <div className="px-3.5 py-2.5 border-t border-light-outline-variant/60 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs text-light-on-surface-variant truncate">
                    {isSaved ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-light-primary shrink-0" aria-hidden="true" />
                        <span className="text-light-primary font-medium truncate">
                          已锁定 · 自动更新不替换
                        </span>
                      </>
                    ) : (
                      <span className="truncate">
                        {`${item.phases.length} 个动作节点 · ${item.channel}`}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleSaved(item.id)}
                    aria-label={isSaved ? '取消收藏并允许自动更新' : '收藏并永久保留此视频'}
                    aria-pressed={isSaved}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs shrink-0 active:scale-95 transition-all ${
                      isSaved
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container text-light-on-surface-variant'
                    }`}
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{isSaved ? '已收藏' : '收藏'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
