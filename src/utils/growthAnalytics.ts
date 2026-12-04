import type {
  BaseballRule,
  DailyDrill,
  FormFinding,
  MlbStarProfile,
  PitchLogEntry,
  PlayerProfile,
  ProBreakdown,
  RecordedSession,
  StatSnapshot,
  TrainingCheckIn,
} from '../types';
import { toLocalDateKey } from './pitchSmart';

export interface MonthlyGrowthPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. "12月" or "26/12"
  daysTrained: number;
  minutes: number;
  swings: number;
  pitches: number;
  avgScore: number | null;
  bestSpeedMph: number | null;
}

/**
 * Builds chronological monthly time-series metrics for U10 -> U12 multi-year tracking.
 */
export function buildMonthlyGrowthSeries(
  checkIns: TrainingCheckIn[],
  pitchLogs: PitchLogEntry[],
  sessions: RecordedSession[],
  monthsBack = 6,
  referenceDate: Date = new Date(),
): MonthlyGrowthPoint[] {
  const buckets = new Map<
    string,
    {
      days: Set<string>;
      minutes: number;
      swings: number;
      pitches: number;
      scores: number[];
      maxSpeed: number | null;
    }
  >();

  const monthKeys: string[] = [];
  for (let i = monthsBack - 1; i >= 0; i -= 1) {
    const dt = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth() - i,
      1,
    );
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    monthKeys.push(key);
    buckets.set(key, {
      days: new Set(),
      minutes: 0,
      swings: 0,
      pitches: 0,
      scores: [],
      maxSpeed: null,
    });
  }

  for (const c of checkIns) {
    const key = c.dateKey.slice(0, 7);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (c.minutes > 0 || c.drillsCompleted > 0 || c.swings > 0 || c.pitches > 0) {
      bucket.days.add(c.dateKey);
    }
    bucket.minutes += c.minutes;
    bucket.swings += c.swings;
  }

  for (const log of pitchLogs) {
    const key = log.dateKey.slice(0, 7);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.pitches += log.pitches;
  }

  for (const session of sessions) {
    const dateKey =
      session.dateKey ||
      (typeof session.createdAtMs === 'number'
        ? toLocalDateKey(new Date(session.createdAtMs))
        : null);
    if (!dateKey) continue;
    const key = dateKey.slice(0, 7);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.scores.push(session.score);
    if (typeof session.speedMph === 'number') {
      bucket.maxSpeed =
        bucket.maxSpeed === null
          ? session.speedMph
          : Math.max(bucket.maxSpeed, session.speedMph);
    }
  }

  const currentYear = String(referenceDate.getFullYear());
  return monthKeys.map((monthKey) => {
    const bucket = buckets.get(monthKey)!;
    const [y, m] = monthKey.split('-');
    const label = y === currentYear ? `${Number(m)}月` : `${y.slice(2)}/${Number(m)}`;
    const avgScore =
      bucket.scores.length > 0
        ? Math.round(
            bucket.scores.reduce((sum, s) => sum + s, 0) / bucket.scores.length,
          )
        : null;
    return {
      monthKey,
      label,
      daysTrained: bucket.days.size,
      minutes: bucket.minutes,
      swings: bucket.swings,
      pitches: bucket.pitches,
      avgScore,
      bestSpeedMph: bucket.maxSpeed,
    };
  });
}

export interface LocalArchiveBackup {
  schemaVersion: 2;
  exportedAt: string;
  appName: 'Diamond Baseball Club';
  avatarUrl?: string | null;
  playerProfile: PlayerProfile;
  drills: DailyDrill[];
  rules: BaseballRule[];
  sessions: RecordedSession[];
  formFindings: FormFinding[];
  pitchLogs: PitchLogEntry[];
  checkIns: TrainingCheckIn[];
  statSnapshots: StatSnapshot[];
  followedStarIds: string[];
  customMlbStars: MlbStarProfile[];
  savedProIds: string[];
  proBreakdowns: ProBreakdown[];
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildTrainingCsv(
  playerName: string,
  checkIns: TrainingCheckIn[],
  pitchLogs: PitchLogEntry[],
): string {
  const pitchByDate = new Map<string, number>();
  for (const log of pitchLogs) {
    pitchByDate.set(log.dateKey, (pitchByDate.get(log.dateKey) ?? 0) + log.pitches);
  }

  const allDates = Array.from(
    new Set([...checkIns.map((c) => c.dateKey), ...pitchLogs.map((p) => p.dateKey)]),
  ).sort((a, b) => b.localeCompare(a));

  const checkInMap = new Map(checkIns.map((c) => [c.dateKey, c]));
  const header = ['日期', '球员', '组别', '训练时长(分钟)', '完成项目数', '挥棒数', '投球数'];
  const rows = allDates.map((dateKey) => {
    const c = checkInMap.get(dateKey);
    const pitches = Math.max(c?.pitches ?? 0, pitchByDate.get(dateKey) ?? 0);
    return [
      dateKey,
      playerName,
      c?.ageGroup ?? '',
      String(c?.minutes ?? 0),
      String(c?.drillsCompleted ?? 0),
      String(c?.swings ?? 0),
      String(pitches),
    ];
  });

  // UTF-8 BOM ensures Excel opens Chinese characters cleanly
  return `\uFEFF${[header, ...rows].map((r) => r.join(',')).join('\n')}`;
}

export function parseLocalBackupJson(rawText: string): Partial<LocalArchiveBackup> | null {
  try {
    const parsed = JSON.parse(rawText) as Partial<LocalArchiveBackup>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.playerProfile && !Array.isArray(parsed.checkIns) && !Array.isArray(parsed.sessions)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Lightweight Web Audio synthesizer for kid-friendly timer whistle & celebration chimes.
 * Zero external audio files needed; fails silently if blocked by autoplay policies.
 */
export function playKidSound(kind: 'timer' | 'success' | 'tick'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, dur: number, gainPeak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'timer' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    if (kind === 'tick') {
      playTone(880, now, 0.08, 0.12);
    } else if (kind === 'timer') {
      playTone(880, now, 0.16, 0.22);
      playTone(1174.66, now + 0.18, 0.28, 0.25);
    } else {
      playTone(523.25, now, 0.12, 0.16);
      playTone(659.25, now + 0.11, 0.12, 0.18);
      playTone(783.99, now + 0.22, 0.24, 0.2);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore audio context errors
  }
}
