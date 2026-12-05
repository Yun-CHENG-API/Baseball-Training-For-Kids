import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  BarChart3,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Flag,
  Flame,
  Share,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import type {
  BaseballRule,
  CloudSyncStatus,
  ComputedPlayerRatings,
  DailyDrill,
  FormFinding,
  OneDriveSyncState,
  PitchLogEntry,
  PlayerProfile,
  RecordedSession,
  StatSnapshot,
  TrainingCheckIn,
} from '../types';
import {
  computePitchSmartStatus,
  formatFullCnDate,
  formatSessionTimestamp,
  formatShortCnDate,
  toLocalDateKey,
} from '../utils/pitchSmart';
import {
  buildMonthlyGrowthSeries,
  buildTrainingCsv,
  triggerFileDownload,
} from '../utils/growthAnalytics';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  children: React.ReactNode;
}

function InsightsSheetFrame({
  open,
  onClose,
  ariaLabel,
  children,
}: BottomSheetProps) {
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="absolute inset-0 z-40 flex items-end bg-black/50 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 360 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-[28px] overflow-hidden flex flex-col max-h-[90%] safe-pb bg-light-surface-container-lowest text-light-on-surface"
          >
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span className="w-10 h-1 rounded-full bg-light-outline-variant" />
            </div>
            {children}
            <div aria-hidden="true" className="hidden sm:flex justify-center py-2 shrink-0">
              <span className="w-[120px] h-[4px] rounded-full bg-light-on-surface/75" />
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Multi-Year Growth Archive, Calendar, Trends, Snapshots & Backup Sheet   */
/* -------------------------------------------------------------------------- */

interface TrainingCalendarSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenWeeklyReport: () => void;
  playerProfile: PlayerProfile;
  ratings: ComputedPlayerRatings;
  checkIns: TrainingCheckIn[];
  streakDays: number;
  pitchLogs: PitchLogEntry[];
  rules: BaseballRule[];
  totalMasteredLifetime: number;
  sessions: RecordedSession[];
  statSnapshots: StatSnapshot[];
  savedProCount: number;
  googleConnected?: boolean;
  googleSyncStatus?: CloudSyncStatus;
  lastGoogleSyncAt?: number | null;
  onForceGoogleSync?: () => Promise<boolean>;
  oneDrive?: OneDriveSyncState;
  lastIcloudBackupAt?: number | null;
  onBackupToICloud?: () => Promise<{ ok: boolean; message: string }>;
  onBackupOneDriveNow?: () => Promise<{ ok: boolean; message: string }>;
  onOpenCloudSettings?: () => void;
  onSaveStatSnapshot: (input: { label: string; batSpec?: string; note?: string }) => void;
  onExportJsonBackup: () => void;
  onImportJsonBackup: (rawJson: string) => { ok: boolean; message: string };
}

