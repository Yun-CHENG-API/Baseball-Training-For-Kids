import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  BookOpen,
  Download,
  Flame,
  Footprints,
  Star,
  Users,
  Video,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AppView } from '../types';
import { ASSETS } from '../data/trainingData';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { ResilientImage } from './ResilientImage';

interface AppShellProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  playerName: string;
  clubName: string;
  avatarUrl?: string | null;
  playerOvr: number;
  isCloudSynced: boolean;
  streakDays: number;
  unreadCount: number;
  onOpenProfile: () => void;
  onOpenCalendar: () => void;
  onOpenNotifications: () => void;
  onOpenInstallGuide: () => void;
  children: ReactNode;
  overlays?: ReactNode;
}

const VIEW_TITLES: Record<AppView, string> = {
  hub: '你好，Leo',
  'form-lab': '动作分析室',
  club: '球队与伙伴',
  rules: '棒球规则课堂',
  players: '球星动作拆解',
  'batting-planner': '打击练习计划器',
  'pitching-builder': '投球技能训练生成器',
};

const NAV_ITEMS: { id: AppView; label: string; icon: typeof Footprints }[] = [
  { id: 'hub', label: '训练', icon: Footprints },
  { id: 'form-lab', label: '动作室', icon: Video },
  { id: 'club', label: '球队', icon: Users },
  { id: 'rules', label: '规则', icon: BookOpen },
  { id: 'players', label: '球星', icon: Star },
];

