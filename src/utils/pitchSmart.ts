import type { PitchLogEntry, RecordedSession, TrainingCheckIn } from '../types';

export interface AgePitchSmartSpec {
  ageGroup: 'U8' | 'U10' | 'U12' | 'U14';
  ageRangeLabel: string;
  dailyMax: number;
  recommendedPracticeCap: number;
  capOptions: readonly [number, number, number];
  annualSafeCeiling: number;
  restSummary: string;
  offspeedAdvice: string;
}

export interface PitchSmartStatus {
  ageSpec: AgePitchSmartSpec;
  canPitchToday: boolean;
  restDaysRemaining: number;
  requiredRestDays: number;
  lastLog: PitchLogEntry | null;
  nextEligibleDateLabel: string;
  weeklyPitchTotal: number;
  monthlyPitchTotal: number;
  yearlyPitchTotal: number;
  statusHeadline: string;
  statusDetail: string;
}

/**
 * Official MLB / USA Baseball Pitch Smart guidelines from U8 through U14.
 */
export function resolveAgePitchSmartSpec(
  ageOrGroup?: number | string,
): AgePitchSmartSpec {
  let group: 'U8' | 'U10' | 'U12' | 'U14' = 'U10';

  if (typeof ageOrGroup === 'number' && Number.isFinite(ageOrGroup)) {
    if (ageOrGroup <= 8) group = 'U8';
    else if (ageOrGroup <= 10) group = 'U10';
    else if (ageOrGroup <= 12) group = 'U12';
    else group = 'U14';
  } else if (typeof ageOrGroup === 'string') {
    const upper = ageOrGroup.toUpperCase();
    if (upper.includes('8')) group = 'U8';
    else if (upper.includes('12')) group = 'U12';
    else if (upper.includes('14') || upper.includes('13') || upper.includes('15')) {
      group = 'U14';
    } else {
      group = 'U10';
    }
  }

  switch (group) {
    case 'U8':
      return {
        ageGroup: 'U8',
        ageRangeLabel: '7–8 岁 (U8)',
        dailyMax: 50,
        recommendedPracticeCap: 30,
        capOptions: [15, 25, 35],
        annualSafeCeiling: 600,
        restSummary: 'U8：21-35球休1天 · 36-50球休2天（单日上限50球）',
        offspeedAdvice: '仅练四缝线直球与轻松传接，绝对不投曲球或滑球。',
      };
    case 'U12':
      return {
        ageGroup: 'U12',
        ageRangeLabel: '11–12 岁 (U12)',
        dailyMax: 85,
        recommendedPracticeCap: 45,
        capOptions: [25, 45, 65],
        annualSafeCeiling: 1000,
        restSummary: 'U12：21-35球休1天 · 36-50球休2天 · 51-65球休3天 · 66+球休4天',
        offspeedAdvice: '主练四缝线/二缝线直球与变速球控球，重点保护手肘生长板。',
      };
    case 'U14':
      return {
        ageGroup: 'U14',
        ageRangeLabel: '13–14 岁 (U14)',
        dailyMax: 95,
        recommendedPracticeCap: 55,
        capOptions: [35, 55, 75],
        annualSafeCeiling: 1200,
        restSummary: 'U14：21-35球休1天 · 36-50球休2天 · 51-65球休3天 · 66+球休4天',
        offspeedAdvice: '保持规范下盘发力链，循序练习变化球并严守赛后强制休臂天数。',
      };
    case 'U10':
    default:
      return {
        ageGroup: 'U10',
        ageRangeLabel: '9–10 岁 (U10)',
        dailyMax: 75,
        recommendedPracticeCap: 35,
        capOptions: [20, 35, 50],
        annualSafeCeiling: 850,
        restSummary: 'U10：21-35球休1天 · 36-50球休2天 · 51-65球休3天 · 66+球休4天',
        offspeedAdvice: '主练四缝线直球与简单变速球，12岁前避免过早投曲球/滑球。',
      };
  }
}

export function getRequiredRestDaysForAge(
  pitches: number,
  ageOrGroup?: number | string,
): number {
  if (pitches <= 0) return 0;
  const spec = resolveAgePitchSmartSpec(ageOrGroup);
  if (pitches <= 20) return 0;
  if (pitches <= 35) return 1;
  if (pitches <= 50) return 2;
  if (spec.ageGroup === 'U8') return 3;
  if (pitches <= 65) return 3;
  return 4;
}

/** Backwards-compatible alias */
export function getRequiredRestDaysU10(pitches: number): number {
  return getRequiredRestDaysForAge(pitches, 'U10');
}

export function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetweenDateKeys(olderKey: string, newerKey: string): number {
  const [oy, om, od] = olderKey.split('-').map(Number);
  const [ny, nm, nd] = newerKey.split('-').map(Number);
  const olderUtc = Date.UTC(oy, (om || 1) - 1, od || 1);
  const newerUtc = Date.UTC(ny, (nm || 1) - 1, nd || 1);
  return Math.max(0, Math.round((newerUtc - olderUtc) / (24 * 60 * 60 * 1000)));
}

export function formatShortCnDate(dateKey: string): string {
  const [, m, d] = dateKey.split('-').map(Number);
  return `${m}月${d}日`;
}

export function formatFullCnDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return toLocalDateKey(dt);
}

/**
 * Formats a RecordedSession's timestamp dynamically based on real createdAtMs / dateKey
 * so records stay accurate across months and years (U10 -> U12).
 */
