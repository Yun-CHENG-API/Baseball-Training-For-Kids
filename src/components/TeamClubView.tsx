import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Camera,
  Check,
  Copy,
  Crown,
  Flame,
  Hand,
  Heart,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  Star,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ClubCheer,
  ClubCheerKind,
  ClubMemberCard,
  ClubSquad,
  PlayerProfile,
  TrainingPhotoMoment,
  TrainingPhotoTag,
} from '../types';
import { ASSETS } from '../data/trainingData';
import {
  CLUB_CHEER_OPTIONS,
  TRAINING_PHOTO_TAGS,
  normalizeClubCode,
  type WeeklyEffortSummary,
} from '../utils/clubService';
import { toLocalDateKey } from '../utils/pitchSmart';
import { ResilientImage } from './ResilientImage';

type ClubSubTab = 'leaderboard' | 'photos' | 'roster';

interface TeamClubViewProps {
  isSignedIn: boolean;
  currentUid: string | null;
  playerProfile: PlayerProfile;
  avatarUrl: string | null;
  playerOvr: number;
  streakDays: number;
  myEffort: WeeklyEffortSummary;
  activeClub: ClubSquad | null;
  members: ClubMemberCard[];
  cheers: ClubCheer[];
  clubMoments: TrainingPhotoMoment[];
  personalMoments: TrainingPhotoMoment[];
  roleModelUid: string | null;
  loadingClub: boolean;
  clubError: string | null;
  onSignInGoogle: () => void;
  onCreateClub: (input: {
    name: string;
    ageGroup: string;
    city: string;
    desiredCode?: string;
    weeklyGoalSwings: number;
  }) => Promise<boolean>;
  onJoinClub: (rawCode: string) => Promise<boolean>;
  onLeaveClub: () => Promise<void>;
  onRefreshClub: () => Promise<void>;
  onSelectRoleModel: (uid: string | null) => void;
  onSendCheer: (target: ClubMemberCard, kind: ClubCheerKind) => Promise<boolean>;
  onToggleCaptain: (member: ClubMemberCard) => Promise<void>;
  onOpenPhotoUpload: () => void;
  onDeleteMoment: (moment: TrainingPhotoMoment) => Promise<void>;
}

const TAG_LABEL_MAP: Record<TrainingPhotoTag, string> = {
  batting: '打击训练',
  pitching: '投球牛棚',
  fielding: '守备传接',
  physical: '体能跑垒',
  game: '比赛纪念',
};

const CHEER_LABEL_MAP: Record<ClubCheerKind, string> = {
  highfive: '击掌加油',
  rolemodel: '榜样力量',
  armcare: '护臂达人',
};

function formatDateCn(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateKey;
  return `${m[1]}.${Number(m[2])}.${Number(m[3])}`;
}

