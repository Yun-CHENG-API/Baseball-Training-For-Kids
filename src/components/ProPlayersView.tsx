import { useState } from 'react';
import { Bookmark, Lock, Play, RefreshCw } from 'lucide-react';
import type { ProBreakdown, SyncIntervalDays } from '../types';
import { ResilientImage } from './ResilientImage';

interface ProPlayersViewProps {
  breakdowns: ProBreakdown[];
  onOpenBreakdown: (item: ProBreakdown) => void;
  savedIds: string[];
  onToggleSaved: (id: string) => void;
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

export function ProPlayersView({
  breakdowns,
  onOpenBreakdown,
  savedIds,
  onToggleSaved,
  lastSyncAt,
  syncIntervalDays,
  onChangeSyncInterval,
  isSyncing,
  syncNotice,
  onSyncNow,
}: ProPlayersViewProps) {
  const [filter, setFilter] = useState<'all' | 'saved' | 'hitting' | 'pitching'>('all');

  const savedCount = breakdowns.filter((i) => savedIds.includes(i.id)).length;
  const hittingCount = breakdowns.filter((i) => i.category === 'hitting').length;
  const pitchingCount = breakdowns.filter((i) => i.category === 'pitching').length;

  const items = breakdowns.filter((item) => {
    if (filter === 'saved') return savedIds.includes(item.id);
    if (filter === 'hitting') return item.category === 'hitting';
    if (filter === 'pitching') return item.category === 'pitching';
    return true;
  });

  const intervalOptions: { value: SyncIntervalDays; label: string }[] = [
    { value: 7, label: '每周一次' },
    { value: 14, label: '每两周' },
    { value: 0, label: '仅手动' },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-headline text-[26px] leading-[28px] font-extrabold text-light-on-surface">
            球星动作拆解与集锦
          </h2>
          <p className="text-xs text-light-on-surface-variant">
            已收藏的视频将永久锁定保留，未收藏列表定期从 YouTube 同步更新。
          </p>
        </div>

        {/* Native iOS Periodic YouTube Sync Control Card */}
        <section
          aria-label="YouTube 定期更新设置"
          className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col">
              <span className="font-title text-[14px] text-light-on-surface">
                YouTube 定期更新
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
            className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-light-primary text-light-on-primary text-xs font-medium active:scale-[0.98] disabled:opacity-60 transition-all"
          >
            <RefreshCw
              className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isSyncing
                ? '正在从 YouTube 获取最新棒球教学视频...'
                : '立即从 YouTube 更新（保留收藏）'}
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

        {/* Category Filter Tabs */}
        <div
          role="tablist"
          aria-label="球星视频分类"
          className="flex items-center gap-1.5 overflow-x-auto ios-scroll -mx-4 px-4 pb-0.5"
        >
          {[
            { id: 'all', label: `全部 ${breakdowns.length}` },
            { id: 'saved', label: `已收藏 ${savedCount}` },
            { id: 'hitting', label: `打击力学 ${hittingCount}` },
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

      {items.length === 0 ? (
        <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 text-center flex flex-col items-center gap-2">
          <Bookmark className="w-6 h-6 text-light-outline" aria-hidden="true" />
          <p className="text-sm font-medium text-light-on-surface">
            还没有收藏的动作视频
          </p>
          <p className="text-xs text-light-on-surface-variant">
            点击任意视频右下角的“收藏”，即可永久锁定保留，每周更新时不会被替换。
          </p>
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
                        {syncIntervalDays > 0
                          ? `每周自动轮换 · ${item.channel}`
                          : `${item.phases.length} 个动作节点 · ${item.channel}`}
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