export function formatSessionTimestamp(
  session: Pick<RecordedSession, 'timestamp' | 'createdAtMs' | 'dateKey'>,
  now: Date = new Date(),
): string {
  const todayKey = toLocalDateKey(now);
  const dateKey =
    session.dateKey ||
    (typeof session.createdAtMs === 'number'
      ? toLocalDateKey(new Date(session.createdAtMs))
      : null);

  if (!dateKey) {
    return session.timestamp;
  }

  const diffDays = daysBetweenDateKeys(dateKey, todayKey);
  const timeSuffix =
    typeof session.createdAtMs === 'number'
      ? ` ${String(new Date(session.createdAtMs).getHours()).padStart(2, '0')}:${String(
          new Date(session.createdAtMs).getMinutes(),
        ).padStart(2, '0')}`
      : '';

  if (diffDays === 0) return `今天${timeSuffix}`;
  if (diffDays === 1) return `昨天${timeSuffix}`;
  if (diffDays <= 6) return `${diffDays} 天前 · ${formatShortCnDate(dateKey)}`;
  return formatFullCnDate(dateKey);
}

/**
 * Computes TRUE consecutive calendar-day training streak ending today (or yesterday if
 * the user hasn't trained yet today).
 */
export function computeTrueStreakDays(
  checkIns: TrainingCheckIn[],
  todayKey: string = toLocalDateKey(),
): number {
  const activeDates = new Set(
    checkIns
      .filter((c) => c.minutes > 0 || c.drillsCompleted > 0 || c.swings > 0 || c.pitches > 0)
      .map((c) => c.dateKey),
  );
  if (activeDates.size === 0) return 0;

  let cursor = activeDates.has(todayKey) ? todayKey : addDaysToDateKey(todayKey, -1);
  if (!activeDates.has(cursor)) return 0;

  let streak = 0;
  while (activeDates.has(cursor)) {
    streak += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }
  return streak;
}

export function computePitchSmartStatus(
  logs: PitchLogEntry[],
  todayKey: string = toLocalDateKey(),
  ageOrGroup?: number | string,
): PitchSmartStatus {
  const ageSpec = resolveAgePitchSmartSpec(ageOrGroup);
  const sorted = [...logs].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  const currentYear = todayKey.slice(0, 4);

  const weeklyPitchTotal = sorted
    .filter((log) => daysBetweenDateKeys(log.dateKey, todayKey) <= 6)
    .reduce((sum, log) => sum + log.pitches, 0);

  const monthlyPitchTotal = sorted
    .filter((log) => daysBetweenDateKeys(log.dateKey, todayKey) <= 29)
    .reduce((sum, log) => sum + log.pitches, 0);

  const yearlyPitchTotal = sorted
    .filter((log) => log.dateKey.startsWith(currentYear))
    .reduce((sum, log) => sum + log.pitches, 0);

  if (sorted.length === 0) {
    return {
      ageSpec,
      canPitchToday: true,
      restDaysRemaining: 0,
      requiredRestDays: 0,
      lastLog: null,
      nextEligibleDateLabel: '今天可投球',
      weeklyPitchTotal: 0,
      monthlyPitchTotal: 0,
      yearlyPitchTotal: 0,
      statusHeadline: '手臂状态良好 · 今日可投球',
      statusDetail: `符合 ${ageSpec.ageRangeLabel} Pitch Smart 护臂标准，单日比赛上限 ${ageSpec.dailyMax} 球，平时牛棚建议不超过 ${ageSpec.recommendedPracticeCap} 球。`,
    };
  }

  const lastDate = sorted[0].dateKey;
  const sameDayPitches = sorted
    .filter((l) => l.dateKey === lastDate)
    .reduce((sum, l) => sum + l.pitches, 0);

  const requiredRestDays = getRequiredRestDaysForAge(sameDayPitches, ageSpec.ageGroup);
  const daysElapsed = daysBetweenDateKeys(lastDate, todayKey);
  const minElapsedToPitch = requiredRestDays === 0 ? 0 : requiredRestDays + 1;
  const restDaysRemaining = Math.max(0, minElapsedToPitch - daysElapsed);
  const canPitchToday = restDaysRemaining === 0;
  const nextEligibleKey = addDaysToDateKey(lastDate, minElapsedToPitch);

  if (!canPitchToday) {
    return {
      ageSpec,
      canPitchToday: false,
      restDaysRemaining,
      requiredRestDays,
      lastLog: sorted[0],
      nextEligibleDateLabel: `${formatShortCnDate(nextEligibleKey)}恢复投球`,
      weeklyPitchTotal,
      monthlyPitchTotal,
      yearlyPitchTotal,
      statusHeadline: `护臂强制休息中 · 还需休息 ${restDaysRemaining} 天`,
      statusDetail: `${formatShortCnDate(lastDate)} 累计投出 ${sameDayPitches} 球，按 ${ageSpec.ageGroup} 标准需满 ${requiredRestDays} 天恢复期，建议今天只做打击、体能或毛巾空挥。`,
    };
  }

  return {
    ageSpec,
    canPitchToday: true,
    restDaysRemaining: 0,
    requiredRestDays,
    lastLog: sorted[0],
    nextEligibleDateLabel: '今天可投球',
    weeklyPitchTotal,
    monthlyPitchTotal,
    yearlyPitchTotal,
    statusHeadline: '手臂已恢复 · 今日可安全投球',
    statusDetail: `上次 ${formatShortCnDate(lastDate)} 投出 ${sameDayPitches} 球，已满足 ${ageSpec.ageGroup} 休息要求；近 7 天 ${weeklyPitchTotal} 球，本年累计 ${yearlyPitchTotal} 球。`,
  };
}
