import type { PitchLogEntry } from '../types';

export interface PitchSmartStatus {
  canPitchToday: boolean;
  restDaysRemaining: number;
  requiredRestDays: number;
  lastLog: PitchLogEntry | null;
  nextEligibleDateLabel: string;
  weeklyPitchTotal: number;
  statusHeadline: string;
  statusDetail: string;
}

/**
 * Official MLB / USA Baseball Pitch Smart guidelines for ages 9–10 (U10).
 */
export function getRequiredRestDaysU10(pitches: number): number {
  if (pitches <= 0) return 0;
  if (pitches <= 20) return 0;
  if (pitches <= 35) return 1;
  if (pitches <= 50) return 2;
  if (pitches <= 65) return 3;
  return 4;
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

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return toLocalDateKey(dt);
}

export function computePitchSmartStatus(
  logs: PitchLogEntry[],
  todayKey: string = toLocalDateKey(),
): PitchSmartStatus {
  const sorted = [...logs].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  const weeklyPitchTotal = sorted
    .filter((log) => daysBetweenDateKeys(log.dateKey, todayKey) <= 6)
    .reduce((sum, log) => sum + log.pitches, 0);

  if (sorted.length === 0) {
    return {
      canPitchToday: true,
      restDaysRemaining: 0,
      requiredRestDays: 0,
      lastLog: null,
      nextEligibleDateLabel: '今天可投球',
      weeklyPitchTotal: 0,
      statusHeadline: '手臂状态良好 · 今日可投球',
      statusDetail: '符合 U10 Pitch Smart 护臂标准，单日建议不超过 50 球。',
    };
  }

  // Group pitches by the same calendar day for official daily rest rule
  const lastDate = sorted[0].dateKey;
  const sameDayPitches = sorted
    .filter((l) => l.dateKey === lastDate)
    .reduce((sum, l) => sum + l.pitches, 0);

  const requiredRestDays = getRequiredRestDaysU10(sameDayPitches);
  // Official rule: 1 full calendar day of rest after a pitching day means eligible on date + requiredRestDays + 1
  const daysElapsed = daysBetweenDateKeys(lastDate, todayKey);
  const minElapsedToPitch = requiredRestDays === 0 ? 0 : requiredRestDays + 1;
  const restDaysRemaining = Math.max(0, minElapsedToPitch - daysElapsed);
  const canPitchToday = restDaysRemaining === 0;
  const nextEligibleKey = addDaysToDateKey(lastDate, minElapsedToPitch);

  if (!canPitchToday) {
    return {
      canPitchToday: false,
      restDaysRemaining,
      requiredRestDays,
      lastLog: sorted[0],
      nextEligibleDateLabel: `${formatShortCnDate(nextEligibleKey)}恢复投球`,
      weeklyPitchTotal,
      statusHeadline: `护臂强制休息中 · 还需休息 ${restDaysRemaining} 天`,
      statusDetail: `${formatShortCnDate(lastDate)} 累计投出 ${sameDayPitches} 球，按 U10 标准需满 ${requiredRestDays} 天恢复期，建议今天只做打击、体能或毛巾空挥。`,
    };
  }

  return {
    canPitchToday: true,
    restDaysRemaining: 0,
    requiredRestDays,
    lastLog: sorted[0],
    nextEligibleDateLabel: '今天可投球',
    weeklyPitchTotal,
    statusHeadline: '手臂已恢复 · 今日可安全投球',
    statusDetail: `上次 ${formatShortCnDate(lastDate)} 投出 ${sameDayPitches} 球，已满足休息要求；近 7 天累计 ${weeklyPitchTotal} 球。`,
  };
}
