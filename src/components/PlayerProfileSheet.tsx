import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type PointerEvent,
} from 'react';
import {
  Building2,
  Camera,
  Check,
  ChevronDown,
  ClipboardCheck,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Edit3,
  HardDrive,
  Loader2,
  Lock,
  LockOpen,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  RotateCcw,
  Share,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  CloudSyncStatus,
  ComputedPlayerRatings,
  OneDriveSyncState,
  PlayerBaseStats,
  PlayerProfile,
  PlayerStatKey,
} from '../types';
import {
  AGE_GROUP_OPTIONS,
  ASSETS,
  BASEBALL_FIELD_POSITIONS,
  BATS_THROWS_OPTIONS,
  GENDER_OPTIONS,
  PLAYER_POSITION_OPTIONS,
} from '../data/trainingData';
import {
  ABILITY_STANDARDS_BY_AGE,
  AGE_BENCHMARK_SCORE,
  getAbilityTierLabel,
  resolveAgeStandardGroup,
  type AgeStandardGroup,
} from '../data/abilityStandards';
import { getPesStatColor } from '../utils/playerRatings';
import { APP_RELEASE_DATE, APP_VERSION } from '../constants/version';
import { AbilityStandardAssessor } from './AbilityStandardAssessor';
import { ResilientImage } from './ResilientImage';

interface PlayerProfileSheetProps {
  open: boolean;
  onClose: () => void;
  profile: PlayerProfile;
  avatarUrl: string | null;
  onUpdateAvatar: (dataUrl: string | null) => void;
  ratings: ComputedPlayerRatings;
  onUpdateProfile: (next: PlayerProfile) => void;
  oneDrive: OneDriveSyncState;
  onConnectOneDrive: () => Promise<void>;
  onBackupOneDriveNow: () => Promise<{ ok: boolean; message: string }>;
  onRestoreOneDrive: () => Promise<{ ok: boolean; message: string }>;
  onDisconnectOneDrive: () => Promise<void>;
  lastIcloudBackupAt: number | null;
  onBackupToICloud: () => Promise<{ ok: boolean; message: string }>;
  onImportJsonBackup: (rawJson: string) => { ok: boolean; message: string };
  user: User | null;
  authReady: boolean;
  syncStatus: CloudSyncStatus;
  lastCloudSyncAt: number | null;
  syncError: string | null;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onForceCloudSync: () => Promise<boolean>;
  onPullFromCloud?: () => Promise<{ ok: boolean; message: string }>;
}

/**
 * Center-crops any selected photo (including Apple Photos / iPhone camera images)
 * into a crisp 240x240 compressed JPEG Data URL (~18 KB) safe for localStorage.
 */
async function compressAvatarFileToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法读取该图片格式，请换一张 JPG/PNG 照片。'));
      el.src = objectUrl;
    });

    const size = 240;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器画布不可用');

    const srcMin = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = ((img.naturalWidth || img.width) - srcMin) / 2;
    const sy = ((img.naturalHeight || img.height) - srcMin) / 2;
    ctx.drawImage(img, sx, sy, srcMin, srcMin, 0, 0, size, size);

    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const HEX_ANGLES = [-90, -30, 30, 90, 150, 210]; // Top, Top-Right, Bottom-Right, Bottom, Bottom-Left, Top-Left

