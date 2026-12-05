export type AppView =
  | 'hub'
  | 'form-lab'
  | 'club'
  | 'rules'
  | 'players'
  | 'batting-planner'
  | 'pitching-builder';

export type DailyDrillCategory = 'baseball' | 'physical';

export interface DailyDrill {
  id: string;
  category: DailyDrillCategory;
  subGroup?: string;
  title: string;
  subtitle: string;
  doneSubtitle: string;
  durationMin: number;
  repsLabel: string;
  targetReps?: number;
  repUnit?: string;
  icon: 'baseball' | 'bolt' | 'sprint' | 'dumbbell';
  done: boolean;
}

export interface BattingRound {
  id: string;
  title: string;
  cue: string;
  swings: number;
  durationMin: number;
  icon: 'baseball' | 'target' | 'bolt' | 'timer';
  defaultSelected: boolean;
}

export interface PitchingDrill {
  id: string;
  title: string;
  cue: string;
  throws: number;
  durationMin: number;
  icon: 'gesture' | 'balance' | 'target' | 'towel';
  defaultSelected: boolean;
}

export interface FormFinding {
  id: string;
  category: 'swing' | 'pitch';
  status: 'needs-work' | 'strength';
  statusLabel: string;
  metricLabel: string;
  title: string;
  description: string;
  actionLabel?: string;
  targetView?: 'batting-planner' | 'pitching-builder';
  targetDrillId?: string;
  isMilestone?: boolean;
}

export interface RecordedSession {
  id: string;
  type: 'swing' | 'pitch';
  title: string;
  timestamp: string;
  createdAtMs?: number;
  dateKey?: string; // YYYY-MM-DD
  ageGroup?: string; // e.g. U10, U12
  score: number;
  speedMph?: number;
  aiPowered?: boolean;
  isMilestone?: boolean;
  notes: string;
  phases: {
    label: string;
    leoMetric: string;
    proMetric: string;
    feedback: string;
  }[];
  findings?: FormFinding[];
}

export interface PitchLogEntry {
  id: string;
  dateKey: string; // YYYY-MM-DD
  pitches: number;
  context: 'bullpen' | 'game';
  armFeel: 'great' | 'normal' | 'tired';
  ageGroup?: string;
  note?: string;
}

export interface TrainingCheckIn {
  dateKey: string; // YYYY-MM-DD
  minutes: number;
  drillsCompleted: number;
  swings: number;
  pitches: number;
  ageGroup?: string;
}

export interface StatSnapshot {
  id: string;
  dateKey: string; // YYYY-MM-DD
  createdAtMs: number;
  label: string; // e.g. "2026年12月 · U10"
  ageGroup: string;
  age: number;
  heightCm: number;
  batSpec?: string; // e.g. "29寸 / -10"
  ovr: number;
  stats: PlayerBaseStats;
  bestSwingSpeedMph?: number;
  monthlyMinutes?: number;
  note?: string;
}

export interface MlbStarProfile {
  id: string;
  mlbId?: number;
  nameCn: string;
  nameEn: string;
  teamCn: string;
  teamAbbr: string;
  jerseyNumber: number;
  position: string;
  category: 'hitting' | 'pitching' | 'two-way';
  batsThrows: string;
  signatureSkill: string;
  kidTip: string;
  accentHex: string;
  isCustom?: boolean;
}

export interface MlbStarLiveCard {
  mlbId: number;
  fullName: string;
  headshotUrl: string;
  active: boolean;
  primaryNumber: string;
  clubNameEn: string;
  positionAbbr: string;
  positionNameEn: string;
  batsThrowsCn: string;
  age: number | null;
  heightImperial: string;
  heightCm: number | null;
  weightKg: number | null;
  birthCountry: string;
  mlbDebutDate: string;
  hittingStats: {
    season: string;
    games: number;
    avg: string;
    homeRuns: number;
    rbi: number;
    ops: string;
    stolenBases: number;
  } | null;
  pitchingStats: {
    season: string;
    games: number;
    era: string;
    wins: number;
    losses: number;
    strikeOuts: number;
    whip: string;
    inningsPitched: string;
  } | null;
  lastGame: {
    date: string;
    opponent: string;
    isHome: boolean;
    isWin: boolean | null;
    summary: string;
  } | null;
  nextGame: {
    date: string;
    gameDateIso: string;
    opponent: string;
    isHome: boolean;
    venue: string;
    gameTypeLabel: string;
  } | null;
  latestGameVideo: ProBreakdown | null;
  fetchedAt: number;
}

export type RuleDifficulty = 'beginner' | 'intermediate' | 'pro';

export type RuleDiagramKind = 'diamond' | 'strike-zone' | 'scoreboard';

export interface RuleDiagramPoint {
  x: number; // 0..320
  y: number; // 0..200
  label: string;
  role: 'runner' | 'fielder' | 'batter' | 'ball' | 'umpire';
}

export interface RuleDiagramArrow {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  curveY?: number;
  style: 'run' | 'ball' | 'throw' | 'blocked';
  label?: string;
}

export interface RuleDiagramCallout {
  x: number;
  y: number;
  text: string;
  tone: 'safe' | 'out' | 'info' | 'warn';
}