export function TeamClubView({
  isSignedIn,
  currentUid,
  playerProfile,
  avatarUrl,
  streakDays,
  myEffort,
  activeClub,
  members,
  cheers,
  clubMoments,
  personalMoments,
  roleModelUid,
  loadingClub,
  clubError,
  onSignInGoogle,
  onCreateClub,
  onJoinClub,
  onLeaveClub,
  onRefreshClub,
  onSelectRoleModel,
  onSendCheer,
  onToggleCaptain,
  onOpenPhotoUpload,
  onDeleteMoment,
}: TeamClubViewProps) {
  const [subTab, setSubTab] = useState<ClubSubTab>(
    activeClub ? 'leaderboard' : 'photos',
  );
  const [setupMode, setSetupMode] = useState<'join' | 'create'>('join');
  const [joinCode, setJoinCode] = useState('');
  const [clubNameInput, setClubNameInput] = useState(
    playerProfile.clubName || '钻石棒球俱乐部',
  );
  const [clubCityInput, setClubCityInput] = useState(playerProfile.location || '');
  const [clubAgeInput, setClubAgeInput] = useState(playerProfile.ageGroup || 'U10');
  const [customCodeInput, setCustomCodeInput] = useState('');
  const [goalSwingsInput, setGoalSwingsInput] = useState('600');
  const [submittingClub, setSubmittingClub] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [cheerMenuUid, setCheerMenuUid] = useState<string | null>(null);
  const [sendingCheerKey, setSendingCheerKey] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // Photo wall filters & before/after growth compare
  const [photoScope, setPhotoScope] = useState<'all' | 'mine'>('all');
  const [photoTagFilter, setPhotoTagFilter] = useState<TrainingPhotoTag | 'all'>('all');
  const [compareOpen, setCompareOpen] = useState(false);
  const [beforePhotoId, setBeforePhotoId] = useState<string>('');
  const [afterPhotoId, setAfterPhotoId] = useState<string>('');
  const [lightboxMoment, setLightboxMoment] = useState<TrainingPhotoMoment | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const todayKey = toLocalDateKey();

  // Compute per-member popularity count from real cheers
  const popularityByUid = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cheers) {
      map.set(c.toUid, (map.get(c.toUid) ?? 0) + 1);
    }
    return map;
  }, [cheers]);

  const sentCheerTodaySet = useMemo(() => {
    const set = new Set<string>();
    if (!currentUid) return set;
    for (const c of cheers) {
      if (c.fromUid === currentUid && c.dateKey === todayKey) {
        set.add(`${c.toUid}:${c.kind}`);
      }
    }
    return set;
  }, [cheers, currentUid, todayKey]);

  const teamTotals = useMemo(() => {
    return members.reduce(
      (acc, m) => ({
        swings: acc.swings + m.weeklySwings,
        checkIns: acc.checkIns + m.weeklyCheckIns,
        minutes: acc.minutes + m.weeklyMinutes,
      }),
      { swings: 0, checkIns: 0, minutes: 0 },
    );
  }, [members]);

  const topPopularUid = useMemo(() => {
    let bestUid = '';
    let bestCount = 0;
    for (const [uid, cnt] of popularityByUid.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestUid = uid;
      }
    }
    return bestCount > 0 ? bestUid : '';
  }, [popularityByUid]);

  // Merge personal + club photos cleanly (deduped by id)
  const mergedMoments = useMemo(() => {
    const byId = new Map<string, TrainingPhotoMoment>();
    for (const m of clubMoments) byId.set(m.id, m);
    for (const m of personalMoments) {
      if (!byId.has(m.id)) byId.set(m.id, m);
    }
    return Array.from(byId.values()).sort(
      (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0),
    );
  }, [clubMoments, personalMoments]);

  const myMomentsChrono = useMemo(() => {
    return mergedMoments
      .filter(
        (m) =>
          (currentUid && m.ownerId === currentUid) || m.ownerId === 'local-athlete',
      )
      .slice()
      .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
  }, [mergedMoments, currentUid]);

  const filteredMoments = useMemo(() => {
    return mergedMoments.filter((m) => {
      if (photoScope === 'mine') {
        const isMine =
          (currentUid && m.ownerId === currentUid) || m.ownerId === 'local-athlete';
        if (!isMine) return false;
      }
      if (photoTagFilter !== 'all' && m.tag !== photoTagFilter) {
        return false;
      }
      return true;
    });
  }, [mergedMoments, photoScope, photoTagFilter, currentUid]);

  const effectiveBeforePhoto =
    myMomentsChrono.find((m) => m.id === beforePhotoId) ?? myMomentsChrono[0] ?? null;
  const effectiveAfterPhoto =
    myMomentsChrono.find((m) => m.id === afterPhotoId) ??
    myMomentsChrono[myMomentsChrono.length - 1] ??
    null;

  const isFounder = Boolean(
    activeClub && currentUid && activeClub.founderUid === currentUid,
  );

  const handleCopyInvite = async () => {
    if (!activeClub) return;
    const shareText = `快来加入「${activeClub.name}」（${activeClub.ageGroup}），一起棒球训练打卡！球队邀请码：${activeClub.clubCode}`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      try {
        await navigator.clipboard.writeText(activeClub.clubCode);
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2200);
      } catch {
        // Ignore clipboard denial
      }
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const code = normalizeClubCode(joinCode);
    if (code.length < 4) {
      setLocalError('请输入 4–12 位球队邀请码。');
      return;
    }
    setSubmittingClub(true);
    try {
      const ok = await onJoinClub(code);
      if (ok) {
        setJoinCode('');
        setSubTab('leaderboard');
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '加入球队失败，请重试。');
    } finally {
      setSubmittingClub(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!clubNameInput.trim()) {
      setLocalError('请输入球队或俱乐部名称。');
      return;
    }
    setSubmittingClub(true);
    try {
      const ok = await onCreateClub({
        name: clubNameInput.trim(),
        ageGroup: clubAgeInput.trim() || 'U10',
        city: clubCityInput.trim(),
        desiredCode: customCodeInput.trim() || undefined,
        weeklyGoalSwings: Math.max(100, Number(goalSwingsInput) || 600),
      });
      if (ok) {
        setCustomCodeInput('');
        setSubTab('leaderboard');
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '创建球队失败，请重试。');
    } finally {
      setSubmittingClub(false);
    }
  };

  const handleQuickCheer = async (member: ClubMemberCard, kind: ClubCheerKind) => {
    const key = `${member.uid}:${kind}`;
    if (sendingCheerKey || sentCheerTodaySet.has(key)) return;
    setSendingCheerKey(key);
    try {
      await onSendCheer(member, kind);
      setCheerMenuUid(null);
    } finally {
      setSendingCheerKey(null);
    }
  };

  const swingsGoalPct = activeClub
    ? Math.min(100, Math.round((teamTotals.swings / Math.max(1, activeClub.weeklyGoalSwings)) * 100))
    : 0;
  const checkInsGoalPct = activeClub
    ? Math.min(
        100,
        Math.round((teamTotals.checkIns / Math.max(1, activeClub.weeklyGoalCheckIns)) * 100),
      )
    : 0;

  return (
    <div className="flex flex-col gap-5 pb-4">
      {/* 1. Club Squad Hero Banner OR Join/Create Onboarding */}
      {activeClub ? (
        <section
          aria-label="我的棒球队概览"
          className="rounded-3xl bg-gradient-to-br from-[#1C2D4A] via-[#13223A] to-[#0B1526] text-white p-4 space-y-3.5 shadow-[0_12px_28px_rgba(15,28,52,0.16)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] text-[#FDE08D] font-semibold">
                {activeClub.ageGroup}
                {activeClub.city ? ` · ${activeClub.city}` : ''} · {members.length} 位队友
              </div>
              <h2 className="font-headline text-[22px] font-extrabold leading-tight tracking-tight mt-0.5 truncate">
                {activeClub.name}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={loadingClub}
                onClick={() => void onRefreshClub()}
                aria-label="刷新球队数据"
                className="w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-white active:scale-95"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loadingClub ? 'animate-spin' : ''}`}
                />
              </button>
              <button
                type="button"
                onClick={() => setConfirmLeave((v) => !v)}
                aria-label="退出当前球队"
                className="w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-white/80 active:scale-95"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {confirmLeave ? (
            <div className="rounded-2xl bg-black/35 border border-white/15 p-3 flex items-center justify-between gap-2 text-xs">
              <span className="text-white/90">确定退出当前球队吗？（个人记录保留）</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmLeave(false)}
                  className="px-2.5 py-1 rounded-lg bg-white/15 text-white font-medium"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmLeave(false);
                    void onLeaveClub();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#DC2626] text-white font-semibold"
                >
                  退出
                </button>
              </div>
            </div>
          ) : null}

          {/* Invite Code Share Row */}
          <div className="rounded-2xl bg-white/[0.08] border border-white/12 px-3 py-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] text-white/65">队友邀请码（发给家长/队友加入）</div>
              <div className="font-mono text-base font-extrabold tracking-widest text-[#F5B942] tabular-nums mt-0.5">
                {activeClub.clubCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white text-[#0F1C34] text-xs font-bold inline-flex items-center gap-1.5 active:scale-95"
            >
              {copiedCode ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#12803E]" />
                  <span>已复制邀请</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>复制邀请码</span>
                </>
              )}
            </button>
          </div>

          {/* Duolingo-style Team Weekly Quest */}
          <div className="rounded-2xl bg-white/[0.07] border border-white/10 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#FDE08D] inline-flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5" />
                <span>全队本周合力挑战</span>
              </span>
              <span className="font-mono text-[11px] text-white/75 tabular-nums">
                累计 {teamTotals.minutes} 分钟
              </span>
            </div>

            <div className="space-y-2">
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-white/80">全队挥棒目标</span>
                  <span className="font-mono font-bold tabular-nums text-white">
                    {teamTotals.swings} / {activeClub.weeklyGoalSwings} 棒 ({swingsGoalPct}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#22C55E] transition-all duration-300"
                    style={{ width: `${swingsGoalPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-white/80">全队打卡次数</span>
                  <span className="font-mono font-bold tabular-nums text-white">
                    {teamTotals.checkIns} / {activeClub.weeklyGoalCheckIns} 次 ({checkInsGoalPct}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#F5B942] transition-all duration-300"
                    style={{ width: `${checkInsGoalPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section
          aria-label="创建或加入棒球队"
          className="rounded-3xl bg-light-surface-container-lowest border border-light-outline-variant p-4 space-y-3.5"
        >
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#1C2D4A] text-[#F5B942] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-headline text-lg font-extrabold text-light-on-surface leading-snug">
                把一个人的坚持，变成一支球队的成长
              </h2>
              <p className="text-xs text-light-on-surface-variant mt-0.5 leading-relaxed">
                用邀请码和同队队友组队：看本周努力榜、选身边队长当榜样、一键击掌加油，还能一起晒训练纪念照。
              </p>
            </div>
          </div>

          {!isSignedIn ? (
            <div className="rounded-2xl bg-[#F4FAF6] border border-[#C6E8D2] p-3.5 space-y-2.5">
              <p className="text-xs text-[#115E30] leading-relaxed">
                先登录 Google 账号即可创建球队或输入队友邀请码加入（不登录也可以先在下方上传个人训练纪念照）。
              </p>
              <button
                type="button"
                onClick={onSignInGoogle}
                className="w-full min-h-[44px] rounded-xl bg-[#12803E] text-white text-xs font-bold active:scale-[0.98]"
              >
                登录 Google 账号加入球队
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Segmented Toggle: Join vs Create */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-light-surface-container-low">
                <button
                  type="button"
                  onClick={() => {
                    setSetupMode('join');
                    setLocalError(null);
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                    setupMode === 'join'
                      ? 'bg-light-surface-container-lowest text-light-on-surface shadow-xs'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  输入邀请码加入
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSetupMode('create');
                    setLocalError(null);
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                    setupMode === 'create'
                      ? 'bg-light-surface-container-lowest text-light-on-surface shadow-xs'
                      : 'text-light-on-surface-variant'
                  }`}
                >
                  创建我们的球队
                </button>
              </div>

              {setupMode === 'join' ? (
                <form onSubmit={(e) => void handleJoinSubmit(e)} className="space-y-2.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      maxLength={12}
                      placeholder="输入 6 位邀请码（如 U10K8P2）"
                      className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-light-surface border border-light-outline-variant font-mono text-sm uppercase tracking-wider text-light-on-surface focus:outline-none focus:ring-2 focus:ring-[#1C2D4A]/25"
                    />
                    <button
                      type="submit"
                      disabled={submittingClub}
                      className="min-h-[44px] px-4 rounded-xl bg-[#1C2D4A] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 disabled:opacity-60"
                    >
                      {submittingClub ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <UserPlus className="w-4 h-4" />
                      )}
                      <span>加入</span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="text-[11px] font-medium text-light-on-surface-variant block mb-1">
                        球队 / 俱乐部名称
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={clubNameInput}
                        onChange={(e) => setClubNameInput(e.target.value)}
                        placeholder="如：钻石棒球俱乐部"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-light-surface border border-light-outline-variant text-sm text-light-on-surface"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-light-on-surface-variant block mb-1">
                        年龄组
                      </label>
                      <select
                        value={clubAgeInput}
                        onChange={(e) => setClubAgeInput(e.target.value)}
                        className="w-full min-h-[42px] px-2.5 rounded-xl bg-light-surface border border-light-outline-variant text-sm text-light-on-surface"
                      >
                        <option value="U8">U8</option>
                        <option value="U10">U10</option>
                        <option value="U12">U12</option>
                        <option value="U14">U14</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[11px] font-medium text-light-on-surface-variant block mb-1">
                        城市（选填）
                      </label>
                      <input
                        type="text"
                        maxLength={24}
                        value={clubCityInput}
                        onChange={(e) => setClubCityInput(e.target.value)}
                        placeholder="巴黎 / 上海"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-light-surface border border-light-outline-variant text-sm text-light-on-surface"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-light-on-surface-variant block mb-1">
                        本周挥棒目标
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        value={goalSwingsInput}
                        onChange={(e) =>
                          setGoalSwingsInput(e.target.value.replace(/\D/g, ''))
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-light-surface border border-light-outline-variant font-mono text-sm text-light-on-surface tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-light-on-surface-variant block mb-1">
                        自定码（选填）
                      </label>
                      <input
                        type="text"
                        maxLength={10}
                        value={customCodeInput}
                        onChange={(e) =>
                          setCustomCodeInput(
                            e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                          )
                        }
                        placeholder="自动生成"
                        className="w-full min-h-[42px] px-2.5 rounded-xl bg-light-surface border border-light-outline-variant font-mono text-xs uppercase text-light-on-surface"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingClub}
                    className="w-full min-h-[44px] rounded-xl bg-[#12803E] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-60"
                  >
                    {submittingClub ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>创建球队并生成邀请码（我任首任队长）</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </section>
      )}

      {(localError || clubError) ? (
        <p className="text-xs text-[#931F0E] bg-[#FFF2F0] border border-[#F5C2C0] rounded-2xl px-3.5 py-2.5">
          {localError || clubError}
        </p>
      ) : null}

      {/* 2. Clean Segmented Sub-Tabs */}
      <div
        role="tablist"
        aria-label="球队功能切换"
        className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-light-surface-container-low"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'leaderboard'}
          onClick={() => setSubTab('leaderboard')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
            subTab === 'leaderboard'
              ? 'bg-light-surface-container-lowest text-light-on-surface shadow-xs'
              : 'text-light-on-surface-variant'
          }`}
        >
          本周努力榜
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'photos'}
          onClick={() => setSubTab('photos')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
            subTab === 'photos'
              ? 'bg-light-surface-container-lowest text-light-on-surface shadow-xs'
              : 'text-light-on-surface-variant'
          }`}
        >
          训练相片墙 ({mergedMoments.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'roster'}
          onClick={() => setSubTab('roster')}
          className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
            subTab === 'roster'
              ? 'bg-light-surface-container-lowest text-light-on-surface shadow-xs'
              : 'text-light-on-surface-variant'
          }`}
        >
          队友与榜样
        </button>
      </div>

      {/* 3A. DUOLINGO-STYLE WEEKLY EFFORT LEADERBOARD */}
      {subTab === 'leaderboard' ? (
        <section aria-label="本周训练努力榜" className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div>
              <h3 className="font-headline text-base font-extrabold text-light-on-surface">
                本周努力排行榜
              </h3>
              <p className="text-[11px] text-light-on-surface-variant">
                比勤奋不比天赋：打卡 +30 · 每分钟 +2 · 每 2 棒 +1 · 连胜 +10 · 晒照 +25
              </p>
            </div>
          </div>

          {!activeClub ? (
            <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-4 space-y-2.5">
              <div className="flex items-center gap-3">
                <ResilientImage
                  src={avatarUrl || ASSETS.avatarLeo}
                  fallbackSrc={ASSETS.avatarLeo}
                  alt={playerProfile.name}
                  fallbackTitle={playerProfile.name}
                  className="w-11 h-11 rounded-full object-cover border border-light-outline-variant shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-light-on-surface">
                    {playerProfile.name} · #{playerProfile.jerseyNumber}
                  </div>
                  <div className="text-xs text-light-on-surface-variant font-mono tabular-nums">
                    本周努力分 {myEffort.weeklyXp} 分 · 连续 {streakDays} 天 · {myEffort.weeklySwings} 棒
                  </div>
                </div>
              </div>
              <p className="text-xs text-light-on-surface-variant leading-relaxed">
                在上方创建球队并把 6 位邀请码发给俱乐部队友后，这里会自动变成像多邻国一样的每周队友激励榜！
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {members.map((member, index) => {
                const isMe = Boolean(currentUid && member.uid === currentUid);
                const isRoleModel = Boolean(roleModelUid && member.uid === roleModelUid);
                const popCount = popularityByUid.get(member.uid) ?? 0;
                const rankLabel = String(index + 1).padStart(2, '0');
                const rankColor =
                  index === 0
                    ? 'text-[#B45309]'
                    : index === 1
                      ? 'text-[#475569]'
                      : index === 2
                        ? 'text-[#9A3412]'
                        : 'text-light-on-surface-variant';
                const highFiveDone = sentCheerTodaySet.has(`${member.uid}:highfive`);

                return (
                  <article
                    key={member.uid}
                    className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                      isMe
                        ? 'bg-[#F4FAF6] border-[#B6E2C6]'
                        : isRoleModel
                          ? 'bg-[#FEFBF2] border-[#F2D492]'
                          : 'bg-light-surface-container-lowest border-light-outline-variant'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono text-base font-extrabold tabular-nums w-6 text-center shrink-0 ${rankColor}`}
                      >
                        {rankLabel}
                      </span>

                      <ResilientImage
                        src={member.avatarUrl || ASSETS.avatarLeo}
                        fallbackSrc={ASSETS.avatarLeo}
                        alt={member.name}
                        fallbackTitle={member.name}
                        className="w-11 h-11 rounded-full object-cover border border-light-outline-variant shrink-0"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-extrabold text-light-on-surface truncate">
                            {member.name}
                          </span>
                          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                            #{member.jerseyNumber}
                          </span>
                          {member.role === 'captain' ? (
                            <span className="text-[11px] font-bold text-[#B45309] inline-flex items-center gap-0.5">
                              <Crown className="w-3 h-3" />
                              队长
                            </span>
                          ) : null}
                          {isMe ? (
                            <span className="text-[11px] font-semibold text-[#12803E]">
                              · 我
                            </span>
                          ) : null}
                        </div>

                        <div className="text-[11px] text-light-on-surface-variant font-mono tabular-nums mt-0.5">
                          连续 {member.streakDays} 天 · {member.weeklySwings} 棒 · 人气 {popCount}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono text-lg font-extrabold text-[#1C2D4A] tabular-nums leading-none">
                          {member.weeklyXp}
                        </div>
                        <div className="text-[10px] text-light-on-surface-variant mt-0.5">
                          本周努力分
                        </div>
                      </div>
                    </div>

                    {/* Interactive Motivation Actions for Teammates */}
                    {!isMe ? (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/50">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() =>
                              onSelectRoleModel(isRoleModel ? null : member.uid)
                            }
                            className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-semibold inline-flex items-center gap-1 active:scale-95 ${
                              isRoleModel
                                ? 'bg-[#D97706] text-white'
                                : 'bg-light-surface-container-low text-light-on-surface'
                            }`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${isRoleModel ? 'fill-current' : ''}`}
                            />
                            <span>{isRoleModel ? '我的身边榜样' : '设为榜样'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setCheerMenuUid(cheerMenuUid === member.uid ? null : member.uid)
                            }
                            className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-semibold inline-flex items-center gap-1 active:scale-95 ${
                              highFiveDone
                                ? 'bg-[#EDF8F1] text-[#115E30]'
                                : 'bg-[#1C2D4A] text-white'
                            }`}
                          >
                            <Hand className="w-3.5 h-3.5" />
                            <span>{highFiveDone ? '已击掌' : '加油击掌'}</span>
                          </button>
                        </div>

                        {isFounder ? (
                          <button
                            type="button"
                            onClick={() => void onToggleCaptain(member)}
                            className="min-h-[32px] px-2 py-1 rounded-lg text-[11px] font-medium text-light-on-surface-variant hover:text-light-on-surface"
                          >
                            {member.role === 'captain' ? '取消队长' : '任命队长'}
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Quick Positive-Only Cheer Selector */}
                    {cheerMenuUid === member.uid ? (
                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        {CLUB_CHEER_OPTIONS.map((opt) => {
                          const sent = sentCheerTodaySet.has(`${member.uid}:${opt.kind}`);
                          const busy = sendingCheerKey === `${member.uid}:${opt.kind}`;
                          return (
                            <button
                              key={opt.kind}
                              type="button"
                              disabled={sent || busy}
                              onClick={() => void handleQuickCheer(member, opt.kind)}
                              className={`min-h-[36px] px-2 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 disabled:opacity-60 ${
                                sent
                                  ? 'bg-[#EDF8F1] text-[#115E30]'
                                  : 'bg-light-surface border border-light-outline-variant text-light-on-surface'
                              }`}
                            >
                              {opt.kind === 'highfive' ? (
                                <Hand className="w-3.5 h-3.5 text-[#12803E]" />
                              ) : opt.kind === 'rolemodel' ? (
                                <Award className="w-3.5 h-3.5 text-[#D97706]" />
                              ) : (
                                <Shield className="w-3.5 h-3.5 text-[#1C2D4A]" />
                              )}
                              <span>{sent ? `已送${opt.shortLabel}` : opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </article>
                );
              })}

              {members.length === 1 ? (
                <div className="rounded-2xl bg-light-surface-container-low p-3.5 text-xs text-light-on-surface-variant leading-relaxed">
                  目前球队里有你 1 位先发队员！把上方邀请码 <strong className="font-mono text-light-on-surface">{activeClub.clubCode}</strong> 发到球队家长群，队友输入即可加入一起打卡比拼。
                </div>
              ) : null}

              {/* Recent Positive Cheers Strip */}
              {cheers.length > 0 ? (
                <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 space-y-2">
                  <div className="text-xs font-bold text-light-on-surface flex items-center gap-1.5">
                    <Heart className="w-3.5 h-3.5 text-[#D97706]" />
                    <span>队内加油动态</span>
                  </div>
                  <div className="space-y-1.5">
                    {cheers.slice(0, 6).map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between text-xs text-light-on-surface-variant"
                      >
                        <span className="truncate">
                          <strong className="text-light-on-surface font-semibold">
                            {c.fromName}
                          </strong>{' '}
                          给{' '}
                          <strong className="text-light-on-surface font-semibold">
                            {c.toName}
                          </strong>{' '}
                          送了「{CHEER_LABEL_MAP[c.kind]}」
                        </span>
                        <span className="font-mono text-[10px] shrink-0 ml-2 tabular-nums">
                          {formatDateCn(c.dateKey)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {/* 3B. TRAINING PHOTO MEMORY WALL + BEFORE/AFTER GROWTH COMPARE */}
      {subTab === 'photos' ? (
        <section aria-label="训练相片纪念墙" className="space-y-3.5">
          {/* Primary Photo Action Bar */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenPhotoUpload}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#12803E] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              <Camera className="w-4 h-4" />
              <span>上传本次训练相片</span>
            </button>

            {myMomentsChrono.length >= 2 ? (
              <button
                type="button"
                onClick={() => setCompareOpen((v) => !v)}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 ${
                  compareOpen
                    ? 'bg-[#1C2D4A] text-white'
                    : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
                }`}
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>变化对比</span>
              </button>
            ) : null}
          </div>

          {/* Before vs After Growth Comparison Panel */}
          {compareOpen && effectiveBeforePhoto && effectiveAfterPhoto ? (
            <div className="rounded-3xl bg-gradient-to-br from-[#1C2D4A] to-[#0E1A2E] text-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-headline text-sm font-extrabold text-[#FDE08D]">
                    成长变化对比（看得见的进步）
                  </h3>
                  <p className="text-[11px] text-white/70">
                    自由选择任意两次训练相片，对比站姿、挥棒与身高变化
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCompareOpen(false)}
                  aria-label="收起对比面板"
                  className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {/* Earlier Photo */}
                <div className="space-y-1.5">
                  <select
                    aria-label="选择早期训练相片"
                    value={effectiveBeforePhoto.id}
                    onChange={(e) => setBeforePhotoId(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg bg-white/10 border border-white/15 text-[11px] text-white font-mono"
                  >
                    {myMomentsChrono.map((m) => (
                      <option key={m.id} value={m.id} className="text-black">
                        {formatDateCn(m.dateKey)} · {TAG_LABEL_MAP[m.tag]}
                      </option>
                    ))}
                  </select>
                  <div className="aspect-[4/5] rounded-2xl overflow-hidden bg-black/30 border border-white/15">
                    <img
                      src={effectiveBeforePhoto.photoUrl}
                      alt="早期训练相片"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-[11px] text-white/80 font-mono tabular-nums">
                    {formatDateCn(effectiveBeforePhoto.dateKey)} · {effectiveBeforePhoto.ageGroup}
                  </div>
                </div>

                {/* Later Photo */}
                <div className="space-y-1.5">
                  <select
                    aria-label="选择近期训练相片"
                    value={effectiveAfterPhoto.id}
                    onChange={(e) => setAfterPhotoId(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg bg-white/10 border border-white/15 text-[11px] text-white font-mono"
                  >
                    {myMomentsChrono.map((m) => (
                      <option key={m.id} value={m.id} className="text-black">
                        {formatDateCn(m.dateKey)} · {TAG_LABEL_MAP[m.tag]}
                      </option>
                    ))}
                  </select>
                  <div className="aspect-[4/5] rounded-2xl overflow-hidden bg-black/30 border border-[#F5B942]/60">
                    <img
                      src={effectiveAfterPhoto.photoUrl}
                      alt="近期训练相片"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="text-[11px] text-[#FDE08D] font-mono tabular-nums">
                    {formatDateCn(effectiveAfterPhoto.dateKey)} · {effectiveAfterPhoto.ageGroup}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Scope & Tag Filters */}
          <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
            <div className="flex items-center gap-1 shrink-0">
              {activeClub ? (
                <>
                  <button
                    type="button"
                    onClick={() => setPhotoScope('all')}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      photoScope === 'all'
                        ? 'bg-[#1C2D4A] text-white'
                        : 'bg-light-surface-container-low text-light-on-surface-variant'
                    }`}
                  >
                    全队动态
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoScope('mine')}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold ${
                      photoScope === 'mine'
                        ? 'bg-[#1C2D4A] text-white'
                        : 'bg-light-surface-container-low text-light-on-surface-variant'
                    }`}
                  >
                    只看我的
                  </button>
                </>
              ) : null}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setPhotoTagFilter('all')}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                  photoTagFilter === 'all'
                    ? 'bg-[#12803E] text-white'
                    : 'bg-light-surface-container-low text-light-on-surface-variant'
                }`}
              >
                全部
              </button>
              {TRAINING_PHOTO_TAGS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPhotoTagFilter(t.id)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap ${
                    photoTagFilter === t.id
                      ? 'bg-[#12803E] text-white'
                      : 'bg-light-surface-container-low text-light-on-surface-variant'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Photo Feed */}
          {filteredMoments.length === 0 ? (
            <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-6 text-center space-y-2">
              <Camera className="w-8 h-8 text-light-on-surface-variant/60 mx-auto" />
              <h4 className="font-headline text-sm font-bold text-light-on-surface">
                还没有训练纪念照片
              </h4>
              <p className="text-xs text-light-on-surface-variant leading-relaxed">
                每次练完球拍一张存进来，存满 2 张后就能开启「成长变化对比」，见证孩子从 U10 到 U12 的蜕变！
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMoments.map((moment) => {
                const isMine =
                  (currentUid && moment.ownerId === currentUid) ||
                  moment.ownerId === 'local-athlete';
                const canDelete = isMine || isFounder;
                return (
                  <article
                    key={moment.id}
                    className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxMoment(moment)}
                      className="block w-full bg-[#0F1C34] focus:outline-none"
                    >
                      <img
                        src={moment.photoUrl}
                        alt={`${moment.authorName} 的 ${TAG_LABEL_MAP[moment.tag]} 训练照片`}
                        className="w-full max-h-72 object-cover"
                      />
                    </button>

                    <div className="p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-light-on-surface truncate">
                          {moment.authorName}
                          <span className="font-mono text-light-on-surface-variant font-normal ml-1.5 tabular-nums">
                            #{moment.authorJersey} · {moment.ageGroup}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[11px] text-light-on-surface-variant font-mono tabular-nums">
                          <span>{TAG_LABEL_MAP[moment.tag]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateCn(moment.dateKey)}</span>
                          {canDelete ? (
                            <button
                              type="button"
                              disabled={deletingId === moment.id}
                              onClick={async () => {
                                setDeletingId(moment.id);
                                try {
                                  await onDeleteMoment(moment);
                                } finally {
                                  setDeletingId(null);
                                }
                              }}
                              aria-label="删除这张训练照片"
                              className="p-1 text-light-on-surface-variant hover:text-[#931F0E]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {moment.caption ? (
                        <p className="text-xs text-light-on-surface leading-relaxed">
                          {moment.caption}
                        </p>
                      ) : null}

                      {(moment.minutes > 0 || moment.swings > 0) ? (
                        <div className="text-[11px] font-mono text-light-on-surface-variant tabular-nums">
                          当日记录：{moment.minutes} 分钟 · {moment.swings} 次挥棒
                        </div>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* 3C. TEAMMATE CARDS & LOCAL ROLE MODELS */}
      {subTab === 'roster' ? (
        <section aria-label="队友与身边榜样" className="space-y-3">
          <div className="px-1">
            <h3 className="font-headline text-base font-extrabold text-light-on-surface">
              选一位身边榜样，每次训练互相激励
            </h3>
            <p className="text-[11px] text-light-on-surface-variant">
              把队长或最佩服的队友设为「我的身边榜样」，他的本周打卡进度会常驻在今日训练首页激励你。
            </p>
          </div>

          {!activeClub || members.length === 0 ? (
            <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-5 text-center space-y-1.5">
              <Users className="w-8 h-8 text-light-on-surface-variant/60 mx-auto" />
              <p className="text-xs text-light-on-surface-variant">
                加入或创建球队后，这里会展示全队队友卡、队长徽章与队内人气榜。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {members.map((member) => {
                const isMe = Boolean(currentUid && member.uid === currentUid);
                const isRoleModel = Boolean(roleModelUid && member.uid === roleModelUid);
                const popCount = popularityByUid.get(member.uid) ?? 0;
                const isPopLeader = topPopularUid === member.uid;
                const highFiveDone = sentCheerTodaySet.has(`${member.uid}:highfive`);

                return (
                  <article
                    key={member.uid}
                    className={`rounded-2xl border p-3 flex flex-col justify-between gap-2.5 ${
                      isRoleModel
                        ? 'bg-[#FEFBF2] border-[#EAB308]'
                        : 'bg-light-surface-container-lowest border-light-outline-variant'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5">
                        <ResilientImage
                          src={member.avatarUrl || ASSETS.avatarLeo}
                          fallbackSrc={ASSETS.avatarLeo}
                          alt={member.name}
                          fallbackTitle={member.name}
                          className="w-11 h-11 rounded-xl object-cover border border-light-outline-variant shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-light-on-surface truncate">
                            {member.name}
                          </div>
                          <div className="font-mono text-[11px] text-light-on-surface-variant tabular-nums truncate">
                            #{member.jerseyNumber} · {member.position.split(' ')[0]}
                          </div>
                          {member.role === 'captain' ? (
                            <div className="text-[10px] font-bold text-[#B45309] inline-flex items-center gap-0.5 mt-0.5">
                              <Crown className="w-3 h-3" />
                              球队队长
                            </div>
                          ) : isPopLeader ? (
                            <div className="text-[10px] font-bold text-[#12803E] inline-flex items-center gap-0.5 mt-0.5">
                              <Flame className="w-3 h-3" />
                              人气之星
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-center pt-1 border-t border-light-outline-variant/50">
                        <div className="rounded-lg bg-light-surface-container-low py-1.5">
                          <div className="font-mono text-xs font-extrabold text-[#1C2D4A] tabular-nums">
                            {member.weeklyXp}
                          </div>
                          <div className="text-[10px] text-light-on-surface-variant">
                            本周努力分
                          </div>
                        </div>
                        <div className="rounded-lg bg-light-surface-container-low py-1.5">
                          <div className="font-mono text-xs font-extrabold text-[#D97706] tabular-nums">
                            {popCount}
                          </div>
                          <div className="text-[10px] text-light-on-surface-variant">
                            人气加油
                          </div>
                        </div>
                      </div>
                    </div>

                    {!isMe ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectRoleModel(isRoleModel ? null : member.uid)
                          }
                          className={`min-h-[34px] rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 ${
                            isRoleModel
                              ? 'bg-[#D97706] text-white'
                              : 'bg-light-surface-container-low text-light-on-surface'
                          }`}
                        >
                          <Star
                            className={`w-3 h-3 ${isRoleModel ? 'fill-current' : ''}`}
                          />
                          <span>{isRoleModel ? '已选' : '榜样'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={highFiveDone || Boolean(sendingCheerKey)}
                          onClick={() => void handleQuickCheer(member, 'highfive')}
                          className={`min-h-[34px] rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 disabled:opacity-60 ${
                            highFiveDone
                              ? 'bg-[#EDF8F1] text-[#115E30]'
                              : 'bg-[#1C2D4A] text-white'
                          }`}
                        >
                          <Hand className="w-3 h-3" />
                          <span>{highFiveDone ? '已赞' : '击掌'}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="min-h-[34px] rounded-xl bg-[#EDF8F1] text-[#115E30] text-[11px] font-bold flex items-center justify-center">
                        我的球员卡
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* Full-Screen Photo Lightbox */}
      {lightboxMoment ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="训练相片大图预览"
          onClick={() => setLightboxMoment(null)}
          className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxMoment(null)}
            aria-label="关闭大图预览"
            className="absolute top-6 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxMoment.photoUrl}
            alt={lightboxMoment.caption || '训练相片'}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[75vh] rounded-2xl object-contain"
          />
          <div className="mt-3 text-center text-white space-y-1 max-w-sm">
            <div className="text-sm font-bold">
              {lightboxMoment.authorName} · #{lightboxMoment.authorJersey} ·{' '}
              {TAG_LABEL_MAP[lightboxMoment.tag]}
            </div>
            {lightboxMoment.caption ? (
              <p className="text-xs text-white/80">{lightboxMoment.caption}</p>
            ) : null}
            <div className="text-[11px] font-mono text-white/60 tabular-nums">
              {formatDateCn(lightboxMoment.dateKey)} · {lightboxMoment.ageGroup}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