function polarPoint(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function normalizeStatToRadius(value: number, maxRadius: number): number {
  // Scale 40..99 into 18%..100% of radius so PES radar shape looks dynamic and readable
  const clamped = Math.max(40, Math.min(99, value));
  const ratio = 0.18 + ((clamped - 40) / 59) * 0.82;
  return ratio * maxRadius;
}

function formatSyncTime(ts: number | null): string {
  if (!ts) return '尚未同步';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function normalizeNumericInput(raw: string, maxLen: number): string {
  const digits = raw.replace(/\D/g, '');
  if (digits === '') return '';
  const stripped = digits.replace(/^0+/, '');
  return (stripped === '' ? '0' : stripped).slice(0, maxLen);
}

function selectAllOnFocus(e: FocusEvent<HTMLInputElement>) {
  const el = e.currentTarget;
  window.requestAnimationFrame(() => {
    try {
      el.setSelectionRange(0, el.value.length);
    } catch {
      // Ignore selection range errors on unsupported inputs
    }
  });
}

export function PlayerProfileSheet({
  open,
  onClose,
  profile,
  avatarUrl,
  onUpdateAvatar,
  ratings,
  onUpdateProfile,
  oneDrive,
  onConnectOneDrive,
  onBackupOneDriveNow,
  onRestoreOneDrive,
  onDisconnectOneDrive,
  lastIcloudBackupAt,
  onBackupToICloud,
  onImportJsonBackup,
  user,
  authReady,
  syncStatus,
  lastCloudSyncAt,
  syncError,
  onSignInGoogle,
  onSignOut,
  onForceCloudSync,
  onPullFromCloud,
}: PlayerProfileSheetProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PlayerProfile>(profile);
  const [jerseyInput, setJerseyInput] = useState(String(profile.jerseyNumber));
  const [ageInput, setAgeInput] = useState(String(profile.age));
  const [heightInput, setHeightInput] = useState(String(profile.heightCm));
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const iCloudImportRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const jerseyElRef = useRef<HTMLInputElement | null>(null);
  const ageElRef = useRef<HTMLInputElement | null>(null);
  const heightElRef = useRef<HTMLInputElement | null>(null);
  const locationInputRef = useRef<HTMLInputElement | null>(null);
  const clubInputRef = useRef<HTMLInputElement | null>(null);
  const [cloudNotice, setCloudNotice] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [oneDriveBusy, setOneDriveBusy] = useState<
    'connect' | 'backup' | 'restore' | 'disconnect' | null
  >(null);
  const [iCloudBusy, setICloudBusy] = useState(false);
  const [showOneDriveSetup, setShowOneDriveSetup] = useState(false);
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const [showOneDriveSection, setShowOneDriveSection] = useState(false);
  const [showDomainGuide, setShowDomainGuide] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [inputValues, setInputValues] = useState<
    Partial<Record<PlayerStatKey, string>>
  >({});
  const [draggingStat, setDraggingStat] = useState<{
    key: PlayerStatKey;
    total: number;
  } | null>(null);
  const draggingStatRef = useRef<{
    key: PlayerStatKey;
    total: number;
    bonus: number;
  } | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [pullingCloud, setPullingCloud] = useState(false);
  const [copiedSyncDiag, setCopiedSyncDiag] = useState(false);
  const [assessorOpen, setAssessorOpen] = useState(false);
  const [manualStatsLocked, setManualStatsLocked] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('diamond_club_stats_lock_v1') === '1';
    } catch {
      return false;
    }
  });

  const toggleManualStatsLocked = (nextLocked?: boolean) => {
    setManualStatsLocked((prev) => {
      const value = typeof nextLocked === 'boolean' ? nextLocked : !prev;
      try {
        if (value) {
          window.localStorage.setItem('diamond_club_stats_lock_v1', '1');
        } else {
          window.localStorage.removeItem('diamond_club_stats_lock_v1');
        }
      } catch {
        // Ignore storage quota errors
      }
      return value;
    });
  };

  const effectiveAvatarSrc = avatarUrl || ASSETS.avatarLeo;

  const handleAvatarSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarError(null);
    setUploadingAvatar(true);
    try {
      const dataUrl = await compressAvatarFileToDataUrl(file);
      onUpdateAvatar(dataUrl);
      setSavedNotice('新头像已自动裁剪保存！');
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : '图片处理失败，请换一张照片试试。',
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const syncDraftFromProfile = (src: PlayerProfile) => {
    setDraft(src);
    setJerseyInput(String(src.jerseyNumber));
    setAgeInput(String(src.age));
    setHeightInput(String(src.heightCm));
  };

  useEffect(() => {
    if (!editing) {
      syncDraftFromProfile(profile);
    }
  }, [profile, editing]);

  useEffect(() => {
    if (!open) {
      setEditing(false);
      setAssessorOpen(false);
      setInputValues({});
      setDraggingStat(null);
      draggingStatRef.current = null;
      setSavedNotice(null);
      setAvatarError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!savedNotice) return;
    const timer = window.setTimeout(() => setSavedNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [savedNotice]);

  if (!open) return null;

  const activeProfile = editing ? draft : profile;
  const positionShort = activeProfile.position.split(' ')[0] || 'SS';
  const ageStandardGroup = resolveAgeStandardGroup(
    activeProfile.ageGroup,
    activeProfile.age,
  );
  const ageStandard = ABILITY_STANDARDS_BY_AGE[ageStandardGroup];

  // Hexagonal Radar geometry
  const cx = 160;
  const cy = 128;
  const maxR = 84;
  const rings = [0.25, 0.5, 0.75, 1];

  const benchmarkPolygonPoints = HEX_ANGLES.map((angle) => {
    const r = normalizeStatToRadius(AGE_BENCHMARK_SCORE, maxR);
    const pt = polarPoint(cx, cy, r, angle);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');

  const basePolygonPoints = ratings.stats
    .map((stat, idx) => {
      const r = normalizeStatToRadius(stat.base, maxR);
      const pt = polarPoint(cx, cy, r, HEX_ANGLES[idx]);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  const totalPolygonPoints = ratings.stats
    .map((stat, idx) => {
      const r = normalizeStatToRadius(stat.total, maxR);
      const pt = polarPoint(cx, cy, r, HEX_ANGLES[idx]);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  const buildCleanedDraft = (): PlayerProfile => {
    const liveName =
      nameInputRef.current !== null ? nameInputRef.current.value : draft.name;
    const liveJerseyRaw =
      jerseyElRef.current !== null
        ? normalizeNumericInput(jerseyElRef.current.value, 2)
        : jerseyInput;
    const liveAgeRaw =
      ageElRef.current !== null
        ? normalizeNumericInput(ageElRef.current.value, 2)
        : ageInput;
    const liveHeightRaw =
      heightElRef.current !== null
        ? normalizeNumericInput(heightElRef.current.value, 3)
        : heightInput;
    const liveLocation =
      locationInputRef.current !== null
        ? locationInputRef.current.value
        : draft.location;
    const liveClub =
      clubInputRef.current !== null
        ? clubInputRef.current.value
        : draft.clubName;

    const cleanedName = liveName.trim().slice(0, 40) || profile.name || 'Leo';
    const parsedJersey = Number(liveJerseyRaw);
    const parsedAge = Number(liveAgeRaw);
    const parsedHeight = Number(liveHeightRaw);

    return {
      ...draft,
      name: cleanedName,
      jerseyNumber: Math.max(
        0,
        Math.min(
          99,
          Math.round(
            Number.isFinite(parsedJersey) && liveJerseyRaw.trim() !== ''
              ? parsedJersey
              : draft.jerseyNumber,
          ),
        ),
      ),
      gender: draft.gender.trim().slice(0, 16) || '男',
      age: Math.max(
        4,
        Math.min(
          99,
          Math.round(
            Number.isFinite(parsedAge) && liveAgeRaw.trim() !== ''
              ? parsedAge
              : draft.age || 9,
          ),
        ),
      ),
      heightCm: Math.max(
        80,
        Math.min(
          230,
          Math.round(
            Number.isFinite(parsedHeight) && liveHeightRaw.trim() !== ''
              ? parsedHeight
              : draft.heightCm || 138,
          ),
        ),
      ),
      location: liveLocation.trim().slice(0, 40),
      clubName: liveClub.trim().slice(0, 48),
    };
  };

  const handleSaveEdit = () => {
    if (
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
    const cleaned = buildCleanedDraft();
    onUpdateProfile(cleaned);
    syncDraftFromProfile(cleaned);
    setEditing(false);
    setSavedNotice(
      user ? '个人信息已保存，并立即同步至云端！' : '个人信息已保存至本机！',
    );
  };

  const updateStatTotal = (
    key: PlayerStatKey,
    desiredTotal: number,
    bonus: number,
  ) => {
    const minTotal = Math.min(99, 40 + bonus);
    const clampedTotal = Math.max(
      minTotal,
      Math.min(99, Math.round(desiredTotal)),
    );
    const nextBase = Math.max(40, Math.min(99, clampedTotal - bonus));
    const source = editing ? buildCleanedDraft() : profile;
    const nextBaseStats = {
      ...source.baseStats,
      [key]: nextBase,
    };
    setDraft((prev) => ({
      ...prev,
      baseStats: {
        ...prev.baseStats,
        [key]: nextBase,
      },
    }));
    onUpdateProfile({
      ...source,
      baseStats: nextBaseStats,
    });
  };

  const handleApplyStandardAssessment = (
    nextBaseStats: PlayerBaseStats,
    options: { lockManualAfterApply: boolean; evaluatedGroup: AgeStandardGroup },
  ) => {
    const source = editing ? buildCleanedDraft() : profile;
    const nextProfile: PlayerProfile = {
      ...source,
      baseStats: nextBaseStats,
    };
    setDraft(nextProfile);
    onUpdateProfile(nextProfile);
    if (options.lockManualAfterApply) {
      toggleManualStatsLocked(true);
    }
    setAssessorOpen(false);
    setSavedNotice(
      options.lockManualAfterApply
        ? `已按 ${options.evaluatedGroup} 年龄标准写入基础能力，并已开启家长滑块锁！`
        : `已按 ${options.evaluatedGroup} 年龄标准写入 6 项基础能力！`,
    );
  };

  const commitStatInput = (key: PlayerStatKey, bonus: number) => {
    const raw = inputValues[key];
    setInputValues((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (raw === undefined || raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    updateStatTotal(key, parsed, bonus);
  };

  const togglePreferredPosition = (code: string) => {
    const source = editing ? buildCleanedDraft() : profile;
    const current = source.preferredPositions ?? [];
    const exists = current.includes(code);
    const nextPositions = exists
      ? current.filter((p) => p !== code)
      : [...current, code].slice(0, 9);

    setDraft((prev) => ({
      ...prev,
      preferredPositions: nextPositions,
    }));
    onUpdateProfile({
      ...source,
      preferredPositions: nextPositions,
    });
  };

  const handleGoogleLoginClick = async () => {
    setSigningIn(true);
    try {
      await onSignInGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOutClick = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  const ovrPalette = getPesStatColor(ratings.ovr);

  return (
    <div
      className="absolute inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end justify-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="球员属性卡与云端同步"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-h-[90%] bg-light-surface rounded-t-[28px] shadow-2xl border-t border-light-outline-variant/60 flex flex-col overflow-hidden"
      >
        {/* iOS Drag Handle */}
        <div className="pt-2.5 pb-1.5 flex justify-center shrink-0">
          <span className="w-10 h-1 rounded-full bg-light-outline-variant" />
        </div>

        {/* Sheet Header */}
        <div className="px-4 pb-3 flex items-center justify-between gap-2 border-b border-light-outline-variant/50 shrink-0">
          <div className="min-w-0">
            <h2 className="font-headline text-[17px] font-extrabold text-light-on-surface leading-tight truncate">
              球员属性卡 · PES 能力雷达
            </h2>
            <p className="text-[11px] text-light-on-surface-variant truncate">
              能力值随每日打卡、AI 动作分析与护臂训练实时成长
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {editing ? (
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#16A34A] text-white text-xs font-bold active:scale-95 transition-transform shadow-xs"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>保存</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭球员属性卡"
              className="w-8 h-8 rounded-full bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center text-light-on-surface active:scale-95 transition-transform"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto ios-scroll px-4 pt-3.5 pb-6 space-y-4">
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleAvatarSelected(e)}
            className="hidden"
          />
          {savedNotice ? (
            <div
              role="status"
              className="rounded-xl bg-[#E6F6EC] border border-[#16A34A]/35 px-3.5 py-2 text-xs font-semibold text-[#0D6E36] flex items-center gap-2"
            >
              <Check className="w-4 h-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
              <span>{savedNotice}</span>
            </div>
          ) : null}
          {avatarError ? (
            <div
              role="alert"
              className="rounded-xl bg-[#FFF2F0] border border-[#F5C2C0] px-3.5 py-2 text-xs font-medium text-[#931F0E]"
            >
              {avatarError}
            </div>
          ) : null}
          {/* 1. PES / eFootball Foil Player Card */}
          <section className="relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#0F1C34] via-[#182B4D] to-[#0B1424] text-white p-4 shadow-md border border-[#F5B942]/35">
            {/* Subtle baseball diamond geometric accent */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 w-40 h-40 rounded-3xl rotate-45 border border-[#F5B942]/20 bg-[#F5B942]/5"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-8 -bottom-12 w-32 h-32 rounded-full bg-[#22C55E]/10 blur-2xl"
            />

            <div className="relative flex items-start justify-between gap-3">
              {/* Left OVR + Position Stack (Classic PES Card Layout) */}
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex flex-col items-center justify-center min-w-[58px] py-1 px-2 rounded-2xl bg-white/8 border border-[#F5B942]/35 backdrop-blur-sm">
                  <span className="text-[9px] font-mono font-bold tracking-widest text-[#F5B942]">
                    OVR
                  </span>
                  <span className="font-mono text-[32px] leading-none font-extrabold tabular-nums text-white mt-0.5">
                    {ratings.ovr}
                  </span>
                  <span className="mt-1 px-1.5 py-0.5 rounded-md bg-[#F5B942] text-[#0F1C34] font-mono text-[10px] font-extrabold leading-none">
                    {positionShort}
                  </span>
                </div>

                {/* Avatar + Identity */}
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label="点击上传或更换球员头像"
                    className="relative shrink-0 group active:scale-95 transition-transform"
                  >
                    <ResilientImage
                      src={effectiveAvatarSrc}
                      alt={`${activeProfile.name} 头像`}
                      fallbackTitle={activeProfile.name}
                      className="w-14 h-14 rounded-2xl object-cover border-2 border-[#F5B942]/80 shadow-sm"
                    />
                    <span className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-[#0F1C34]/90 border border-white/60 text-white flex items-center justify-center shadow-xs">
                      {uploadingAvatar ? (
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Camera className="w-3 h-3" aria-hidden="true" />
                      )}
                    </span>
                    <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-[#0F1C34] border border-[#F5B942]/60 font-mono text-[10px] font-bold text-[#F5B942] tabular-nums">
                      #{activeProfile.jerseyNumber}
                    </span>
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-headline text-[19px] font-extrabold tracking-tight truncate">
                        {activeProfile.name}
                      </span>
                    </div>
                    <p className="text-[11px] text-white/80 truncate mt-0.5">
                      {activeProfile.position} · {activeProfile.ageGroup}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-white/12 text-[10px] font-medium text-white/95">
                        {activeProfile.batsThrows}
                      </span>
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#F5B942]/20 border border-[#F5B942]/40 text-[10px] font-semibold text-[#FDE08D]">
                        <Sparkles className="w-2.5 h-2.5" />
                        {ratings.tierLabel}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Edit Toggle Button */}
              <button
                type="button"
                onClick={() => {
                  if (editing) {
                    handleSaveEdit();
                  } else {
                    syncDraftFromProfile(profile);
                    setEditing(true);
                  }
                }}
                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-transform active:scale-95 ${
                  editing
                    ? 'bg-[#22C55E] text-[#052E16]'
                    : 'bg-white/12 hover:bg-white/18 text-white border border-white/15'
                }`}
              >
                {editing ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>保存</span>
                  </>
                ) : (
                  <>
                    <Edit3 className="w-3 h-3" />
                    <span>编辑</span>
                  </>
                )}
              </button>
            </div>

            {/* Basic Bio Strip: Club, Location, Gender, Age, Height */}
            <div className="relative mt-3 pt-2.5 border-t border-white/12 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-white/85">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Building2 className="w-3.5 h-3.5 text-[#F5B942] shrink-0" />
                  <span className="font-semibold truncate">
                    {activeProfile.clubName || '未填写俱乐部 / 培训部'}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 shrink-0 text-white/75">
                  <MapPin className="w-3 h-3 text-[#86EFAC] shrink-0" />
                  <span className="truncate max-w-[110px]">
                    {activeProfile.location || '未填写地区'}
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                <div className="rounded-lg bg-white/8 px-2 py-1 flex items-center justify-between">
                  <span className="text-white/60 text-[10px]">性别</span>
                  <span className="font-semibold text-white">
                    {activeProfile.gender}
                  </span>
                </div>
                <div className="rounded-lg bg-white/8 px-2 py-1 flex items-center justify-between">
                  <span className="text-white/60 text-[10px]">年龄</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {activeProfile.age} 岁
                  </span>
                </div>
                <div className="rounded-lg bg-white/8 px-2 py-1 flex items-center justify-between">
                  <span className="text-white/60 text-[10px]">身高</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {activeProfile.heightCm} cm
                  </span>
                </div>
              </div>
            </div>

            {/* Secondary Baseball KPIs Strip */}
            <div className="relative mt-2.5 pt-2.5 border-t border-white/12 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-white/7 px-2.5 py-1.5 text-center">
                <div className="text-[10px] text-white/65">挥棒初速</div>
                <div className="font-mono text-[14px] font-bold text-[#FDE08D] tabular-nums">
                  {ratings.exitVeloMph} MPH
                </div>
              </div>
              <div className="rounded-xl bg-white/7 px-2.5 py-1.5 text-center">
                <div className="text-[10px] text-white/65">棒球球商</div>
                <div className="font-mono text-[14px] font-bold text-[#86EFAC] tabular-nums">
                  {ratings.baseballIq}
                </div>
              </div>
              <div className="rounded-xl bg-white/7 px-2.5 py-1.5 text-center">
                <div className="text-[10px] text-white/65">护臂指数</div>
                <div className="font-mono text-[14px] font-bold text-white tabular-nums">
                  {ratings.armHealthIndex}%
                </div>
              </div>
            </div>
          </section>

          {/* Inline Identity Editor (Visible when editing) */}
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveEdit();
              }}
              className="bg-light-surface-container-lowest border border-[#16A34A]/45 rounded-2xl p-3.5 space-y-3 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-light-on-surface">
                  编辑球员信息（点击下方「保存个人信息」生效）
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    syncDraftFromProfile(profile);
                    setEditing(false);
                  }}
                  className="text-[11px] font-medium text-light-on-surface-variant shrink-0"
                >
                  取消
                </button>
              </div>

              {/* Avatar Photo Uploader Row */}
              <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ResilientImage
                    src={effectiveAvatarSrc}
                    alt="当前头像预览"
                    fallbackTitle={draft.name}
                    className="w-11 h-11 rounded-xl object-cover border border-light-outline-variant shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-light-on-surface">
                      球员头像照片
                    </div>
                    <div className="text-[10px] text-light-on-surface-variant truncate">
                      从相册选照片，自动居中裁剪保存
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {avatarUrl ? (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateAvatar(null);
                        setSavedNotice('已恢复默认棒球头像');
                      }}
                      aria-label="恢复默认头像"
                      className="w-8 h-8 rounded-lg bg-light-surface-container text-light-on-surface-variant flex items-center justify-center active:scale-95"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-[11px] font-semibold inline-flex items-center gap-1 active:scale-95 disabled:opacity-60"
                  >
                    {uploadingAvatar ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{uploadingAvatar ? '处理中...' : '上传照片'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="col-span-2 block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    球员姓名
                  </span>
                  <input
                    ref={nameInputRef}
                    type="text"
                    enterKeyHint="done"
                    maxLength={40}
                    value={draft.name}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="mt-1 w-full h-9 px-2.5 rounded-xl bg-light-surface border border-light-outline-variant text-xs font-semibold text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                </label>

                <label className="block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    球衣号码
                  </span>
                  <input
                    ref={jerseyElRef}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    enterKeyHint="done"
                    maxLength={2}
                    placeholder="0-99"
                    value={jerseyInput}
                    onFocus={selectAllOnFocus}
                    onChange={(e) => {
                      const digits = normalizeNumericInput(e.target.value, 2);
                      setJerseyInput(digits);
                      if (digits !== '') {
                        setDraft((prev) => ({
                          ...prev,
                          jerseyNumber: Math.max(0, Math.min(99, Number(digits))),
                        }));
                      }
                    }}
                    className="mt-1 w-full h-9 px-2.5 rounded-xl bg-light-surface border border-light-outline-variant font-mono text-xs font-semibold text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    主打位置
                  </span>
                  <select
                    value={draft.position}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, position: e.target.value }))
                    }
                    className="mt-1 w-full h-9 px-2 rounded-xl bg-light-surface border border-light-outline-variant text-[11px] font-semibold text-light-on-surface"
                  >
                    {PLAYER_POSITION_OPTIONS.map((pos) => (
                      <option key={pos} value={pos}>
                        {pos}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    投打习惯
                  </span>
                  <select
                    value={draft.batsThrows}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, batsThrows: e.target.value }))
                    }
                    className="mt-1 w-full h-9 px-2 rounded-xl bg-light-surface border border-light-outline-variant text-[11px] font-semibold text-light-on-surface"
                  >
                    {BATS_THROWS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    组别
                  </span>
                  <select
                    value={draft.ageGroup}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, ageGroup: e.target.value }))
                    }
                    className="mt-1 w-full h-9 px-2 rounded-xl bg-light-surface border border-light-outline-variant text-[11px] font-semibold text-light-on-surface"
                  >
                    {AGE_GROUP_OPTIONS.map((age) => (
                      <option key={age} value={age}>
                        {age}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    性别
                  </span>
                  <select
                    value={draft.gender}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, gender: e.target.value }))
                    }
                    className="mt-1 w-full h-9 px-2 rounded-xl bg-light-surface border border-light-outline-variant text-xs font-semibold text-light-on-surface"
                  >
                    {GENDER_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    年龄（岁）
                  </span>
                  <input
                    ref={ageElRef}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    enterKeyHint="done"
                    maxLength={2}
                    placeholder="4-99"
                    value={ageInput}
                    onFocus={selectAllOnFocus}
                    onChange={(e) => {
                      const digits = normalizeNumericInput(e.target.value, 2);
                      setAgeInput(digits);
                      if (digits !== '') {
                        setDraft((prev) => ({
                          ...prev,
                          age: Number(digits),
                        }));
                      }
                    }}
                    className="mt-1 w-full h-9 px-2.5 rounded-xl bg-light-surface border border-light-outline-variant font-mono text-xs font-semibold text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                </label>

                <label className="block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    身高（cm）
                  </span>
                  <input
                    ref={heightElRef}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    enterKeyHint="done"
                    maxLength={3}
                    placeholder="80-230"
                    value={heightInput}
                    onFocus={selectAllOnFocus}
                    onChange={(e) => {
                      const digits = normalizeNumericInput(e.target.value, 3);
                      setHeightInput(digits);
                      if (digits !== '') {
                        setDraft((prev) => ({
                          ...prev,
                          heightCm: Number(digits),
                        }));
                      }
                    }}
                    className="mt-1 w-full h-9 px-2.5 rounded-xl bg-light-surface border border-light-outline-variant font-mono text-xs font-semibold text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                </label>
              </div>

              <div className="grid grid-cols-5 gap-2">
                <label className="col-span-2 block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    所在地
                  </span>
                  <input
                    ref={locationInputRef}
                    type="text"
                    enterKeyHint="done"
                    maxLength={40}
                    placeholder="例如：巴黎 / 上海"
                    value={draft.location}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, location: e.target.value }))
                    }
                    className="mt-1 w-full h-9 px-2.5 rounded-xl bg-light-surface border border-light-outline-variant text-xs font-semibold text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                </label>

                <label className="col-span-3 block">
                  <span className="text-[10px] font-medium text-light-on-surface-variant">
                    所属培训部 / 俱乐部
                  </span>
                  <input
                    ref={clubInputRef}
                    type="text"
                    enterKeyHint="done"
                    maxLength={48}
                    placeholder="例如：钻石棒球俱乐部"
                    value={draft.clubName}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, clubName: e.target.value }))
                    }
                    className="mt-1 w-full h-9 px-2.5 rounded-xl bg-light-surface border border-light-outline-variant text-xs font-semibold text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                </label>
              </div>

              {/* Prominent Bottom Save & Cancel Action Bar */}
              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    syncDraftFromProfile(profile);
                    setEditing(false);
                  }}
                  className="min-h-[42px] rounded-xl bg-light-surface-container-low border border-light-outline-variant text-light-on-surface text-xs font-semibold active:scale-95 transition-transform"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="col-span-2 min-h-[42px] rounded-xl bg-[#16A34A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98] transition-transform"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>保存个人信息</span>
                </button>
              </div>

              <p className="text-[10px] text-light-on-surface-variant">
                提示：下方守位图与 6 项运动能力随时可直接点选或拖动实时调节。
              </p>
            </form>
          ) : null}

          {/* 1.5 PES-Style Interactive Baseball Preferred Positions Map */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-headline text-sm font-extrabold text-light-on-surface">
                  场上偏好位置
                </h3>
                <p className="text-[10px] text-light-on-surface-variant mt-0.5">
                  点击球场守位即可点亮或取消偏好位置（支持多选）
                </p>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-light-on-surface-variant shrink-0 pt-0.5">
                <span className="inline-flex items-center gap-1 font-semibold text-[#B45309]">
                  <span className="w-2 h-2 rounded-full bg-[#F5B942]" />
                  主打
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#12803E]">
                  <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                  偏好
                </span>
              </div>
            </div>

            {/* Baseball Diamond Interactive Field */}
            <div className="relative w-full aspect-[16/10.5] rounded-2xl overflow-hidden border border-[#14532D]/25 bg-[#124A2A] select-none">
              <svg
                viewBox="0 0 320 210"
                className="absolute inset-0 w-full h-full"
                aria-hidden="true"
              >
                <defs>
                  <radialGradient id="diamondTurf" cx="50%" cy="85%" r="85%">
                    <stop offset="0%" stopColor="#1E7B44" />
                    <stop offset="65%" stopColor="#156035" />
                    <stop offset="100%" stopColor="#0E4425" />
                  </radialGradient>
                </defs>

                {/* Stadium Turf Background */}
                <rect width="320" height="210" fill="url(#diamondTurf)" />

                {/* Subtle Mowed Grass Stripes */}
                <g opacity="0.12" fill="#FFFFFF">
                  <rect x="0" y="0" width="320" height="18" />
                  <rect x="0" y="36" width="320" height="18" />
                  <rect x="0" y="72" width="320" height="18" />
                  <rect x="0" y="108" width="320" height="18" />
                  <rect x="0" y="144" width="320" height="18" />
                  <rect x="0" y="180" width="320" height="18" />
                </g>

                {/* Outfield Warning Track Fence Arc */}
                <path
                  d="M 16 120 A 158 148 0 0 1 304 120 L 160 198 Z"
                  fill="#186D3B"
                  stroke="rgba(255,255,255,0.35)"
                  strokeWidth="1.5"
                />

                {/* Infield Dirt Arc */}
                <path
                  d="M 76 132 A 90 82 0 0 1 244 132 L 160 194 Z"
                  fill="#C69563"
                  opacity="0.92"
                />

                {/* Infield Inner Grass Diamond */}
                <polygon
                  points="160,96 212,140 160,184 108,140"
                  fill="#19733E"
                />

                {/* Foul Lines */}
                <line
                  x1="160"
                  y1="192"
                  x2="22"
                  y2="117"
                  stroke="rgba(255,255,255,0.72)"
                  strokeWidth="1.5"
                />
                <line
                  x1="160"
                  y1="192"
                  x2="298"
                  y2="117"
                  stroke="rgba(255,255,255,0.72)"
                  strokeWidth="1.5"
                />

                {/* Pitcher's Mound */}
                <circle cx="160" cy="140" r="10" fill="#C69563" />
                <rect
                  x="155"
                  y="139"
                  width="10"
                  height="2.5"
                  rx="1"
                  fill="#FFFFFF"
                />

                {/* Bases (1B, 2B, 3B) & Home Plate */}
                <rect
                  x="156"
                  y="92"
                  width="8"
                  height="8"
                  transform="rotate(45 160 96)"
                  fill="#FFFFFF"
                />
                <rect
                  x="208"
                  y="136"
                  width="8"
                  height="8"
                  transform="rotate(45 212 140)"
                  fill="#FFFFFF"
                />
                <rect
                  x="104"
                  y="136"
                  width="8"
                  height="8"
                  transform="rotate(45 108 140)"
                  fill="#FFFFFF"
                />
                <polygon
                  points="160,196 155,191 155,187 165,187 165,191"
                  fill="#FFFFFF"
                />
              </svg>

              {/* 9 Interactive Position Nodes */}
              {BASEBALL_FIELD_POSITIONS.map((pos) => {
                const isPrimary = positionShort === pos.code;
                const isPreferred = (
                  activeProfile.preferredPositions ?? []
                ).includes(pos.code);

                return (
                  <button
                    key={pos.code}
                    type="button"
                    onClick={() => togglePreferredPosition(pos.code)}
                    aria-pressed={isPreferred || isPrimary}
                    aria-label={`${pos.label} ${pos.code}，${
                      isPrimary
                        ? '当前主打位置'
                        : isPreferred
                          ? '已设为偏好位置，点击取消'
                          : '点击设为偏好位置'
                    }`}
                    style={{
                      left: `${pos.xPct}%`,
                      top: `${pos.yPct}%`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 min-w-[38px] px-2 py-1 rounded-full font-mono text-[11px] font-extrabold leading-none tracking-tight transition-all active:scale-90 border shadow-sm ${
                      isPrimary
                        ? 'bg-[#F5B942] text-[#0F1C34] border-white ring-2 ring-[#F5B942]/45 scale-105'
                        : isPreferred
                          ? 'bg-[#16A34A] text-white border-white/90 ring-2 ring-[#22C55E]/40'
                          : 'bg-[#0F1C34]/75 text-white/80 border-white/30 hover:bg-[#0F1C34]/95'
                    }`}
                  >
                    {pos.code}
                  </button>
                );
              })}
            </div>

            {/* Selected Preferred Positions Chinese Summary */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {(activeProfile.preferredPositions ?? []).length > 0 ? (
                BASEBALL_FIELD_POSITIONS.filter((pos) =>
                  (activeProfile.preferredPositions ?? []).includes(pos.code),
                ).map((pos) => {
                  const isPrimary = positionShort === pos.code;
                  return (
                    <button
                      key={pos.code}
                      type="button"
                      onClick={() => togglePreferredPosition(pos.code)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-transform active:scale-95 border ${
                        isPrimary
                          ? 'bg-[#FEF7E6] text-[#92400E] border-[#F5B942]/50'
                          : 'bg-[#EDF8F1] text-[#115E30] border-[#BBE5CB]'
                      }`}
                    >
                      <span className="font-mono font-bold">{pos.code}</span>
                      <span>{pos.label}</span>
                      {isPrimary ? (
                        <span className="text-[9px] opacity-80">· 主打</span>
                      ) : null}
                    </button>
                  );
                })
              ) : (
                <span className="text-[11px] text-light-on-surface-variant">
                  暂未选择偏好守位，点击上方球场圆点即可添加
                </span>
              )}
            </div>
          </section>

          {/* 2. PES Six-Axis Hexagonal Radar Chart */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2 mb-1">
              <div>
                <h3 className="font-headline text-sm font-extrabold text-light-on-surface">
                  六维能力雷达图
                </h3>
                <p className="text-[11px] text-light-on-surface-variant">
                  综合评定 <span className={`font-mono font-bold ${ovrPalette.text}`}>{ratings.ovr}</span> · 实线含近期训练成长加成
                </p>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-light-on-surface-variant shrink-0 flex-wrap justify-end">
                <span className="inline-flex items-center gap-1 text-[#B45309] font-semibold">
                  <span className="w-2.5 h-0.5 border-t border-dashed border-[#D97706]" />
                  {ageStandardGroup}达标 {AGE_BENCHMARK_SCORE}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-[#94A3B8] border-t border-dashed border-[#64748B]" />
                  基础
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#12803E]">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#12803E]/25 border border-[#12803E]" />
                  当前
                </span>
              </div>
            </div>

            <div className="w-full flex justify-center">
              <svg
                viewBox="0 0 320 256"
                className="w-full max-w-[310px] h-auto select-none"
                role="img"
                aria-label="PES 风格六维棒球能力雷达图"
              >
                <defs>
                  <linearGradient id="pesRadarFill" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#12803E" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#D97706" stopOpacity="0.22" />
                  </linearGradient>
                </defs>

                {/* Concentric Hexagon Grid Rings */}
                {rings.map((ratio) => {
                  const pts = HEX_ANGLES.map((angle) => {
                    const p = polarPoint(cx, cy, maxR * ratio, angle);
                    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                  }).join(' ');
                  return (
                    <polygon
                      key={ratio}
                      points={pts}
                      fill={ratio === 1 ? '#F8FAFC' : 'none'}
                      stroke={ratio === 1 ? '#CBD5E1' : '#E2E8F0'}
                      strokeWidth={ratio === 1 ? 1.2 : 1}
                    />
                  );
                })}

                {/* Radial Axes */}
                {HEX_ANGLES.map((angle) => {
                  const end = polarPoint(cx, cy, maxR, angle);
                  return (
                    <line
                      key={angle}
                      x1={cx}
                      y1={cy}
                      x2={end.x}
                      y2={end.y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />
                  );
                })}

                {/* Age-Group Benchmark Polygon (Amber Dashed Reference at 72) */}
                <polygon
                  points={benchmarkPolygonPoints}
                  fill="none"
                  stroke="#D97706"
                  strokeOpacity="0.65"
                  strokeWidth="1.3"
                  strokeDasharray="4 3"
                />

                {/* Base Ability Polygon (Dashed Reference) */}
                <polygon
                  points={basePolygonPoints}
                  fill="rgba(100, 116, 139, 0.08)"
                  stroke="#94A3B8"
                  strokeWidth="1.3"
                  strokeDasharray="3.5 3"
                />

                {/* Current Total Ability Polygon */}
                <polygon
                  points={totalPolygonPoints}
                  fill="url(#pesRadarFill)"
                  stroke="#12803E"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />

                {/* Vertex Dots & PES Labels */}
                {ratings.stats.map((stat, idx) => {
                  const angle = HEX_ANGLES[idx];
                  const valR = normalizeStatToRadius(stat.total, maxR);
                  const dot = polarPoint(cx, cy, valR, angle);
                  const labelPt = polarPoint(cx, cy, maxR + 24, angle);
                  const color = getPesStatColor(stat.total);

                  const textAnchor =
                    angle === -90 || angle === 90
                      ? 'middle'
                      : angle === -30 || angle === 30
                        ? 'start'
                        : 'end';

                  const labelDy = angle === -90 ? -6 : angle === 90 ? 10 : 0;

                  return (
                    <g key={stat.key}>
                      <circle
                        cx={dot.x}
                        cy={dot.y}
                        r="4"
                        fill={color.hex}
                        stroke="#FFFFFF"
                        strokeWidth="1.8"
                      />
                      <text
                        x={labelPt.x}
                        y={labelPt.y + labelDy - 3}
                        textAnchor={textAnchor}
                        className="fill-[#1C2D4A] text-[11px] font-bold"
                      >
                        {stat.label}
                      </text>
                      <text
                        x={labelPt.x}
                        y={labelPt.y + labelDy + 11}
                        textAnchor={textAnchor}
                        fill={color.hex}
                        className="font-mono text-[12px] font-extrabold"
                      >
                        {stat.total}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>

          {/* 3. PES Color-Coded Attribute Bars (Age-Standardized Assessment + Parent Lock + Sliders) */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-headline text-sm font-extrabold text-light-on-surface">
                  各项运动能力明细
                </h3>
                <p className="text-[10px] text-light-on-surface-variant mt-0.5">
                  当前参照 {ageStandardGroup} 标准（{ageStandard.ageRangeLabel.split(' · ')[0]} · 同龄达标 {AGE_BENCHMARK_SCORE} 分）
                </p>
              </div>
              <span className="text-[10px] font-mono text-light-on-surface-variant shrink-0 pt-0.5">
                85+ 绿 · 75+ 金 · 65+ 蓝
              </span>
            </div>

            {/* Age-Standard Guided Test CTA + Parent Anti-Tamper Slider Lock */}
            <div className="grid grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setAssessorOpen((prev) => !prev)}
                className={`col-span-3 min-h-[42px] px-3 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-transform active:scale-[0.98] whitespace-nowrap ${
                  assessorOpen
                    ? 'bg-[#0F1C34] text-white'
                    : 'bg-[#EDF8F1] text-[#115E30] border border-[#BBE5CB]'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {assessorOpen
                    ? '收起标准测评表'
                    : `按 ${ageStandardGroup} 标准实测定级`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleManualStatsLocked()}
                aria-pressed={manualStatsLocked}
                className={`col-span-2 min-h-[42px] px-2.5 rounded-xl text-[11px] font-semibold inline-flex items-center justify-center gap-1 border transition-colors active:scale-[0.98] whitespace-nowrap ${
                  manualStatsLocked
                    ? 'bg-[#FEF7E6] text-[#92400E] border-[#F5B942]/60'
                    : 'bg-light-surface text-light-on-surface-variant border-light-outline-variant'
                }`}
              >
                {manualStatsLocked ? (
                  <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <LockOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{manualStatsLocked ? '已锁防误调' : '锁定滑块'}</span>
              </button>
            </div>

            {manualStatsLocked && !assessorOpen ? (
              <p className="text-[11px] text-[#92400E] bg-[#FEF7E6] border border-[#F5B942]/40 rounded-xl px-3 py-2 leading-snug">
                家长防误调锁已开启：手动拖动已锁定，小朋友无法随意改动基础分；每日打卡与训练加成仍会自动累加。如需重评，请点上方「按 {ageStandardGroup} 标准实测定级」或解锁。
              </p>
            ) : null}

            {assessorOpen ? (
              <AbilityStandardAssessor
                ageGroup={activeProfile.ageGroup}
                age={activeProfile.age}
                currentBaseStats={activeProfile.baseStats}
                manualLocked={manualStatsLocked}
                onApplyBaseStats={handleApplyStandardAssessment}
                onClose={() => setAssessorOpen(false)}
              />
            ) : null}

            <div className="space-y-3.5">
              {ratings.stats.map((stat) => {
                const isDraggingThis = draggingStat?.key === stat.key;
                const effectiveTotal = isDraggingThis ? draggingStat.total : stat.total;
                const effectiveBase = Math.max(
                  40,
                  Math.min(99, effectiveTotal - stat.bonus),
                );
                const minTotal = Math.min(99, 40 + stat.bonus);
                const palette = getPesStatColor(effectiveTotal);
                const tierInfo = getAbilityTierLabel(effectiveBase);
                const benchmarkPercent = ((AGE_BENCHMARK_SCORE - 40) / 59) * 100;
                const thumbPercent = Math.max(
                  0,
                  Math.min(100, ((effectiveTotal - 40) / 59) * 100),
                );
                const displayValue =
                  inputValues[stat.key] !== undefined
                    ? inputValues[stat.key]
                    : String(effectiveTotal);

                const computeValueFromClientX = (
                  el: HTMLDivElement,
                  clientX: number,
                ): number => {
                  const rect = el.getBoundingClientRect();
                  if (rect.width <= 0) return effectiveTotal;
                  const ratio = Math.max(
                    0,
                    Math.min(1, (clientX - rect.left) / rect.width),
                  );
                  const raw = Math.round(40 + ratio * 59);
                  return Math.max(minTotal, Math.min(99, raw));
                };

                const handleSliderPointerDown = (e: PointerEvent<HTMLDivElement>) => {
                  if (manualStatsLocked) return;
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore if pointer capture is unavailable
                  }
                  setInputValues((prev) => {
                    if (prev[stat.key] === undefined) return prev;
                    const next = { ...prev };
                    delete next[stat.key];
                    return next;
                  });
                  const nextTotal = computeValueFromClientX(
                    e.currentTarget,
                    e.clientX,
                  );
                  draggingStatRef.current = {
                    key: stat.key,
                    total: nextTotal,
                    bonus: stat.bonus,
                  };
                  setDraggingStat({ key: stat.key, total: nextTotal });
                };

                const handleSliderPointerMove = (e: PointerEvent<HTMLDivElement>) => {
                  if (manualStatsLocked) return;
                  if (draggingStatRef.current?.key !== stat.key) return;
                  e.preventDefault();
                  const nextTotal = computeValueFromClientX(
                    e.currentTarget,
                    e.clientX,
                  );
                  if (nextTotal !== draggingStatRef.current.total) {
                    draggingStatRef.current = {
                      key: stat.key,
                      total: nextTotal,
                      bonus: stat.bonus,
                    };
                    setDraggingStat({ key: stat.key, total: nextTotal });
                  }
                };

                const finishSliderDrag = (e: PointerEvent<HTMLDivElement>) => {
                  const active = draggingStatRef.current;
                  if (!active || active.key !== stat.key) return;
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // Ignore release errors
                  }
                  draggingStatRef.current = null;
                  setDraggingStat(null);
                  updateStatTotal(active.key, active.total, active.bonus);
                };

                return (
                  <div key={stat.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-[13px] font-bold text-light-on-surface">
                          {stat.label}
                        </span>
                        <span className="font-mono text-[10px] font-semibold tracking-wider text-light-on-surface-variant">
                          {stat.enLabel}
                        </span>
                        <span className="text-[#CBD5E1]" aria-hidden="true">
                          ·
                        </span>
                        <span className={`text-[10px] font-semibold ${tierInfo.toneClass}`}>
                          {ageStandardGroup} {tierInfo.label}
                        </span>
                        {stat.bonus > 0 ? (
                          <span className="font-mono text-[10px] font-bold text-[#12803E] tabular-nums">
                            · 训练 +{stat.bonus}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono text-light-on-surface-variant tabular-nums">
                          基础 {effectiveBase}
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete="off"
                          maxLength={2}
                          readOnly={manualStatsLocked}
                          aria-label={`${stat.label}能力数值（范围 ${minTotal} 到 99）`}
                          value={displayValue}
                          onFocus={(e) => {
                            if (manualStatsLocked) {
                              e.currentTarget.blur();
                              return;
                            }
                            setInputValues((prev) => ({
                              ...prev,
                              [stat.key]: String(effectiveTotal),
                            }));
                            selectAllOnFocus(e);
                          }}
                          onChange={(e) => {
                            if (manualStatsLocked) return;
                            const digits = normalizeNumericInput(e.target.value, 2);
                            setInputValues((prev) => ({
                              ...prev,
                              [stat.key]: digits,
                            }));
                            if (digits.length === 2) {
                              const num = Number(digits);
                              if (num >= 40 && num <= 99) {
                                updateStatTotal(stat.key, num, stat.bonus);
                              }
                            }
                          }}
                          onBlur={() => {
                            if (!manualStatsLocked) {
                              commitStatInput(stat.key, stat.bonus);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.currentTarget.blur();
                            }
                          }}
                          className={`w-[44px] h-7 text-center rounded-lg font-mono text-[13px] font-extrabold tabular-nums border border-current/20 transition-colors focus:outline-none focus:ring-2 focus:ring-[#1C2D4A]/25 ${palette.pillBg} ${palette.pillText} ${
                            manualStatsLocked ? 'opacity-85 cursor-default' : ''
                          }`}
                        />
                      </div>
                    </div>

                    {/* Pointer-Captured Tactile PES Slider Track with Age Benchmark Tick (72) */}
                    <div
                      role="slider"
                      tabIndex={manualStatsLocked ? -1 : 0}
                      aria-disabled={manualStatsLocked}
                      aria-label={`拖动调整${stat.label}能力值`}
                      aria-valuemin={minTotal}
                      aria-valuemax={99}
                      aria-valuenow={effectiveTotal}
                      onPointerDown={handleSliderPointerDown}
                      onPointerMove={handleSliderPointerMove}
                      onPointerUp={finishSliderDrag}
                      onPointerCancel={finishSliderDrag}
                      onKeyDown={(e) => {
                        if (manualStatsLocked) return;
                        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                          e.preventDefault();
                          updateStatTotal(
                            stat.key,
                            Math.max(minTotal, effectiveTotal - 1),
                            stat.bonus,
                          );
                        } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                          e.preventDefault();
                          updateStatTotal(
                            stat.key,
                            Math.min(99, effectiveTotal + 1),
                            stat.bonus,
                          );
                        }
                      }}
                      className={`relative h-8 flex items-center select-none focus:outline-none ${
                        manualStatsLocked
                          ? 'cursor-default opacity-80'
                          : 'touch-none cursor-pointer'
                      }`}
                    >
                      <div className="relative w-full h-2.5 rounded-full bg-[#EEF2F6] overflow-hidden pointer-events-none">
                        <div
                          className={`h-full rounded-full ${
                            isDraggingThis ? '' : 'transition-colors duration-150'
                          } ${palette.bar}`}
                          style={{ width: `${thumbPercent}%` }}
                        />
                      </div>

                      {/* Age-Group Standard Benchmark Tick Marker at 72 */}
                      <div
                        aria-hidden="true"
                        title={`${ageStandardGroup} 同龄达标基准线 (${AGE_BENCHMARK_SCORE})`}
                        className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[2px] h-4 rounded-full bg-[#D97706]/80"
                        style={{ left: `${benchmarkPercent}%` }}
                      />

                      {/* Visible Slider Thumb */}
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white shadow-[0_1px_5px_rgba(15,28,52,0.3)] border-[2.5px] ${
                          manualStatsLocked
                            ? 'w-[16px] h-[16px]'
                            : isDraggingThis
                              ? 'w-[22px] h-[22px] scale-105'
                              : 'w-[20px] h-[20px] transition-transform duration-100'
                        }`}
                        style={{
                          left: `clamp(10px, ${thumbPercent}%, calc(100% - 10px))`,
                          borderColor: palette.hex,
                        }}
                      />
                    </div>

                    <p className="text-[10px] text-light-on-surface-variant leading-tight">
                      {ageStandard.criteria[stat.key].testMethod} · 达标参考 {ageStandard.criteria[stat.key].levels[2].metric}（{AGE_BENCHMARK_SCORE}分）
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. Multi-Cloud Sync (Primary: Google Real-Time Sync + iCloud Drive + Optional OneDrive) */}
          <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-2xl p-4 space-y-3.5">
            {(() => {
              const unauthorizedDomain = syncError?.startsWith('UNAUTHORIZED_DOMAIN:')
                ? syncError.slice('UNAUTHORIZED_DOMAIN:'.length)
                : null;
              const currentHost =
                unauthorizedDomain ||
                (typeof window !== 'undefined' ? window.location.hostname : '');
              const plainSyncError = unauthorizedDomain ? null : syncError;

              return (
                <>
                  {/* Primary: Google Cloud Real-Time Sync */}
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            user
                              ? 'bg-[#EDF8F1] text-[#12803E]'
                              : 'bg-light-surface-container-low text-light-primary'
                          }`}
                        >
                          {user ? (
                            <Cloud className="w-4 h-4" />
                          ) : (
                            <CloudOff className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <h3 className="font-headline text-sm font-extrabold text-light-on-surface">
                            Google 云端实时同步
                          </h3>
                          <p className="text-[11px] text-light-on-surface-variant">
                            {user
                              ? 'U10→U12 全年打卡、能力快照、关注球星与头像自动跨设备同步'
                              : '登录 Google 账号后自动实时保存，手机 / iPad 换机秒级恢复'}
                          </p>
                        </div>
                      </div>

                      {user ? (
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            syncStatus === 'synced'
                              ? 'bg-[#EDF8F1] text-[#115E30]'
                              : syncStatus === 'error'
                                ? 'bg-[#FFF2F0] text-[#931F0E]'
                                : 'bg-[#EEF2F7] text-[#1C2D4A]'
                          }`}
                        >
                          {syncStatus === 'syncing'
                            ? '同步中...'
                            : syncStatus === 'connecting'
                              ? '连接中...'
                              : syncStatus === 'error'
                                ? '同步异常'
                                : '实时同步中'}
                        </span>
                      ) : null}
                    </div>

                    {!authReady ? (
                      <div className="flex items-center gap-2 text-xs text-light-on-surface-variant py-1">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>正在检测 Google 登录状态...</span>
                      </div>
                    ) : user ? (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F4FAF6] border border-[#C6E8D2]">
                          <div className="w-9 h-9 rounded-full bg-[#12803E] text-white font-bold text-xs flex items-center justify-center shrink-0">
                            {(user.displayName || user.email || 'G')
                              .slice(0, 1)
                              .toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-light-on-surface truncate">
                              {user.displayName || '俱乐部家长账号'}
                            </div>
                            <div className="text-[11px] text-light-on-surface-variant truncate">
                              {user.email}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-[10px] text-light-on-surface-variant">
                              上次同步
                            </div>
                            <div className="font-mono text-[11px] font-semibold text-light-on-surface tabular-nums">
                              {formatSyncTime(lastCloudSyncAt)}
                            </div>
                          </div>
                        </div>

                        {plainSyncError ? (
                          <div className="text-[11px] text-[#931F0E] bg-[#FFF2F0] border border-[#F5C2C0] rounded-xl px-3 py-2 space-y-1.5">
                            <p className="leading-relaxed break-all">{plainSyncError}</p>
                            <button
                              type="button"
                              onClick={() => {
                                const diagText = `[SyncDiag] ${plainSyncError} | email=${user.email ?? 'none'} | uid=${user.uid.slice(0, 8)}`;
                                void navigator.clipboard?.writeText(diagText);
                                setCopiedSyncDiag(true);
                                window.setTimeout(() => setCopiedSyncDiag(false), 1800);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/80 border border-[#F5C2C0] text-[10px] font-semibold text-[#931F0E] active:scale-95"
                            >
                              {copiedSyncDiag ? (
                                <Check className="w-3 h-3" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedSyncDiag ? '已复制诊断信息' : '复制诊断信息'}</span>
                            </button>
                          </div>
                        ) : null}

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={syncStatus === 'syncing' || pullingCloud}
                            onClick={() => {
                              setCloudNotice(null);
                              void onForceCloudSync().then((ok) => {
                                setCloudNotice(
                                  ok
                                    ? {
                                        tone: 'ok',
                                        text: '已将最新 U10→U12 成长档案与头像同步至 Google 云端！',
                                      }
                                    : {
                                        tone: 'err',
                                        text: '同步未完成，请查看上方提示或点「复制诊断信息」。',
                                      },
                                );
                              });
                            }}
                            className="min-h-[40px] rounded-xl bg-[#12803E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                syncStatus === 'syncing' ? 'animate-spin' : ''
                              }`}
                            />
                            <span>立即同步</span>
                          </button>

                          {onPullFromCloud ? (
                            <button
                              type="button"
                              disabled={syncStatus === 'syncing' || pullingCloud}
                              onClick={() => {
                                setCloudNotice(null);
                                setPullingCloud(true);
                                void onPullFromCloud()
                                  .then((res) => {
                                    setCloudNotice({
                                      tone: res.ok ? 'ok' : 'err',
                                      text: res.message,
                                    });
                                  })
                                  .finally(() => setPullingCloud(false));
                              }}
                              className="min-h-[40px] rounded-xl bg-[#1C2D4A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-60"
                            >
                              {pullingCloud ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Download className="w-3.5 h-3.5" />
                              )}
                              <span>从云端拉取</span>
                            </button>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          disabled={signingOut}
                          onClick={() => {
                            void handleSignOutClick();
                          }}
                          className="w-full min-h-[38px] rounded-xl bg-light-surface border border-light-outline-variant text-light-on-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-60"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{signingOut ? '退出中...' : '退出 / 切换 Google 账号'}</span>
                        </button>

                        <p className="text-[10px] text-light-on-surface-variant leading-relaxed">
                          同一部手机可随时退出切换不同 Google 账号；多台设备互相同步数据时，请在各设备登录同一个 Google 账号。
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <button
                          type="button"
                          disabled={signingIn}
                          onClick={() => {
                            setCloudNotice(null);
                            void handleGoogleLoginClick();
                          }}
                          className="w-full min-h-[44px] rounded-2xl bg-[#1C2D4A] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60 shadow-xs"
                        >
                          {signingIn ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <LogIn className="w-4 h-4" />
                          )}
                          <span>
                            {signingIn
                              ? '正在打开 Google 登录...'
                              : '使用 Google 账号开启云端实时同步'}
                          </span>
                        </button>

                        {plainSyncError ? (
                          <p className="text-[11px] text-[#931F0E] bg-[#FFF2F0] border border-[#F5C2C0] rounded-xl px-3 py-2">
                            {plainSyncError}
                          </p>
                        ) : null}

                        {unauthorizedDomain || showDomainGuide ? (
                          <div className="rounded-xl bg-[#FEF7E6] border border-[#F3D79B] p-3 space-y-2 text-[11px] text-[#5C3D06]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#92400E]">
                                {unauthorizedDomain
                                  ? '当前网址尚未加入 Firebase 授权域名'
                                  : '在 Render 线上网址开启 Google 登录（仅需 1 步）'}
                              </span>
                              {!unauthorizedDomain ? (
                                <button
                                  type="button"
                                  onClick={() => setShowDomainGuide(false)}
                                  className="text-[10px] text-[#92400E] underline"
                                >
                                  收起
                                </button>
                              ) : null}
                            </div>
                            <p className="leading-relaxed">
                              复制下方域名，点开 Firebase 控制台 → <strong>Authentication → Settings → Authorized domains</strong> → 点「Add domain」粘贴保存即可立即登录：
                            </p>
                            {currentHost ? (
                              <div className="flex items-center gap-1.5 bg-white border border-[#F3D79B] rounded-lg px-2.5 py-1.5">
                                <code className="text-[11px] font-mono text-[#1C2D4A] truncate flex-1">
                                  {currentHost}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(currentHost);
                                    setCopiedDomain(true);
                                    window.setTimeout(() => setCopiedDomain(false), 1800);
                                  }}
                                  className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEF7E6] text-[#92400E] text-[10px] font-semibold active:scale-95"
                                >
                                  {copiedDomain ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{copiedDomain ? '已复制' : '复制域名'}</span>
                                </button>
                              </div>
                            ) : null}
                            <a
                              href="https://console.firebase.google.com/project/consummate-facet-44cnq/authentication/settings"
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[#1C2D4A] underline underline-offset-2"
                            >
                              前往 Firebase 控制台授权域名设置 →
                            </a>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowDomainGuide(true)}
                            className="text-[11px] text-light-on-surface-variant underline underline-offset-2"
                          >
                            在 Render 线上网址无法登录？查看 1 步域名授权指引
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Secondary: iCloud Drive One-Tap Backup (Zero Config) */}
                  <div className="border-t border-light-outline-variant/60 pt-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-9 h-9 rounded-xl bg-light-surface-container-low text-light-on-surface flex items-center justify-center shrink-0">
                          <HardDrive className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="font-headline text-sm font-extrabold text-light-on-surface">
                            iCloud 云盘一键备份（双保险）
                          </h4>
                          <p className="text-[11px] text-light-on-surface-variant">
                            调用 iPhone 原生「存储到文件」导出完整档案到 iCloud Drive
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-light-on-surface-variant tabular-nums">
                        {lastIcloudBackupAt ? formatSyncTime(lastIcloudBackupAt) : '未备份'}
                      </span>
                    </div>

                    <input
                      ref={iCloudImportRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const text = typeof reader.result === 'string' ? reader.result : '';
                          const res = onImportJsonBackup(text);
                          setCloudNotice({
                            tone: res.ok ? 'ok' : 'err',
                            text: res.message,
                          });
                        };
                        reader.readAsText(file, 'utf-8');
                      }}
                      className="hidden"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={iCloudBusy}
                        onClick={async () => {
                          setICloudBusy(true);
                          setCloudNotice(null);
                          try {
                            const res = await onBackupToICloud();
                            setCloudNotice({
                              tone: res.ok ? 'ok' : 'err',
                              text: res.message,
                            });
                          } finally {
                            setICloudBusy(false);
                          }
                        }}
                        className="min-h-[40px] px-3 rounded-xl bg-light-primary text-light-on-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-60"
                      >
                        {iCloudBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Share className="w-3.5 h-3.5" />
                        )}
                        <span>存入 iCloud 云盘</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => iCloudImportRef.current?.click()}
                        className="min-h-[40px] px-3 rounded-xl bg-light-surface border border-light-outline-variant text-light-on-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-95"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>从 iCloud 恢复</span>
                      </button>
                    </div>
                  </div>

                  {cloudNotice ? (
                    <p
                      role="status"
                      className={`text-[11px] px-3 py-2 rounded-xl border ${
                        cloudNotice.tone === 'ok'
                          ? 'bg-[#EDF8F1] border-[#BBE5CB] text-[#115E30]'
                          : 'bg-[#FFF2F0] border-[#F5C2C0] text-[#931F0E]'
                      }`}
                    >
                      {cloudNotice.text}
                    </p>
                  ) : null}

                  {/* Collapsible Optional OneDrive Auto-Sync */}
                  <div className="border-t border-light-outline-variant/60 pt-2.5">
                    <button
                      type="button"
                      onClick={() => setShowOneDriveSection((v) => !v)}
                      className="w-full flex items-center justify-between text-[11px] text-light-on-surface-variant py-1"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Cloud
                          className={`w-3.5 h-3.5 ${
                            oneDrive.connected ? 'text-[#0067B8]' : ''
                          }`}
                        />
                        <span>
                          其他方式：OneDrive 自动同步
                          {oneDrive.connected && oneDrive.account
                            ? `（已连接 ${oneDrive.account.displayName}）`
                            : '（可选）'}
                        </span>
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          showOneDriveSection ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {showOneDriveSection ? (
                      <div className="pt-2.5 space-y-2.5">
                        {oneDrive.connected && oneDrive.account ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F4F8FC] border border-[#CFE3F8]">
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-light-on-surface truncate">
                                  {oneDrive.account.displayName}
                                </div>
                                <div className="text-[11px] text-light-on-surface-variant truncate">
                                  {oneDrive.account.email || 'Microsoft OneDrive'}
                                </div>
                              </div>
                              <div className="text-right shrink-0 font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                                {formatSyncTime(oneDrive.lastBackupAt)}
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-1.5">
                              <button
                                type="button"
                                disabled={oneDriveBusy !== null || oneDrive.status === 'syncing'}
                                onClick={async () => {
                                  setOneDriveBusy('backup');
                                  setCloudNotice(null);
                                  try {
                                    const res = await onBackupOneDriveNow();
                                    setCloudNotice({
                                      tone: res.ok ? 'ok' : 'err',
                                      text: res.message,
                                    });
                                  } finally {
                                    setOneDriveBusy(null);
                                  }
                                }}
                                className="min-h-[36px] px-2 rounded-xl bg-[#0067B8] text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 active:scale-95 disabled:opacity-60"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${
                                    oneDriveBusy === 'backup' || oneDrive.status === 'syncing'
                                      ? 'animate-spin'
                                      : ''
                                  }`}
                                />
                                <span>立即同步</span>
                              </button>

                              <button
                                type="button"
                                disabled={oneDriveBusy !== null}
                                onClick={async () => {
                                  setOneDriveBusy('restore');
                                  setCloudNotice(null);
                                  try {
                                    const res = await onRestoreOneDrive();
                                    setCloudNotice({
                                      tone: res.ok ? 'ok' : 'err',
                                      text: res.message,
                                    });
                                  } finally {
                                    setOneDriveBusy(null);
                                  }
                                }}
                                className="min-h-[36px] px-2 rounded-xl bg-[#EDF8F1] border border-[#BBE5CB] text-[#115E30] text-[11px] font-semibold inline-flex items-center justify-center gap-1 active:scale-95 disabled:opacity-60"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>云端恢复</span>
                              </button>

                              <button
                                type="button"
                                disabled={oneDriveBusy !== null}
                                onClick={async () => {
                                  setOneDriveBusy('disconnect');
                                  setCloudNotice(null);
                                  try {
                                    await onDisconnectOneDrive();
                                    setCloudNotice({
                                      tone: 'ok',
                                      text: '已断开 OneDrive 连接，本地数据完整保留。',
                                    });
                                  } finally {
                                    setOneDriveBusy(null);
                                  }
                                }}
                                className="min-h-[36px] px-2 rounded-xl bg-light-surface border border-light-outline-variant text-light-on-surface text-[11px] font-semibold inline-flex items-center justify-center gap-1 active:scale-95 disabled:opacity-60"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                <span>断开</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <button
                              type="button"
                              disabled={oneDriveBusy !== null || oneDrive.status === 'connecting'}
                              onClick={async () => {
                                setOneDriveBusy('connect');
                                setCloudNotice(null);
                                try {
                                  await onConnectOneDrive();
                                } finally {
                                  setOneDriveBusy(null);
                                }
                              }}
                              className="w-full min-h-[40px] rounded-xl bg-light-surface border border-light-outline-variant text-light-on-surface text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-60"
                            >
                              {oneDriveBusy === 'connect' || oneDrive.status === 'connecting' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Cloud className="w-3.5 h-3.5 text-[#0067B8]" />
                              )}
                              <span>连接微软 OneDrive 账号</span>
                            </button>

                            {(!oneDrive.configured || showOneDriveSetup) && oneDrive.redirectUri ? (
                              <div className="flex items-center gap-1.5 bg-[#F4F8FC] border border-[#CFE3F8] rounded-lg px-2.5 py-1.5">
                                <code className="text-[10px] font-mono text-[#0067B8] truncate flex-1">
                                  {oneDrive.redirectUri}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(oneDrive.redirectUri);
                                    setCopiedRedirect(true);
                                    window.setTimeout(() => setCopiedRedirect(false), 1800);
                                  }}
                                  className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E6F2FF] text-[#0067B8] text-[10px] font-semibold"
                                >
                                  {copiedRedirect ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                  <span>{copiedRedirect ? '已复制' : '复制'}</span>
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setShowOneDriveSetup(true)}
                                className="text-[10px] text-light-on-surface-variant underline"
                              >
                                查看 OneDrive 回调地址
                              </button>
                            )}
                          </div>
                        )}

                        {oneDrive.error ? (
                          <p className="text-[11px] text-[#931F0E] bg-[#FFF2F0] border border-[#F5C2C0] rounded-xl px-3 py-2">
                            {oneDrive.error}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1.5 text-[10px] text-light-on-surface-variant">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#12803E] shrink-0" />
                    <span>云端档案仅对本人已验证账号可见，所有 U10→U12 成长数据私密隔离。</span>
                  </div>
                </>
              );
            })()}
          </section>

          <footer className="pt-1 pb-2 flex items-center justify-between text-[11px] text-light-on-surface-variant/80 px-1">
            <span>钻石棒球俱乐部 · 正式版</span>
            <span className="font-mono font-semibold tracking-tight text-light-on-surface-variant">
              {APP_VERSION} ({APP_RELEASE_DATE})
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
}
