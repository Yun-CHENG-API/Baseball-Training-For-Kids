import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  AppView,
  BaseballRule,
  ClubCheer,
  ClubCheerKind,
  ClubMemberCard,
  ClubSquad,
  CloudSyncStatus,
  DailyDrill,
  FormFinding,
  MlbStarProfile,
  NotificationItem,
  OneDriveAccount,
  OneDriveSyncState,
  PitchLogEntry,
  PlayerProfile,
  ProBreakdown,
  RecordedSession,
  StatSnapshot,
  SyncIntervalDays,
  TrainingCheckIn,
  TrainingPhotoMoment,
  TrainingPhotoTag,
} from './types';
import {
  BATTING_ROUNDS,
  FORM_FINDINGS,
  INITIAL_DAILY_DRILLS,
  INITIAL_NOTIFICATIONS,
  INITIAL_RECORDED_SESSIONS,
  PITCHING_DRILLS,
  PRO_BREAKDOWNS,
  buildInitialCheckIns,
  buildInitialPitchLogs,
  buildInitialStatSnapshots,
} from './data/trainingData';
import { DEFAULT_FOLLOWED_STAR_IDS } from './data/mlbStars';
import { APP_VERSION } from './constants/version';
import {
  INITIAL_WAVE_RULES,
  RULE_LIBRARY_CATALOG,
} from './data/rulesLibrary';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
} from './firebase';
import { computeTrueStreakDays, toLocalDateKey } from './utils/pitchSmart';
import {
  parseLocalBackupJson,
  triggerFileDownload,
  type LocalArchiveBackup,
} from './utils/growthAnalytics';
import {
  computePlayerRatings,
  sanitizePlayerProfile,
  sanitizeTrainingPayloadForCloud,
  type SyncableTrainingPayload,
} from './utils/playerRatings';
import {
  disconnectOneDrive,
  downloadOneDriveBackup,
  fetchOneDriveAuthUrl,
  fetchOneDriveStatus,
  shareBackupToICloud,
  uploadOneDriveBackup,
} from './utils/cloudBackup';
import {
  computeWeeklyEffortSummary,
  createClubSquad,
  deleteTrainingPhotoMoment,
  joinClubSquad,
  leaveClubSquad,
  loadClubDashboard,
  loadLocalPhotoMoments,
  loadPersonalCloudMoments,
  normalizeClubCode,
  sendTeammateCheer,
  setTeammateCaptainRole,
  syncMyClubMemberCard,
  uploadTrainingPhotoMoment,
} from './utils/clubService';
import { AppShell } from './components/AppShell';
import { DailyTrainingHub } from './components/DailyTrainingHub';
import { BattingPracticePlanner } from './components/BattingPracticePlanner';
import { PitchingDrillBuilder } from './components/PitchingDrillBuilder';
import { FormLab } from './components/FormLab';
import { TeamClubView } from './components/TeamClubView';
import { PhotoUploadSheet } from './components/PhotoUploadSheet';
import { RulesQuiz } from './components/RulesQuiz';
import { ProPlayersView } from './components/ProPlayersView';
import { PlayerProfileSheet } from './components/PlayerProfileSheet';
import {
  ActiveSessionModal,
  IOSInstallSheet,
  NotificationsModal,
  ProBreakdownModal,
  SessionDetailModal,
  SwingRecorderModal,
  type ActiveSessionConfig,
} from './components/InteractiveModals';
import {
  TrainingCalendarSheet,
  WeeklyReportSheet,
} from './components/TrainingInsightsSheets';

const STORAGE_KEY = 'diamond_club_state_v1';
const CLOUD_DIRTY_KEY = 'diamond_club_cloud_dirty_v1';
const LAST_AUTH_UID_KEY = 'diamond_club_last_auth_uid_v1';
const RULES_PROGRESS_KEY = 'diamond_club_rules_progress_v1';
const AVATAR_STORAGE_KEY = 'diamond_club_avatar_v1';
const ICLOUD_BACKUP_KEY = 'diamond_club_icloud_backup_v1';
const ICLOUD_DISMISS_KEY = 'diamond_club_icloud_dismiss_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

const ALLOWED_USER_DOC_KEYS = new Set([
  'ownerId',
  'playerProfile',
  'drills',
  'rules',
  'sessions',
  'formFindings',
  'pitchLogs',
  'checkIns',
  'statSnapshots',
  'followedStarIds',
  'customMlbStars',
  'savedProIds',
  'proBreakdowns',
  'lastProSyncAt',
  'syncIntervalDays',
  'syncGeneration',
  'hasUnreadHighlights',
  'activeClubCode',
  'roleModelUid',
  'createdAt',
  'updatedAt',
]);

function loadLastAuthUid(): string | null {
  try {
    return window.localStorage.getItem(LAST_AUTH_UID_KEY);
  } catch {
    return null;
  }
}

