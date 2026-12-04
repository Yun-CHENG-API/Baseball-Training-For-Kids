import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  AppView,
  BaseballRule,
  CloudSyncStatus,
  DailyDrill,
  FormFinding,
  MlbStarProfile,
  NotificationItem,
  PitchLogEntry,
  PlayerProfile,
  ProBreakdown,
  RecordedSession,
  StatSnapshot,
  SyncIntervalDays,
  TrainingCheckIn,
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
import { AppShell } from './components/AppShell';
import { DailyTrainingHub } from './components/DailyTrainingHub';
import { BattingPracticePlanner } from './components/BattingPracticePlanner';
import { PitchingDrillBuilder } from './components/PitchingDrillBuilder';
import { FormLab } from './components/FormLab';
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
const RULES_PROGRESS_KEY = 'diamond_club_rules_progress_v1';
const AVATAR_STORAGE_KEY = 'diamond_club_avatar_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

function loadSavedAvatar(): string | null {
  try {
    const raw = window.localStorage.getItem(AVATAR_STORAGE_KEY);
    return raw && raw.startsWith('data:image/') ? raw : null;
  } catch {
    return null;
  }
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
  const saved = loadSavedState();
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
  const hasSeededCloudRef = useRef(false);
  const isApplyingRemoteRef = useRef(false);

  const buildCurrentSyncPayload = useCallback((): SyncableTrainingPayload => {
    return sanitizeTrainingPayloadForCloud({
      playerProfile,
      drills,
      rules,
      sessions,
      formFindings,
      pitchLogs,
      checkIns,
      savedProIds,
      proBreakdowns,
      lastProSyncAt,
      syncIntervalDays,
      syncGeneration,
      hasUnreadHighlights,
    });
  }, [
    playerProfile,
    drills,
    rules,
    sessions,
    formFindings,
    pitchLogs,
    checkIns,
    savedProIds,
    proBreakdowns,
    lastProSyncAt,
    syncIntervalDays,
    syncGeneration,
    hasUnreadHighlights,
  ]);

  const latestPayloadRef = useRef<SyncableTrainingPayload>(
    buildCurrentSyncPayload(),
  );
  latestPayloadRef.current = buildCurrentSyncPayload();

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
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
          lastActiveDateKey: toLocalDateKey(),
          savedProIds,
          proBreakdowns,
          lastProSyncAt,
          syncIntervalDays,
          syncGeneration,
          hasUnreadHighlights,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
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
  ]);

  const handleUpdateAvatar = useCallback((nextDataUrl: string | null) => {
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

  useEffect(() => {
    try {
      window.localStorage.setItem(RULES_PROGRESS_KEY, JSON.stringify(rulesMeta));
    } catch {
      // Ignore storage quota errors
    }
  }, [rulesMeta]);

  // Listen to Firebase Auth status
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        cloudDocExistsRef.current = false;
        hasSeededCloudRef.current = false;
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
    const docPath = `users/${uid}`;
    const userDocRef = doc(db, 'users', uid);

    cloudDocExistsRef.current = false;
    hasSeededCloudRef.current = false;
    setCloudSyncStatus('connecting');
    setCloudSyncError(null);

    const unsubscribe = onSnapshot(
      userDocRef,
      (snapshot) => {
        if (snapshot.exists()) {
          cloudDocExistsRef.current = true;
          setCloudSyncStatus('synced');
          setCloudSyncError(null);
          setLastCloudSyncAt(Date.now());

          if (snapshot.metadata.hasPendingWrites) {
            return;
          }

          const remote = snapshot.data() as Partial<SyncableTrainingPayload>;
          isApplyingRemoteRef.current = true;

          if (remote.playerProfile) {
            setPlayerProfile(sanitizePlayerProfile(remote.playerProfile));
          }
          if (Array.isArray(remote.drills)) {
            setDrills(remote.drills);
          }
          if (Array.isArray(remote.rules) && remote.rules.length > 0) {
            setRules(hydrateRuleDiagrams(remote.rules));
          }
          if (Array.isArray(remote.sessions)) {
            setSessions(remote.sessions);
          }
          if (Array.isArray(remote.formFindings) && remote.formFindings.length > 0) {
            setFormFindings(remote.formFindings);
          }
          if (Array.isArray(remote.pitchLogs)) {
            setPitchLogs(remote.pitchLogs);
          }
          if (Array.isArray(remote.checkIns)) {
            setCheckIns(remote.checkIns);
          }
          if (Array.isArray(remote.savedProIds)) {
            setSavedProIds(remote.savedProIds);
          }
          if (Array.isArray(remote.proBreakdowns) && remote.proBreakdowns.length > 0) {
            setProBreakdowns(remote.proBreakdowns);
          }
          if (typeof remote.lastProSyncAt === 'number') {
            setLastProSyncAt(remote.lastProSyncAt);
          }
          if (
            remote.syncIntervalDays === 0 ||
            remote.syncIntervalDays === 7 ||
            remote.syncIntervalDays === 14
          ) {
            setSyncIntervalDays(remote.syncIntervalDays);
          }
          if (typeof remote.syncGeneration === 'number') {
            setSyncGeneration(remote.syncGeneration);
          }
          if (typeof remote.hasUnreadHighlights === 'boolean') {
            setHasUnreadHighlights(remote.hasUnreadHighlights);
          }

          window.setTimeout(() => {
            isApplyingRemoteRef.current = false;
          }, 0);
        } else if (!hasSeededCloudRef.current) {
          hasSeededCloudRef.current = true;
          setCloudSyncStatus('syncing');
          const initialPayload = latestPayloadRef.current;

          void setDoc(userDocRef, {
            ...initialPayload,
            ownerId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
            .then(() => {
              cloudDocExistsRef.current = true;
              setCloudSyncStatus('synced');
              setLastCloudSyncAt(Date.now());
              setCloudSyncError(null);
            })
            .catch((err) => {
              try {
                handleFirestoreError(err, OperationType.CREATE, docPath);
              } catch {
                setCloudSyncStatus('error');
                setCloudSyncError('首次上传云端档案失败，请点击「立即同步」重试。');
              }
            });
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, docPath);
        } catch {
          setCloudSyncStatus('error');
          setCloudSyncError('云端实时连接中断，请检查网络或重新登录。');
        }
      },
    );

    return () => unsubscribe();
  }, [authUser]);

  // Debounced auto-sync local state changes to Firestore
  useEffect(() => {
    if (!authUser || !cloudDocExistsRef.current || isApplyingRemoteRef.current) {
      return;
    }

    const uid = authUser.uid;
    const docPath = `users/${uid}`;
    const timer = window.setTimeout(() => {
      if (isApplyingRemoteRef.current) return;
      setCloudSyncStatus('syncing');
      const payload = latestPayloadRef.current;

      void updateDoc(doc(db, 'users', uid), {
        ...payload,
        updatedAt: serverTimestamp(),
      })
        .then(() => {
          setCloudSyncStatus('synced');
          setLastCloudSyncAt(Date.now());
          setCloudSyncError(null);
        })
        .catch((err) => {
          try {
            handleFirestoreError(err, OperationType.UPDATE, docPath);
          } catch {
            setCloudSyncStatus('error');
            setCloudSyncError('自动保存至云端失败，本地记录已安全保留。');
          }
        });
    }, 850);

    return () => window.clearTimeout(timer);
  }, [
    authUser,
    playerProfile,
    drills,
    rules,
    sessions,
    formFindings,
    pitchLogs,
    checkIns,
    savedProIds,
    proBreakdowns,
    lastProSyncAt,
    syncIntervalDays,
    syncGeneration,
    hasUnreadHighlights,
  ]);

  const handleSignInGoogle = useCallback(async () => {
    setCloudSyncError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        return;
      }
      setCloudSyncError('Google 登录未完成，请确认允许弹窗后重试。');
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setCloudSyncError(null);
    try {
      await signOutUser();
    } catch {
      setCloudSyncError('退出登录失败，请稍后重试。');
    }
  }, []);

  const handleForceCloudSync = useCallback(async () => {
    if (!authUser) return;
    const uid = authUser.uid;
    const docPath = `users/${uid}`;
    const userDocRef = doc(db, 'users', uid);
    const payload = latestPayloadRef.current;

    setCloudSyncStatus('syncing');
    setCloudSyncError(null);

    try {
      if (cloudDocExistsRef.current) {
        await updateDoc(userDocRef, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(userDocRef, {
          ...payload,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        cloudDocExistsRef.current = true;
      }
      setCloudSyncStatus('synced');
      setLastCloudSyncAt(Date.now());
    } catch (err) {
      try {
        handleFirestoreError(
          err,
          cloudDocExistsRef.current ? OperationType.UPDATE : OperationType.CREATE,
          docPath,
        );
      } catch {
        setCloudSyncStatus('error');
        setCloudSyncError('手动同步失败，请稍后重试。');
      }
    }
  }, [authUser]);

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
          nameEn: star.nameEn,
          nameCn: star.nameCn,
          team: `${star.teamCn} · #${star.jerseyNumber}`,
          category: star.category,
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

  const handleExportJsonBackup = useCallback(() => {
    const backup: LocalArchiveBackup = {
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
    triggerFileDownload(
      JSON.stringify(backup, null, 2),
      `${playerProfile.name}-成长档案备份-${toLocalDateKey()}.json`,
      'application/json;charset=utf-8;',
    );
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

  const handleImportJsonBackup = useCallback(
    (rawJson: string): { ok: boolean; message: string } => {
      const parsed = parseLocalBackupJson(rawJson);
      if (!parsed) {
        return { ok: false, message: '文件格式无效，请选择本应用导出的 JSON 备份文件。' };
      }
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
    [handleUpdateAvatar],
  );

  const overlays = (
    <>
      <PlayerProfileSheet
        open={profileSheetOpen}
        onClose={() => setProfileSheetOpen(false)}
        profile={playerProfile}
        avatarUrl={avatarUrl}
        onUpdateAvatar={handleUpdateAvatar}
        ratings={playerRatings}
        onUpdateProfile={(next) => setPlayerProfile(sanitizePlayerProfile(next))}
        user={authUser}
        authReady={authReady}
        syncStatus={cloudSyncStatus}
        lastCloudSyncAt={lastCloudSyncAt}
        syncError={cloudSyncError}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
        onForceCloudSync={handleForceCloudSync}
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
      isCloudSynced={Boolean(authUser && cloudSyncStatus === 'synced')}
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
