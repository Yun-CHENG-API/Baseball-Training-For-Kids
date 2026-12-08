import type {
  BaseballRule,
  ComputedPlayerRatings,
  ComputedStatItem,
  DailyDrill,
  FormFinding,
  MlbStarProfile,
  PitchLogEntry,
  PlayerBaseStats,
  PlayerProfile,
  ProBreakdown,
  RecordedSession,
  StatSnapshot,
  SyncIntervalDays,
  TrainingCheckIn,
} from '../types';
import { DEFAULT_PLAYER_PROFILE } from '../data/trainingData';
import { computePitchSmartStatus, computeTrueStreakDays } from './pitchSmart';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function getPositionWeights(position: string): Record<keyof PlayerBaseStats, number> {
  if (position.startsWith('P ')) {
    return { contact: 0.1, power: 0.1, control: 0.34, fielding: 0.14, speed: 0.1, stamina: 0.22 };
  }
  if (position.startsWith('C ')) {
    return { contact: 0.2, power: 0.16, control: 0.2, fielding: 0.24, speed: 0.06, stamina: 0.14 };
  }
  if (position.startsWith('CF') || position.startsWith('OF')) {
    return { contact: 0.2, power: 0.2, control: 0.1, fielding: 0.18, speed: 0.22, stamina: 0.1 };
  }
  if (position.startsWith('TWP')) {
    return { contact: 0.18, power: 0.18, control: 0.22, fielding: 0.14, speed: 0.12, stamina: 0.16 };
  }
  // Infield (SS / 2B / 3B / 1B)
  return { contact: 0.22, power: 0.14, control: 0.12, fielding: 0.24, speed: 0.18, stamina: 0.1 };
}

