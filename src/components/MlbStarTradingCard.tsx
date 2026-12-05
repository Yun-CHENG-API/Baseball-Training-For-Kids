import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ExternalLink,
  Heart,
  Loader2,
  Play,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import type { MlbStarLiveCard, MlbStarProfile, ProBreakdown } from '../types';

interface MlbStarTradingCardProps {
  star: MlbStarProfile;
  isFollowed: boolean;
  isFetchingVideos: boolean;
  onToggleFollow: (starId: string) => void;
  onFetchVideos: (star: MlbStarProfile) => void;
  onOpenBreakdown: (item: ProBreakdown) => void;
}

const CLIENT_CARD_CACHE = new Map<string, MlbStarLiveCard>();

function formatShortGameDate(dateStr: string): string {
  if (!dateStr) return '日期待定';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return dateStr;
  return `${match[1]}.${Number(match[2])}.${Number(match[3])}`;
}

export function MlbStarTradingCard({
  star,
  isFollowed,
  isFetchingVideos,
  onToggleFollow,
  onFetchVideos,
  onOpenBreakdown,
}: MlbStarTradingCardProps) {
  const [liveCard, setLiveCard] = useState<MlbStarLiveCard | null>(
    () => CLIENT_CARD_CACHE.get(star.id) ?? null,
  );
  const [loadingCard, setLoadingCard] = useState<boolean>(
    () => !CLIENT_CARD_CACHE.has(star.id),
  );
  const [photoError, setPhotoError] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    setPhotoError(false);
    const cached = CLIENT_CARD_CACHE.get(star.id);
    if (cached) {
      setLiveCard(cached);
      setLoadingCard(false);
      return;
    }

    const reqId = ++requestIdRef.current;
    setLiveCard(null);
    setLoadingCard(true);

    const params = new URLSearchParams({
      nameEn: star.nameEn,
      nameCn: star.nameCn,
      starId: star.id,
      category: star.category === 'pitching' ? 'pitching' : 'hitting',
    });
    if (typeof star.mlbId === 'number') {
      params.set('mlbId', String(star.mlbId));
    }

    const controller = new AbortController();
    void fetch(`/api/mlb-star-card?${params.toString()}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as MlbStarLiveCard;
      })
      .then((data) => {
        if (requestIdRef.current !== reqId) return;
        if (data && typeof data.mlbId === 'number') {
          CLIENT_CARD_CACHE.set(star.id, data);
          setLiveCard(data);
        }
      })
      .catch(() => {
        // Non-blocking: card renders cleanly with local star metadata
      })
      .finally(() => {
        if (requestIdRef.current === reqId) {
          setLoadingCard(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [star.id, star.nameEn, star.nameCn, star.category, star.mlbId]);

  const jerseyDisplay =
    liveCard?.primaryNumber && liveCard.primaryNumber.trim() !== ''
      ? liveCard.primaryNumber
      : String(star.jerseyNumber);
  const heightWeightText = liveCard?.heightCm
    ? `${liveCard.heightCm} cm${liveCard.weightKg ? ` / ${liveCard.weightKg} kg` : ''}`
    : 'MLB 官方档案';
  const ageBatsText = `${liveCard?.age ? `${liveCard.age}岁 · ` : ''}${liveCard?.batsThrowsCn || star.batsThrows}`;

  const isPitcherPrimary =
    star.category === 'pitching' ||
    (!liveCard?.hittingStats && Boolean(liveCard?.pitchingStats));
  const showTwoWay =
    star.category === 'two-way' &&
    Boolean(liveCard?.hittingStats) &&
    Boolean(liveCard?.pitchingStats);

  return (
    <section
      aria-label={`${star.nameCn} MLB 球星档案卡`}
      className="relative rounded-3xl overflow-hidden text-white shadow-[0_14px_30px_rgba(15,28,52,0.18)] border border-[#D4AF37]/30"
      style={{
        background: `linear-gradient(145deg, ${star.accentHex} 0%, #101C32 58%, #0A1220 100%)`,
      }}
    >
      {/* Subtle baseball diamond geometric accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 w-44 h-44 rounded-3xl rotate-45 border border-[#F5B942]/18 bg-white/[0.03]"
      />

      <div className="relative p-4 space-y-3.5">
        {/* 1. Trading Card Header: Official MLB Headshot + Identity + Follow */}
        <div className="flex items-start gap-3">
          <div className="relative shrink-0">
            <div className="w-[74px] h-[88px] rounded-2xl overflow-hidden bg-gradient-to-b from-[#253B5E] via-[#172742] to-[#0D1729] border border-[#F5B942]/55 flex items-center justify-center">
              {liveCard?.headshotUrl && !photoError ? (
                <img
                  src={liveCard.headshotUrl}
                  alt={`${star.nameCn} (${star.nameEn}) MLB 官方球星照`}
                  referrerPolicy="no-referrer"
                  onError={() => setPhotoError(true)}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-white/85">
                  <span className="font-mono text-xl font-extrabold leading-none tabular-nums">
                    #{jerseyDisplay}
                  </span>
                  <span className="text-[10px] font-mono text-white/60 mt-1">
                    {star.teamAbbr}
                  </span>
                </div>
              )}
            </div>
            <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-[#0F1C34] border border-[#F5B942]/70 font-mono text-[10px] font-extrabold text-[#F5B942] tabular-nums">
              #{jerseyDisplay}
            </span>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-[#FDE08D] font-semibold leading-snug">
                  {star.teamCn} ({star.teamAbbr})
                  <span className="text-white/45 mx-1" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-white/80 font-normal">
                    {liveCard ? (liveCard.active ? 'MLB 现役' : 'MLB 退役名宿') : 'MLB 球星'}
                  </span>
                </div>
                <h3 className="font-headline text-[20px] font-extrabold leading-tight tracking-tight mt-0.5">
                  {star.nameCn}
                </h3>
                <div className="text-[11px] text-white/70 font-mono mt-0.5 truncate">
                  {liveCard?.fullName || star.nameEn}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onToggleFollow(star.id)}
                className="min-h-[34px] px-2.5 py-1 rounded-full bg-white/12 border border-white/20 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 active:scale-95 whitespace-nowrap"
              >
                {isFollowed ? (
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

            {liveCard?.clubNameEn ? (
              <div className="text-[10px] text-white/55 mt-1 truncate">
                {liveCard.clubNameEn}
                {liveCard.birthCountry ? ` · ${liveCard.birthCountry}` : ''}
              </div>
            ) : null}
          </div>
        </div>

        {/* 2. Official Basic Info Grid (Position, Height/Weight, Age/Handedness, Club) */}
        <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-white/12 text-[11px]">
          <div className="rounded-xl bg-white/[0.06] px-2.5 py-2">
            <div className="text-[10px] text-white/55">场上位置</div>
            <div className="font-semibold text-white mt-0.5 truncate">
              {star.position}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.06] px-2.5 py-2">
            <div className="text-[10px] text-white/55">身高 / 体重</div>
            <div className="font-mono font-semibold text-white mt-0.5 tabular-nums truncate">
              {loadingCard && !liveCard ? '加载中...' : heightWeightText}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.06] px-2.5 py-2">
            <div className="text-[10px] text-white/55">年龄 · 投打习惯</div>
            <div className="font-semibold text-white mt-0.5 truncate">
              {ageBatsText}
            </div>
          </div>
          <div className="rounded-xl bg-white/[0.06] px-2.5 py-2">
            <div className="text-[10px] text-white/55">所属俱乐部</div>
            <div className="font-semibold text-white mt-0.5 truncate">
              {star.teamCn}
            </div>
          </div>
        </div>

        {/* 3. Recent Season Comprehensive Performance */}
        <div className="rounded-2xl bg-white/[0.07] border border-white/10 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#FDE08D]">
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>最近赛季综合表现</span>
            </span>
            <span className="font-mono text-[10px] text-white/65 tabular-nums">
              {loadingCard && !liveCard
                ? '同步 MLB 官方数据...'
                : isPitcherPrimary
                  ? `${liveCard?.pitchingStats?.season ?? 'MLB 统计'} · ${liveCard?.pitchingStats?.games ?? 0} 场`
                  : `${liveCard?.hittingStats?.season ?? 'MLB 统计'} · ${liveCard?.hittingStats?.games ?? 0} 场`}
            </span>
          </div>

          {loadingCard && !liveCard ? (
            <div className="flex items-center gap-2 py-2 text-xs text-white/70">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>正在拉取 MLB 官方赛季数据、战绩与赛程...</span>
            </div>
          ) : isPitcherPrimary && liveCard?.pitchingStats ? (
            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="rounded-xl bg-black/20 py-2 px-1">
                <div className="text-[10px] text-white/60">防御率 ERA</div>
                <div className="font-mono text-sm font-extrabold text-[#F5B942] mt-0.5 tabular-nums">
                  {liveCard.pitchingStats.era}
                </div>
              </div>
              <div className="rounded-xl bg-black/20 py-2 px-1">
                <div className="text-[10px] text-white/60">胜-负</div>
                <div className="font-mono text-sm font-extrabold text-white mt-0.5 tabular-nums">
                  {liveCard.pitchingStats.wins}-{liveCard.pitchingStats.losses}
                </div>
              </div>
              <div className="rounded-xl bg-black/20 py-2 px-1">
                <div className="text-[10px] text-white/60">三振 SO</div>
                <div className="font-mono text-sm font-extrabold text-emerald-300 mt-0.5 tabular-nums">
                  {liveCard.pitchingStats.strikeOuts}
                </div>
              </div>
              <div className="rounded-xl bg-black/20 py-2 px-1">
                <div className="text-[10px] text-white/60">WHIP</div>
                <div className="font-mono text-sm font-extrabold text-white mt-0.5 tabular-nums">
                  {liveCard.pitchingStats.whip}
                </div>
              </div>
            </div>
          ) : liveCard?.hittingStats ? (
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="rounded-xl bg-black/20 py-2 px-1">
                  <div className="text-[10px] text-white/60">打击率 AVG</div>
                  <div className="font-mono text-sm font-extrabold text-[#F5B942] mt-0.5 tabular-nums">
                    {liveCard.hittingStats.avg}
                  </div>
                </div>
                <div className="rounded-xl bg-black/20 py-2 px-1">
                  <div className="text-[10px] text-white/60">本垒打 HR</div>
                  <div className="font-mono text-sm font-extrabold text-emerald-300 mt-0.5 tabular-nums">
                    {liveCard.hittingStats.homeRuns}
                  </div>
                </div>
                <div className="rounded-xl bg-black/20 py-2 px-1">
                  <div className="text-[10px] text-white/60">打点 RBI</div>
                  <div className="font-mono text-sm font-extrabold text-white mt-0.5 tabular-nums">
                    {liveCard.hittingStats.rbi}
                  </div>
                </div>
                <div className="rounded-xl bg-black/20 py-2 px-1">
                  <div className="text-[10px] text-white/60">OPS</div>
                  <div className="font-mono text-sm font-extrabold text-white mt-0.5 tabular-nums">
                    {liveCard.hittingStats.ops}
                  </div>
                </div>
              </div>
              {showTwoWay && liveCard.pitchingStats ? (
                <div className="text-[11px] text-white/80 font-mono tabular-nums flex items-center justify-between pt-1 border-t border-white/10">
                  <span className="font-sans text-white/65">二刀流投球（{liveCard.pitchingStats.season}）</span>
                  <span>
                    ERA {liveCard.pitchingStats.era} · {liveCard.pitchingStats.strikeOuts}K · {liveCard.pitchingStats.inningsPitched}局
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-[11px] text-white/70">
              招牌特点：{star.signatureSkill}
            </p>
          )}
        </div>

        {/* 4. Latest Game + Video & Next Game Schedule */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {/* Latest Game Card + Direct Video Launch */}
          <div className="rounded-2xl bg-white/[0.07] border border-white/10 p-3 flex flex-col justify-between gap-2">
            <div>
              <div className="flex items-center justify-between gap-1 text-[10px] text-white/60">
                <span>最近一场 MLB 出赛</span>
                <span className="font-mono tabular-nums">
                  {liveCard?.lastGame?.date
                    ? formatShortGameDate(liveCard.lastGame.date)
                    : '最新集锦'}
                </span>
              </div>
              {liveCard?.lastGame ? (
                <>
                  <div className="text-xs font-bold text-white mt-1 leading-snug">
                    {liveCard.lastGame.isHome ? '主场 vs ' : '客场 @ '}
                    {liveCard.lastGame.opponent}
                    {liveCard.lastGame.isWin !== null ? (
                      <span
                        className={`ml-1.5 text-[10px] font-mono ${
                          liveCard.lastGame.isWin
                            ? 'text-emerald-300'
                            : 'text-rose-300'
                        }`}
                      >
                        {liveCard.lastGame.isWin ? '胜' : '负'}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] font-mono text-[#FDE08D] mt-0.5 tabular-nums">
                    {liveCard.lastGame.summary}
                  </div>
                </>
              ) : (
                <div className="text-xs text-white/75 mt-1">
                  {loadingCard ? '读取最近出赛记录...' : '暂无近期常规赛记录，可看经典比赛集锦'}
                </div>
              )}
            </div>

            {liveCard?.latestGameVideo ? (
              <button
                type="button"
                onClick={() => onOpenBreakdown(liveCard.latestGameVideo!)}
                className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#16A34A] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
              >
                <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
                <span className="truncate">看最近比赛高清视频</span>
              </button>
            ) : null}
          </div>

          {/* Next Game Day */}
          <div className="rounded-2xl bg-white/[0.07] border border-white/10 p-3 flex flex-col justify-between gap-1.5">
            <div className="flex items-center gap-1.5 text-[10px] text-white/60">
              <Calendar className="w-3.5 h-3.5 text-[#F5B942] shrink-0" aria-hidden="true" />
              <span>下一次比赛日</span>
            </div>
            {liveCard?.nextGame ? (
              <div>
                <div className="font-mono text-sm font-extrabold text-[#F5B942] tabular-nums">
                  {formatShortGameDate(liveCard.nextGame.date)}
                  <span className="ml-1.5 font-sans text-[10px] font-semibold text-white/75">
                    {liveCard.nextGame.gameTypeLabel}
                  </span>
                </div>
                <div className="text-xs font-bold text-white mt-0.5 leading-snug">
                  {liveCard.nextGame.isHome ? '主场 vs ' : '客场 @ '}
                  {liveCard.nextGame.opponent}
                </div>
                {liveCard.nextGame.venue ? (
                  <div className="text-[10px] text-white/60 mt-0.5 truncate">
                    球场：{liveCard.nextGame.venue}
                  </div>
                ) : null}
              </div>
            ) : (
              <div>
                <div className="text-xs font-bold text-white">
                  {loadingCard
                    ? '查询官方赛程中...'
                    : liveCard && !liveCard.active
                      ? '已退役名宿'
                      : '休赛期 / 赛程待更新'}
                </div>
                <div className="text-[10px] text-white/60 mt-0.5 leading-snug">
                  {liveCard && !liveCard.active
                    ? '可回看生涯经典比赛与动作教学拆解'
                    : '开赛后将自动同步 MLB 官方下一场赛程'}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 5. Kid Coaching Tip */}
        <p className="text-xs text-white/90 leading-relaxed pt-1 border-t border-white/10">
          <strong className="text-[#FDE08D]">小球员学习要点：</strong>
          {star.kidTip}
        </p>

        {/* 6. Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={isFetchingVideos}
            onClick={() => onFetchVideos(star)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white text-[#0F1C34] text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 disabled:opacity-65"
          >
            {isFetchingVideos ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {isFetchingVideos
                ? '正在搜索 YouTube 视频...'
                : `搜 ${star.nameCn} 的 MLB 动作视频`}
            </span>
          </button>

          <a
            href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
              `${star.nameEn} MLB ${star.category === 'pitching' ? 'pitching highlights' : 'swing highlights'}`,
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3 py-1.5 rounded-full bg-white/12 border border-white/25 text-white text-xs font-medium inline-flex items-center gap-1"
          >
            <span>YouTube 更多集锦</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
