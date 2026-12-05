import { useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Crown,
  Dumbbell,
  FileText,
  Footprints,
  Hand,
  Newspaper,
  Play,
  Share,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Target,
  TrendingUp,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import type {
  AppView,
  ClubMemberCard,
  DailyDrill,
  DailyDrillCategory,
  FormFinding,
  PitchLogEntry,
  PlayerProfile,
  ProBreakdown,
  RecordedSession,
} from '../types';
import { ASSETS, DAILY_DRILL_CATALOG } from '../data/trainingData';
import { computePitchSmartStatus, toLocalDateKey } from '../utils/pitchSmart';
import { ResilientImage } from './ResilientImage';

interface DailyTrainingHubProps {
  playerProfile: PlayerProfile;
  streakDays: number;
  drills: DailyDrill[];
  pitchLogs: PitchLogEntry[];
  weeklyMinutes: number;
  latestSession?: RecordedSession;
  topFinding?: FormFinding;
  masteredRulesCount: number;
  onToggleDrill: (id: string) => void;
  onToggleSelectDrill: (drill: DailyDrill) => void;
  onStartDailySession: () => void;
  onQuickRecordSwing: () => void;
  onOpenCalendar: () => void;
  onOpenWeeklyReport: () => void;
  onNavigate: (view: AppView) => void;
  onOpenProBreakdown: (item: ProBreakdown) => void;
  proBreakdowns: ProBreakdown[];
  hasUnreadHighlights: boolean;
  onOpenHighlights: () => void;
  showDailyICloudReminder?: boolean;
  onQuickICloudBackup?: () => Promise<{ ok: boolean; message: string }>;
  onDismissICloudReminder?: () => void;
  activeClubName?: string | null;
  clubMemberCount?: number;
  roleModelMember?: ClubMemberCard | null;
  myWeeklyXp?: number;
  photoCount?: number;
  onOpenClub?: () => void;
  onOpenPhotoUpload?: () => void;
  onCheerRoleModel?: (member: ClubMemberCard) => void;
}

function DrillIcon({ icon, done }: { icon: DailyDrill['icon']; done: boolean }) {
  const iconClass = 'w-5 h-5';
  const boxClass = done
    ? 'bg-light-tertiary-container text-light-on-tertiary-container'
    : 'bg-light-surface-container-low text-light-on-surface';

  return (
    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${boxClass}`}>
      {icon === 'baseball' ? (
        <Target className={iconClass} aria-hidden="true" />
      ) : icon === 'bolt' ? (
        <Zap className={iconClass} aria-hidden="true" />
      ) : icon === 'sprint' ? (
        <Footprints className={iconClass} aria-hidden="true" />
      ) : (
        <Dumbbell className={iconClass} aria-hidden="true" />
      )}
    </div>
  );
}

function groupCatalogBySubGroup(items: DailyDrill[]) {
  const map = new Map<string, DailyDrill[]>();
  for (const item of items) {
    const group = item.subGroup ?? (item.category === 'baseball' ? '棒球训练' : '体能训练');
    const existing = map.get(group);
    if (existing) {
      existing.push(item);
    } else {
      map.set(group, [item]);
    }
  }
  return Array.from(map.entries());
}

export function DailyTrainingHub({
  playerProfile,
  streakDays,
  drills,
  pitchLogs,
  weeklyMinutes,
  latestSession,
  topFinding,
  masteredRulesCount,
  onToggleDrill,
  onToggleSelectDrill,
  onStartDailySession,
  onQuickRecordSwing,
  onOpenCalendar,
  onOpenWeeklyReport,
  onNavigate,
  onOpenProBreakdown,
  proBreakdowns,
  hasUnreadHighlights,
  onOpenHighlights,
  showDailyICloudReminder = false,
  onQuickICloudBackup,
  onDismissICloudReminder,
  activeClubName = null,
  clubMemberCount = 0,
  roleModelMember = null,
  myWeeklyXp = 0,
  photoCount = 0,
  onOpenClub,
  onOpenPhotoUpload,
  onCheerRoleModel,
}: DailyTrainingHubProps) {
  const [openDropdown, setOpenDropdown] = useState<DailyDrillCategory | null>(null);
  const [iCloudQuickBusy, setICloudQuickBusy] = useState(false);
  const [roleModelCheered, setRoleModelCheered] = useState(false);

  const pitchStatus = computePitchSmartStatus(
    pitchLogs,
    toLocalDateKey(),
    playerProfile.ageGroup || playerProfile.age,
  );
  const completedCount = drills.filter((d) => d.done).length;
  const totalCount = drills.length;
  const totalMinutes = drills.reduce((sum, d) => sum + d.durationMin, 0);
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const selectedIds = new Set(drills.map((d) => d.id));
  const baseballSelectedCount = drills.filter((d) => d.category === 'baseball').length;
  const physicalSelectedCount = drills.filter((d) => d.category === 'physical').length;

  const activeCatalog = openDropdown
    ? DAILY_DRILL_CATALOG.filter((item) => item.category === openDropdown)
    : [];
  const groupedCatalog = groupCatalogBySubGroup(activeCatalog);

  return (
    <div className="flex flex-col gap-6">
      {/* Hero Daily Session Card */}
      <section aria-label="今日训练课程">
        <article className="rounded-[24px] bg-light-primary-container text-light-on-primary overflow-hidden flex flex-col">
          <div className="relative w-full h-44">
            <ResilientImage
              src={ASSETS.heroTraining}
              alt="少年棒球手在草坪上进行打击座挥棒训练"
              fallbackTitle="今日钻石训练课"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-light-primary-container via-light-primary-container/60 to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-2">
              <div className="flex flex-col items-start gap-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-mono text-xs tabular-nums">
                  {streakDays > 0
                    ? `连续第 ${String(streakDays).padStart(2, '0')} 天`
                    : `${playerProfile.ageGroup} 今日开练`}{' '}
                  · {totalMinutes > 0 ? `${totalMinutes} 分钟` : '待选项目'}
                </span>
                <h2 className="font-headline text-[32px] leading-[34px] font-extrabold text-light-on-primary">
                  今日钻石训练课
                </h2>
              </div>
            </div>
          </div>

          <div className="p-4 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-light-on-primary text-pretty">
                棒球专项 {baseballSelectedCount} 项 + 体能素质 {physicalSelectedCount} 项，已完成 {completedCount}/{totalCount} 项。
              </p>
              <span className="font-mono text-sm font-semibold text-light-on-primary tabular-nums shrink-0">
                {progressPercent}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="今日训练进度"
              className="w-full h-2 rounded-full bg-light-surface-variant/25 overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-turf transition-all duration-200 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <footer className="grid grid-cols-2 gap-2 pt-0.5">
              <button
                type="button"
                disabled={totalCount === 0}
                onClick={onStartDailySession}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium active:scale-95 disabled:opacity-50 transition-transform whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>{totalCount > 0 && completedCount === totalCount ? '回顾训练课' : '开始训练'}</span>
              </button>

              <button
                type="button"
                onClick={onQuickRecordSwing}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-full bg-light-surface-container-lowest text-light-on-surface text-sm font-medium active:scale-95 transition-transform whitespace-nowrap"
              >
                <Video className="w-4 h-4" aria-hidden="true" />
                <span>录制挥棒</span>
              </button>
            </footer>
          </div>
        </article>
      </section>

      {/* Local Role Model Motivation Card + One-Tap Training Photo Shortcut */}
      <section aria-label="身边榜样与训练纪念照">
        {roleModelMember ? (
          <article className="rounded-2xl bg-[#FEFBF2] border border-[#F0D594] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <ResilientImage
                  src={roleModelMember.avatarUrl || ASSETS.avatarLeo}
                  fallbackSrc={ASSETS.avatarLeo}
                  alt={roleModelMember.name}
                  fallbackTitle={roleModelMember.name}
                  className="w-10 h-10 rounded-full object-cover border border-[#D97706]/40 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-[#92400E]">
                    {roleModelMember.role === 'captain' ? (
                      <Crown className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
                    ) : (
                      <Star className="w-3.5 h-3.5 fill-[#D97706] text-[#D97706]" aria-hidden="true" />
                    )}
                    <span className="truncate">
                      我的身边榜样 · {roleModelMember.name} #{roleModelMember.jerseyNumber}
                    </span>
                  </div>
                  <p className="text-xs text-[#475569] mt-0.5 truncate">
                    {myWeeklyXp >= roleModelMember.weeklyXp
                      ? `你本周 ${myWeeklyXp} 分已追平/超越榜样，继续领跑！`
                      : `榜样本周 ${roleModelMember.weeklyXp} 分（连续 ${roleModelMember.streakDays} 天），差 ${roleModelMember.weeklyXp - myWeeklyXp} 分追平`}
                  </p>
                </div>
              </div>

              {onCheerRoleModel ? (
                <button
                  type="button"
                  disabled={roleModelCheered}
                  onClick={() => {
                    setRoleModelCheered(true);
                    onCheerRoleModel(roleModelMember);
                  }}
                  className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 ${
                    roleModelCheered
                      ? 'bg-[#EDF8F1] text-[#115E30]'
                      : 'bg-[#1C2D4A] text-white'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{roleModelCheered ? '已击掌' : '击掌'}</span>
                </button>
              ) : null}
            </div>

            <div className="w-full h-1.5 rounded-full bg-[#EFE2BE] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#D97706] transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (myWeeklyXp / Math.max(1, roleModelMember.weeklyXp)) * 100,
                    ),
                  )}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              {onOpenPhotoUpload ? (
                <button
                  type="button"
                  onClick={onOpenPhotoUpload}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#E5D5AA] text-xs font-bold text-[#1C2D4A] inline-flex items-center justify-center gap-1.5 active:scale-[0.98]"
                >
                  <Camera className="w-3.5 h-3.5 text-[#12803E]" aria-hidden="true" />
                  <span>拍训练照 ({photoCount})</span>
                </button>
              ) : null}
              {onOpenClub ? (
                <button
                  type="button"
                  onClick={onOpenClub}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#E5D5AA] text-xs font-bold text-[#1C2D4A] inline-flex items-center justify-center gap-1.5 active:scale-[0.98]"
                >
                  <Users className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
                  <span>看球队努力榜</span>
                </button>
              ) : null}
            </div>
          </article>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {onOpenPhotoUpload ? (
              <button
                type="button"
                onClick={onOpenPhotoUpload}
                className="min-h-[58px] px-3.5 py-2.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center gap-2.5 text-left active:scale-[0.98] transition-transform"
              >
                <div className="w-9 h-9 rounded-xl bg-[#EDF8F1] text-[#12803E] flex items-center justify-center shrink-0">
                  <Camera className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-light-on-surface truncate">
                    拍今日训练照
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant truncate">
                    {photoCount > 0 ? `已存 ${photoCount} 张成长照` : '纪念变化与进步'}
                  </div>
                </div>
              </button>
            ) : null}

            {onOpenClub ? (
              <button
                type="button"
                onClick={onOpenClub}
                className="min-h-[58px] px-3.5 py-2.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center gap-2.5 text-left active:scale-[0.98] transition-transform"
              >
                <div className="w-9 h-9 rounded-xl bg-[#EEF3F9] text-[#1C2D4A] flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-light-on-surface truncate">
                    {activeClubName ? activeClubName : '组建/加入球队'}
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant truncate">
                    {activeClubName
                      ? `${clubMemberCount} 位队友 · 选榜样`
                      : '队友打卡榜与相片墙'}
                  </div>
                </div>
              </button>
            ) : null}
          </div>
        )}
      </section>

      {/* Daily iCloud Backup Gentle Reminder (only when today has new activity and OneDrive isn't connected) */}
      {showDailyICloudReminder && onQuickICloudBackup ? (
        <section
          aria-label="每日 iCloud 备份提醒"
          className="rounded-2xl bg-[#F4F8FC] border border-[#CFE3F8] px-3.5 py-2.5 flex items-center justify-between gap-2.5"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#0F1C34] leading-snug">
              今日训练尚未存入 iCloud 云盘
            </p>
            <p className="text-[11px] text-[#475569] truncate">
              点一下调用「存储到文件」，3 秒保住多年成长记录
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={iCloudQuickBusy}
              onClick={async () => {
                setICloudQuickBusy(true);
                try {
                  await onQuickICloudBackup();
                } finally {
                  setICloudQuickBusy(false);
                }
              }}
              className="px-3 py-1.5 rounded-full bg-[#0067B8] text-white text-[11px] font-semibold inline-flex items-center gap-1 active:scale-95 disabled:opacity-60"
            >
              <Share className="w-3 h-3" aria-hidden="true" />
              <span>{iCloudQuickBusy ? '准备中' : '存 iCloud'}</span>
            </button>
            {onDismissICloudReminder ? (
              <button
                type="button"
                onClick={onDismissICloudReminder}
                aria-label="今天不再提醒"
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#64748B] active:bg-black/5"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Pitch Smart Arm-Care & Weekly Report Strip */}
      <section aria-label="护臂状态与家长周报" className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('pitching-builder')}
          className={`text-left rounded-2xl border p-3.5 flex flex-col justify-between gap-2 active:scale-[0.98] transition-transform ${
            pitchStatus.canPitchToday
              ? 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface'
              : 'bg-[#FFF5F5] border-[#F5C2C0] text-light-on-surface'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                pitchStatus.canPitchToday
                  ? 'bg-[#E8F6EE] text-[#12803E]'
                  : 'bg-[#FDE7E6] text-[#AF2900]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            </span>
            <span
              className={`font-mono text-[11px] font-semibold tabular-nums ${
                pitchStatus.canPitchToday ? 'text-[#12803E]' : 'text-[#AF2900]'
              }`}
            >
              {pitchStatus.canPitchToday
                ? '可安全投球'
                : `休 ${pitchStatus.restDaysRemaining} 天`}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-title text-[14px] text-light-on-surface leading-tight">
              Pitch Smart 护臂
            </span>
            <span className="text-[11px] text-light-on-surface-variant truncate mt-0.5 tabular-nums">
              近7天 {pitchStatus.weeklyPitchTotal} 球 · 点此记录
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenWeeklyReport}
          onContextMenu={(e) => {
            e.preventDefault();
            onOpenCalendar();
          }}
          className="text-left rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col justify-between gap-2 active:scale-[0.98] transition-transform"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="w-7 h-7 rounded-lg bg-light-surface-container flex items-center justify-center text-light-on-surface shrink-0">
              <FileText className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-light-secondary">
              一键分享
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-title text-[14px] text-light-on-surface leading-tight">
              家长 / 教练周报
            </span>
            <span className="text-[11px] text-light-on-surface-variant truncate mt-0.5 tabular-nums">
              近7天 {weeklyMinutes} 分钟 · 查看简报
            </span>
          </div>
        </button>
      </section>

      {/* Daily Training Plan — Dropdown Menu Sports Selectors */}
      <section aria-label="每日训练计划" className="flex flex-col gap-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-headline text-[26px] leading-[28px] font-extrabold text-light-on-surface">
            每日训练
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
            已选 {totalCount} 项 · {totalMinutes} 分钟
          </span>
        </div>

        {/* Two iOS Dropdown Menu Triggers */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            aria-expanded={openDropdown === 'baseball'}
            aria-controls="daily-drill-dropdown-panel"
            onClick={() =>
              setOpenDropdown((prev) => (prev === 'baseball' ? null : 'baseball'))
            }
            className={`min-h-[56px] rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:scale-[0.98] transition-all ${
              openDropdown === 'baseball'
                ? 'bg-light-primary text-light-on-primary border-light-primary'
                : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant'
            }`}
          >
            <div className="flex flex-col min-w-0">
              <span className="font-title text-[14px] leading-tight truncate">
                棒球专项
              </span>
              <span
                className={`font-mono text-[11px] tabular-nums mt-0.5 ${
                  openDropdown === 'baseball'
                    ? 'text-light-on-primary/80'
                    : 'text-light-on-surface-variant'
                }`}
              >
                已选 {baseballSelectedCount} 项 · 选项目
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                openDropdown === 'baseball' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            aria-expanded={openDropdown === 'physical'}
            aria-controls="daily-drill-dropdown-panel"
            onClick={() =>
              setOpenDropdown((prev) => (prev === 'physical' ? null : 'physical'))
            }
            className={`min-h-[56px] rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:scale-[0.98] transition-all ${
              openDropdown === 'physical'
                ? 'bg-light-primary text-light-on-primary border-light-primary'
                : 'bg-light-surface-container-lowest text-light-on-surface border-light-outline-variant'
            }`}
          >
            <div className="flex flex-col min-w-0">
              <span className="font-title text-[14px] leading-tight truncate">
                体能素质
              </span>
              <span
                className={`font-mono text-[11px] tabular-nums mt-0.5 ${
                  openDropdown === 'physical'
                    ? 'text-light-on-primary/80'
                    : 'text-light-on-surface-variant'
                }`}
              >
                已选 {physicalSelectedCount} 项 · 选项目
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                openDropdown === 'physical' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Expandable iOS Dropdown Menu Panel */}
        {openDropdown ? (
          <div
            id="daily-drill-dropdown-panel"
            className="rounded-2xl bg-light-surface-container-lowest border border-light-primary/30 shadow-sm overflow-hidden flex flex-col"
          >
            <div className="px-3.5 py-2.5 bg-light-surface-container-low border-b border-light-outline-variant/60 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-light-on-surface">
                {openDropdown === 'baseball'
                  ? '棒球专项训练目录（勾选加入今日计划）'
                  : '传统体能训练目录（勾选加入今日计划）'}
              </span>
              <button
                type="button"
                onClick={() => setOpenDropdown(null)}
                className="text-xs font-medium text-light-primary px-2 py-1 rounded-lg active:bg-light-surface-container"
              >
                完成
              </button>
            </div>

            <div className="max-h-[340px] overflow-y-auto ios-scroll divide-y divide-light-outline-variant/50">
              {groupedCatalog.map(([groupName, groupItems]) => (
                <div key={groupName} className="flex flex-col">
                  <div className="px-3.5 py-2 bg-light-surface-container/60 text-[11px] font-semibold tracking-wide text-light-on-surface-variant">
                    {groupName}
                  </div>
                  <div className="divide-y divide-light-outline-variant/40">
                    {groupItems.map((catalogItem) => {
                      const isSelected = selectedIds.has(catalogItem.id);
                      return (
                        <button
                          key={catalogItem.id}
                          type="button"
                          onClick={() => onToggleSelectDrill(catalogItem)}
                          aria-pressed={isSelected}
                          className="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left active:bg-light-surface-container-low transition-colors"
                        >
                          <div className="flex flex-col min-w-0">
                            <span className="text-[14px] font-medium text-light-on-surface truncate">
                              {catalogItem.title}
                            </span>
                            <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                              {catalogItem.subtitle}
                            </span>
                          </div>
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-light-primary text-light-on-primary'
                                : 'border border-light-outline text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Selected Today's Checklist */}
        {drills.length === 0 ? (
          <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-5 text-center flex flex-col items-center gap-1.5">
            <p className="text-sm font-medium text-light-on-surface">
              今日训练清单为空
            </p>
            <p className="text-xs text-light-on-surface-variant">
              点击上方“棒球专项”或“体能素质”下拉菜单，勾选今天要练的运动项目。
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {drills.map((drill) => (
              <article
                key={drill.id}
                className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <DrillIcon icon={drill.icon} done={drill.done} />
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] text-light-on-surface-variant">
                      <span
                        className={
                          drill.category === 'baseball'
                            ? 'text-light-secondary font-medium'
                            : 'text-light-primary font-medium'
                        }
                      >
                        {drill.category === 'baseball' ? '棒球专项' : '体能素质'}
                      </span>
                      {drill.subGroup ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{drill.subGroup}</span>
                        </>
                      ) : null}
                    </div>
                    <h3 className="font-title text-[15px] text-light-on-surface truncate">
                      {drill.title}
                    </h3>
                    <p className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                      {drill.done ? drill.doneSubtitle : drill.subtitle}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleDrill(drill.id)}
                  aria-label={
                    drill.done
                      ? `${drill.title}已完成，点击取消`
                      : `标记${drill.title}已完成`
                  }
                  aria-pressed={drill.done}
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 active:scale-90 transition-all ${
                    drill.done
                      ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                      : 'border border-light-outline-variant text-light-on-surface-variant'
                  }`}
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Specialized iOS Grouped Action Rows (Batting & Pitching Planners) */}
      <section aria-label="专项计划生成器" className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-headline text-[22px] leading-[25px] font-bold text-light-on-surface">
            专项训练计划器
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant">
            自由定制组数
          </span>
        </div>

        <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden divide-y divide-light-outline-variant/60">
          <button
            type="button"
            onClick={() => onNavigate('batting-planner')}
            className="w-full text-left p-3.5 flex items-center justify-between gap-3 active:bg-light-surface-container-low transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-light-surface-container flex items-center justify-center text-light-secondary shrink-0">
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-title text-[15px] text-light-on-surface">
                  打击练习计划器
                </span>
                <span className="text-xs text-light-on-surface-variant truncate">
                  打击座 · 侧面抛球 · 实战喂球
                </span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-light-outline shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('pitching-builder')}
            className="w-full text-left p-3.5 flex items-center justify-between gap-3 active:bg-light-surface-container-low transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-light-surface-container flex items-center justify-center text-light-on-surface shrink-0">
                <Target className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-title text-[15px] text-light-on-surface">
                  投球技能训练生成器
                </span>
                <span className="text-xs text-light-on-surface-variant truncate">
                  {pitchStatus.ageSpec.ageRangeLabel} · 每日上限 {pitchStatus.ageSpec.dailyMax} 球护臂计划
                </span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-light-outline shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenCalendar}
            className="w-full text-left p-3.5 flex items-center justify-between gap-3 active:bg-light-surface-container-low transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-light-surface-container flex items-center justify-center text-light-primary shrink-0">
                <TrendingUp className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-title text-[15px] text-light-on-surface">
                  多年成长曲线与本地备份
                </span>
                <span className="text-xs text-light-on-surface-variant truncate">
                  打卡日历 · 月度趋势 · 能力快照 · JSON/CSV 导出
                </span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-light-outline shrink-0" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Movement Recorder & Form Lab */}
      <section aria-label="动作录制与分析">
        <button
          type="button"
          onClick={() => onNavigate('form-lab')}
          className="w-full text-left rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
        >
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-xs font-medium">
                动作诊断
              </span>
              <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                {latestSession
                  ? `最新 ${latestSession.score} 分${latestSession.speedMph ? ` · ${latestSession.speedMph} MPH` : ''}`
                  : '等待首次录制'}
              </span>
            </div>
            <h3 className="font-title text-[15px] text-light-on-surface truncate">
              {topFinding
                ? `重点改进：${topFinding.title}`
                : '录制 3 次挥棒，生成专属 AI 动作建议'}
            </h3>
            <p className="text-xs text-light-on-surface-variant text-pretty line-clamp-2">
              {topFinding?.description ||
                '录制或上传苹果相册训练视频，AI 帮你分析转髋时机、挥棒轨迹与护臂动作。'}
            </p>
          </div>

          <div className="w-11 h-11 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
            <Video className="w-5 h-5" aria-hidden="true" />
          </div>
        </button>
      </section>

      {/* Pro Mechanics Video Breakdown Carousel */}
      <section aria-label="球星动作解析视频" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-headline text-[26px] leading-[28px] font-extrabold text-light-on-surface">
            球星动作拆解
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('players')}
            className="text-xs text-light-secondary active:opacity-70 font-mono tabular-nums"
          >
            查看全部 ({proBreakdowns.length})
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto ios-scroll snap-x snap-mandatory -mx-4 px-4 pb-1">
          {proBreakdowns.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenProBreakdown(item)}
              className="snap-start shrink-0 w-[280px] text-left rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden flex flex-col active:scale-[0.98] transition-transform"
            >
              <div className="relative w-full h-36">
                <ResilientImage
                  src={item.image}
                  fallbackSrc={item.fallbackImage}
                  alt={item.title}
                  fallbackTitle={item.player}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/75 text-white text-[11px] font-medium">
                  {item.player}
                </div>
                <div className="absolute bottom-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-light-primary-container/90 text-light-on-primary font-mono text-xs tabular-nums">
                  {item.duration}
                </div>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="w-11 h-11 rounded-full bg-light-surface-container-lowest/90 text-light-on-surface flex items-center justify-center shadow-sm">
                    <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                  </span>
                </div>
              </div>
              <div className="p-3.5 flex flex-col gap-1">
                <h3 className="font-title text-[15px] text-light-on-surface line-clamp-1">
                  {item.title}
                </h3>
                <p className="text-xs text-light-on-surface-variant line-clamp-2 text-pretty">
                  {item.subtitle}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Rules & Favorite Players 2-Column Grid */}
      <section aria-label="棒球规则与球星动态" className="grid grid-cols-2 gap-2.5 items-stretch">
        <button
          type="button"
          onClick={() => onNavigate('rules')}
          className="h-full text-left rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col justify-between gap-4 active:scale-[0.98] transition-transform"
        >
          <div className="flex items-center justify-between w-full">
            <span className="w-9 h-9 rounded-lg bg-light-surface-container flex items-center justify-center text-light-on-surface">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
              已掌握 {masteredRulesCount} 条
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-title text-[15px] text-light-on-surface">
              棒球规则随机闯关
            </h3>
            <p className="text-xs text-light-on-surface-variant text-pretty">
              球场图解 + 随机换题，从入门到高阶实战。
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenHighlights}
          className="h-full text-left rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col justify-between gap-4 active:scale-[0.98] transition-transform"
        >
          <div className="flex items-center justify-between w-full">
            <span className="w-9 h-9 rounded-lg bg-light-surface-container flex items-center justify-center text-light-on-surface">
              <Newspaper className="w-4 h-4" aria-hidden="true" />
            </span>
            {hasUnreadHighlights ? (
              <span
                role="status"
                aria-label="有新的球星动态"
                className="inline-block w-2.5 h-2.5 rounded-full bg-light-secondary-container"
              />
            ) : (
              <span className="font-mono text-xs text-light-on-surface-variant">
                已读
              </span>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-title text-[15px] text-light-on-surface">
              球星动态
            </h3>
            <p className="text-xs text-light-on-surface-variant text-pretty">
              已同步 {proBreakdowns.length} 个 YouTube 动作视频，支持每周更新。
            </p>
          </div>
        </button>
      </section>
    </div>
  );
}