export function computePlayerRatings(input: {
  profile: PlayerProfile;
  drills: DailyDrill[];
  sessions: RecordedSession[];
  pitchLogs: PitchLogEntry[];
  rules: BaseballRule[];
  checkIns: TrainingCheckIn[];
  savedProIds: string[];
}): ComputedPlayerRatings {
  const { profile, drills, sessions, pitchLogs, rules, checkIns, savedProIds } = input;
  const base = profile.baseStats;

  const doneDrills = drills.filter((d) => d.done);
  const doneBaseballDrills = doneDrills.filter((d) => d.category === 'baseball');
  const donePhysicalDrills = doneDrills.filter((d) => d.category === 'physical');
  const doneBatting = doneBaseballDrills.filter((d) => d.subGroup === '打击').length;
  const doneFielding = doneBaseballDrills.filter((d) => d.subGroup === '守备').length;
  const donePitching = doneBaseballDrills.filter((d) => d.subGroup === '投球').length;
  const doneBaserunning = doneBaseballDrills.filter((d) => d.subGroup === '跑垒').length;
  const doneAgility = donePhysicalDrills.filter((d) => d.subGroup === '敏捷与耐力').length;
  const doneStrength = donePhysicalDrills.filter(
    (d) => d.subGroup === '基础力量' || d.subGroup === '核心力量',
  ).length;

  const swingSessions = sessions.filter((s) => s.type === 'swing');
  const pitchSessions = sessions.filter((s) => s.type === 'pitch');
  const bestSwingScore = swingSessions.reduce((max, s) => Math.max(max, s.score), 0);
  const bestPitchScore = pitchSessions.reduce((max, s) => Math.max(max, s.score), 0);
  const bestSwingSpeed = swingSessions.reduce((max, s) => Math.max(max, s.speedMph ?? 0), 50);

  const totalSwings = checkIns.reduce((sum, c) => sum + c.swings, 0);
  const weeklyMinutes = checkIns.slice(-7).reduce((sum, c) => sum + c.minutes, 0);
  const streakDays = computeTrueStreakDays(checkIns);
  const masteredRules = rules.filter((r) => r.mastered).length;
  const pitchSmart = computePitchSmartStatus(pitchLogs, undefined, profile.ageGroup || profile.age);

  // Training growth bonuses (capped cleanly so stats feel authentic & responsive to real effort)
  const contactBonus = clamp(
    doneBatting * 2 +
      (bestSwingScore >= 85 ? 3 : bestSwingScore >= 75 ? 2 : 0) +
      Math.min(2, Math.floor(savedProIds.length / 2)),
    0,
    12,
  );

  const powerBonus = clamp(
    doneStrength * 2 +
      Math.min(4, Math.floor(totalSwings / 90)) +
      (bestSwingSpeed >= 56 ? 3 : bestSwingSpeed >= 52 ? 2 : 0),
    0,
    12,
  );

  const controlBonus = clamp(
    donePitching * 2 +
      (bestPitchScore >= 86 ? 3 : bestPitchScore >= 78 ? 2 : 0) +
      (pitchSmart.weeklyPitchTotal <= 75 ? 2 : 0),
    0,
    12,
  );

  const fieldingBonus = clamp(
    doneFielding * 2 +
      masteredRules +
      Math.min(3, Math.floor(doneBaseballDrills.length / 2)),
    0,
    12,
  );

  const speedBonus = clamp(
    doneBaserunning * 2 +
      doneAgility * 2 +
      Math.min(3, Math.floor(streakDays / 3)),
    0,
    12,
  );

  const staminaBonus = clamp(
    donePhysicalDrills.length * 2 +
      Math.min(4, Math.floor(weeklyMinutes / 45)) +
      Math.min(3, Math.floor(streakDays / 3)),
    0,
    12,
  );

  const stats: ComputedStatItem[] = [
    {
      key: 'contact',
      label: '打击',
      enLabel: 'CONTACT',
      base: clamp(Math.round(base.contact), 40, 99),
      bonus: contactBonus,
      total: clamp(Math.round(base.contact) + contactBonus, 40, 99),
      hint: '受打击专项、AI 挥棒评分与球星研习提升',
    },
    {
      key: 'power',
      label: '长打',
      enLabel: 'POWER',
      base: clamp(Math.round(base.power), 40, 99),
      bonus: powerBonus,
      total: clamp(Math.round(base.power) + powerBonus, 40, 99),
      hint: '受累计挥棒量、出棒初速与力量训练提升',
    },
    {
      key: 'control',
      label: '控球',
      enLabel: 'CONTROL',
      base: clamp(Math.round(base.control), 40, 99),
      bonus: controlBonus,
      total: clamp(Math.round(base.control) + controlBonus, 40, 99),
      hint: '受牛棚投球、AI 投球评分与护臂纪律提升',
    },
    {
      key: 'fielding',
      label: '守备',
      enLabel: 'FIELDING',
      base: clamp(Math.round(base.fielding), 40, 99),
      bonus: fieldingBonus,
      total: clamp(Math.round(base.fielding) + fieldingBonus, 40, 99),
      hint: '受守备专项训练与规则球商掌握度提升',
    },
    {
      key: 'speed',
      label: '速度',
      enLabel: 'SPEED',
      base: clamp(Math.round(base.speed), 40, 99),
      bonus: speedBonus,
      total: clamp(Math.round(base.speed) + speedBonus, 40, 99),
      hint: '受跑垒爆发、敏捷训练与连续打卡提升',
    },
    {
      key: 'stamina',
      label: '体能',
      enLabel: 'STAMINA',
      base: clamp(Math.round(base.stamina), 40, 99),
      bonus: staminaBonus,
      total: clamp(Math.round(base.stamina) + staminaBonus, 40, 99),
      hint: '受体能素质打卡与近 7 天训练时长提升',
    },
  ];

  const weights = getPositionWeights(profile.position);
  const weightedSum = stats.reduce(
    (sum, item) => sum + item.total * weights[item.key],
    0,
  );
  const ovr = clamp(Math.round(weightedSum), 40, 99);

  const tierLabel =
    ovr >= 88
      ? '传奇金卡'
      : ovr >= 82
        ? '全明星王牌'
        : ovr >= 76
          ? '钻石主力'
          : '潜力新星';

  const exitVeloMph = Math.max(
    bestSwingSpeed,
    Math.round(42 + (stats[1].total - 55) * 0.42),
  );
  const baseballIq = clamp(
    68 + masteredRules * 5 + Math.min(8, savedProIds.length * 2),
    60,
    99,
  );
  const armHealthIndex = pitchSmart.canPitchToday
    ? clamp(98 - Math.floor(pitchSmart.weeklyPitchTotal / 6), 78, 99)
    : clamp(74 - pitchSmart.restDaysRemaining * 4, 58, 76);

  return {
    ovr,
    tierLabel,
    stats,
    exitVeloMph,
    baseballIq,
    armHealthIndex,
  };
}