export function TrainingCalendarSheet({
  open,
  onClose,
  onOpenWeeklyReport,
  playerProfile,
  ratings,
  checkIns,
  streakDays,
  pitchLogs,
  rules,
  totalMasteredLifetime,
  sessions,
  statSnapshots,
  savedProCount,
  googleConnected,
  googleSyncStatus,
  lastGoogleSyncAt,
  onForceGoogleSync,
  oneDrive,
  lastIcloudBackupAt,
  onBackupToICloud,
  onBackupOneDriveNow,
  onOpenCloudSettings,
  onSaveStatSnapshot,
  onExportJsonBackup,
  onImportJsonBackup,
}: TrainingCalendarSheetProps) {
  const today = new Date();
  const todayKey = toLocalDateKey(today);

  const [activeTab, setActiveTab] = useState<'calendar' | 'trends' | 'archive'>('calendar');
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0..11
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [monthsRange, setMonthsRange] = useState<6 | 12>(6);

  // Snapshot creation form
  const [snapFormOpen, setSnapFormOpen] = useState(false);
  const [snapLabel, setSnapLabel] = useState(
    `${today.getFullYear()}年${today.getMonth() + 1}月 · ${playerProfile.ageGroup}`,
  );
  const [snapBatSpec, setSnapBatSpec] = useState('29寸 / -10');
  const [snapNote, setSnapNote] = useState('');
  const [compareSnapId, setCompareSnapId] = useState<string>(
    statSnapshots[0]?.id ?? '',
  );
  const [backupNotice, setBackupNotice] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const checkInMap = useMemo(() => {
    const map = new Map<string, TrainingCheckIn>();
    for (const entry of checkIns) {
      map.set(entry.dateKey, entry);
    }
    return map;
  }, [checkIns]);

  const pitchLogsByDate = useMemo(() => {
    const map = new Map<string, PitchLogEntry[]>();
    for (const log of pitchLogs) {
      const list = map.get(log.dateKey) ?? [];
      list.push(log);
      map.set(log.dateKey, list);
    }
    return map;
  }, [pitchLogs]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7;
    const cells: { day: number | null; dateKey: string | null }[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ day: null, dateKey: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, dateKey: key });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthKeyPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthCheckInCount = useMemo(
    () =>
      checkIns.filter(
        (c) =>
          c.dateKey.startsWith(monthKeyPrefix) &&
          (c.minutes > 0 || c.drillsCompleted > 0 || c.swings > 0 || c.pitches > 0),
      ).length,
    [checkIns, monthKeyPrefix],
  );

  const totalMinutesAll = checkIns.reduce((sum, c) => sum + c.minutes, 0);
  const totalSwingsAll = checkIns.reduce((sum, c) => sum + c.swings, 0);
  const pitchStatus = computePitchSmartStatus(
    pitchLogs,
    todayKey,
    playerProfile.ageGroup || playerProfile.age,
  );
  const masteredRulesCount = Math.max(
    totalMasteredLifetime,
    rules.filter((r) => r.mastered).length,
  );
  const aiSessionCount = sessions.filter((s) => s.aiPowered).length;

  const monthlySeries = useMemo(
    () => buildMonthlyGrowthSeries(checkIns, pitchLogs, sessions, monthsRange, today),
    [checkIns, pitchLogs, sessions, monthsRange],
  );
  const maxMonthlyMinutes = Math.max(
    30,
    ...monthlySeries.map((m) => m.minutes),
  );
  const scoreSeries = useMemo(
    () =>
      [...sessions]
        .sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0))
        .slice(-10),
    [sessions],
  );
  const milestoneSessions = useMemo(
    () =>
      [...sessions]
        .filter((s) => s.isMilestone)
        .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0)),
    [sessions],
  );

  const selectedDayRecord = checkInMap.get(selectedDateKey);
  const selectedDayPitches = pitchLogsByDate.get(selectedDateKey) ?? [];
  const selectedDaySessions = sessions.filter((s) => s.dateKey === selectedDateKey);

  const activeCompareSnap =
    statSnapshots.find((s) => s.id === compareSnapId) ?? statSnapshots[0] ?? null;

  const annualPitchPct = Math.min(
    100,
    Math.round(
      (pitchStatus.yearlyPitchTotal / pitchStatus.ageSpec.annualSafeCeiling) * 100,
    ),
  );

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  };

  const handleExportCsv = () => {
    const csv = buildTrainingCsv(playerProfile.name, checkIns, pitchLogs);
    triggerFileDownload(
      csv,
      `${playerProfile.name}_棒球训练记录_${todayKey}.csv`,
      'text/csv;charset=utf-8',
    );
    setBackupNotice({ tone: 'ok', text: '已导出 Excel 表格（CSV），可直接发给教练查看。' });
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const res = onImportJsonBackup(text);
      setBackupNotice({ tone: res.ok ? 'ok' : 'err', text: res.message });
    } catch {
      setBackupNotice({ tone: 'err', text: '读取备份文件失败，请确认选择的是 JSON 备份文件。' });
    }
  };

  const badges = [
    {
      id: 'streak-7',
      title: '7 天连胜火焰',
      desc: `当前连续训练 ${streakDays} 天`,
      unlocked: streakDays >= 7,
      icon: Flame,
    },
    {
      id: 'arm-guardian',
      title: `${pitchStatus.ageSpec.ageGroup} 护臂小卫士`,
      desc: `遵守 ${pitchStatus.ageSpec.ageRangeLabel} Pitch Smart 休息准则`,
      unlocked: pitchLogs.length >= 1,
      icon: ShieldCheck,
    },
    {
      id: 'rule-pro',
      title: '规则小博士',
      desc: `累计掌握 ${masteredRulesCount} 条棒球规则`,
      unlocked: masteredRulesCount >= 2,
      icon: Trophy,
    },
    {
      id: 'ai-pioneer',
      title: '动作分析先锋',
      desc:
        aiSessionCount > 0
          ? `已完成 ${aiSessionCount} 次 AI 动作诊断`
          : '上传或录制 1 次真实 AI 分析解锁',
      unlocked: aiSessionCount >= 1,
      icon: Sparkles,
    },
    {
      id: 'pro-collector',
      title: '球星收藏家',
      desc: `已永久收藏 ${savedProCount} 个球星拆解视频`,
      unlocked: savedProCount >= 2,
      icon: Award,
    },
  ];
  const unlockedCount = badges.filter((b) => b.unlocked).length;

  return (
    <InsightsSheetFrame open={open} onClose={onClose} ariaLabel="长期成长档案与数据分析">
      {/* Header */}
      <div className="px-5 pt-2 pb-3 border-b border-light-outline-variant/60 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <span className="font-mono text-[11px] text-light-secondary">
            {playerProfile.name} · {playerProfile.ageGroup}（{playerProfile.age}岁）长期成长档案
          </span>
          <h2 className="font-headline text-2xl font-extrabold text-light-on-surface truncate">
            成长日历与数据分析
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭成长档案"
          className="w-9 h-9 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Segmented Switcher */}
      <div className="px-4 pt-3 pb-2 shrink-0">
        <div
          role="tablist"
          aria-label="成长档案视图"
          className="grid grid-cols-3 p-1 rounded-2xl bg-light-surface-container-high gap-1"
        >
          {(
            [
              { id: 'calendar', label: '打卡日历', icon: Calendar },
              { id: 'trends', label: '成长趋势', icon: TrendingUp },
              { id: 'archive', label: '里程碑与备份', icon: Flag },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                  active
                    ? 'bg-light-primary text-light-on-primary shadow-xs'
                    : 'text-light-on-surface-variant'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-4 pt-2 flex flex-col gap-4 overflow-y-auto ios-scroll">
        {/* ================= TAB 1: CALENDAR & BADGES ================= */}
        {activeTab === 'calendar' ? (
          <>
            {/* 3-Column Lifetime KPI Strip */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col items-center text-center">
                <span className="font-mono text-lg font-bold text-light-secondary tabular-nums">
                  {streakDays} 天
                </span>
                <span className="text-[11px] text-light-on-surface-variant">连续打卡</span>
              </div>
              <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col items-center text-center">
                <span className="font-mono text-lg font-bold text-light-on-surface tabular-nums">
                  {totalMinutesAll} 分
                </span>
                <span className="text-[11px] text-light-on-surface-variant">累计时长</span>
              </div>
              <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col items-center text-center">
                <span className="font-mono text-lg font-bold text-light-primary tabular-nums">
                  {totalSwingsAll}
                </span>
                <span className="text-[11px] text-light-on-surface-variant">累计挥棒</span>
              </div>
            </div>

            {/* Interactive Multi-Month / Multi-Year Calendar */}
            <section
              aria-label="历史月度打卡日历"
              className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    aria-label="上一个月"
                    className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center active:scale-90"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="font-title text-sm text-light-on-surface px-1.5 tabular-nums">
                    {viewYear} 年 {viewMonth + 1} 月
                  </span>
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    aria-label="下一个月"
                    className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center active:scale-90"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                  本月打卡 {monthCheckInCount} 天
                </span>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-light-on-surface-variant font-mono">
                {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
                  <span key={w} className="py-1">
                    {w}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell, idx) => {
                  if (!cell.day || !cell.dateKey) {
                    return <div key={`empty-${idx}`} className="h-9" />;
                  }
                  const record = checkInMap.get(cell.dateKey);
                  const hasPitches = (pitchLogsByDate.get(cell.dateKey)?.length ?? 0) > 0;
                  const isToday = cell.dateKey === todayKey;
                  const isSelected = cell.dateKey === selectedDateKey;
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedDateKey(cell.dateKey!)}
                      className={`h-9 rounded-xl flex flex-col items-center justify-center font-mono text-xs tabular-nums relative transition-all active:scale-95 ${
                        record
                          ? 'bg-light-tertiary-container text-light-on-tertiary-container font-semibold'
                          : isToday
                            ? 'bg-light-primary text-light-on-primary font-semibold'
                            : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                      } ${isSelected ? 'ring-2 ring-light-secondary ring-offset-1' : ''}`}
                    >
                      <span>{cell.day}</span>
                      {record || hasPitches ? (
                        <span className="flex items-center gap-0.5 mt-0.5">
                          {record ? (
                            <span className="w-1 h-1 rounded-full bg-light-on-tertiary-container" />
                          ) : null}
                          {hasPitches ? (
                            <span className="w-1 h-1 rounded-full bg-light-secondary" />
                          ) : null}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Selected Day Inspector */}
              <div className="pt-2.5 mt-1 border-t border-light-outline-variant/60 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-light-on-surface">
                    {formatFullCnDate(selectedDateKey)} 训练详情
                  </span>
                  {selectedDayRecord?.ageGroup ? (
                    <span className="font-mono text-[11px] text-light-on-surface-variant">
                      {selectedDayRecord.ageGroup}
                    </span>
                  ) : null}
                </div>
                {selectedDayRecord || selectedDayPitches.length > 0 || selectedDaySessions.length > 0 ? (
                  <div className="text-xs text-light-on-surface-variant leading-relaxed tabular-nums">
                    {selectedDayRecord
                      ? `训练 ${selectedDayRecord.minutes} 分钟 · 完成 ${selectedDayRecord.drillsCompleted} 项 · 挥棒 ${selectedDayRecord.swings} 次`
                      : '当日无日常打卡'}
                    {selectedDayPitches.length > 0
                      ? ` · 投球 ${selectedDayPitches.reduce((s, p) => s + p.pitches, 0)} 球`
                      : ''}
                    {selectedDaySessions.length > 0
                      ? ` · 录制分析 ${selectedDaySessions.length} 次（最高 ${Math.max(...selectedDaySessions.map((s) => s.score))} 分）`
                      : ''}
                  </div>
                ) : (
                  <p className="text-xs text-light-on-surface-variant">
                    这一天还没有训练记录，可以作为休息恢复日。
                  </p>
                )}
              </div>
            </section>

            {/* Badges */}
            <section aria-label="成长勋章" className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <h3 className="font-headline text-xl font-extrabold text-light-on-surface">
                  成长勋章
                </h3>
                <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                  已解锁 {unlockedCount}/{badges.length}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {badges.map((badge) => {
                  const Icon = badge.icon;
                  return (
                    <div
                      key={badge.id}
                      className={`rounded-2xl border p-3 flex items-center justify-between gap-3 ${
                        badge.unlocked
                          ? 'bg-light-surface-container-lowest border-light-outline-variant'
                          : 'bg-light-surface-container-low/70 border-light-outline-variant/50 opacity-70'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            badge.unlocked
                              ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                              : 'bg-light-surface-container text-light-outline'
                          }`}
                        >
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="font-title text-sm text-light-on-surface truncate">
                            {badge.title}
                          </span>
                          <span className="text-xs text-light-on-surface-variant truncate">
                            {badge.desc}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-mono shrink-0 ${
                          badge.unlocked
                            ? 'text-light-on-tertiary-container font-semibold'
                            : 'text-light-outline'
                        }`}
                      >
                        {badge.unlocked ? '已解锁' : '待达成'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenWeeklyReport();
              }}
              className="w-full min-h-[44px] py-3 rounded-full bg-light-primary text-light-on-primary text-sm font-medium inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>生成家长 / 教练训练周报（{pitchStatus.nextEligibleDateLabel}）</span>
            </button>
          </>
        ) : null}

        {/* ================= TAB 2: MULTI-YEAR GROWTH TRENDS ================= */}
        {activeTab === 'trends' ? (
          <>
            {/* Range Selector */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs text-light-on-surface-variant">
                <BarChart3 className="w-4 h-4 text-light-primary" aria-hidden="true" />
                <span>长期训练曲线（U8 → U14）</span>
              </div>
              <div className="inline-flex p-0.5 rounded-lg bg-light-surface-container-high text-xs">
                {([6, 12] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMonthsRange(m)}
                    className={`px-2.5 py-1 rounded-md font-mono font-medium transition-colors ${
                      monthsRange === m
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    近{m}个月
                  </button>
                ))}
              </div>
            </div>

            {/* Monthly Training Volume Bar Chart */}
            <section className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-title text-sm text-light-on-surface">
                  月度训练时长（分钟）
                </h3>
                <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                  总计 {monthlySeries.reduce((s, x) => s + x.minutes, 0)} 分 ·{' '}
                  {monthlySeries.reduce((s, x) => s + x.swings, 0)} 挥棒
                </span>
              </div>

              <div className="h-32 flex items-end justify-between gap-1.5 pt-2">
                {monthlySeries.map((pt) => {
                  const pct = Math.max(
                    pt.minutes > 0 ? 12 : 4,
                    Math.round((pt.minutes / maxMonthlyMinutes) * 100),
                  );
                  return (
                    <div
                      key={pt.monthKey}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1"
                    >
                      <span className="font-mono text-[10px] text-light-on-surface-variant tabular-nums">
                        {pt.minutes > 0 ? pt.minutes : ''}
                      </span>
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-lg transition-all ${
                            pt.minutes > 0
                              ? 'bg-light-primary'
                              : 'bg-light-surface-container-high'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10px] text-light-on-surface-variant tabular-nums">
                        {pt.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* AI Mechanics Score & Speed Progression */}
            <section className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-title text-sm text-light-on-surface">
                  动作分析评分与挥速走势
                </h3>
                <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                  共 {sessions.length} 次记录
                </span>
              </div>
              {scoreSeries.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  {scoreSeries.slice(-5).map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 text-xs py-1 border-b border-light-outline-variant/40 last:border-b-0"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-medium text-light-on-surface truncate">
                          {s.title}
                        </span>
                        <span className="font-mono text-[10px] text-light-on-surface-variant">
                          {formatSessionTimestamp(s)}
                          {s.ageGroup ? ` · ${s.ageGroup}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                        <span className="font-bold text-light-primary">{s.score} 分</span>
                        {s.speedMph ? (
                          <span className="text-light-secondary">
                            {s.speedMph} MPH
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-light-on-surface-variant">
                  在动作室上传视频后，系统会自动按时间记录你的评分与球速进步曲线。
                </p>
              )}
            </section>

            {/* Annual Pitch Smart Arm-Care Load */}
            <section className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-title text-sm text-light-on-surface">
                  <ShieldCheck className="w-4 h-4 text-[#12803E]" aria-hidden="true" />
                  <span>{today.getFullYear()} 年度护臂投球总账</span>
                </span>
                <span className="font-mono text-xs font-bold text-light-on-surface tabular-nums">
                  {pitchStatus.yearlyPitchTotal} / {pitchStatus.ageSpec.annualSafeCeiling} 球
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    annualPitchPct >= 85
                      ? 'bg-[#DC2626]'
                      : annualPitchPct >= 60
                        ? 'bg-[#D97706]'
                        : 'bg-[#12803E]'
                  }`}
                  style={{ width: `${Math.max(4, annualPitchPct)}%` }}
                />
              </div>
              <p className="text-[11px] text-light-on-surface-variant leading-relaxed">
                当前匹配 {pitchStatus.ageSpec.ageRangeLabel} 标准：近 7 天 {pitchStatus.weeklyPitchTotal} 球 · 近 30 天 {pitchStatus.monthlyPitchTotal} 球。{pitchStatus.ageSpec.offspeedAdvice}
              </p>
            </section>

            {/* Historical Stat Snapshot Comparison (U10 -> U12) */}
            <section className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-title text-sm text-light-on-surface">
                    阶段能力卡对比（跨赛季成长）
                  </h3>
                  <p className="text-[11px] text-light-on-surface-variant">
                    每季度或升组时存一张快照，对比“以前的我 vs 现在的我”
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSnapFormOpen((v) => !v)}
                  className="px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary text-xs font-medium shrink-0 inline-flex items-center gap-1 active:scale-95"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{snapFormOpen ? '收起' : '存当前快照'}</span>
                </button>
              </div>

              {snapFormOpen ? (
                <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col gap-2">
                  <input
                    type="text"
                    value={snapLabel}
                    onChange={(e) => setSnapLabel(e.target.value)}
                    placeholder="快照名称，如：2026冬训结束 · U10"
                    className="w-full min-h-[38px] px-3 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={snapBatSpec}
                      onChange={(e) => setSnapBatSpec(e.target.value)}
                      placeholder="球棒规格，如 29寸/-10"
                      className="min-h-[38px] px-3 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-xs"
                    />
                    <input
                      type="text"
                      value={snapNote}
                      onChange={(e) => setSnapNote(e.target.value)}
                      placeholder="一句话备注（选填）"
                      className="min-h-[38px] px-3 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSaveStatSnapshot({
                        label:
                          snapLabel.trim() ||
                          `${today.getFullYear()}年${today.getMonth() + 1}月 · ${playerProfile.ageGroup}`,
                        batSpec: snapBatSpec.trim() || undefined,
                        note: snapNote.trim() || undefined,
                      });
                      setSnapNote('');
                      setSnapFormOpen(false);
                    }}
                    className="w-full min-h-[38px] rounded-full bg-light-secondary-container text-light-on-secondary-container text-xs font-semibold active:scale-95"
                  >
                    保存今天的能力与体格快照（OVR {ratings.ovr} · {playerProfile.heightCm}cm）
                  </button>
                </div>
              ) : null}

              {statSnapshots.length > 0 && activeCompareSnap ? (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center gap-1.5 overflow-x-auto ios-scroll pb-0.5">
                    {statSnapshots.map((snap) => (
                      <button
                        key={snap.id}
                        type="button"
                        onClick={() => setCompareSnapId(snap.id)}
                        className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                          activeCompareSnap.id === snap.id
                            ? 'bg-light-primary text-light-on-primary'
                            : 'bg-light-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {snap.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs bg-light-surface-container-low rounded-xl p-2.5">
                    <div>
                      <div className="text-[10px] text-light-on-surface-variant">OVR 变化</div>
                      <div className="font-bold text-light-on-surface tabular-nums">
                        {activeCompareSnap.ovr} → {ratings.ovr}
                        <span
                          className={
                            ratings.ovr - activeCompareSnap.ovr >= 0
                              ? ' text-[#12803E]'
                              : ' text-light-secondary'
                          }
                        >
                          {' '}
                          ({ratings.ovr - activeCompareSnap.ovr >= 0 ? '+' : ''}
                          {ratings.ovr - activeCompareSnap.ovr})
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-light-on-surface-variant">身高成长</div>
                      <div className="font-bold text-light-on-surface tabular-nums">
                        {activeCompareSnap.heightCm} → {playerProfile.heightCm}cm
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-light-on-surface-variant">器材 / 组别</div>
                      <div className="font-bold text-light-on-surface truncate">
                        {activeCompareSnap.batSpec || activeCompareSnap.ageGroup}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                    {ratings.stats.map((st) => {
                      const prevVal = activeCompareSnap.stats[st.key];
                      const diff = st.total - prevVal;
                      return (
                        <div
                          key={st.key}
                          className="flex items-center justify-between text-xs font-mono tabular-nums"
                        >
                          <span className="text-light-on-surface-variant font-sans">
                            {st.label}
                          </span>
                          <span>
                            {prevVal} → <strong className="text-light-on-surface">{st.total}</strong>
                            <span
                              className={
                                diff >= 0 ? ' text-[#12803E]' : ' text-light-secondary'
                              }
                            >
                              {' '}
                              {diff >= 0 ? `+${diff}` : diff}
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </section>
          </>
        ) : null}

        {/* ================= TAB 3: MILESTONE TIMELINE & BACKUP ================= */}
        {activeTab === 'archive' ? (
          <>
            {/* Milestone Timeline */}
            <section className="flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-headline text-xl font-extrabold text-light-on-surface">
                  成长里程碑时间轴
                </h3>
                <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                  {milestoneSessions.length} 个珍藏时刻
                </span>
              </div>

              {milestoneSessions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-light-outline-variant p-4 text-center text-xs text-light-on-surface-variant">
                  在「动作室」左滑任意视频分析记录标记「里程碑」，就会按年份永久记录在这里。
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {milestoneSessions.map((ms) => (
                    <article
                      key={ms.id}
                      className="rounded-2xl bg-light-surface-container-lowest border border-[#F59E0B]/55 p-3.5 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-light-on-surface-variant">
                        <span className="text-[#B45309] font-semibold">
                          {ms.dateKey ? formatFullCnDate(ms.dateKey) : ms.timestamp}
                          {ms.ageGroup ? ` · ${ms.ageGroup}` : ''}
                        </span>
                        <span className="tabular-nums">
                          {ms.score} 分{ms.speedMph ? ` · ${ms.speedMph} MPH` : ''}
                        </span>
                      </div>
                      <h4 className="font-title text-sm text-light-on-surface">
                        {ms.title}
                      </h4>
                      <p className="text-xs text-light-on-surface-variant leading-relaxed">
                        {ms.notes}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Multi-Cloud (Google Real-Time Sync + iCloud Drive) & Local Backup */}
            <section className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-4 flex flex-col gap-3">
              <div className="flex flex-col gap-0.5">
                <h3 className="font-title text-sm text-light-on-surface">
                  Google 实时同步与 iCloud 云盘备份
                </h3>
                <p className="text-xs text-light-on-surface-variant leading-relaxed">
                  本地已保存 U10→U12 多年完整数据（含头像与能力快照）。开启 Google 账号可全自动实时同步，也可一键存入 iPhone 的 iCloud 云盘做双保险。
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (googleConnected && onForceGoogleSync) {
                      const ok = await onForceGoogleSync();
                      setBackupNotice(
                        ok
                          ? {
                              tone: 'ok',
                              text: '已将最新 U10→U12 档案与头像同步至 Google 云端！',
                            }
                          : {
                              tone: 'err',
                              text: 'Google 同步暂未完成，您的记录已安全保存在本机，请稍后重试。',
                            },
                      );
                    } else if (oneDrive?.connected && onBackupOneDriveNow) {
                      const res = await onBackupOneDriveNow();
                      setBackupNotice({
                        tone: res.ok ? 'ok' : 'err',
                        text: res.message,
                      });
                    } else if (onOpenCloudSettings) {
                      onClose();
                      onOpenCloudSettings();
                    }
                  }}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform ${
                    googleConnected
                      ? 'bg-[#12803E] text-white'
                      : 'bg-[#1C2D4A] text-white'
                  }`}
                >
                  <Cloud className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {googleConnected
                      ? googleSyncStatus === 'syncing'
                        ? 'Google 同步中...'
                        : '立即同步 Google'
                      : '绑定 Google 自动同步'}
                  </span>
                </button>

                {onBackupToICloud ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await onBackupToICloud();
                      setBackupNotice({
                        tone: res.ok ? 'ok' : 'err',
                        text: res.message,
                      });
                    }}
                    className="min-h-[44px] px-3 py-2.5 rounded-xl bg-light-primary text-light-on-primary text-xs font-medium inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                  >
                    <Share className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>存入 iCloud 云盘</span>
                  </button>
                ) : null}
              </div>

              {lastGoogleSyncAt || lastIcloudBackupAt ? (
                <p className="text-[11px] font-mono text-light-on-surface-variant tabular-nums">
                  {lastGoogleSyncAt
                    ? `Google 上次同步：${new Date(lastGoogleSyncAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
                    : ''}
                  {lastGoogleSyncAt && lastIcloudBackupAt ? ' · ' : ''}
                  {lastIcloudBackupAt
                    ? `iCloud 上次备份：${new Date(lastIcloudBackupAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
                    : ''}
                </p>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onExportJsonBackup();
                    setBackupNotice({
                      tone: 'ok',
                      text: '完整成长档案 JSON 已下载，请妥善保存到手机文件或网盘。',
                    });
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-light-surface-container text-light-on-surface text-xs font-medium inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>下载 JSON 文件</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-light-surface-container text-light-on-surface text-xs font-medium inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>导出 CSV 表格</span>
                </button>
              </div>

              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-dashed border-light-outline-variant text-xs font-medium text-light-on-surface-variant inline-flex items-center justify-center gap-1.5 active:bg-light-surface-container-low"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>从 iCloud 云盘或本地 JSON 文件恢复档案</span>
              </button>

              {backupNotice ? (
                <p
                  role="status"
                  className={`text-xs px-3 py-2 rounded-xl border ${
                    backupNotice.tone === 'ok'
                      ? 'bg-[#EDF8F1] border-[#BBE5CB] text-[#115E30]'
                      : 'bg-[#FFF2F0] border-[#F5C2C0] text-[#931F0E]'
                  }`}
                >
                  {backupNotice.text}
                </p>
              ) : null}
            </section>
          </>
        ) : null}
      </div>
    </InsightsSheetFrame>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Parent / Coach Weekly Summary Report Sheet                              */
/* -------------------------------------------------------------------------- */

interface WeeklyReportSheetProps {
  open: boolean;
  onClose: () => void;
  playerProfile: PlayerProfile;
  drills: DailyDrill[];
  checkIns: TrainingCheckIn[];
  streakDays: number;
  pitchLogs: PitchLogEntry[];
  findings: FormFinding[];
  rules: BaseballRule[];
  sessions: RecordedSession[];
}

export function WeeklyReportSheet({
  open,
  onClose,
  playerProfile,
  drills,
  checkIns,
  streakDays,
  pitchLogs,
  findings,
  rules,
  sessions,
}: WeeklyReportSheetProps) {
  const [copied, setCopied] = useState(false);

  const todayKey = toLocalDateKey();
  const pitchStatus = computePitchSmartStatus(
    pitchLogs,
    todayKey,
    playerProfile.ageGroup || playerProfile.age,
  );
  const completedDrills = drills.filter((d) => d.done);
  const baseballDrills = drills.filter((d) => d.category === 'baseball');
  const physicalDrills = drills.filter((d) => d.category === 'physical');
  const weeklyMinutes = checkIns.slice(-7).reduce((s, c) => s + c.minutes, 0);
  const weeklySwings = checkIns.slice(-7).reduce((s, c) => s + c.swings, 0);
  const masteredRules = rules.filter((r) => r.mastered).length;
  const topNeedsWork = findings.find((f) => f.status === 'needs-work');
  const topStrength = findings.find((f) => f.status === 'strength');
  const latestSession = sessions[0];

  const reportPlainText = useMemo(() => {
    const lines = [
      `【${playerProfile.clubName || '钻石棒球俱乐部'} · ${playerProfile.name}（${playerProfile.ageGroup}）本周训练周报】`,
      `日期：${formatShortCnDate(todayKey)} · 连续打卡 ${streakDays} 天`,
      `------------------------`,
      `1. 本周训练量：累计 ${weeklyMinutes} 分钟 · 挥棒约 ${weeklySwings} 次`,
      `2. 今日计划：棒球专项 ${baseballDrills.length} 项 + 体能素质 ${physicalDrills.length} 项（已完成 ${completedDrills.length}/${drills.length} 项）`,
      `3. 护臂投球（Pitch Smart ${pitchStatus.ageSpec.ageGroup}）：近 7 天共投 ${pitchStatus.weeklyPitchTotal} 球 · 本年累计 ${pitchStatus.yearlyPitchTotal} 球 · ${pitchStatus.statusHeadline}`,
      `4. 动作分析室：最近评分 ${latestSession?.score ?? 84} 分${topNeedsWork ? `，重点改进：${topNeedsWork.title}` : ''}${topStrength ? `，保持优势：${topStrength.title}` : ''}`,
      `5. 棒球规则掌握：本批已掌握 ${masteredRules}/${rules.length} 条规则`,
    ];
    return lines.join('\n');
  }, [
    playerProfile.clubName,
    playerProfile.name,
    playerProfile.ageGroup,
    todayKey,
    streakDays,
    weeklyMinutes,
    weeklySwings,
    baseballDrills.length,
    physicalDrills.length,
    completedDrills.length,
    drills.length,
    pitchStatus.ageSpec.ageGroup,
    pitchStatus.weeklyPitchTotal,
    pitchStatus.yearlyPitchTotal,
    pitchStatus.statusHeadline,
    latestSession?.score,
    topNeedsWork,
    topStrength,
    masteredRules,
    rules.length,
  ]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportPlainText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <InsightsSheetFrame open={open} onClose={onClose} ariaLabel="家长与教练训练周报">
      <div className="px-5 pt-2 pb-3 border-b border-light-outline-variant/60 flex items-center justify-between gap-2">
        <div>
          <span className="font-mono text-[11px] text-light-secondary">
            家长 / 教练简报 · {formatShortCnDate(todayKey)}
          </span>
          <h2 className="font-headline text-2xl font-extrabold text-light-on-surface">
            本周训练周报
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭周报"
          className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3.5 overflow-y-auto ios-scroll">
        {/* Highlight Banner */}
        <div className="rounded-2xl bg-light-primary-container text-light-on-primary p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-title text-sm">
              {playerProfile.name}（{playerProfile.ageGroup} · {playerProfile.age} 岁）
            </span>
            <span className="font-mono text-xs text-blaze tabular-nums">
              连续 {streakDays} 天
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="rounded-xl bg-white/10 p-2.5 flex flex-col">
              <span className="font-mono text-base font-bold tabular-nums">
                {weeklyMinutes}分
              </span>
              <span className="text-[11px] text-white/70">近7天训练</span>
            </div>
            <div className="rounded-xl bg-white/10 p-2.5 flex flex-col">
              <span className="font-mono text-base font-bold tabular-nums">
                {weeklySwings}次
              </span>
              <span className="text-[11px] text-white/70">挥棒累计</span>
            </div>
            <div className="rounded-xl bg-white/10 p-2.5 flex flex-col">
              <span className="font-mono text-base font-bold tabular-nums">
                {pitchStatus.weeklyPitchTotal}球
              </span>
              <span className="text-[11px] text-white/70">7天投球数</span>
            </div>
          </div>
        </div>

        {/* Arm Care Summary */}
        <div
          className={`rounded-2xl border p-3.5 flex flex-col gap-1 ${
            pitchStatus.canPitchToday
              ? 'bg-[#EDF8F1] border-[#BBE5CB] text-[#115E30]'
              : 'bg-[#FFF2F0] border-[#F5C2C0] text-[#931F0E]'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Pitch Smart ({pitchStatus.ageSpec.ageGroup}) 护臂状态</span>
            <span className="font-mono">{pitchStatus.nextEligibleDateLabel}</span>
          </div>
          <p className="text-xs leading-relaxed">{pitchStatus.statusDetail}</p>
        </div>

        {/* Drills & Mechanics Summary */}
        <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-title text-light-on-surface">今日训练构成</span>
            <span className="font-mono text-light-on-surface-variant tabular-nums">
              完成 {completedDrills.length}/{drills.length} 项
            </span>
          </div>
          <p className="text-xs text-light-on-surface-variant leading-relaxed">
            棒球专项 {baseballDrills.length} 项 · 体能素质 {physicalDrills.length} 项 · 规则掌握 {masteredRules}/{rules.length} 条。
          </p>
          {topNeedsWork ? (
            <div className="pt-1 border-t border-light-outline-variant/60 text-xs text-light-on-surface">
              <span className="text-light-secondary font-medium">动作室重点改进：</span>
              <span>{topNeedsWork.title}</span>
            </div>
          ) : null}
          {topStrength ? (
            <div className="text-xs text-light-on-surface">
              <span className="text-light-on-tertiary-container font-medium">动作室优势保持：</span>
              <span>{topStrength.title}</span>
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="w-full min-h-[46px] py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium inline-flex items-center justify-center gap-2 active:scale-95 transition-transform"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>已复制周报，可直接粘贴发给教练/家长</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" aria-hidden="true" />
              <span>一键复制周报文本（微信 / 短信）</span>
            </>
          )}
        </button>
      </div>
    </InsightsSheetFrame>
  );
}
