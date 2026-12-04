import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Calendar,
  Check,
  Copy,
  FileText,
  Flame,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type {
  BaseballRule,
  DailyDrill,
  FormFinding,
  PitchLogEntry,
  RecordedSession,
  TrainingCheckIn,
} from '../types';
import {
  computePitchSmartStatus,
  formatShortCnDate,
  toLocalDateKey,
} from '../utils/pitchSmart';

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
            className="w-full rounded-t-[28px] overflow-hidden flex flex-col max-h-[88%] safe-pb bg-light-surface-container-lowest text-light-on-surface"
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
/* 1. Training Check-In Calendar & Youth Baseball Badges Sheet                */
/* -------------------------------------------------------------------------- */

interface TrainingCalendarSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenWeeklyReport: () => void;
  checkIns: TrainingCheckIn[];
  streakDays: number;
  pitchLogs: PitchLogEntry[];
  rules: BaseballRule[];
  sessions: RecordedSession[];
  savedProCount: number;
}

export function TrainingCalendarSheet({
  open,
  onClose,
  onOpenWeeklyReport,
  checkIns,
  streakDays,
  pitchLogs,
  rules,
  sessions,
  savedProCount,
}: TrainingCalendarSheetProps) {
  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const year = today.getFullYear();
  const month = today.getMonth();

  const checkInMap = useMemo(() => {
    const map = new Map<string, TrainingCheckIn>();
    for (const entry of checkIns) {
      map.set(entry.dateKey, entry);
    }
    return map;
  }, [checkIns]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Monday-first grid offset (0 = Mon .. 6 = Sun)
    const startOffset = (firstDay.getDay() + 6) % 7;
    const cells: { day: number | null; dateKey: string | null }[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ day: null, dateKey: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, dateKey: key });
    }
    return cells;
  }, [year, month]);

  const totalMinutes = checkIns.reduce((sum, c) => sum + c.minutes, 0);
  const totalSwings = checkIns.reduce((sum, c) => sum + c.swings, 0);
  const pitchStatus = computePitchSmartStatus(pitchLogs, todayKey);
  const masteredRulesCount = rules.filter((r) => r.mastered).length;
  const aiSessionCount = sessions.filter((s) => s.aiPowered).length;

  const badges = [
    {
      id: 'streak-7',
      title: '7 天连胜火焰',
      desc: `已连续训练 ${streakDays} 天`,
      unlocked: streakDays >= 7,
      icon: Flame,
    },
    {
      id: 'arm-guardian',
      title: '护臂小卫士',
      desc: '遵守 U10 Pitch Smart 休息准则',
      unlocked: pitchLogs.length >= 1,
      icon: ShieldCheck,
    },
    {
      id: 'rule-pro',
      title: '规则小博士',
      desc: `已掌握 ${masteredRulesCount}/${rules.length} 条棒球规则`,
      unlocked: masteredRulesCount >= 2,
      icon: Trophy,
    },
    {
      id: 'ai-pioneer',
      title: '动作分析先锋',
      desc: aiSessionCount > 0 ? `已完成 ${aiSessionCount} 次 AI 动作诊断` : '上传或录制 1 次真实 AI 分析解锁',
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
    <InsightsSheetFrame open={open} onClose={onClose} ariaLabel="训练日历与勋章">
      <div className="px-5 pt-2 pb-3 border-b border-light-outline-variant/60 flex items-center justify-between gap-2">
        <div>
          <span className="font-mono text-[11px] text-light-secondary">
            {year} 年 {month + 1} 月 · Leo 成长档案
          </span>
          <h2 className="font-headline text-2xl font-extrabold text-light-on-surface">
            打卡日历与勋章
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭日历"
          className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 flex flex-col gap-4 overflow-y-auto ios-scroll">
        {/* 3-Column KPI Strip */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col items-center text-center">
            <span className="font-mono text-lg font-bold text-light-secondary tabular-nums">
              {streakDays} 天
            </span>
            <span className="text-[11px] text-light-on-surface-variant">连续打卡</span>
          </div>
          <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col items-center text-center">
            <span className="font-mono text-lg font-bold text-light-on-surface tabular-nums">
              {totalMinutes} 分
            </span>
            <span className="text-[11px] text-light-on-surface-variant">近期总时长</span>
          </div>
          <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col items-center text-center">
            <span className="font-mono text-lg font-bold text-light-primary tabular-nums">
              {totalSwings}
            </span>
            <span className="text-[11px] text-light-on-surface-variant">累计挥棒</span>
          </div>
        </div>

        {/* Monthly Calendar Card */}
        <section
          aria-label="本月打卡日历"
          className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-title text-sm text-light-on-surface">
              <Calendar className="w-4 h-4 text-light-primary" aria-hidden="true" />
              <span>{month + 1} 月训练打卡</span>
            </span>
            <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
              已打卡 {checkIns.length} 天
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
              const isToday = cell.dateKey === todayKey;
              return (
                <div
                  key={cell.dateKey}
                  className={`h-9 rounded-xl flex flex-col items-center justify-center font-mono text-xs tabular-nums relative ${
                    record
                      ? 'bg-light-tertiary-container text-light-on-tertiary-container font-semibold'
                      : isToday
                        ? 'bg-light-primary text-light-on-primary font-semibold'
                        : 'text-light-on-surface-variant'
                  } ${isToday && record ? 'ring-2 ring-light-primary ring-offset-1' : ''}`}
                >
                  <span>{cell.day}</span>
                  {record ? (
                    <span className="w-1 h-1 rounded-full bg-light-on-tertiary-container mt-0.5" />
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* Badges List */}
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
  const pitchStatus = computePitchSmartStatus(pitchLogs, todayKey);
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
      `【钻石棒球俱乐部 · Leo 本周训练周报】`,
      `日期：${formatShortCnDate(todayKey)} · 连续打卡 ${streakDays} 天`,
      `------------------------`,
      `1. 本周训练量：累计 ${weeklyMinutes} 分钟 · 挥棒约 ${weeklySwings} 次`,
      `2. 今日计划：棒球专项 ${baseballDrills.length} 项 + 体能素质 ${physicalDrills.length} 项（已完成 ${completedDrills.length}/${drills.length} 项）`,
      `3. 护臂投球（Pitch Smart U10）：近 7 天共投 ${pitchStatus.weeklyPitchTotal} 球 · ${pitchStatus.statusHeadline}`,
      `4. 动作分析室：最近评分 ${latestSession?.score ?? 84} 分${topNeedsWork ? `，重点改进：${topNeedsWork.title}` : ''}${topStrength ? `，保持优势：${topStrength.title}` : ''}`,
      `5. 棒球规则掌握：已掌握 ${masteredRules}/${rules.length} 条规则`,
    ];
    return lines.join('\n');
  }, [
    todayKey,
    streakDays,
    weeklyMinutes,
    weeklySwings,
    baseballDrills.length,
    physicalDrills.length,
    completedDrills.length,
    drills.length,
    pitchStatus.weeklyPitchTotal,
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
            <span className="font-title text-sm">Leo（U10 少儿组）</span>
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
            <span>Pitch Smart 护臂状态</span>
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