export function getPesStatColor(score: number): {
  text: string;
  bar: string;
  pillBg: string;
  pillText: string;
  hex: string;
} {
  if (score >= 85) {
    return {
      text: 'text-[#12803E]',
      bar: 'bg-[#12803E]',
      pillBg: 'bg-[#EDF8F1]',
      pillText: 'text-[#115E30]',
      hex: '#12803E',
    };
  }
  if (score >= 75) {
    return {
      text: 'text-[#B45309]',
      bar: 'bg-[#D97706]',
      pillBg: 'bg-[#FEF7E6]',
      pillText: 'text-[#92400E]',
      hex: '#D97706',
    };
  }
  if (score >= 65) {
    return {
      text: 'text-[#1C2D4A]',
      bar: 'bg-[#2C4773]',
      pillBg: 'bg-[#EEF2F7]',
      pillText: 'text-[#1C2D4A]',
      hex: '#2C4773',
    };
  }
  return {
    text: 'text-[#64748B]',
    bar: 'bg-[#94A3B8]',
    pillBg: 'bg-[#F1F5F9]',
    pillText: 'text-[#475569]',
    hex: '#64748B',
  };
}

function stripUndefinedDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function sanitizePlayerProfile(
  raw?: Partial<PlayerProfile> | null,
): PlayerProfile {
  const base = raw?.baseStats ?? DEFAULT_PLAYER_PROFILE.baseStats;
  const cleanName =
    typeof raw?.name === 'string' && raw.name.trim().length > 0
      ? raw.name.trim().slice(0, 40)
      : DEFAULT_PLAYER_PROFILE.name;
  const cleanPos =
    typeof raw?.position === 'string' && raw.position.trim().length > 0
      ? raw.position.trim().slice(0, 24)
      : DEFAULT_PLAYER_PROFILE.position;
  const cleanBats =
    typeof raw?.batsThrows === 'string' && raw.batsThrows.trim().length > 0
      ? raw.batsThrows.trim().slice(0, 24)
      : DEFAULT_PLAYER_PROFILE.batsThrows;
  const cleanAgeGroup =
    typeof raw?.ageGroup === 'string' && raw.ageGroup.trim().length > 0
      ? raw.ageGroup.trim().slice(0, 16)
      : DEFAULT_PLAYER_PROFILE.ageGroup;
  const cleanGender =
    typeof raw?.gender === 'string' && raw.gender.trim().length > 0
      ? raw.gender.trim().slice(0, 16)
      : DEFAULT_PLAYER_PROFILE.gender;
  const cleanLocation =
    typeof raw?.location === 'string'
      ? raw.location.trim().slice(0, 40)
      : DEFAULT_PLAYER_PROFILE.location;
  const cleanClubName =
    typeof raw?.clubName === 'string'
      ? raw.clubName.trim().slice(0, 48)
      : DEFAULT_PLAYER_PROFILE.clubName;

  const validPosCodes = new Set([
    'P',
    'C',
    '1B',
    '2B',
    '3B',
    'SS',
    'LF',
    'CF',
    'RF',
  ]);
  const cleanPreferredPositions = Array.isArray(raw?.preferredPositions)
    ? Array.from(
        new Set(
          raw.preferredPositions.filter(
            (p): p is string => typeof p === 'string' && validPosCodes.has(p),
          ),
        ),
      ).slice(0, 9)
    : [...DEFAULT_PLAYER_PROFILE.preferredPositions];

  const safeNum = (val: unknown, fallback: number): number =>
    typeof val === 'number' && Number.isFinite(val) ? val : fallback;

  return {
    name: cleanName,
    jerseyNumber: Math.round(
      clamp(
        safeNum(raw?.jerseyNumber, DEFAULT_PLAYER_PROFILE.jerseyNumber),
        0,
        99,
      ),
    ),
    position: cleanPos,
    preferredPositions: cleanPreferredPositions,
    batsThrows: cleanBats,
    ageGroup: cleanAgeGroup,
    gender: cleanGender,
    age: Math.round(
      clamp(safeNum(raw?.age, DEFAULT_PLAYER_PROFILE.age), 4, 99),
    ),
    heightCm: Math.round(
      clamp(
        safeNum(raw?.heightCm, DEFAULT_PLAYER_PROFILE.heightCm),
        80,
        230,
      ),
    ),
    location: cleanLocation,
    clubName: cleanClubName,
    baseStats: {
      contact: Math.round(
        clamp(safeNum(base.contact, DEFAULT_PLAYER_PROFILE.baseStats.contact), 40, 99),
      ),
      power: Math.round(
        clamp(safeNum(base.power, DEFAULT_PLAYER_PROFILE.baseStats.power), 40, 99),
      ),
      control: Math.round(
        clamp(safeNum(base.control, DEFAULT_PLAYER_PROFILE.baseStats.control), 40, 99),
      ),
      fielding: Math.round(
        clamp(safeNum(base.fielding, DEFAULT_PLAYER_PROFILE.baseStats.fielding), 40, 99),
      ),
      speed: Math.round(
        clamp(safeNum(base.speed, DEFAULT_PLAYER_PROFILE.baseStats.speed), 40, 99),
      ),
      stamina: Math.round(
        clamp(safeNum(base.stamina, DEFAULT_PLAYER_PROFILE.baseStats.stamina), 40, 99),
      ),
    },
  };
}