function saveLastAuthUid(uid: string | null): void {
  try {
    if (uid) {
      window.localStorage.setItem(LAST_AUTH_UID_KEY, uid);
    } else {
      window.localStorage.removeItem(LAST_AUTH_UID_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function diagnoseUserDocPayload(
  uid: string,
  payload: SyncableTrainingPayload,
  serializedJson: string,
): string | null {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return 'uid-format';
  const bytes = new TextEncoder().encode(serializedJson).length;
  if (bytes > 950_000) return `doc-too-large:${Math.round(bytes / 1024)}KB`;

  const topKeys = Object.keys(payload);
  for (const k of topKeys) {
    if (!ALLOWED_USER_DOC_KEYS.has(k)) return `extra-key:${k}`;
  }

  const p = payload.playerProfile;
  if (!p || typeof p !== 'object') return 'profile.missing';
  const allowedProfileKeys = new Set([
    'name',
    'jerseyNumber',
    'position',
    'preferredPositions',
    'batsThrows',
    'ageGroup',
    'gender',
    'age',
    'heightCm',
    'location',
    'clubName',
    'baseStats',
    'avatarPreset',
  ]);
  for (const k of Object.keys(p)) {
    if (!allowedProfileKeys.has(k)) return `profile.extra:${k}`;
  }
  if (typeof p.name !== 'string' || p.name.length < 1 || p.name.length > 80) return 'profile.name';
  if (typeof p.jerseyNumber !== 'number' || p.jerseyNumber < 0 || p.jerseyNumber > 99) return 'profile.jerseyNumber';
  if (typeof p.position !== 'string' || p.position.length < 1 || p.position.length > 40) return 'profile.position';
  if (typeof p.batsThrows !== 'string' || p.batsThrows.length < 1 || p.batsThrows.length > 40) return 'profile.batsThrows';
  if (typeof p.ageGroup !== 'string' || p.ageGroup.length < 1 || p.ageGroup.length > 24) return 'profile.ageGroup';
  if ('gender' in p && (typeof p.gender !== 'string' || p.gender.length < 1 || p.gender.length > 24)) return 'profile.gender';
  if ('age' in p && (typeof p.age !== 'number' || p.age < 4 || p.age > 99)) return 'profile.age';
  if ('heightCm' in p && (typeof p.heightCm !== 'number' || p.heightCm < 80 || p.heightCm > 230)) return 'profile.heightCm';
  if ('location' in p && (typeof p.location !== 'string' || p.location.length > 80)) return 'profile.location';
  if ('clubName' in p && (typeof p.clubName !== 'string' || p.clubName.length > 120)) return 'profile.clubName';
  if ('preferredPositions' in p) {
    if (!Array.isArray(p.preferredPositions) || p.preferredPositions.length > 9) return 'profile.preferredPositions';
    if (p.preferredPositions.length > 0 && (typeof p.preferredPositions[0] !== 'string' || p.preferredPositions[0].length > 16)) {
      return 'profile.preferredPositions[0]';
    }
  }
  const b = p.baseStats;
  for (const k of ['contact', 'power', 'control', 'fielding', 'speed', 'stamina'] as const) {
    if (typeof b?.[k] !== 'number' || b[k] < 40 || b[k] > 99) {
      return `profile.baseStats.${k}`;
    }
  }
  if (![0, 7, 14].includes(payload.syncIntervalDays)) return 'syncIntervalDays';
  if (typeof payload.lastProSyncAt !== 'number' || payload.lastProSyncAt < 0) return 'lastProSyncAt';
  if (typeof payload.syncGeneration !== 'number' || payload.syncGeneration < 0 || payload.syncGeneration > 100000) return 'syncGeneration';
  if (typeof payload.hasUnreadHighlights !== 'boolean') return 'hasUnreadHighlights';
  if (payload.drills.length > 30 || (payload.drills.length > 0 && typeof payload.drills[0] !== 'object')) return 'drills';
  if (payload.rules.length > 20 || (payload.rules.length > 0 && typeof payload.rules[0] !== 'object')) return 'rules';
  if (payload.sessions.length > 120 || (payload.sessions.length > 0 && typeof payload.sessions[0] !== 'object')) return 'sessions';
  if (payload.formFindings.length > 20 || (payload.formFindings.length > 0 && typeof payload.formFindings[0] !== 'object')) return 'formFindings';
  if (payload.pitchLogs.length > 400 || (payload.pitchLogs.length > 0 && typeof payload.pitchLogs[0] !== 'object')) return 'pitchLogs';
  if (payload.checkIns.length > 1200 || (payload.checkIns.length > 0 && typeof payload.checkIns[0] !== 'object')) return 'checkIns';
  if (payload.statSnapshots.length > 60 || (payload.statSnapshots.length > 0 && typeof payload.statSnapshots[0] !== 'object')) return 'statSnapshots';
  if (payload.followedStarIds.length > 40 || (payload.followedStarIds.length > 0 && (typeof payload.followedStarIds[0] !== 'string' || payload.followedStarIds[0].length > 128))) return 'followedStarIds';
  if (payload.customMlbStars.length > 30 || (payload.customMlbStars.length > 0 && typeof payload.customMlbStars[0] !== 'object')) return 'customMlbStars';
  if (payload.savedProIds.length > 40 || (payload.savedProIds.length > 0 && (typeof payload.savedProIds[0] !== 'string' || payload.savedProIds[0].length > 128))) return 'savedProIds';
  if (payload.proBreakdowns.length > 30 || (payload.proBreakdowns.length > 0 && typeof payload.proBreakdowns[0] !== 'object')) return 'proBreakdowns';
  if (typeof payload.activeClubCode === 'string' && payload.activeClubCode.length > 12) return 'activeClubCode';
  if (typeof payload.roleModelUid === 'string' && payload.roleModelUid.length > 128) return 'roleModelUid';
  return null;
}

function loadCloudDirtyFlag(): boolean {
  try {
    return window.localStorage.getItem(CLOUD_DIRTY_KEY) === '1';
  } catch {
    return false;
  }
}

function saveCloudDirtyFlag(dirty: boolean): void {
  try {
    if (dirty) {
      window.localStorage.setItem(CLOUD_DIRTY_KEY, '1');
    } else {
      window.localStorage.removeItem(CLOUD_DIRTY_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedAvatar(): string | null {
  try {
    const raw = window.localStorage.getItem(AVATAR_STORAGE_KEY);
    return raw && raw.startsWith('data:image/') ? raw : null;
  } catch {
    return null;
  }
}

function loadLastIcloudBackupAt(): number | null {
  try {
    const raw = window.localStorage.getItem(ICLOUD_BACKUP_KEY);
    const num = raw ? Number(raw) : NaN;
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

function loadDismissedIcloudDate(): string | null {
  try {
    const raw = window.localStorage.getItem(ICLOUD_DISMISS_KEY);
    return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

function isTrustedOAuthOrigin(origin: string): boolean {
  if (!origin) return false;
  if (origin === window.location.origin) return true;
  if (/^https:\/\/[a-z0-9-]+\.(run\.app|onrender\.com)$/i.test(origin)) {
    return true;
  }
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
    return true;
  }
  return false;
}

const RULE_CATALOG_MAP = new Map(RULE_LIBRARY_CATALOG.map((r) => [r.id, r]));

function hydrateRuleDiagrams(list: BaseballRule[]): BaseballRule[] {
  return list.slice(0, 20).map((rule) => {
    const match = RULE_CATALOG_MAP.get(rule.id);
    if (!match) return rule;
    return {
      ...rule,
      difficulty: rule.difficulty ?? match.difficulty,
      wave: rule.wave ?? match.wave,
      diagram: rule.diagram ?? match.diagram,
    };
  });
}

interface RulesProgressMeta {
  waveNumber: number;
  seenRuleIds: string[];
  lifetimeMasteredIds: string[];
}

function loadRulesProgressMeta(initialRules: BaseballRule[]): RulesProgressMeta {
  const defaultMeta: RulesProgressMeta = {
    waveNumber: 1,
    seenRuleIds: initialRules.map((r) => r.id),
    lifetimeMasteredIds: initialRules.filter((r) => r.mastered).map((r) => r.id),
  };
  try {
    const raw = window.localStorage.getItem(RULES_PROGRESS_KEY);
    if (!raw) return defaultMeta;
    const parsed = JSON.parse(raw) as Partial<RulesProgressMeta>;
    return {
      waveNumber:
        typeof parsed.waveNumber === 'number' && parsed.waveNumber >= 1
          ? parsed.waveNumber
          : 1,
      seenRuleIds: Array.isArray(parsed.seenRuleIds)
        ? Array.from(new Set([...parsed.seenRuleIds, ...defaultMeta.seenRuleIds]))
        : defaultMeta.seenRuleIds,
      lifetimeMasteredIds: Array.isArray(parsed.lifetimeMasteredIds)
        ? Array.from(
            new Set([
              ...parsed.lifetimeMasteredIds,
              ...defaultMeta.lifetimeMasteredIds,
            ]),
          )
        : defaultMeta.lifetimeMasteredIds,
    };
  } catch {
    return defaultMeta;
  }
}

interface SavedAppState {
  playerProfile?: PlayerProfile;
  drills?: DailyDrill[];
  rules?: BaseballRule[];
  sessions?: RecordedSession[];
  formFindings?: FormFinding[];
  pitchLogs?: PitchLogEntry[];
  checkIns?: TrainingCheckIn[];
  statSnapshots?: StatSnapshot[];
  followedStarIds?: string[];
  customMlbStars?: MlbStarProfile[];
  lastActiveDateKey?: string;
  savedProIds?: string[];
  proBreakdowns?: ProBreakdown[];
  lastProSyncAt?: number;
  syncIntervalDays?: SyncIntervalDays;
  syncGeneration?: number;
  hasUnreadHighlights?: boolean;
  activeClubCode?: string;
  roleModelUid?: string;
}

function loadSavedState(): SavedAppState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedAppState;
  } catch {
    return null;
  }
}

export default function App() {
  const [initialSaved] = useState<SavedAppState | null>(() => loadSavedState());
  const saved = initialSaved;
  const initialTodayKey = toLocalDateKey();

  const [currentView, setCurrentView] = useState<AppView>('hub');
  const [previousView, setPreviousView] = useState<AppView>('hub');

  const [playerProfile, setPlayerProfile] = useState<PlayerProfile>(() =>
    sanitizePlayerProfile(saved?.playerProfile),
  );
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() =>
    loadSavedAvatar(),
  );
  const [drills, setDrills] = useState<DailyDrill[]>(() => {
    const base = saved?.drills ?? INITIAL_DAILY_DRILLS;
    // Automatically clear yesterday's daily completion ticks on a new calendar day
    if (saved?.lastActiveDateKey && saved.lastActiveDateKey !== initialTodayKey) {
      return base.map((d) => ({ ...d, done: false }));
    }
    return base;
  });
  const [rules, setRules] = useState<BaseballRule[]>(() =>
    hydrateRuleDiagrams(
      Array.isArray(saved?.rules) && saved.rules.length > 0
        ? saved.rules
        : INITIAL_WAVE_RULES,
    ),
  );
  const [rulesMeta, setRulesMeta] = useState<RulesProgressMeta>(() =>
    loadRulesProgressMeta(
      Array.isArray(saved?.rules) && saved.rules.length > 0
        ? saved.rules
        : INITIAL_WAVE_RULES,
    ),
  );
  const [sessions, setSessions] = useState<RecordedSession[]>(
    saved?.sessions ?? INITIAL_RECORDED_SESSIONS,
  );
  const [formFindings, setFormFindings] = useState<FormFinding[]>(
    Array.isArray(saved?.formFindings) && saved.formFindings.length > 0
      ? saved.formFindings
      : FORM_FINDINGS,
  );
  const [pitchLogs, setPitchLogs] = useState<PitchLogEntry[]>(
    Array.isArray(saved?.pitchLogs) && saved.pitchLogs.length > 0
      ? saved.pitchLogs
      : buildInitialPitchLogs(),
  );
  const [checkIns, setCheckIns] = useState<TrainingCheckIn[]>(
    Array.isArray(saved?.checkIns) && saved.checkIns.length > 0
      ? saved.checkIns
      : buildInitialCheckIns(),
  );
  const [statSnapshots, setStatSnapshots] = useState<StatSnapshot[]>(
    Array.isArray(saved?.statSnapshots) && saved.statSnapshots.length > 0
      ? saved.statSnapshots
      : buildInitialStatSnapshots(),
  );
  const [followedStarIds, setFollowedStarIds] = useState<string[]>(
    Array.isArray(saved?.followedStarIds)
      ? saved.followedStarIds
      : DEFAULT_FOLLOWED_STAR_IDS,
  );
  const [customMlbStars, setCustomMlbStars] = useState<MlbStarProfile[]>(
    Array.isArray(saved?.customMlbStars) ? saved.customMlbStars : [],
  );
  const [savedProIds, setSavedProIds] = useState<string[]>(
    saved?.savedProIds ?? ['ohtani-load-stride'],
  );
  const [proBreakdowns, setProBreakdowns] = useState<ProBreakdown[]>(
    Array.isArray(saved?.proBreakdowns) && saved.proBreakdowns.length > 0
      ? saved.proBreakdowns
      : PRO_BREAKDOWNS,
  );
  const [lastProSyncAt, setLastProSyncAt] = useState<number>(
    typeof saved?.lastProSyncAt === 'number' ? saved.lastProSyncAt : Date.now(),
  );
  const [syncIntervalDays, setSyncIntervalDays] = useState<SyncIntervalDays>(
    saved?.syncIntervalDays === 0 ||
      saved?.syncIntervalDays === 7 ||
      saved?.syncIntervalDays === 14
      ? saved.syncIntervalDays
      : 7,
  );
  const [syncGeneration, setSyncGeneration] = useState<number>(
    typeof saved?.syncGeneration === 'number' ? saved.syncGeneration : 0,
  );
  const [isSyncingPros, setIsSyncingPros] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [hasUnreadHighlights, setHasUnreadHighlights] = useState<boolean>(
    saved?.hasUnreadHighlights ?? true,
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    INITIAL_NOTIFICATIONS,
  );

  const [selectedBattingIds, setSelectedBattingIds] = useState<string[]>(
    BATTING_ROUNDS.filter((r) => r.defaultSelected).map((r) => r.id),
  );
  const [selectedPitchingIds, setSelectedPitchingIds] = useState<string[]>(
    PITCHING_DRILLS.filter((d) => d.defaultSelected).map((d) => d.id),
  );

  // Firebase Auth & Real-Time Firestore Sync State
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] =
    useState<CloudSyncStatus>('offline');
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<number | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  // Youth Baseball Club Squad, Local Role Model & Training Photo Wall State
  const [activeClubCode, setActiveClubCode] = useState<string>(() =>
    normalizeClubCode(saved?.activeClubCode ?? ''),
  );
  const [roleModelUid, setRoleModelUid] = useState<string>(() =>
    typeof saved?.roleModelUid === 'string' ? saved.roleModelUid.trim() : '',
  );
  const [activeClub, setActiveClub] = useState<ClubSquad | null>(null);
  const [clubMembers, setClubMembers] = useState<ClubMemberCard[]>([]);
  const [clubCheers, setClubCheers] = useState<ClubCheer[]>([]);
  const [clubMoments, setClubMoments] = useState<TrainingPhotoMoment[]>([]);
  const [personalMoments, setPersonalMoments] = useState<TrainingPhotoMoment[]>([]);
  const [loadingClub, setLoadingClub] = useState(false);
  const [clubError, setClubError] = useState<string | null>(null);
  const [photoUploadOpen, setPhotoUploadOpen] = useState(false);
  const lastClubCardSyncJsonRef = useRef<string>('');

  // OneDrive Automatic Sync (in-memory session token only; never stored in localStorage)
  const [oneDriveSessionToken, setOneDriveSessionToken] = useState<string | null>(null);
  const oneDriveSessionTokenRef = useRef<string | null>(null);
  oneDriveSessionTokenRef.current = oneDriveSessionToken;
  const skipNextOneDriveAutoSyncRef = useRef(false);
  const [oneDrive, setOneDrive] = useState<OneDriveSyncState>({
    configured: false,
    connected: false,
    redirectUri: '',
    account: null,
    status: 'idle',
    lastBackupAt: null,
    lastBackupSize: null,
    error: null,
  });

  // iCloud Drive One-Tap Backup & Daily Reminder State
  const [lastIcloudBackupAt, setLastIcloudBackupAt] = useState<number | null>(
    () => loadLastIcloudBackupAt(),
  );
  const [dismissedIcloudDate, setDismissedIcloudDate] = useState<string | null>(
    () => loadDismissedIcloudDate(),
  );

  // iOS Bottom Sheets
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [weeklyReportOpen, setWeeklyReportOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [recorderOpen, setRecorderOpen] = useState(false);
  const [activeSession, setActiveSession] =
    useState<ActiveSessionConfig | null>(null);
  const [activeProModal, setActiveProModal] = useState<{
    item: ProBreakdown;
    compare: boolean;
  } | null>(null);
  const [selectedSessionDetailId, setSelectedSessionDetailId] =
    useState<string | null>(null);
  const selectedSessionDetail = useMemo(
    () => sessions.find((s) => s.id === selectedSessionDetailId) ?? null,
    [sessions, selectedSessionDetailId],
  );

  const syncingRef = useRef(false);
  const proBreakdownsRef = useRef(proBreakdowns);
  proBreakdownsRef.current = proBreakdowns;
  const savedProIdsRef = useRef(savedProIds);
  savedProIdsRef.current = savedProIds;
  const syncGenRef = useRef(syncGeneration);
  syncGenRef.current = syncGeneration;

  const cloudDocExistsRef = useRef(false);
  const existingDocNeedsMigrationRef = useRef(false);
  const isMigratingCloudDocRef = useRef(false);
  const cloudWriteInFlightRef = useRef<Promise<boolean> | null>(null);
  const hasSeededCloudRef = useRef(false);
  const lastSyncedCloudJsonRef = useRef<string | null>(null);
  const lastSyncedServerTimeRef = useRef<number>(0);
  const hasInitialHydratedRef = useRef(false);
  const hasPendingLocalCloudWriteRef = useRef(false);
  const cloudDirtyRef = useRef<boolean>(loadCloudDirtyFlag());
  const lastLocalMutationAtRef = useRef(0);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const hasLoadedCloudAvatarRef = useRef(false);
  const avatarUrlRef = useRef<string | null>(avatarUrl);
  avatarUrlRef.current = avatarUrl;
  const authUserRef = useRef<User | null>(authUser);
  authUserRef.current = authUser;

  const setCloudDirty = useCallback((dirty: boolean) => {
    cloudDirtyRef.current = dirty;
    saveCloudDirtyFlag(dirty);
  }, []);

  const persistStateToLocalStorage = useCallback(
    (payload: SyncableTrainingPayload) => {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            ...payload,
            lastActiveDateKey: toLocalDateKey(),
          }),
        );
      } catch {
        // Ignore storage quota errors
      }
    },
    [],
  );

  const buildCurrentSyncPayload = useCallback((): SyncableTrainingPayload => {
    return sanitizeTrainingPayloadForCloud({
      playerProfile,
      drills,
      rules,
      sessions,
      formFindings,
      pitchLogs,
      checkIns,
      statSnapshots,
      followedStarIds,
      customMlbStars,
      savedProIds,
      proBreakdowns,
      lastProSyncAt,
      syncIntervalDays,
      syncGeneration,
      hasUnreadHighlights,
      activeClubCode,
      roleModelUid,
    });
  }, [
    playerProfile,
    drills,
    rules,
    sessions,
    formFindings,
    pitchLogs,
    checkIns,
    statSnapshots,
    followedStarIds,
    customMlbStars,
    savedProIds,
    proBreakdowns,
    lastProSyncAt,
    syncIntervalDays,
    syncGeneration,
    hasUnreadHighlights,
    activeClubCode,
    roleModelUid,
  ]);

  const latestPayloadRef = useRef<SyncableTrainingPayload>(
    buildCurrentSyncPayload(),
  );
  latestPayloadRef.current = buildCurrentSyncPayload();

  useEffect(() => {
    persistStateToLocalStorage(latestPayloadRef.current);
  }, [
    persistStateToLocalStorage,
    playerProfile,
    drills,
    rules,
    sessions,
    formFindings,
    pitchLogs,
    checkIns,
    statSnapshots,
    followedStarIds,
    customMlbStars,
    savedProIds,
    proBreakdowns,
    lastProSyncAt,
    syncIntervalDays,
    syncGeneration,
    hasUnreadHighlights,
    activeClubCode,
    roleModelUid,
  ]);

  const saveAvatarToFirestore = useCallback(
    async (uid: string, nextDataUrl: string | null) => {
      const cleanAvatar =
        typeof nextDataUrl === 'string' &&
        /^data:image\/(jpeg|png|webp);base64,/.test(nextDataUrl) &&
        nextDataUrl.length <= 150000
          ? nextDataUrl
          : '';
      const assetPath = `users/${uid}/assets/avatar`;
      try {
        await setDoc(doc(db, 'users', uid, 'assets', 'avatar'), {
          ownerId: uid,
          avatarUrl: cleanAvatar,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, assetPath);
        } catch {
          // Keep local avatar intact if cloud write fails
        }
      }
    },
    [],
  );

  const persistLocalAvatar = useCallback((nextDataUrl: string | null) => {
    setAvatarUrl(nextDataUrl);
    try {
      if (nextDataUrl) {
        window.localStorage.setItem(AVATAR_STORAGE_KEY, nextDataUrl);
      } else {
        window.localStorage.removeItem(AVATAR_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleUpdateAvatar = useCallback(
    (nextDataUrl: string | null) => {
      persistLocalAvatar(nextDataUrl);
      const uid = auth.currentUser?.uid;
      if (uid && cloudDocExistsRef.current) {
        void saveAvatarToFirestore(uid, nextDataUrl);
      }
    },
    [persistLocalAvatar, saveAvatarToFirestore],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(RULES_PROGRESS_KEY, JSON.stringify(rulesMeta));
    } catch {
      // Ignore storage quota errors
    }
  }, [rulesMeta]);

  const pushPayloadToFirestore = useCallback(
    async (
      uid: string,
      payloadToWrite: SyncableTrainingPayload,
      mode: 'create' | 'update',
    ): Promise<boolean> => {
      // Serialize concurrent cloud writes so rapid edits or migration never race each other
      const prevWrite = cloudWriteInFlightRef.current;
      const runWrite = async (): Promise<boolean> => {
        if (prevWrite) {
          try {
            await prevWrite;
          } catch {
            // Continue with the latest payload even if previous write failed
          }
        }

        const currentUser = auth.currentUser;
        if (!currentUser || currentUser.uid !== uid) {
          return false;
        }
        if (currentUser.emailVerified === false) {
          setCloudSyncStatus('error');
          setCloudSyncError(
            '当前 Google 账号邮箱尚未完成验证，请退出后重新登录已验证的 Google 账号。',
          );
          return false;
        }

        const docPath = `users/${uid}`;
        const userDocRef = doc(db, 'users', uid);
        const serialized = JSON.stringify(payloadToWrite);

        hasPendingLocalCloudWriteRef.current = true;
        lastLocalMutationAtRef.current = Date.now();
        setCloudSyncStatus('syncing');

        let activeStage:
          | 'create-set'
          | 'create-get'
          | 'create-retry'
          | 'update'
          | 'migrate-get'
          | 'migrate-delete'
          | 'migrate-create' = mode === 'create' ? 'create-set' : 'update';

        try {
          const sanitizedPayload = sanitizeTrainingPayloadForCloud(payloadToWrite);
          const writeCreate = async () => {
            await setDoc(userDocRef, {
              ...sanitizedPayload,
              ownerId: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            cloudDocExistsRef.current = true;
            existingDocNeedsMigrationRef.current = false;
            hasSeededCloudRef.current = true;
          };

          const inspectServerDoc = async (): Promise<{
            exists: boolean;
            malformed: boolean;
            extraKeys: string[];
            ownerMatch: boolean;
            validCreatedAt: boolean;
          }> => {
            const snap = await getDocFromServer(userDocRef);
            if (!snap.exists()) {
              return {
                exists: false,
                malformed: false,
                extraKeys: [],
                ownerMatch: true,
                validCreatedAt: true,
              };
            }
            const raw = snap.data() as Record<string, unknown>;
            const extraKeys = Object.keys(raw).filter(
              (k) => !ALLOWED_USER_DOC_KEYS.has(k),
            );
            const validCreatedAt =
              typeof (raw.createdAt as { toMillis?: unknown } | null)?.toMillis ===
              'function';
            const ownerMatch = raw.ownerId === uid;
            return {
              exists: true,
              malformed: extraKeys.length > 0 || !ownerMatch || !validCreatedAt,
              extraKeys,
              ownerMatch,
              validCreatedAt,
            };
          };

          const migrateAndCreate = async () => {
            isMigratingCloudDocRef.current = true;
            hasSeededCloudRef.current = true;
            try {
              activeStage = 'migrate-get';
              const serverState = await inspectServerDoc();
              if (serverState.exists && !serverState.malformed) {
                // Server doc is valid — refresh ID token and retry update instead of deleting!
                await currentUser.getIdToken(true);
                activeStage = 'update';
                await writeUpdate();
                return;
              }
              if (serverState.exists && serverState.malformed) {
                activeStage = 'migrate-delete';
                await deleteDoc(userDocRef);
                cloudDocExistsRef.current = false;
                existingDocNeedsMigrationRef.current = false;
              } else if (!serverState.exists) {
                cloudDocExistsRef.current = false;
                existingDocNeedsMigrationRef.current = false;
              }
              activeStage = 'migrate-create';
              await writeCreate();
            } finally {
              isMigratingCloudDocRef.current = false;
            }
          };

          const writeUpdate = async () => {
            await updateDoc(userDocRef, {
              ...sanitizedPayload,
              updatedAt: serverTimestamp(),
            });
            cloudDocExistsRef.current = true;
            existingDocNeedsMigrationRef.current = false;
          };

          if (mode === 'update') {
            if (existingDocNeedsMigrationRef.current) {
              await migrateAndCreate();
            } else {
              try {
                await writeUpdate();
              } catch (updateErr) {
                const updateCode =
                  typeof (updateErr as { code?: unknown })?.code === 'string'
                    ? (updateErr as { code: string }).code
                    : '';
                if (updateCode === 'not-found') {
                  cloudDocExistsRef.current = false;
                  existingDocNeedsMigrationRef.current = false;
                  activeStage = 'create-set';
                  await writeCreate();
                } else if (updateCode === 'permission-denied') {
                  // First refresh auth token in case of stale iOS PWA session, then inspect/self-heal
                  try {
                    await currentUser.getIdToken(true);
                    await writeUpdate();
                  } catch {
                    await migrateAndCreate();
                  }
                } else {
                  throw updateErr;
                }
              }
            }
          } else {
            try {
              activeStage = 'create-set';
              await writeCreate();
            } catch (createErr) {
              const createCode =
                typeof (createErr as { code?: unknown })?.code === 'string'
                  ? (createErr as { code: string }).code
                  : '';
              if (createCode === 'permission-denied') {
                await currentUser.getIdToken(true);
                activeStage = 'create-get';
                const serverState = await inspectServerDoc();
                if (!serverState.exists) {
                  cloudDocExistsRef.current = false;
                  existingDocNeedsMigrationRef.current = false;
                  activeStage = 'create-retry';
                  await writeCreate();
                } else if (serverState.malformed) {
                  await migrateAndCreate();
                } else {
                  activeStage = 'update';
                  await writeUpdate();
                }
              } else {
                throw createErr;
              }
            }
          }

          lastSyncedCloudJsonRef.current = serialized;
          lastLocalMutationAtRef.current = Date.now();
          hasInitialHydratedRef.current = true;
          if (JSON.stringify(latestPayloadRef.current) === serialized) {
            hasPendingLocalCloudWriteRef.current = false;
            setCloudDirty(false);
          }
          setCloudSyncStatus('synced');
          setLastCloudSyncAt(Date.now());
          setCloudSyncError(null);
          return true;
        } catch (err) {
          // Keep cloudDirtyRef = true so Firestore's rollback snapshot NEVER overwrites newer local edits
          hasPendingLocalCloudWriteRef.current = false;
          const code =
            typeof (err as { code?: unknown })?.code === 'string'
              ? (err as { code: string }).code
              : '';
          const sanitizedDiag = sanitizeTrainingPayloadForCloud(payloadToWrite);
          const diagField = diagnoseUserDocPayload(uid, sanitizedDiag, serialized);
          const kb = Math.max(
            1,
            Math.round(new TextEncoder().encode(serialized).length / 1024),
          );
          const host =
            typeof window !== 'undefined' ? window.location.hostname : '';
          const shapeTag = `k:${Object.keys(sanitizedDiag).length + 3}/pk:${
            Object.keys(sanitizedDiag.playerProfile).length
          }/bk:${Object.keys(sanitizedDiag.playerProfile.baseStats).length}/si:${
            sanitizedDiag.syncIntervalDays
          }/sg:${sanitizedDiag.syncGeneration}/ac:${
            (sanitizedDiag.activeClubCode ?? '').length
          }/rm:${(sanitizedDiag.roleModelUid ?? '').length}/pp:${
            sanitizedDiag.playerProfile.preferredPositions?.length ?? 0
          }/n:${[
            sanitizedDiag.drills.length,
            sanitizedDiag.rules.length,
            sanitizedDiag.sessions.length,
            sanitizedDiag.formFindings.length,
            sanitizedDiag.pitchLogs.length,
            sanitizedDiag.checkIns.length,
            sanitizedDiag.statSnapshots.length,
            sanitizedDiag.followedStarIds.length,
            sanitizedDiag.customMlbStars.length,
            sanitizedDiag.savedProIds.length,
            sanitizedDiag.proBreakdowns.length,
          ].join(',')}`;

          let probeDetail = '';
          if (code === 'permission-denied') {
            let jwtVerified = 'unk';
            let getProbe = 'skip';
            try {
              const tokenRes = await currentUser.getIdTokenResult();
              jwtVerified = String(tokenRes.claims.email_verified ?? 'missing');
            } catch {
              jwtVerified = 'err';
            }
            try {
              const snap = await getDocFromServer(userDocRef);
              if (!snap.exists()) {
                getProbe = 'missing';
              } else {
                const raw = snap.data() as Record<string, unknown>;
                const extras = Object.keys(raw)
                  .filter((k) => !ALLOWED_USER_DOC_KEYS.has(k))
                  .slice(0, 3);
                const hasTs =
                  typeof (raw.createdAt as { toMillis?: unknown } | null)?.toMillis ===
                  'function';
                getProbe = `exists(own:${raw.ownerId === uid ? 1 : 0},ts:${hasTs ? 1 : 0}${
                  extras.length > 0 ? `,ex:${extras.join('|')}` : ''
                })`;
              }
            } catch (probeErr) {
              const probeCode =
                typeof (probeErr as { code?: unknown })?.code === 'string'
                  ? (probeErr as { code: string }).code
                  : 'err';
              getProbe = `err:${probeCode}`;
            }
            probeDetail = ` · jwtV:${jwtVerified} · get:${getProbe} · ${shapeTag}`;
          }

          const rawMsg =
            err instanceof Error ? err.message.replace(/\s+/g, ' ').slice(0, 64) : '';
          const diagDetail = `${code || 'unknown'}/${activeStage} · ${APP_VERSION} · verified:${String(
            currentUser.emailVerified,
          )}${probeDetail} · ${kb}KB${diagField ? ` · field:${diagField}` : ''}${
            rawMsg ? ` · ${rawMsg}` : ''
          } · ${host}`;
          try {
            handleFirestoreError(
              err,
              activeStage === 'update' ? OperationType.UPDATE : OperationType.CREATE,
              docPath,
            );
          } catch {
            setCloudSyncStatus('error');
            setCloudSyncError(
              `云端保存未完成（${diagDetail}），您的修改已安全保留在本机，可稍后点「立即同步」。`,
            );
          }
          return false;
        }
      };

      const promise = runWrite();
      cloudWriteInFlightRef.current = promise;
      try {
        return await promise;
      } finally {
        if (cloudWriteInFlightRef.current === promise) {
          cloudWriteInFlightRef.current = null;
        }
      }
    },
    [setCloudDirty],
  );

  // Listen to Firebase Auth status
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        if (cloudSyncTimerRef.current !== null) {
          window.clearTimeout(cloudSyncTimerRef.current);
          cloudSyncTimerRef.current = null;
        }
        cloudDocExistsRef.current = false;
        hasSeededCloudRef.current = false;
        hasInitialHydratedRef.current = false;
        hasPendingLocalCloudWriteRef.current = false;
        hasLoadedCloudAvatarRef.current = false;
        lastSyncedCloudJsonRef.current = null;
        lastSyncedServerTimeRef.current = 0;
        setCloudSyncStatus('offline');
        setCloudSyncError(null);
      }
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to owner-only Firestore sync document when authenticated
  useEffect(() => {
    if (!authUser) return;

    const uid = authUser.uid;
    const prevAuthUid = loadLastAuthUid();
    if (prevAuthUid && prevAuthUid !== uid) {
      // Switched to a different Google account on the same device:
      // never push previous account's local edits or avatar onto the new account!
      setCloudDirty(false);
      persistLocalAvatar(null);
    }
    saveLastAuthUid(uid);

    const docPath = `users/${uid}`;
    const userDocRef = doc(db, 'users', uid);

    cloudDocExistsRef.current = false;
    existingDocNeedsMigrationRef.current = false;
    hasSeededCloudRef.current = false;
    hasInitialHydratedRef.current = false;
    hasPendingLocalCloudWriteRef.current = false;
    hasLoadedCloudAvatarRef.current = false;
    lastSyncedCloudJsonRef.current = null;
    lastSyncedServerTimeRef.current = 0;
    setCloudSyncStatus('connecting');
    setCloudSyncError(null);

    const syncCloudAvatarOnce = () => {
      if (hasLoadedCloudAvatarRef.current) return;
      hasLoadedCloudAvatarRef.current = true;
      const assetPath = `users/${uid}/assets/avatar`;
      void getDoc(doc(db, 'users', uid, 'assets', 'avatar'))
        .then((avatarSnap) => {
          if (avatarSnap.exists()) {
            const remoteAvatar = avatarSnap.data()?.avatarUrl;
            if (
              typeof remoteAvatar === 'string' &&
              /^data:image\/(jpeg|png|webp);base64,/.test(remoteAvatar)
            ) {
              persistLocalAvatar(remoteAvatar);
            }
          } else if (avatarUrlRef.current) {
            void saveAvatarToFirestore(uid, avatarUrlRef.current);
          }
        })
        .catch((err) => {
          try {
            handleFirestoreError(err, OperationType.GET, assetPath);
          } catch {
            // Non-blocking: local avatar remains available
          }
        });
    };

    const unsubscribe = onSnapshot(
      userDocRef,
      (snapshot) => {
        // Ignore transient snapshots emitted while deleteDoc + setDoc migration is running
        if (isMigratingCloudDocRef.current) {
          return;
        }

        if (snapshot.exists()) {
          // Never let a local optimistic echo mutate server-existence flags or overwrite React state
          if (snapshot.metadata.hasPendingWrites) {
            return;
          }

          const isFirstDocSighting = !cloudDocExistsRef.current;
          cloudDocExistsRef.current = true;
          syncCloudAvatarOnce();

          const rawRecord = snapshot.data() as Record<string, unknown>;
          const allowedDocKeys = new Set([
            'ownerId',
            'playerProfile',
            'drills',
            'rules',
            'sessions',
            'formFindings',
            'pitchLogs',
            'checkIns',
            'statSnapshots',
            'followedStarIds',
            'customMlbStars',
            'savedProIds',
            'proBreakdowns',
            'lastProSyncAt',
            'syncIntervalDays',
            'syncGeneration',
            'hasUnreadHighlights',
            'activeClubCode',
            'roleModelUid',
            'createdAt',
            'updatedAt',
          ]);
          const hasUnexpectedKeys = Object.keys(rawRecord).some(
            (key) => !allowedDocKeys.has(key),
          );
          const hasValidCreatedAtTimestamp =
            typeof (rawRecord.createdAt as { toMillis?: unknown } | null)?.toMillis ===
            'function';
          const missingCoreMeta =
            rawRecord.ownerId !== uid || !hasValidCreatedAtTimestamp;
          existingDocNeedsMigrationRef.current =
            hasUnexpectedKeys || missingCoreMeta;

          // If there are unsynced local edits (e.g. edited before reconnect or previous write failed),
          // push local edits UP outside the snapshot tick instead of letting older cloud data overwrite them!
          if (cloudDirtyRef.current || hasPendingLocalCloudWriteRef.current) {
            if (isFirstDocSighting && !hasPendingLocalCloudWriteRef.current) {
              window.setTimeout(() => {
                if (
                  authUserRef.current?.uid === uid &&
                  cloudDirtyRef.current &&
                  !isMigratingCloudDocRef.current
                ) {
                  void pushPayloadToFirestore(
                    uid,
                    latestPayloadRef.current,
                    'update',
                  );
                }
              }, 0);
            }
            return;
          }

          // Guard against stale server echoes right after a local mutation
          const rawData = snapshot.data() as Partial<SyncableTrainingPayload> & {
            updatedAt?: { toMillis?: () => number };
          };
          const remoteUpdatedMs =
            typeof rawData.updatedAt?.toMillis === 'function'
              ? rawData.updatedAt.toMillis()
              : 0;

          if (
            hasInitialHydratedRef.current &&
            (Date.now() - lastLocalMutationAtRef.current < 8000 ||
              (remoteUpdatedMs > 0 &&
                remoteUpdatedMs <= lastSyncedServerTimeRef.current))
          ) {
            return;
          }

          if (remoteUpdatedMs > 0) {
            lastSyncedServerTimeRef.current = remoteUpdatedMs;
          }

          hasInitialHydratedRef.current = true;
          setCloudSyncError(null);
          setCloudSyncStatus('synced');
          setLastCloudSyncAt(Date.now());

          const cur = latestPayloadRef.current;
          const nextPayload = sanitizeTrainingPayloadForCloud({
            playerProfile: rawData.playerProfile
              ? sanitizePlayerProfile(rawData.playerProfile)
              : cur.playerProfile,
            drills: Array.isArray(rawData.drills) ? rawData.drills : cur.drills,
            rules:
              Array.isArray(rawData.rules) && rawData.rules.length > 0
                ? hydrateRuleDiagrams(rawData.rules)
                : cur.rules,
            sessions: Array.isArray(rawData.sessions)
              ? rawData.sessions
              : cur.sessions,
            formFindings:
              Array.isArray(rawData.formFindings) && rawData.formFindings.length > 0
                ? rawData.formFindings
                : cur.formFindings,
            pitchLogs: Array.isArray(rawData.pitchLogs)
              ? rawData.pitchLogs
              : cur.pitchLogs,
            checkIns: Array.isArray(rawData.checkIns)
              ? rawData.checkIns
              : cur.checkIns,
            statSnapshots: Array.isArray(rawData.statSnapshots)
              ? rawData.statSnapshots
              : cur.statSnapshots,
            followedStarIds: Array.isArray(rawData.followedStarIds)
              ? rawData.followedStarIds
              : cur.followedStarIds,
            customMlbStars: Array.isArray(rawData.customMlbStars)
              ? rawData.customMlbStars
              : cur.customMlbStars,
            savedProIds: Array.isArray(rawData.savedProIds)
              ? rawData.savedProIds
              : cur.savedProIds,
            proBreakdowns:
              Array.isArray(rawData.proBreakdowns) &&
              rawData.proBreakdowns.length > 0
                ? rawData.proBreakdowns
                : cur.proBreakdowns,
            lastProSyncAt:
              typeof rawData.lastProSyncAt === 'number'
                ? rawData.lastProSyncAt
                : cur.lastProSyncAt,
            syncIntervalDays:
              rawData.syncIntervalDays === 0 ||
              rawData.syncIntervalDays === 7 ||
              rawData.syncIntervalDays === 14
                ? rawData.syncIntervalDays
                : cur.syncIntervalDays,
            syncGeneration:
              typeof rawData.syncGeneration === 'number'
                ? rawData.syncGeneration
                : cur.syncGeneration,
            hasUnreadHighlights:
              typeof rawData.hasUnreadHighlights === 'boolean'
                ? rawData.hasUnreadHighlights
                : cur.hasUnreadHighlights,
            activeClubCode:
              typeof rawData.activeClubCode === 'string'
                ? normalizeClubCode(rawData.activeClubCode)
                : cur.activeClubCode ?? '',
            roleModelUid:
              typeof rawData.roleModelUid === 'string'
                ? rawData.roleModelUid.trim()
                : cur.roleModelUid ?? '',
          });

          // Record synced snapshot JSON synchronously BEFORE applying React state so the sync effect knows it's clean
          const nextSerialized = JSON.stringify(nextPayload);
          lastSyncedCloudJsonRef.current = nextSerialized;
          latestPayloadRef.current = nextPayload;
          setCloudDirty(false);
          persistStateToLocalStorage(nextPayload);

          setPlayerProfile(nextPayload.playerProfile);
          setDrills(nextPayload.drills);
          setRules(nextPayload.rules);
          setSessions(nextPayload.sessions);
          setFormFindings(nextPayload.formFindings);
          setPitchLogs(nextPayload.pitchLogs);
          setCheckIns(nextPayload.checkIns);
          setStatSnapshots(nextPayload.statSnapshots);
          setFollowedStarIds(nextPayload.followedStarIds);
          setCustomMlbStars(nextPayload.customMlbStars);
          setSavedProIds(nextPayload.savedProIds);
          setProBreakdowns(nextPayload.proBreakdowns);
          setLastProSyncAt(nextPayload.lastProSyncAt);
          setSyncIntervalDays(nextPayload.syncIntervalDays);
          setSyncGeneration(nextPayload.syncGeneration);
          setHasUnreadHighlights(nextPayload.hasUnreadHighlights);
          setActiveClubCode(nextPayload.activeClubCode ?? '');
          setRoleModelUid(nextPayload.roleModelUid ?? '');
        } else if (!hasSeededCloudRef.current && !isMigratingCloudDocRef.current) {
          hasSeededCloudRef.current = true;
          window.setTimeout(() => {
            if (
              authUserRef.current?.uid === uid &&
              !cloudDocExistsRef.current &&
              !isMigratingCloudDocRef.current
            ) {
              void pushPayloadToFirestore(
                uid,
                latestPayloadRef.current,
                'create',
              ).then((ok) => {
                if (ok) {
                  syncCloudAvatarOnce();
                }
              });
            }
          }, 0);
        }
      },
      (err) => {
        const code =
          typeof (err as { code?: unknown })?.code === 'string'
            ? (err as { code: string }).code
            : '';
        try {
          handleFirestoreError(err, OperationType.GET, docPath);
        } catch {
          setCloudSyncStatus('error');
          setCloudSyncError(
            code
              ? `云端实时连接中断（${code}/get），请检查网络或重新登录。`
              : '云端实时连接中断，请检查网络或重新登录。',
          );
        }
      },
    );

    return () => unsubscribe();
  }, [
    authUser,
    persistLocalAvatar,
    persistStateToLocalStorage,
    pushPayloadToFirestore,
    saveAvatarToFirestore,
    setCloudDirty,
  ]);

  // Debounced auto-sync local state changes to Firestore (with no-op deduplication)
  useEffect(() => {
    if (!authUser || !cloudDocExistsRef.current) {
      return;
    }

    const currentSerialized = JSON.stringify(latestPayloadRef.current);
    if (currentSerialized === lastSyncedCloudJsonRef.current) {
      return;
    }

    setCloudDirty(true);
    hasPendingLocalCloudWriteRef.current = true;
    lastLocalMutationAtRef.current = Date.now();

    const uid = authUser.uid;
    if (cloudSyncTimerRef.current !== null) {
      window.clearTimeout(cloudSyncTimerRef.current);
    }
    const timer = window.setTimeout(() => {
      cloudSyncTimerRef.current = null;
      const payload = latestPayloadRef.current;
      const serialized = JSON.stringify(payload);
      if (serialized === lastSyncedCloudJsonRef.current) {
        hasPendingLocalCloudWriteRef.current = false;
        setCloudDirty(false);
        return;
      }
      void pushPayloadToFirestore(uid, payload, 'update');
    }, 900);
    cloudSyncTimerRef.current = timer;

    return () => {
      window.clearTimeout(timer);
      if (cloudSyncTimerRef.current === timer) {
        cloudSyncTimerRef.current = null;
      }
    };
  }, [
    authUser,
    pushPayloadToFirestore,
    setCloudDirty,
    playerProfile,
    drills,
    rules,
    sessions,
    formFindings,
    pitchLogs,
    checkIns,
    statSnapshots,
    followedStarIds,
    customMlbStars,
    savedProIds,
    proBreakdowns,
    lastProSyncAt,
    syncIntervalDays,
    syncGeneration,
    hasUnreadHighlights,
    activeClubCode,
    roleModelUid,
  ]);

  // Flush any pending cloud sync immediately when iOS PWA moves to background or closes
  useEffect(() => {
    const flushPendingOnHide = () => {
      if (document.visibilityState === 'hidden') {
        const uid = authUserRef.current?.uid;
        if (uid && cloudDocExistsRef.current && cloudDirtyRef.current) {
          if (cloudSyncTimerRef.current !== null) {
            window.clearTimeout(cloudSyncTimerRef.current);
            cloudSyncTimerRef.current = null;
          }
          void pushPayloadToFirestore(uid, latestPayloadRef.current, 'update');
        }
      }
    };
    document.addEventListener('visibilitychange', flushPendingOnHide);
    return () => document.removeEventListener('visibilitychange', flushPendingOnHide);
  }, [pushPayloadToFirestore]);

  const handleUpdatePlayerProfile = useCallback(
    (next: PlayerProfile) => {
      const sanitized = sanitizePlayerProfile(next);
      const nextPayload = sanitizeTrainingPayloadForCloud({
        ...latestPayloadRef.current,
        playerProfile: sanitized,
      });

      // Persist locally synchronously & mark dirty immediately so no stale cloud snapshot can overwrite
      latestPayloadRef.current = nextPayload;
      persistStateToLocalStorage(nextPayload);
      lastLocalMutationAtRef.current = Date.now();
      setCloudDirty(true);
      setPlayerProfile(sanitized);

      const uid = authUserRef.current?.uid;
      if (uid) {
        if (cloudSyncTimerRef.current !== null) {
          window.clearTimeout(cloudSyncTimerRef.current);
          cloudSyncTimerRef.current = null;
        }
        if (cloudDocExistsRef.current) {
          void pushPayloadToFirestore(uid, nextPayload, 'update');
        }
      }
    },
    [persistStateToLocalStorage, pushPayloadToFirestore, setCloudDirty],
  );

  const handleSignInGoogle = useCallback(async () => {
    setCloudSyncError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof (err as { code?: unknown })?.code === 'string'
          ? (err as { code: string }).code
          : '';
      const msg = err instanceof Error ? err.message : '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        msg.includes('popup-closed-by-user') ||
        msg.includes('cancelled-popup-request')
      ) {
        return;
      }
      if (
        code === 'auth/unauthorized-domain' ||
        msg.includes('unauthorized-domain')
      ) {
        setCloudSyncError(
          `UNAUTHORIZED_DOMAIN:${window.location.hostname}`,
        );
        return;
      }
      if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setCloudSyncError(
          '浏览器拦截了 Google 登录弹窗，请在 Safari/浏览器地址栏允许弹出窗口后重试。',
        );
        return;
      }
      if (
        code === 'auth/network-request-failed' ||
        msg.includes('network-request-failed')
      ) {
        setCloudSyncError(
          '无法连接 Google 登录服务器，请确认当前网络可以正常访问 Google 后重试。',
        );
        return;
      }
      setCloudSyncError(
        code
          ? `Google 登录未完成（${code}），请重试或检查浏览器弹窗设置。`
          : 'Google 登录未完成，请确认允许弹窗后重试。',
      );
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setCloudSyncError(null);
    try {
      setCloudDirty(false);
      await signOutUser();
    } catch {
      setCloudSyncError('退出登录失败，请稍后重试。');
    }
  }, [setCloudDirty]);

  const handleForceCloudSync = useCallback(async (): Promise<boolean> => {
    if (!authUser) return false;
    const uid = authUser.uid;
    const payload = latestPayloadRef.current;

    if (cloudSyncTimerRef.current !== null) {
      window.clearTimeout(cloudSyncTimerRef.current);
      cloudSyncTimerRef.current = null;
    }

    setCloudSyncError(null);
    const ok = await pushPayloadToFirestore(
      uid,
      payload,
      cloudDocExistsRef.current ? 'update' : 'create',
    );
    if (ok && avatarUrlRef.current) {
      await saveAvatarToFirestore(uid, avatarUrlRef.current);
    }
    return ok;
  }, [authUser, pushPayloadToFirestore, saveAvatarToFirestore]);

  const handlePullFromCloud = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (!authUser) {
      return { ok: false, message: '请先登录 Google 账号。' };
    }
    const uid = authUser.uid;
    const docPath = `users/${uid}`;
    setCloudSyncError(null);
    setCloudSyncStatus('syncing');
    try {
      await authUser.getIdToken(true);
      const snap = await getDocFromServer(doc(db, 'users', uid));
      if (!snap.exists()) {
        cloudDocExistsRef.current = false;
        setCloudSyncStatus('synced');
        return {
          ok: false,
          message:
            '当前 Google 账号在云端还没有档案（如果是另一台设备的数据，请确认两端登录的是同一个 Google 账号，或在旧设备先点一次「立即同步」）。',
        };
      }

      const rawData = snap.data() as Partial<SyncableTrainingPayload>;
      const cur = latestPayloadRef.current;
      const nextPayload = sanitizeTrainingPayloadForCloud({
        playerProfile: rawData.playerProfile
          ? sanitizePlayerProfile(rawData.playerProfile)
          : cur.playerProfile,
        drills: Array.isArray(rawData.drills) ? rawData.drills : cur.drills,
        rules:
          Array.isArray(rawData.rules) && rawData.rules.length > 0
            ? hydrateRuleDiagrams(rawData.rules)
            : cur.rules,
        sessions: Array.isArray(rawData.sessions) ? rawData.sessions : cur.sessions,
        formFindings:
          Array.isArray(rawData.formFindings) && rawData.formFindings.length > 0
            ? rawData.formFindings
            : cur.formFindings,
        pitchLogs: Array.isArray(rawData.pitchLogs) ? rawData.pitchLogs : cur.pitchLogs,
        checkIns: Array.isArray(rawData.checkIns) ? rawData.checkIns : cur.checkIns,
        statSnapshots: Array.isArray(rawData.statSnapshots)
          ? rawData.statSnapshots
          : cur.statSnapshots,
        followedStarIds: Array.isArray(rawData.followedStarIds)
          ? rawData.followedStarIds
          : cur.followedStarIds,
        customMlbStars: Array.isArray(rawData.customMlbStars)
          ? rawData.customMlbStars
          : cur.customMlbStars,
        savedProIds: Array.isArray(rawData.savedProIds)
          ? rawData.savedProIds
          : cur.savedProIds,
        proBreakdowns:
          Array.isArray(rawData.proBreakdowns) && rawData.proBreakdowns.length > 0
            ? rawData.proBreakdowns
            : cur.proBreakdowns,
        lastProSyncAt:
          typeof rawData.lastProSyncAt === 'number'
            ? rawData.lastProSyncAt
            : cur.lastProSyncAt,
        syncIntervalDays:
          rawData.syncIntervalDays === 0 ||
          rawData.syncIntervalDays === 7 ||
          rawData.syncIntervalDays === 14
            ? rawData.syncIntervalDays
            : cur.syncIntervalDays,
        syncGeneration:
          typeof rawData.syncGeneration === 'number'
            ? rawData.syncGeneration
            : cur.syncGeneration,
        hasUnreadHighlights:
          typeof rawData.hasUnreadHighlights === 'boolean'
            ? rawData.hasUnreadHighlights
            : cur.hasUnreadHighlights,
        activeClubCode:
          typeof rawData.activeClubCode === 'string'
            ? normalizeClubCode(rawData.activeClubCode)
            : cur.activeClubCode ?? '',
        roleModelUid:
          typeof rawData.roleModelUid === 'string'
            ? rawData.roleModelUid.trim()
            : cur.roleModelUid ?? '',
      });

      const nextSerialized = JSON.stringify(nextPayload);
      cloudDocExistsRef.current = true;
      hasInitialHydratedRef.current = true;
      hasPendingLocalCloudWriteRef.current = false;
      lastSyncedCloudJsonRef.current = nextSerialized;
      latestPayloadRef.current = nextPayload;
      setCloudDirty(false);
      persistStateToLocalStorage(nextPayload);

      setPlayerProfile(nextPayload.playerProfile);
      setDrills(nextPayload.drills);
      setRules(nextPayload.rules);
      setSessions(nextPayload.sessions);
      setFormFindings(nextPayload.formFindings);
      setPitchLogs(nextPayload.pitchLogs);
      setCheckIns(nextPayload.checkIns);
      setStatSnapshots(nextPayload.statSnapshots);
      setFollowedStarIds(nextPayload.followedStarIds);
      setCustomMlbStars(nextPayload.customMlbStars);
      setSavedProIds(nextPayload.savedProIds);
      setProBreakdowns(nextPayload.proBreakdowns);
      setLastProSyncAt(nextPayload.lastProSyncAt);
      setSyncIntervalDays(nextPayload.syncIntervalDays);
      setSyncGeneration(nextPayload.syncGeneration);
      setHasUnreadHighlights(nextPayload.hasUnreadHighlights);
      setActiveClubCode(nextPayload.activeClubCode ?? '');
      setRoleModelUid(nextPayload.roleModelUid ?? '');

      try {
        const avatarSnap = await getDoc(doc(db, 'users', uid, 'assets', 'avatar'));
        if (avatarSnap.exists()) {
          const remoteAvatar = avatarSnap.data()?.avatarUrl;
          if (
            typeof remoteAvatar === 'string' &&
            /^data:image\/(jpeg|png|webp);base64,/.test(remoteAvatar)
          ) {
            persistLocalAvatar(remoteAvatar);
          }
        }
      } catch {
        // Non-blocking avatar refresh
      }

      setCloudSyncStatus('synced');
      setLastCloudSyncAt(Date.now());
      return {
        ok: true,
        message: `已从云端拉取「${nextPayload.playerProfile.name}」的最新成长档案！`,
      };
    } catch (err) {
      const code =
        typeof (err as { code?: unknown })?.code === 'string'
          ? (err as { code: string }).code
          : 'unknown';
      try {
        handleFirestoreError(err, OperationType.GET, docPath);
      } catch {
        const msg = `云端拉取失败（${code}/pull · verified:${String(
          authUser.emailVerified,
        )}），请确认网络或重新登录。`;
        setCloudSyncStatus('error');
        setCloudSyncError(msg);
        return { ok: false, message: msg };
      }
    }
  }, [authUser, persistLocalAvatar, persistStateToLocalStorage, setCloudDirty]);

  const handleSyncProVideos = useCallback(
    async (options?: { force?: boolean; silent?: boolean }) => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      setIsSyncingPros(true);
      if (!options?.silent) {
        setSyncNotice(null);
      }

      try {
        const currentList = proBreakdownsRef.current;
        const currentSavedIds = savedProIdsRef.current;
        const lockedSaved = currentList.filter((item) =>
          currentSavedIds.includes(item.id),
        );
        const lockedYoutubeIds = new Set(lockedSaved.map((item) => item.youtubeId));

        // Exclude both bookmarked videos and currently shown unbookmarked videos so each update brings fresh clips
        const excludeYoutubeIds = Array.from(
          new Set(currentList.map((item) => item.youtubeId)),
        ).slice(0, 40);

        const nextGen = syncGenRef.current + 1;
        const params = new URLSearchParams({
          limit: '8',
          rotate: String(nextGen),
        });
        if (options?.force) {
          params.set('force', '1');
        }
        if (excludeYoutubeIds.length > 0) {
          params.set('excludeIds', excludeYoutubeIds.join(','));
        }

        const res = await fetch(`/api/youtube-mechanics?${params.toString()}`);
        const payload = (await res.json()) as {
          items?: ProBreakdown[];
          syncedAt?: number;
          error?: string;
        };

        if (!res.ok || !Array.isArray(payload.items) || payload.items.length === 0) {
          throw new Error(payload.error || '暂时没有获取到新的 YouTube 视频');
        }

        // Never overwrite or duplicate bookmarked videos
        const freshUnbookmarked = payload.items.filter(
          (item) =>
            !lockedYoutubeIds.has(item.youtubeId) &&
            !currentSavedIds.includes(item.id),
        );

        const merged = [...lockedSaved, ...freshUnbookmarked.slice(0, 8)];
        const now = typeof payload.syncedAt === 'number' ? payload.syncedAt : Date.now();

        setProBreakdowns(merged);
        setLastProSyncAt(now);
        setSyncGeneration(nextGen);
        setHasUnreadHighlights(true);
        setNotifications((prev) => [
          {
            id: `yt-sync-${now}`,
            title: 'YouTube 球星动作库已更新',
            body: `已永久保留 ${lockedSaved.length} 个收藏视频，新同步 ${freshUnbookmarked.slice(0, 8).length} 个最新教学视频。`,
            time: '刚刚',
            read: false,
            targetView: 'players',
          },
          ...prev.slice(0, 9),
        ]);
        setSyncNotice({
          tone: 'success',
          text:
            lockedSaved.length > 0
              ? `已锁定保留 ${lockedSaved.length} 个收藏视频，从 YouTube 更新了 ${freshUnbookmarked.slice(0, 8).length} 个最新视频。`
              : `已从 YouTube 同步 ${freshUnbookmarked.slice(0, 8).length} 个最新棒球动作视频。`,
        });
      } catch (err) {
        if (!options?.silent) {
          setSyncNotice({
            tone: 'error',
            text:
              err instanceof Error
                ? err.message
                : '同步 YouTube 视频失败，请检查网络后重试。',
          });
        }
      } finally {
        syncingRef.current = false;
        setIsSyncingPros(false);
      }
    },
    [],
  );

  // Automatic periodic refresh (default: every 7 days / once a week)
  useEffect(() => {
    if (syncIntervalDays <= 0) return;
    const dueMs = syncIntervalDays * DAY_MS;
    if (Date.now() - lastProSyncAt >= dueMs) {
      void handleSyncProVideos({ force: false, silent: true });
    }
  }, [syncIntervalDays, lastProSyncAt, handleSyncProVideos]);

  const navigate = (nextView: AppView) => {
    if (nextView !== currentView) {
      setPreviousView(currentView);
      setCurrentView(nextView);
    }
  };

  const recordTodayCheckIn = useCallback(
    (delta: { minutes?: number; drillsCompleted?: number; swings?: number; pitches?: number }) => {
      const todayKey = toLocalDateKey();
      const currentAgeGroup = playerProfile.ageGroup;
      setCheckIns((prev) => {
        const idx = prev.findIndex((c) => c.dateKey === todayKey);
        if (idx >= 0) {
          return prev.map((c, i) =>
            i === idx
              ? {
                  ...c,
                  ageGroup: currentAgeGroup,
                  minutes: Math.max(0, c.minutes + (delta.minutes ?? 0)),
                  drillsCompleted: Math.max(
                    0,
                    c.drillsCompleted + (delta.drillsCompleted ?? 0),
                  ),
                  swings: Math.max(0, c.swings + (delta.swings ?? 0)),
                  pitches: Math.max(0, c.pitches + (delta.pitches ?? 0)),
                }
              : c,
          );
        }
        return [
          ...prev,
          {
            dateKey: todayKey,
            ageGroup: currentAgeGroup,
            minutes: Math.max(0, delta.minutes ?? 0),
            drillsCompleted: Math.max(0, delta.drillsCompleted ?? 0),
            swings: Math.max(0, delta.swings ?? 0),
            pitches: Math.max(0, delta.pitches ?? 0),
          },
        ];
      });
    },
    [playerProfile.ageGroup],
  );

  const handleLogPitches = (entry: Omit<PitchLogEntry, 'id'>) => {
    const newEntry: PitchLogEntry = {
      ...entry,
      ageGroup: entry.ageGroup || playerProfile.ageGroup,
      id: `pitch-log-${Date.now()}`,
    };
    setPitchLogs((prev) => [newEntry, ...prev]);
    recordTodayCheckIn({ pitches: entry.pitches, minutes: 10 });
    setNotifications((prev) => [
      {
        id: `pitch-notif-${Date.now()}`,
        title: 'Pitch Smart 护臂记录已更新',
        body: `已记录今日${entry.context === 'game' ? '比赛' : '牛棚'}投球 ${entry.pitches} 球，系统已按 ${newEntry.ageGroup} 标准计算护臂休息倒计时。`,
        time: '刚刚',
        read: false,
        targetView: 'pitching-builder',
      },
      ...prev.slice(0, 9),
    ]);
  };

  const handleToggleDrill = (id: string) => {
    setDrills((prev) => {
      const target = prev.find((d) => d.id === id);
      if (target && !target.done) {
        recordTodayCheckIn({
          minutes: target.durationMin,
          drillsCompleted: 1,
          swings: target.repUnit?.includes('挥棒') ? (target.targetReps ?? 20) : 0,
        });
      }
      return prev.map((d) => (d.id === id ? { ...d, done: !d.done } : d));
    });
  };

  const handleToggleSelectDrill = (drill: DailyDrill) => {
    setDrills((prev) => {
      const exists = prev.some((d) => d.id === drill.id);
      if (exists) {
        return prev.filter((d) => d.id !== drill.id);
      }
      return [...prev, { ...drill, done: false }];
    });
  };

  const handleStartDailySession = () => {
    if (drills.length === 0) return;
    const pending = drills.filter((d) => !d.done);
    const list = pending.length > 0 ? pending : drills;
    setActiveSession({
      mode: 'daily',
      title: '今日钻石训练课',
      subtitle: `${playerProfile.ageGroup} · 连续第 ${String(Math.max(1, streakDays)).padStart(2, '0')} 天`,
      steps: list.map((d) => ({
        id: d.id,
        title: d.title,
        cue: `保持标准姿势完成：${d.subtitle}`,
        durationSec: d.durationMin * 60,
        targetReps: d.targetReps ?? 20,
        repUnit: d.repUnit ?? '次',
      })),
    });
  };

  const handleJumpToPlanner = (
    targetView: 'batting-planner' | 'pitching-builder',
    drillId?: string,
  ) => {
    if (targetView === 'batting-planner' && drillId) {
      setSelectedBattingIds((prev) =>
        prev.includes(drillId) ? prev : [...prev, drillId],
      );
    }
    if (targetView === 'pitching-builder' && drillId) {
      setSelectedPitchingIds((prev) =>
        prev.includes(drillId) ? prev : [...prev, drillId],
      );
    }
    navigate(targetView);
  };

  const handleToggleRuleMastered = (id: string) => {
    setRules((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const nextMastered = !r.mastered;
        if (nextMastered) {
          setRulesMeta((meta) => ({
            ...meta,
            lifetimeMasteredIds: meta.lifetimeMasteredIds.includes(id)
              ? meta.lifetimeMasteredIds
              : [...meta.lifetimeMasteredIds, id],
          }));
        }
        return { ...r, mastered: nextMastered };
      }),
    );
  };

  const handleReplaceRulesWave = (nextRules: BaseballRule[]) => {
    const cleanNext = hydrateRuleDiagrams(nextRules);
    const currentMasteredIds = rules.filter((r) => r.mastered).map((r) => r.id);
    setRulesMeta((meta) => ({
      waveNumber: meta.waveNumber + 1,
      seenRuleIds: Array.from(
        new Set([
          ...meta.seenRuleIds,
          ...rules.map((r) => r.id),
          ...cleanNext.map((r) => r.id),
        ]),
      ),
      lifetimeMasteredIds: Array.from(
        new Set([...meta.lifetimeMasteredIds, ...currentMasteredIds]),
      ),
    }));
    setRules(cleanNext);
  };

  const totalMasteredLifetime = useMemo(() => {
    const merged = new Set([
      ...rulesMeta.lifetimeMasteredIds,
      ...rules.filter((r) => r.mastered).map((r) => r.id),
    ]);
    return merged.size;
  }, [rulesMeta.lifetimeMasteredIds, rules]);

  const handleToggleSavedPro = (id: string) => {
    setSavedProIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleToggleSessionMilestone = (id: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isMilestone: !s.isMilestone } : s)),
    );
  };

  const handleDeleteSession = (id: string) => {
    const target = sessions.find((s) => s.id === id);
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (selectedSessionDetailId === id) {
      setSelectedSessionDetailId(null);
    }
    if (target?.findings && target.findings.length > 0) {
      const findingIds = new Set(target.findings.map((f) => f.id));
      setFormFindings((prev) => prev.filter((f) => !findingIds.has(f.id)));
    }
  };

  const handleRestoreSession = (session: RecordedSession) => {
    setSessions((prev) =>
      prev.some((s) => s.id === session.id) ? prev : [session, ...prev],
    );
  };

  const handleToggleFindingMilestone = (id: string) => {
    setFormFindings((prev) =>
      prev.map((f) => (f.id === id ? { ...f, isMilestone: !f.isMilestone } : f)),
    );
  };

  const handleDeleteFinding = (id: string) => {
    setFormFindings((prev) => prev.filter((f) => f.id !== id));
  };

  const handleRestoreFinding = (finding: FormFinding) => {
    setFormFindings((prev) =>
      prev.some((f) => f.id === finding.id) ? prev : [finding, ...prev],
    );
  };

  const handleToggleFollowStar = useCallback((starId: string) => {
    setFollowedStarIds((prev) =>
      prev.includes(starId) ? prev.filter((id) => id !== starId) : [starId, ...prev],
    );
  }, []);

  const handleAddCustomStar = useCallback((star: MlbStarProfile) => {
    setCustomMlbStars((prev) => [star, ...prev.filter((s) => s.id !== star.id)]);
    setFollowedStarIds((prev) => (prev.includes(star.id) ? prev : [star.id, ...prev]));
  }, []);

  const handleRemoveCustomStar = useCallback((starId: string) => {
    setCustomMlbStars((prev) => prev.filter((s) => s.id !== starId));
    setFollowedStarIds((prev) => prev.filter((id) => id !== starId));
  }, []);

  const handleFetchStarVideos = useCallback(
    async (star: MlbStarProfile): Promise<{ count: number; error?: string }> => {
      try {
        const params = new URLSearchParams({
          q: star.nameEn || star.nameCn,
          label: star.nameCn || star.nameEn,
          nameEn: star.nameEn,
          nameCn: star.nameCn,
          team: `${star.teamCn} · #${star.jerseyNumber}`,
          category: star.category === 'pitching' ? 'pitching' : 'hitting',
          starId: star.id,
        });
        const res = await fetch(`/api/mlb-star-videos?${params.toString()}`);
        const payload = (await res.json()) as {
          items?: ProBreakdown[];
          error?: string;
        };
        if (!res.ok || !Array.isArray(payload.items) || payload.items.length === 0) {
          return {
            count: 0,
            error: payload.error || '暂时没有检索到新的 YouTube 教学视频，请稍后再试。',
          };
        }

        const existingYt = new Set(proBreakdownsRef.current.map((b) => b.youtubeId));
        const fresh = payload.items.filter((item) => !existingYt.has(item.youtubeId));
        if (fresh.length > 0) {
          setProBreakdowns((prev) => [...fresh, ...prev]);
        }
        return { count: fresh.length > 0 ? fresh.length : payload.items.length };
      } catch {
        return { count: 0, error: '网络请求失败，请检查联网状态后重试。' };
      }
    },
    [],
  );

  const unreadCount = notifications.filter((n) => !n.read).length;
  const isSubflow =
    currentView === 'batting-planner' || currentView === 'pitching-builder';

  const streakDays = useMemo(() => computeTrueStreakDays(checkIns), [checkIns]);
  const weeklyMinutes = useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 6);
    const cutoffKey = toLocalDateKey(cutoff);
    return checkIns
      .filter((c) => c.dateKey >= cutoffKey)
      .reduce((sum, c) => sum + c.minutes, 0);
  }, [checkIns]);

  const playerRatings = useMemo(
    () =>
      computePlayerRatings({
        profile: playerProfile,
        drills,
        sessions,
        pitchLogs,
        rules,
        checkIns,
        savedProIds,
      }),
    [playerProfile, drills, sessions, pitchLogs, rules, checkIns, savedProIds],
  );

  const latestSession = sessions[0];
  const latestSpeedMph = sessions.find((s) => typeof s.speedMph === 'number')?.speedMph;
  const topFinding =
    formFindings.find((f) => f.status === 'needs-work') ?? formFindings[0];

  const handleSaveStatSnapshot = useCallback(
    (input: { label: string; batSpec?: string; note?: string }) => {
      const now = Date.now();
      const statMap = new Map(playerRatings.stats.map((s) => [s.key, s.total]));
      const snap: StatSnapshot = {
        id: `snap-${now}`,
        dateKey: toLocalDateKey(),
        createdAtMs: now,
        label: input.label,
        ageGroup: playerProfile.ageGroup,
        age: playerProfile.age,
        heightCm: playerProfile.heightCm,
        ovr: playerRatings.ovr,
        stats: {
          contact: statMap.get('contact') ?? playerProfile.baseStats.contact,
          power: statMap.get('power') ?? playerProfile.baseStats.power,
          control: statMap.get('control') ?? playerProfile.baseStats.control,
          fielding: statMap.get('fielding') ?? playerProfile.baseStats.fielding,
          speed: statMap.get('speed') ?? playerProfile.baseStats.speed,
          stamina: statMap.get('stamina') ?? playerProfile.baseStats.stamina,
        },
        batSpec: input.batSpec,
        note: input.note,
      };
      setStatSnapshots((prev) => [snap, ...prev]);
    },
    [playerProfile, playerRatings],
  );

  const buildLocalArchiveBackup = useCallback((): LocalArchiveBackup => {
    return {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      appName: 'Diamond Baseball Club',
      avatarUrl,
      playerProfile,
      drills,
      rules,
      sessions,
      formFindings,
      pitchLogs,
      checkIns,
      statSnapshots,
      followedStarIds,
      customMlbStars,
      savedProIds,
      proBreakdowns,
    };
  }, [
    avatarUrl,
    playerProfile,
    drills,
    rules,
    sessions,
    formFindings,
    pitchLogs,
    checkIns,
    statSnapshots,
    followedStarIds,
    customMlbStars,
    savedProIds,
    proBreakdowns,
  ]);

  const latestBackupRef = useRef<LocalArchiveBackup>(buildLocalArchiveBackup());
  latestBackupRef.current = buildLocalArchiveBackup();

  const applyParsedBackup = useCallback(
    (
      parsed: Partial<LocalArchiveBackup>,
      options?: { fromOneDrive?: boolean },
    ): { ok: boolean; message: string } => {
      if (options?.fromOneDrive) {
        skipNextOneDriveAutoSyncRef.current = true;
      }
      lastLocalMutationAtRef.current = Date.now();
      setCloudDirty(true);
      if (parsed.playerProfile) {
        setPlayerProfile(sanitizePlayerProfile(parsed.playerProfile));
      }
      if (typeof parsed.avatarUrl === 'string' && parsed.avatarUrl.startsWith('data:image/')) {
        handleUpdateAvatar(parsed.avatarUrl);
      }
      if (Array.isArray(parsed.drills)) setDrills(parsed.drills);
      if (Array.isArray(parsed.rules) && parsed.rules.length > 0) {
        setRules(hydrateRuleDiagrams(parsed.rules));
      }
      if (Array.isArray(parsed.sessions)) setSessions(parsed.sessions);
      if (Array.isArray(parsed.formFindings)) setFormFindings(parsed.formFindings);
      if (Array.isArray(parsed.pitchLogs)) setPitchLogs(parsed.pitchLogs);
      if (Array.isArray(parsed.checkIns)) setCheckIns(parsed.checkIns);
      if (Array.isArray(parsed.statSnapshots)) setStatSnapshots(parsed.statSnapshots);
      if (Array.isArray(parsed.followedStarIds)) setFollowedStarIds(parsed.followedStarIds);
      if (Array.isArray(parsed.customMlbStars)) setCustomMlbStars(parsed.customMlbStars);
      if (Array.isArray(parsed.savedProIds)) setSavedProIds(parsed.savedProIds);
      if (Array.isArray(parsed.proBreakdowns) && parsed.proBreakdowns.length > 0) {
        setProBreakdowns(parsed.proBreakdowns);
      }
      return {
        ok: true,
        message: `已成功恢复 ${parsed.checkIns?.length ?? 0} 天打卡记录、${parsed.sessions?.length ?? 0} 条视频分析与 ${parsed.statSnapshots?.length ?? 0} 份能力快照！`,
      };
    },
    [handleUpdateAvatar, setCloudDirty],
  );

  const handleExportJsonBackup = useCallback(() => {
    const backup = buildLocalArchiveBackup();
    triggerFileDownload(
      JSON.stringify(backup, null, 2),
      `${playerProfile.name}-成长档案备份-${toLocalDateKey()}.json`,
      'application/json;charset=utf-8;',
    );
  }, [buildLocalArchiveBackup, playerProfile.name]);

  const handleImportJsonBackup = useCallback(
    (rawJson: string): { ok: boolean; message: string } => {
      const parsed = parseLocalBackupJson(rawJson);
      if (!parsed) {
        return { ok: false, message: '文件格式无效，请选择本应用导出的 JSON 备份文件。' };
      }
      return applyParsedBackup(parsed);
    },
    [applyParsedBackup],
  );

  // Detect OneDrive server configuration and any existing cookie-backed session on mount
  useEffect(() => {
    let active = true;
    void fetchOneDriveStatus(null)
      .then((res) => {
        if (!active) return;
        setOneDrive((prev) => ({
          ...prev,
          configured: res.configured,
          connected: res.connected,
          redirectUri: res.redirectUri,
          account: res.account,
          status: res.connected ? 'synced' : 'idle',
          lastBackupAt: res.lastBackupAt,
          lastBackupSize: res.lastBackupSize,
          error: null,
        }));
      })
      .catch(() => {
        // Keep default unconfigured/offline state silently
      });
    return () => {
      active = false;
    };
  }, []);

  // Listen for OneDrive OAuth popup callback messages
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      const data = event.data as {
        type?: string;
        sessionToken?: string;
        account?: OneDriveAccount | null;
        error?: string;
      } | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'ONEDRIVE_OAUTH_SUCCESS') {
        const nextToken =
          typeof data.sessionToken === 'string' && data.sessionToken.length > 0
            ? data.sessionToken
            : null;
        setOneDriveSessionToken(nextToken);
        oneDriveSessionTokenRef.current = nextToken;
        setOneDrive((prev) => ({
          ...prev,
          configured: true,
          connected: true,
          account: data.account ?? prev.account,
          status: 'syncing',
          error: null,
        }));

        // Perform an immediate initial backup so the archive is protected right away
        void uploadOneDriveBackup(nextToken, latestBackupRef.current)
          .then((res) => {
            setOneDrive((prev) => ({
              ...prev,
              status: 'synced',
              lastBackupAt: res.syncedAt,
              lastBackupSize: res.size,
              error: null,
            }));
          })
          .catch((err) => {
            const status = (err as Error & { status?: number }).status;
            if (status === 401) {
              setOneDriveSessionToken(null);
              oneDriveSessionTokenRef.current = null;
              setOneDrive((prev) => ({
                ...prev,
                connected: false,
                account: null,
                status: 'error',
                error: 'OneDrive 会话已失效，请重新授权连接。',
              }));
              return;
            }
            setOneDrive((prev) => ({
              ...prev,
              status: 'error',
              error:
                err instanceof Error
                  ? err.message
                  : '已连接 OneDrive，但首次上传失败，请点击「立即同步」重试。',
            }));
          });
      } else if (data.type === 'ONEDRIVE_OAUTH_ERROR') {
        setOneDrive((prev) => ({
          ...prev,
          status: 'error',
          error:
            typeof data.error === 'string' && data.error.trim()
              ? data.error
              : 'OneDrive 授权未完成，请重试。',
        }));
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Debounced automatic OneDrive sync whenever local training archive changes
  useEffect(() => {
    if (!oneDrive.connected) return;
    if (skipNextOneDriveAutoSyncRef.current) {
      skipNextOneDriveAutoSyncRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      setOneDrive((prev) =>
        prev.connected ? { ...prev, status: 'syncing', error: null } : prev,
      );
      void uploadOneDriveBackup(
        oneDriveSessionTokenRef.current,
        latestBackupRef.current,
      )
        .then((res) => {
          setOneDrive((prev) => ({
            ...prev,
            status: 'synced',
            lastBackupAt: res.syncedAt,
            lastBackupSize: res.size,
            error: null,
          }));
        })
        .catch((err) => {
          const status = (err as Error & { status?: number }).status;
          if (status === 401) {
            setOneDriveSessionToken(null);
            oneDriveSessionTokenRef.current = null;
            setOneDrive((prev) => ({
              ...prev,
              connected: false,
              account: null,
              status: 'error',
              error: 'OneDrive 登录会话已过期，请重新授权连接。',
            }));
            return;
          }
          setOneDrive((prev) => ({
            ...prev,
            status: 'error',
            error:
              err instanceof Error
                ? err.message
                : '自动上传 OneDrive 失败，本地档案仍安全保留。',
          }));
        });
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [
    oneDrive.connected,
    avatarUrl,
    playerProfile,
    drills,
    rules,
    sessions,
    formFindings,
    pitchLogs,
    checkIns,
    statSnapshots,
    followedStarIds,
    customMlbStars,
    savedProIds,
    proBreakdowns,
  ]);

  const handleConnectOneDrive = useCallback(async () => {
    setOneDrive((prev) => ({ ...prev, status: 'connecting', error: null }));
    try {
      const { url, redirectUri } = await fetchOneDriveAuthUrl();
      if (redirectUri) {
        setOneDrive((prev) => ({ ...prev, redirectUri }));
      }
      const popup = window.open(url, 'onedrive_oauth', 'width=560,height=700');
      if (!popup) {
        setOneDrive((prev) => ({
          ...prev,
          status: 'error',
          error: '浏览器拦截了授权窗口，请允许本页面弹出窗口后重试。',
        }));
      }
    } catch (err) {
      setOneDrive((prev) => ({
        ...prev,
        status: 'error',
        error:
          err instanceof Error
            ? err.message
            : '暂时无法发起 OneDrive 授权，请检查配置。',
      }));
    }
  }, []);

  const handleBackupOneDriveNow = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    setOneDrive((prev) => ({ ...prev, status: 'syncing', error: null }));
    try {
      const res = await uploadOneDriveBackup(
        oneDriveSessionTokenRef.current,
        latestBackupRef.current,
      );
      setOneDrive((prev) => ({
        ...prev,
        status: 'synced',
        lastBackupAt: res.syncedAt,
        lastBackupSize: res.size,
        error: null,
      }));
      return {
        ok: true,
        message: '已成功将最新成长档案同步到 OneDrive 应用专属文件夹！',
      };
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      if (status === 401) {
        setOneDriveSessionToken(null);
        oneDriveSessionTokenRef.current = null;
        setOneDrive((prev) => ({
          ...prev,
          connected: false,
          account: null,
          status: 'error',
          error: 'OneDrive 登录会话已过期，请重新授权连接。',
        }));
        return { ok: false, message: 'OneDrive 登录会话已过期，请重新授权连接。' };
      }
      const msg =
        err instanceof Error ? err.message : '同步到 OneDrive 失败，请稍后重试。';
      setOneDrive((prev) => ({ ...prev, status: 'error', error: msg }));
      return { ok: false, message: msg };
    }
  }, []);

  const handleRestoreOneDrive = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    setOneDrive((prev) => ({ ...prev, status: 'syncing', error: null }));
    try {
      const res = await downloadOneDriveBackup(oneDriveSessionTokenRef.current);
      if (!res.exists || !res.backup) {
        setOneDrive((prev) => ({ ...prev, status: 'synced', error: null }));
        return {
          ok: false,
          message: 'OneDrive 中还没有找到历史备份，请先点击「立即同步」保存当前档案。',
        };
      }
      const applied = applyParsedBackup(res.backup, { fromOneDrive: true });
      const modifiedMs = res.lastModifiedDateTime
        ? Date.parse(res.lastModifiedDateTime)
        : NaN;
      setOneDrive((prev) => ({
        ...prev,
        status: 'synced',
        lastBackupAt: Number.isFinite(modifiedMs) ? modifiedMs : prev.lastBackupAt,
        lastBackupSize: typeof res.size === 'number' ? res.size : prev.lastBackupSize,
        error: null,
      }));
      return applied;
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      if (status === 401) {
        setOneDriveSessionToken(null);
        oneDriveSessionTokenRef.current = null;
        setOneDrive((prev) => ({
          ...prev,
          connected: false,
          account: null,
          status: 'error',
          error: 'OneDrive 登录会话已过期，请重新授权连接。',
        }));
        return { ok: false, message: 'OneDrive 登录会话已过期，请重新授权连接。' };
      }
      const msg =
        err instanceof Error ? err.message : '从 OneDrive 恢复档案失败，请稍后重试。';
      setOneDrive((prev) => ({ ...prev, status: 'error', error: msg }));
      return { ok: false, message: msg };
    }
  }, [applyParsedBackup]);

  const handleDisconnectOneDrive = useCallback(async () => {
    try {
      await disconnectOneDrive(oneDriveSessionTokenRef.current);
    } catch {
      // Clear local session regardless of network outcome
    }
    setOneDriveSessionToken(null);
    oneDriveSessionTokenRef.current = null;
    setOneDrive((prev) => ({
      ...prev,
      connected: false,
      account: null,
      status: 'idle',
      lastBackupAt: null,
      lastBackupSize: null,
      error: null,
    }));
  }, []);

  const handleBackupToICloud = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    try {
      const res = await shareBackupToICloud(
        latestBackupRef.current,
        playerProfile.name,
      );
      if (res.cancelled) {
        return { ok: false, message: '已取消本次 iCloud 备份。' };
      }
      const now = Date.now();
      setLastIcloudBackupAt(now);
      try {
        window.localStorage.setItem(ICLOUD_BACKUP_KEY, String(now));
      } catch {
        // Ignore storage quota errors
      }
      return {
        ok: true,
        message:
          res.method === 'share'
            ? '已打开系统分享菜单，选择「存储到“文件”」即可直接存入 iCloud 云盘！'
            : `已生成档案文件 ${res.fileName}，可拖拽或存入 iCloud 云盘保存。`,
      };
    } catch {
      return { ok: false, message: '备份文件生成失败，请稍后重试。' };
    }
  }, [playerProfile.name]);

  const handleDismissICloudReminder = useCallback(() => {
    const todayKey = toLocalDateKey();
    setDismissedIcloudDate(todayKey);
    try {
      window.localStorage.setItem(ICLOUD_DISMISS_KEY, todayKey);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const showDailyICloudReminder = useMemo(() => {
    if (oneDrive.connected || Boolean(authUser)) return false;
    const todayKey = toLocalDateKey();
    if (dismissedIcloudDate === todayKey) return false;
    if (lastIcloudBackupAt && toLocalDateKey(new Date(lastIcloudBackupAt)) === todayKey) {
      return false;
    }
    const todayCheckIn = checkIns.find((c) => c.dateKey === todayKey);
    const hasTodayCheckIn = Boolean(
      todayCheckIn &&
        (todayCheckIn.minutes > 0 ||
          todayCheckIn.drillsCompleted > 0 ||
          todayCheckIn.swings > 0 ||
          todayCheckIn.pitches > 0),
    );
    const hasDoneDrill = drills.some((d) => d.done);
    const hasTodayPitch = pitchLogs.some((p) => p.dateKey === todayKey);
    const hasTodaySession = sessions.some(
      (s) => s.createdAtMs && toLocalDateKey(new Date(s.createdAtMs)) === todayKey,
    );
    return hasTodayCheckIn || hasDoneDrill || hasTodayPitch || hasTodaySession;
  }, [
    oneDrive.connected,
    authUser,
    dismissedIcloudDate,
    lastIcloudBackupAt,
    checkIns,
    drills,
    pitchLogs,
    sessions,
  ]);

  // Load personal training photos from local IndexedDB + Firestore cloud archive
  useEffect(() => {
    let active = true;
    void loadLocalPhotoMoments().then((localList) => {
      if (active) setPersonalMoments(localList);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authUser) return;
    let active = true;
    void loadPersonalCloudMoments(authUser.uid).then((cloudList) => {
      if (!active || cloudList.length === 0) return;
      setPersonalMoments((prev) => {
        const byId = new Map<string, TrainingPhotoMoment>();
        for (const item of cloudList) byId.set(item.id, item);
        for (const item of prev) {
          if (!byId.has(item.id)) byId.set(item.id, item);
        }
        return Array.from(byId.values()).sort(
          (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0),
        );
      });
    });
    return () => {
      active = false;
    };
  }, [authUser]);

  const weeklyPhotoCount = useMemo(() => {
    const cutoff = Date.now() - 7 * DAY_MS;
    return personalMoments.filter((m) => (m.createdAtMs || 0) >= cutoff).length;
  }, [personalMoments]);

  const myWeeklyEffort = useMemo(
    () => computeWeeklyEffortSummary(checkIns, streakDays, weeklyPhotoCount),
    [checkIns, streakDays, weeklyPhotoCount],
  );

  const todayCheckInStats = useMemo(() => {
    const todayKey = toLocalDateKey();
    const rec = checkIns.find((c) => c.dateKey === todayKey);
    return {
      minutes: rec?.minutes ?? 0,
      swings: rec?.swings ?? 0,
    };
  }, [checkIns]);

  const refreshClubDashboard = useCallback(
    async (codeOverride?: string) => {
      const code = normalizeClubCode(codeOverride ?? activeClubCode);
      if (!authUser || code.length < 4) {
        setActiveClub(null);
        setClubMembers([]);
        setClubCheers([]);
        setClubMoments([]);
        return;
      }
      setLoadingClub(true);
      setClubError(null);
      try {
        const data = await loadClubDashboard(code);
        if (!data.club) {
          setActiveClub(null);
          setClubMembers([]);
          setClubCheers([]);
          setClubMoments([]);
          setClubError(`球队邀请码「${code}」已不存在或已被解散。`);
        } else {
          setActiveClub(data.club);
          setClubMembers(data.members);
          setClubCheers(data.cheers);
          setClubMoments(data.moments);
        }
      } catch {
        setClubError('拉取球队最新排行与相片墙失败，请点击刷新重试。');
      } finally {
        setLoadingClub(false);
      }
    },
    [authUser, activeClubCode],
  );

  useEffect(() => {
    if (!authUser || activeClubCode.length < 4) {
      setActiveClub(null);
      setClubMembers([]);
      setClubCheers([]);
      setClubMoments([]);
      return;
    }
    void refreshClubDashboard(activeClubCode);
  }, [authUser, activeClubCode, refreshClubDashboard]);

  // Keep my public ClubMemberCard fresh when my weekly effort or profile updates (debounced, no-op guarded)
  useEffect(() => {
    if (!authUser || !activeClub || activeClubCode.length < 4) return;
    const summaryFingerprint = JSON.stringify({
      clubCode: activeClubCode,
      name: playerProfile.name,
      jersey: playerProfile.jerseyNumber,
      position: playerProfile.position,
      ageGroup: playerProfile.ageGroup,
      ovr: playerRatings.ovr,
      streakDays,
      effort: myWeeklyEffort,
      totalPhotos: personalMoments.length,
      hasAvatar: Boolean(avatarUrl),
    });
    if (summaryFingerprint === lastClubCardSyncJsonRef.current) return;

    const timer = window.setTimeout(() => {
      void syncMyClubMemberCard({
        uid: authUser.uid,
        clubCode: activeClubCode,
        profile: playerProfile,
        avatarUrl,
        ovr: playerRatings.ovr,
        streakDays,
        effort: myWeeklyEffort,
        totalPhotos: personalMoments.length,
      })
        .then(() => {
          lastClubCardSyncJsonRef.current = summaryFingerprint;
        })
        .catch(() => {
          // Non-blocking
        });
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [
    authUser,
    activeClub,
    activeClubCode,
    playerProfile,
    avatarUrl,
    playerRatings.ovr,
    streakDays,
    myWeeklyEffort,
    personalMoments.length,
  ]);

  const handleCreateClub = useCallback(
    async (input: {
      name: string;
      ageGroup: string;
      city: string;
      desiredCode?: string;
      weeklyGoalSwings: number;
    }): Promise<boolean> => {
      if (!authUser) return false;
      setClubError(null);
      const squad = await createClubSquad({
        uid: authUser.uid,
        name: input.name,
        ageGroup: input.ageGroup,
        city: input.city,
        desiredCode: input.desiredCode,
        weeklyGoalSwings: input.weeklyGoalSwings,
        profile: playerProfile,
        avatarUrl,
        ovr: playerRatings.ovr,
        streakDays,
        effort: myWeeklyEffort,
        totalPhotos: personalMoments.length,
      });
      setActiveClubCode(squad.clubCode);
      setActiveClub(squad);
      await refreshClubDashboard(squad.clubCode);
      return true;
    },
    [
      authUser,
      playerProfile,
      avatarUrl,
      playerRatings.ovr,
      streakDays,
      myWeeklyEffort,
      personalMoments.length,
      refreshClubDashboard,
    ],
  );

  const handleJoinClub = useCallback(
    async (rawCode: string): Promise<boolean> => {
      if (!authUser) return false;
      setClubError(null);
      const squad = await joinClubSquad({
        uid: authUser.uid,
        rawCode,
        profile: playerProfile,
        avatarUrl,
        ovr: playerRatings.ovr,
        streakDays,
        effort: myWeeklyEffort,
        totalPhotos: personalMoments.length,
      });
      setActiveClubCode(squad.clubCode);
      setActiveClub(squad);
      await refreshClubDashboard(squad.clubCode);
      return true;
    },
    [
      authUser,
      playerProfile,
      avatarUrl,
      playerRatings.ovr,
      streakDays,
      myWeeklyEffort,
      personalMoments.length,
      refreshClubDashboard,
    ],
  );

  const handleLeaveClub = useCallback(async () => {
    if (!authUser || !activeClubCode) return;
    try {
      await leaveClubSquad(authUser.uid, activeClubCode);
    } catch {
      // Proceed to clear local membership cleanly
    }
    setActiveClubCode('');
    setRoleModelUid('');
    setActiveClub(null);
    setClubMembers([]);
    setClubCheers([]);
    setClubMoments([]);
  }, [authUser, activeClubCode]);

  const handleSendClubCheer = useCallback(
    async (target: ClubMemberCard, kind: ClubCheerKind): Promise<boolean> => {
      if (!authUser || !activeClubCode || target.uid === authUser.uid) {
        return false;
      }
      try {
        const cheer = await sendTeammateCheer({
          clubCode: activeClubCode,
          fromUid: authUser.uid,
          fromName: playerProfile.name,
          toUid: target.uid,
          toName: target.name,
          kind,
        });
        setClubCheers((prev) => [cheer, ...prev.filter((c) => c.id !== cheer.id)]);
        return true;
      } catch {
        setClubError('加油发送未完成，请稍后重试。');
        return false;
      }
    },
    [authUser, activeClubCode, playerProfile.name],
  );

  const handleToggleCaptain = useCallback(
    async (member: ClubMemberCard) => {
      if (!activeClubCode) return;
      const nextRole = member.role === 'captain' ? 'member' : 'captain';
      try {
        await setTeammateCaptainRole(activeClubCode, member.uid, nextRole);
        await refreshClubDashboard(activeClubCode);
      } catch {
        setClubError('调整队长权限失败，请确认你是球队创建者。');
      }
    },
    [activeClubCode, refreshClubDashboard],
  );

  const handleUploadTrainingPhoto = useCallback(
    async (input: {
      photoUrl: string;
      tag: TrainingPhotoTag;
      caption: string;
      shareToClub: boolean;
      minutes: number;
      swings: number;
    }): Promise<boolean> => {
      const moment = await uploadTrainingPhotoMoment({
        uid: authUser?.uid ?? null,
        clubCode: activeClubCode,
        shareToClub: input.shareToClub,
        profile: playerProfile,
        tag: input.tag,
        caption: input.caption,
        photoUrl: input.photoUrl,
        minutes: input.minutes,
        swings: input.swings,
      });
      setPersonalMoments((prev) => [moment, ...prev.filter((m) => m.id !== moment.id)]);
      if (input.shareToClub && activeClubCode.length >= 4) {
        setClubMoments((prev) => [moment, ...prev.filter((m) => m.id !== moment.id)]);
      }
      return true;
    },
    [authUser, activeClubCode, playerProfile],
  );

  const handleDeleteTrainingPhoto = useCallback(
    async (moment: TrainingPhotoMoment) => {
      await deleteTrainingPhotoMoment({
        uid: authUser?.uid ?? null,
        moment,
      });
      setPersonalMoments((prev) => prev.filter((m) => m.id !== moment.id));
      setClubMoments((prev) => prev.filter((m) => m.id !== moment.id));
    },
    [authUser],
  );

  const activeRoleModelMember = useMemo(() => {
    if (!activeClub || clubMembers.length === 0) return null;
    if (roleModelUid) {
      const exact = clubMembers.find(
        (m) => m.uid === roleModelUid && m.uid !== authUser?.uid,
      );
      if (exact) return exact;
    }
    return null;
  }, [activeClub, clubMembers, roleModelUid, authUser]);

  const overlays = (
    <>
      <PhotoUploadSheet
        open={photoUploadOpen}
        onClose={() => setPhotoUploadOpen(false)}
        clubName={activeClub?.name ?? null}
        hasActiveClub={Boolean(activeClub)}
        isSignedIn={Boolean(authUser)}
        todayMinutes={todayCheckInStats.minutes}
        todaySwings={todayCheckInStats.swings}
        onSubmitPhoto={handleUploadTrainingPhoto}
      />
      <PlayerProfileSheet
        open={profileSheetOpen}
        onClose={() => setProfileSheetOpen(false)}
        profile={playerProfile}
        avatarUrl={avatarUrl}
        onUpdateAvatar={handleUpdateAvatar}
        ratings={playerRatings}
        onUpdateProfile={handleUpdatePlayerProfile}
        oneDrive={oneDrive}
        onConnectOneDrive={handleConnectOneDrive}
        onBackupOneDriveNow={handleBackupOneDriveNow}
        onRestoreOneDrive={handleRestoreOneDrive}
        onDisconnectOneDrive={handleDisconnectOneDrive}
        lastIcloudBackupAt={lastIcloudBackupAt}
        onBackupToICloud={handleBackupToICloud}
        onImportJsonBackup={handleImportJsonBackup}
        user={authUser}
        authReady={authReady}
        syncStatus={cloudSyncStatus}
        lastCloudSyncAt={lastCloudSyncAt}
        syncError={cloudSyncError}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
        onForceCloudSync={handleForceCloudSync}
        onPullFromCloud={handlePullFromCloud}
      />

      <IOSInstallSheet
        open={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
      />

      <TrainingCalendarSheet
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        onOpenWeeklyReport={() => setWeeklyReportOpen(true)}
        playerProfile={playerProfile}
        ratings={playerRatings}
        checkIns={checkIns}
        streakDays={streakDays}
        pitchLogs={pitchLogs}
        rules={rules}
        totalMasteredLifetime={totalMasteredLifetime}
        sessions={sessions}
        statSnapshots={statSnapshots}
        savedProCount={savedProIds.length}
        googleConnected={Boolean(authUser)}
        googleSyncStatus={cloudSyncStatus}
        lastGoogleSyncAt={lastCloudSyncAt}
        onForceGoogleSync={handleForceCloudSync}
        oneDrive={oneDrive}
        lastIcloudBackupAt={lastIcloudBackupAt}
        onBackupToICloud={handleBackupToICloud}
        onBackupOneDriveNow={handleBackupOneDriveNow}
        onOpenCloudSettings={() => {
          setCalendarOpen(false);
          setProfileSheetOpen(true);
        }}
        onSaveStatSnapshot={handleSaveStatSnapshot}
        onExportJsonBackup={handleExportJsonBackup}
        onImportJsonBackup={handleImportJsonBackup}
      />

      <WeeklyReportSheet
        open={weeklyReportOpen}
        onClose={() => setWeeklyReportOpen(false)}
        playerProfile={playerProfile}
        drills={drills}
        checkIns={checkIns}
        streakDays={streakDays}
        pitchLogs={pitchLogs}
        findings={formFindings}
        rules={rules}
        sessions={sessions}
      />

      <NotificationsModal
        open={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onMarkAllRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
        onSelectNotification={(item) => {
          setNotifications((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)),
          );
          setNotificationsOpen(false);
          if (item.targetView) navigate(item.targetView);
        }}
      />

      <ActiveSessionModal
        session={activeSession}
        onClose={() => setActiveSession(null)}
        onCompleteStep={(stepId) => {
          if (activeSession?.mode === 'daily') {
            setDrills((prev) =>
              prev.map((d) => (d.id === stepId ? { ...d, done: true } : d)),
            );
          }
        }}
        onFinishSession={(totalRepsLogged) => {
          if (!activeSession) return;
          const totalMin = Math.max(
            5,
            Math.round(
              activeSession.steps.reduce((s, st) => s + st.durationSec, 0) / 60,
            ),
          );
          if (activeSession.mode === 'daily') {
            setDrills((prev) => prev.map((d) => ({ ...d, done: true })));
            recordTodayCheckIn({
              minutes: totalMin,
              drillsCompleted: activeSession.steps.length,
              swings: totalRepsLogged,
            });
          } else if (activeSession.mode === 'batting') {
            recordTodayCheckIn({
              minutes: totalMin,
              swings: totalRepsLogged || 40,
            });
          } else if (activeSession.mode === 'pitching') {
            const thrown =
              totalRepsLogged > 0
                ? totalRepsLogged
                : activeSession.steps.reduce((s, st) => s + st.targetReps, 0);
            handleLogPitches({
              dateKey: toLocalDateKey(),
              pitches: thrown,
              context: 'bullpen',
              armFeel: 'great',
              note: activeSession.subtitle,
            });
          }
        }}
      />

      <SwingRecorderModal
        open={recorderOpen}
        playerAgeGroup={playerProfile.ageGroup}
        onClose={() => setRecorderOpen(false)}
        onSaveRecording={(newRec) => {
          setSessions((prev) => [newRec, ...prev]);
          if (newRec.findings && newRec.findings.length > 0) {
            setFormFindings((prev) => [
              ...newRec.findings!,
              ...prev.filter((f) => f.category !== newRec.type),
            ]);
          }
          setNotifications((prev) => [
            {
              id: `ai-form-${Date.now()}`,
              title: 'Gemini AI 动作诊断报告已生成',
              body: `${newRec.title} · 评分 ${newRec.score} 分，已同步最新改进建议到动作分析室。`,
              time: '刚刚',
              read: false,
              targetView: 'form-lab',
            },
            ...prev.slice(0, 9),
          ]);
          setRecorderOpen(false);
          setSelectedSessionDetailId(newRec.id);
        }}
      />

      <ProBreakdownModal
        breakdown={activeProModal?.item ?? null}
        allBreakdowns={proBreakdowns}
        onSelectBreakdown={(item) =>
          setActiveProModal((prev) => ({
            item,
            compare: prev?.compare ?? false,
          }))
        }
        compareMode={activeProModal?.compare ?? false}
        playerName={playerProfile.name}
        latestSpeedMph={latestSpeedMph}
        onClose={() => setActiveProModal(null)}
        onJumpToPlanner={(view, drillId) => {
          if (view === 'batting-planner' || view === 'pitching-builder') {
            handleJumpToPlanner(view, drillId);
          } else {
            navigate(view);
          }
        }}
      />

      <SessionDetailModal
        session={selectedSessionDetail}
        onClose={() => setSelectedSessionDetailId(null)}
        onToggleMilestone={handleToggleSessionMilestone}
        onDeleteSession={handleDeleteSession}
      />
    </>
  );

  return (
    <AppShell
      currentView={currentView}
      onNavigate={navigate}
      playerName={playerProfile.name}
      clubName={playerProfile.clubName}
      avatarUrl={avatarUrl}
      playerOvr={playerRatings.ovr}
      isCloudSynced={Boolean(
        (oneDrive.connected && oneDrive.status === 'synced') ||
          (authUser && cloudSyncStatus === 'synced'),
      )}
      streakDays={streakDays}
      unreadCount={unreadCount}
      onOpenProfile={() => setProfileSheetOpen(true)}
      onOpenCalendar={() => setCalendarOpen(true)}
      onOpenNotifications={() => setNotificationsOpen(true)}
      onOpenInstallGuide={() => setInstallGuideOpen(true)}
      overlays={overlays}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={currentView}
          initial={isSubflow ? { x: 28, opacity: 0.7 } : { opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={isSubflow ? { x: 20, opacity: 0 } : { opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
          className={isSubflow ? 'h-full' : ''}
        >
          {currentView === 'hub' ? (
            <DailyTrainingHub
              playerProfile={playerProfile}
              streakDays={streakDays}
              drills={drills}
              pitchLogs={pitchLogs}
              weeklyMinutes={weeklyMinutes}
              latestSession={latestSession}
              topFinding={topFinding}
              masteredRulesCount={totalMasteredLifetime}
              onToggleDrill={handleToggleDrill}
              onToggleSelectDrill={handleToggleSelectDrill}
              onStartDailySession={handleStartDailySession}
              onQuickRecordSwing={() => {
                navigate('form-lab');
                setRecorderOpen(true);
              }}
              onOpenCalendar={() => setCalendarOpen(true)}
              onOpenWeeklyReport={() => setWeeklyReportOpen(true)}
              onNavigate={navigate}
              onOpenProBreakdown={(item) =>
                setActiveProModal({ item, compare: false })
              }
              proBreakdowns={proBreakdowns}
              hasUnreadHighlights={hasUnreadHighlights}
              onOpenHighlights={() => {
                setHasUnreadHighlights(false);
                navigate('players');
              }}
              showDailyICloudReminder={showDailyICloudReminder}
              onQuickICloudBackup={handleBackupToICloud}
              onDismissICloudReminder={handleDismissICloudReminder}
              activeClubName={activeClub?.name ?? null}
              clubMemberCount={clubMembers.length}
              roleModelMember={activeRoleModelMember}
              myWeeklyXp={myWeeklyEffort.weeklyXp}
              photoCount={personalMoments.length}
              onOpenClub={() => navigate('club')}
              onOpenPhotoUpload={() => setPhotoUploadOpen(true)}
              onCheerRoleModel={(member) => {
                void handleSendClubCheer(member, 'highfive');
              }}
            />
          ) : null}

          {currentView === 'club' ? (
            <TeamClubView
              isSignedIn={Boolean(authUser)}
              currentUid={authUser?.uid ?? null}
              playerProfile={playerProfile}
              avatarUrl={avatarUrl}
              playerOvr={playerRatings.ovr}
              streakDays={streakDays}
              myEffort={myWeeklyEffort}
              activeClub={activeClub}
              members={clubMembers}
              cheers={clubCheers}
              clubMoments={clubMoments}
              personalMoments={personalMoments}
              roleModelUid={roleModelUid || null}
              loadingClub={loadingClub}
              clubError={clubError}
              onSignInGoogle={() => {
                void handleSignInGoogle();
              }}
              onCreateClub={handleCreateClub}
              onJoinClub={handleJoinClub}
              onLeaveClub={handleLeaveClub}
              onRefreshClub={() => refreshClubDashboard()}
              onSelectRoleModel={(uid) => setRoleModelUid(uid ?? '')}
              onSendCheer={handleSendClubCheer}
              onToggleCaptain={handleToggleCaptain}
              onOpenPhotoUpload={() => setPhotoUploadOpen(true)}
              onDeleteMoment={handleDeleteTrainingPhoto}
            />
          ) : null}

          {currentView === 'batting-planner' ? (
            <BattingPracticePlanner
              selectedRoundIds={selectedBattingIds}
              onChangeSelectedRounds={setSelectedBattingIds}
              onBack={() =>
                navigate(
                  previousView === 'batting-planner' ? 'hub' : previousView,
                )
              }
              onStartBattingSession={(plan) =>
                setActiveSession({
                  mode: 'batting',
                  title: '打击笼专项练习',
                  subtitle: `${plan.focus} · ${plan.setup}`,
                  steps: plan.rounds.map((r) => ({
                    id: r.id,
                    title: r.title,
                    cue: r.cue,
                    durationSec: r.durationMin * 60,
                    targetReps: r.swings,
                    repUnit: '次挥棒',
                  })),
                })
              }
            />
          ) : null}

          {currentView === 'pitching-builder' ? (
            <PitchingDrillBuilder
              playerAgeGroup={playerProfile.ageGroup}
              playerAge={playerProfile.age}
              selectedDrillIds={selectedPitchingIds}
              onChangeSelectedDrills={setSelectedPitchingIds}
              pitchLogs={pitchLogs}
              onLogPitches={handleLogPitches}
              onBack={() =>
                navigate(
                  previousView === 'pitching-builder' ? 'hub' : previousView,
                )
              }
              onStartPitchingSession={(plan) =>
                setActiveSession({
                  mode: 'pitching',
                  title: '护臂牛棚投球训练',
                  subtitle: `${plan.focus} · 上限 ${plan.pitchCap} 球`,
                  pitchCap: plan.pitchCap,
                  steps: plan.drills.map((d) => ({
                    id: d.id,
                    title: d.title,
                    cue: d.cue,
                    durationSec: d.durationMin * 60,
                    targetReps: d.throws,
                    repUnit: '球',
                  })),
                })
              }
            />
          ) : null}

          {currentView === 'form-lab' ? (
            <FormLab
              sessions={sessions}
              findings={formFindings}
              onOpenRecorder={() => setRecorderOpen(true)}
              onOpenComparison={() =>
                setActiveProModal({
                  item: proBreakdowns[0] ?? PRO_BREAKDOWNS[0],
                  compare: true,
                })
              }
              onSelectSession={(s) => setSelectedSessionDetailId(s.id)}
              onToggleSessionMilestone={handleToggleSessionMilestone}
              onDeleteSession={handleDeleteSession}
              onRestoreSession={handleRestoreSession}
              onToggleFindingMilestone={handleToggleFindingMilestone}
              onDeleteFinding={handleDeleteFinding}
              onRestoreFinding={handleRestoreFinding}
              onJumpToPlanner={handleJumpToPlanner}
            />
          ) : null}

          {currentView === 'rules' ? (
            <RulesQuiz
              rules={rules}
              onToggleMastered={handleToggleRuleMastered}
              onReplaceRulesWave={handleReplaceRulesWave}
              seenRuleIds={rulesMeta.seenRuleIds}
              waveNumber={rulesMeta.waveNumber}
              totalMasteredLifetime={totalMasteredLifetime}
            />
          ) : null}

          {currentView === 'players' ? (
            <ProPlayersView
              breakdowns={proBreakdowns}
              onOpenBreakdown={(item) =>
                setActiveProModal({ item, compare: false })
              }
              savedIds={savedProIds}
              onToggleSaved={handleToggleSavedPro}
              followedStarIds={followedStarIds}
              customMlbStars={customMlbStars}
              onToggleFollowStar={handleToggleFollowStar}
              onAddCustomStar={handleAddCustomStar}
              onRemoveCustomStar={handleRemoveCustomStar}
              onFetchStarVideos={handleFetchStarVideos}
              lastSyncAt={lastProSyncAt}
              syncIntervalDays={syncIntervalDays}
              onChangeSyncInterval={(days) => {
                setSyncIntervalDays(days);
                setSyncNotice(null);
              }}
              isSyncing={isSyncingPros}
              syncNotice={syncNotice}
              onSyncNow={() => {
                void handleSyncProVideos({ force: true, silent: false });
              }}
            />
          ) : null}
        </motion.div>
      </AnimatePresence>
    </AppShell>
  );
}