export interface RuleDiagramSpec {
  kind: RuleDiagramKind;
  caption: string;
  // For 'diamond'
  occupiedBases?: ('1B' | '2B' | '3B' | 'HOME')[];
  highlightBases?: ('1B' | '2B' | '3B' | 'HOME')[];
  points?: RuleDiagramPoint[];
  arrows?: RuleDiagramArrow[];
  callouts?: RuleDiagramCallout[];
  // For 'strike-zone'
  pitches?: {
    x: number; // 0..320
    y: number; // 0..200
    label: string;
    result: 'strike' | 'ball' | 'hbp';
  }[];
  // For 'scoreboard'
  balls?: number;
  strikes?: number;
  outs?: number;
  resultBadge?: string;
  resultTone?: 'safe' | 'out' | 'warn';
}

export interface RuleQuizItem {
  id: string;
  difficulty: RuleDifficulty;
  badge: string;
  questionTitle: string;
  scenario: string;
  options: {
    id: string;
    label: string;
    isCorrect: boolean;
  }[];
  correctFeedback: string;
  wrongFeedback: string;
  diagram: RuleDiagramSpec;
}

export interface BaseballRule {
  id: string;
  category: 'baserunning' | 'pitching';
  difficulty?: RuleDifficulty;
  wave?: number;
  title: string;
  summary: string;
  example: string;
  icon: 'check' | 'sprint' | 'zone' | 'baseball';
  mastered: boolean;
  diagram?: RuleDiagramSpec;
}

export type SyncIntervalDays = 7 | 14 | 0;

export interface ProBreakdown {
  id: string;
  starId?: string;
  player: string;
  team: string;
  category: 'hitting' | 'pitching';
  title: string;
  subtitle: string;
  duration: string;
  youtubeId: string;
  channel: string;
  isNew?: boolean;
  publishedAt?: string;
  source?: 'curated' | 'youtube-sync';
  syncedAt?: number;
  image: string;
  fallbackImage?: string;
  phases: {
    name: string;
    timestamp: string;
    startSec: number;
    cue: string;
    keyAngle: string;
  }[];
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
  targetView?: AppView;
}

export interface PlayerBaseStats {
  contact: number; // 打击 Contact (40-99)
  power: number; // 长打 Power (40-99)
  control: number; // 控球 Control (40-99)
  fielding: number; // 守备 Fielding (40-99)
  speed: number; // 速度 Speed (40-99)
  stamina: number; // 体能 Stamina (40-99)
}

export interface PlayerProfile {
  name: string;
  jerseyNumber: number;
  position: string;
  preferredPositions: string[];
  batsThrows: string;
  ageGroup: string;
  gender: string;
  age: number;
  heightCm: number;
  location: string;
  clubName: string;
  baseStats: PlayerBaseStats;
}

export type PlayerStatKey = keyof PlayerBaseStats;

export interface ComputedStatItem {
  key: PlayerStatKey;
  label: string;
  enLabel: string;
  base: number;
  bonus: number;
  total: number;
  hint: string;
}

export interface ComputedPlayerRatings {
  ovr: number;
  tierLabel: string;
  stats: ComputedStatItem[];
  exitVeloMph: number;
  baseballIq: number;
  armHealthIndex: number;
}

export type CloudSyncStatus = 'offline' | 'connecting' | 'synced' | 'syncing' | 'error';

export interface OneDriveAccount {
  id: string;
  displayName: string;
  email: string;
}

export interface OneDriveSyncState {
  configured: boolean;
  connected: boolean;
  redirectUri: string;
  account: OneDriveAccount | null;
  status: 'idle' | 'connecting' | 'syncing' | 'synced' | 'error';
  lastBackupAt: number | null;
  lastBackupSize: number | null;
  error: string | null;
}

export type ClubCheerKind = 'highfive' | 'rolemodel' | 'armcare';

export type TrainingPhotoTag = 'batting' | 'pitching' | 'fielding' | 'physical' | 'game';

export interface ClubSquad {
  clubCode: string;
  name: string;
  ageGroup: string;
  city: string;
  founderUid: string;
  captainUid: string;
  weeklyGoalSwings: number;
  weeklyGoalCheckIns: number;
  createdAtMs?: number;
}

export interface ClubMemberCard {
  uid: string;
  clubCode: string;
  name: string;
  jerseyNumber: number;
  position: string;
  ageGroup: string;
  role: 'captain' | 'member';
  avatarUrl: string;
  ovr: number;
  streakDays: number;
  weeklyXp: number;
  weeklyMinutes: number;
  weeklySwings: number;
  weeklyCheckIns: number;
  totalPhotos: number;
  lastTrainedDate: string;
  joinedAtMs?: number;
  updatedAtMs?: number;
}

export interface ClubCheer {
  id: string;
  clubCode: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  kind: ClubCheerKind;
  dateKey: string;
  createdAtMs: number;
}

export interface TrainingPhotoMoment {
  id: string;
  ownerId: string;
  clubCode: string;
  authorName: string;
  authorJersey: number;
  authorPosition: string;
  ageGroup: string;
  dateKey: string;
  tag: TrainingPhotoTag;
  caption: string;
  photoUrl: string;
  minutes: number;
  swings: number;
  createdAtMs: number;
}