export interface SyncableTrainingPayload {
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
  lastProSyncAt: number;
  syncIntervalDays: SyncIntervalDays;
  syncGeneration: number;
  hasUnreadHighlights: boolean;
  activeClubCode?: string;
  roleModelUid?: string;
}

function filterPlainMaps<T>(arr: unknown, maxLen: number, fromEnd = false): T[] {
  if (!Array.isArray(arr)) return [];
  const maps = arr.filter(
    (item): item is T =>
      item !== null && typeof item === 'object' && !Array.isArray(item),
  );
  return fromEnd ? maps.slice(-maxLen) : maps.slice(0, maxLen);
}

export function sanitizeTrainingPayloadForCloud(
  payload: SyncableTrainingPayload,
): SyncableTrainingPayload {
  const validInterval: SyncIntervalDays =
    payload.syncIntervalDays === 0 ||
    payload.syncIntervalDays === 7 ||
    payload.syncIntervalDays === 14
      ? payload.syncIntervalDays
      : 7;

  const cleanClubCode =
    typeof payload.activeClubCode === 'string'
      ? payload.activeClubCode
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
          .slice(0, 12)
      : '';
  const cleanRoleModelUid =
    typeof payload.roleModelUid === 'string'
      ? payload.roleModelUid.trim().slice(0, 128)
      : '';

  return stripUndefinedDeep({
    playerProfile: sanitizePlayerProfile(payload.playerProfile),
    drills: filterPlainMaps<DailyDrill>(payload.drills, 30),
    rules: filterPlainMaps<BaseballRule>(payload.rules, 20),
    sessions: filterPlainMaps<RecordedSession>(payload.sessions, 120),
    formFindings: filterPlainMaps<FormFinding>(payload.formFindings, 20),
    pitchLogs: filterPlainMaps<PitchLogEntry>(payload.pitchLogs, 400),
    checkIns: filterPlainMaps<TrainingCheckIn>(payload.checkIns, 1200, true),
    statSnapshots: filterPlainMaps<StatSnapshot>(payload.statSnapshots, 60),
    followedStarIds: Array.isArray(payload.followedStarIds)
      ? payload.followedStarIds
          .filter((id): id is string => typeof id === 'string' && id.length <= 128)
          .slice(0, 40)
      : [],
    customMlbStars: filterPlainMaps<MlbStarProfile>(payload.customMlbStars, 30),
    savedProIds: Array.isArray(payload.savedProIds)
      ? payload.savedProIds
          .filter((id): id is string => typeof id === 'string' && id.length <= 128)
          .slice(0, 40)
      : [],
    proBreakdowns: filterPlainMaps<ProBreakdown>(payload.proBreakdowns, 30),
    lastProSyncAt: Math.max(0, Math.round(Number(payload.lastProSyncAt) || Date.now())),
    syncIntervalDays: validInterval,
    syncGeneration: Math.round(clamp(Number(payload.syncGeneration) || 0, 0, 100000)),
    hasUnreadHighlights: Boolean(payload.hasUnreadHighlights),
    activeClubCode: cleanClubCode,
    roleModelUid: cleanRoleModelUid,
  });
}