function IOSStatusBar() {
  const [clock, setClock] = useState(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes(),
    ).padStart(2, '0')}`;
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      setClock(
        `${String(now.getHours()).padStart(2, '0')}:${String(
          now.getMinutes(),
        ).padStart(2, '0')}`,
      );
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      aria-hidden="true"
      className="hidden sm:flex relative z-30 h-[50px] px-7 pt-2 items-center justify-between bg-light-surface text-light-on-surface select-none shrink-0"
    >
      <span className="font-mono text-[13px] font-semibold tracking-tight tabular-nums">
        {clock}
      </span>

      {/* Dynamic Island */}
      <div className="absolute left-1/2 -translate-x-1/2 top-[11px] w-[116px] h-[30px] rounded-full bg-black flex items-center justify-end pr-3">
        <span className="w-2.5 h-2.5 rounded-full bg-[#1C2333] ring-1 ring-white/10" />
      </div>

      {/* Signal, Wi-Fi, Battery */}
      <div className="flex items-center gap-1.5 text-light-on-surface">
        <div className="flex items-end gap-[1.5px] h-2.5">
          <span className="w-[2.5px] h-1 rounded-xs bg-current" />
          <span className="w-[2.5px] h-1.5 rounded-xs bg-current" />
          <span className="w-[2.5px] h-2 rounded-xs bg-current" />
          <span className="w-[2.5px] h-2.5 rounded-xs bg-current" />
        </div>
        <Wifi className="w-3.5 h-3.5 stroke-[2.2]" />
        <div className="flex items-center gap-0.5">
          <div className="w-[22px] h-[11px] rounded-[3px] border border-current p-[1.5px] flex items-center">
            <div className="w-full h-full rounded-[1.5px] bg-current" />
          </div>
          <span className="w-[1.5px] h-1 rounded-r-xs bg-current" />
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  currentView,
  onNavigate,
  playerName,
  clubName,
  avatarUrl,
  playerOvr,
  isCloudSynced,
  streakDays,
  unreadCount,
  onOpenProfile,
  onOpenCalendar,
  onOpenNotifications,
  onOpenInstallGuide,
  children,
  overlays,
}: AppShellProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { isInstalled, isInstallable, install } = usePWAInstall();
  const isOnline = useOnlineStatus();

  const isSubflow =
    currentView === 'batting-planner' || currentView === 'pitching-builder';

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [currentView]);

  const handleInstallAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      onOpenInstallGuide();
    }
  };

  const headerTitle =
    currentView === 'hub' ? `你好，${playerName}` : VIEW_TITLES[currentView];

  return (
    <div className="h-[100dvh] w-full bg-[#111215] flex items-center justify-center sm:p-3.5 overflow-hidden select-none">
      {/* Native iPhone Viewport Frame (edge-to-edge on iPhone, iPhone Pro hardware shell on larger screens) */}
      <div className="relative w-full h-full sm:w-[393px] sm:h-[min(852px,calc(100dvh-28px))] bg-light-surface text-light-on-surface sm:rounded-[52px] sm:border-[10px] sm:border-[#22242A] sm:shadow-[0_32px_90px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col">
        {/* iOS Status Bar & Dynamic Island (desktop preview) + Real iOS Safe Area (iPhone) */}
        <IOSStatusBar />
        <div className="sm:hidden safe-pt bg-light-surface shrink-0" />

        {/* Offline Connectivity Pill */}
        {!isOnline ? (
          <div
            role="status"
            className="mx-4 mt-1 mb-1 px-3 py-1.5 rounded-xl bg-light-primary-container text-light-on-primary text-xs flex items-center justify-center gap-1.5 shrink-0"
          >
            <WifiOff className="w-3.5 h-3.5 text-blaze" aria-hidden="true" />
            <span>离线模式 · 已使用本地训练记录</span>
          </div>
        ) : null}

        {/* iOS Top App Header (for 4 root tabs; sub-flows render their own native iOS Back NavBar) */}
        {!isSubflow ? (
          <header className="sticky top-0 z-20 px-4 pt-3 pb-3 bg-light-surface/92 backdrop-blur-xl flex items-center justify-between gap-2 shrink-0 border-b border-light-outline-variant/35">
            <button
              type="button"
              onClick={onOpenProfile}
              aria-label={`打开 ${playerName} 的 PES 能力雷达卡与云端同步`}
              className="flex items-center gap-2.5 min-w-0 text-left rounded-2xl pr-1 active:scale-[0.97] transition-transform"
            >
              <div className="relative shrink-0">
                <ResilientImage
                  src={avatarUrl || ASSETS.avatarLeo}
                  fallbackSrc={ASSETS.avatarLeo}
                  alt={`${playerName} 的头像`}
                  fallbackTitle={playerName}
                  className="w-10 h-10 rounded-full object-cover border-[1.5px] border-[#1C2D4A]/25"
                />
                <span className="absolute -bottom-1 -right-1 px-1 py-[1px] rounded-full bg-[#0F1C34] text-[#F5B942] border border-white font-mono text-[9px] font-extrabold leading-none tabular-nums shadow-xs">
                  {playerOvr}
                </span>
                {isCloudSynced ? (
                  <span
                    title="云端已同步"
                    className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#12803E] ring-2 ring-light-surface"
                  />
                ) : null}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] text-light-on-surface-variant leading-tight truncate">
                  {currentView === 'hub'
                    ? `${clubName || '钻石棒球俱乐部'} · 能力卡`
                    : clubName || '钻石棒球俱乐部'}
                </span>
                <h1 className="font-headline text-[22px] leading-[24px] font-extrabold text-light-on-surface tracking-tight truncate">
                  {headerTitle}
                </h1>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenCalendar}
                aria-label={`连续训练 ${streakDays} 天，点击查看打卡日历与勋章`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-light-secondary text-light-on-secondary font-mono text-[11px] font-medium tabular-nums whitespace-nowrap active:scale-95 transition-transform"
              >
                <Flame className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>连续 {streakDays} 天</span>
              </button>

              {!isInstalled ? (
                <button
                  type="button"
                  onClick={handleInstallAction}
                  aria-label="安装到 iPhone 主屏幕"
                  title="添加到主屏幕"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface active:scale-95 transition-transform"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : null}

              <button
                type="button"
                onClick={onOpenNotifications}
                aria-label="打开通知"
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface active:scale-95 transition-transform"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 ? (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-light-secondary-container" />
                ) : null}
              </button>
            </div>
          </header>
        ) : null}

        {/* Native Scrollable App Body */}
        <div
          ref={scrollRef}
          className={`flex-1 overflow-y-auto ios-scroll ${
            isSubflow ? '' : 'px-4 pt-3 pb-6'
          }`}
        >
          {children}
        </div>

        {/* Native iOS Translucent Tab Bar (Root Tabs Only) */}
        {!isSubflow ? (
          <nav
            aria-label="主导航"
            className="z-20 bg-light-surface-container-lowest/90 backdrop-blur-xl border-t border-light-outline-variant/75 px-3 pt-1.5 pb-1.5 sm:pb-2 safe-pb shrink-0"
          >
            <ul className="grid grid-cols-5 items-center">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = currentView === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors duration-150 active:scale-95 ${
                        active
                          ? 'text-light-primary font-medium'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      <Icon
                        className={`w-[21px] h-[21px] ${
                          active ? 'stroke-[2.4]' : 'stroke-[1.75]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-[11px] leading-none whitespace-nowrap">
                        {item.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {/* iOS Home Indicator */}
            <div
              aria-hidden="true"
              className="hidden sm:flex justify-center pt-2 pb-0.5"
            >
              <span className="w-[132px] h-[4.5px] rounded-full bg-light-on-surface/85" />
            </div>
          </nav>
        ) : null}

        {/* iOS Bottom Sheets & Modals Mounted Strictly Inside the Device Screen */}
        {overlays}
      </div>
    </div>
  );
}
