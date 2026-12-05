import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronRight,
  Flag,
  Loader2,
  Pause,
  Play,
  PlusSquare,
  RotateCcw,
  Scissors,
  Share,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AppView,
  NotificationItem,
  ProBreakdown,
  RecordedSession,
} from '../types';
import { ASSETS } from '../data/trainingData';
import { formatSessionTimestamp, toLocalDateKey } from '../utils/pitchSmart';
import { playKidSound } from '../utils/growthAnalytics';
import { ResilientImage } from './ResilientImage';
import { ProMechanicsPlayer } from './ProMechanicsPlayer';

/* -------------------------------------------------------------------------- */
/* Shared iOS Bottom Sheet Wrapper (contained strictly inside phone viewport) */
/* -------------------------------------------------------------------------- */

interface IOSSheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  dark?: boolean;
  children: ReactNode;
}

function IOSSheet({
  open,
  onClose,
  ariaLabel,
  dark = false,
  children,
}: IOSSheetProps) {
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="absolute inset-0 z-40 flex items-end bg-black/50 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 360 }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full rounded-t-[28px] overflow-hidden flex flex-col max-h-[88%] safe-pb ${
              dark
                ? 'bg-light-primary-container text-light-on-primary'
                : 'bg-light-surface-container-lowest text-light-on-surface'
            }`}
          >
            {/* iOS Grab Handle */}
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <span
                className={`w-10 h-1 rounded-full ${
                  dark ? 'bg-white/25' : 'bg-light-outline-variant'
                }`}
              />
            </div>
            {children}
            {/* iOS Home Indicator Spacer */}
            <div aria-hidden="true" className="hidden sm:flex justify-center py-2 shrink-0">
              <span
                className={`w-[120px] h-[4px] rounded-full ${
                  dark ? 'bg-white/60' : 'bg-light-on-surface/75'
                }`}
              />
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/* 0. iOS Safari Add-to-Home-Screen Install Sheet                             */
/* -------------------------------------------------------------------------- */

interface IOSInstallSheetProps {
  open: boolean;
  onClose: () => void;
}

export function IOSInstallSheet({ open, onClose }: IOSInstallSheetProps) {
  return (
    <IOSSheet open={open} onClose={onClose} ariaLabel="安装到 iPhone 主屏幕">
      <div className="px-5 pt-2 pb-3 border-b border-light-outline-variant/60 flex items-center justify-between">
        <div>
          <span className="font-mono text-[11px] text-light-secondary">iOS 原生全屏体验</span>
          <h2 className="font-headline text-2xl font-extrabold text-light-on-surface">
            添加到 iPhone 主屏幕
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭安装引导"
          className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-5 flex flex-col gap-3.5 overflow-y-auto ios-scroll">
        <p className="text-xs text-light-on-surface-variant leading-relaxed">
          用 iPhone 的 Safari 浏览器打开本应用并按以下两步安装，即可在桌面生成独立 App 图标，全屏运行、无浏览器地址栏并支持离线打开。
        </p>

        <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
            <Share className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-0.5">
            <h3 className="font-title text-sm text-light-on-surface">
              第 1 步：点击 Safari 底部「分享」按钮
            </h3>
            <p className="text-xs text-light-on-surface-variant">
              在 iPhone Safari 底部工具栏中间找到带向上箭头的分享图标。
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
            <PlusSquare className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-0.5">
            <h3 className="font-title text-sm text-light-on-surface">
              第 2 步：选择「添加到主屏幕」
            </h3>
            <p className="text-xs text-light-on-surface-variant">
              上滑菜单点击「添加到主屏幕」，再点右上角「添加」即可像原生 App 一样启动。
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] py-3 rounded-full bg-light-primary text-light-on-primary text-sm font-medium active:scale-95 transition-transform"
        >
          我知道了
        </button>
      </div>
    </IOSSheet>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. Notifications Bottom Sheet                                              */
/* -------------------------------------------------------------------------- */

interface NotificationsModalProps {
  open: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (item: NotificationItem) => void;
}

export function NotificationsModal({
  open,
  notifications,
  onClose,
  onMarkAllRead,
  onSelectNotification,
}: NotificationsModalProps) {
  return (
    <IOSSheet open={open} onClose={onClose} ariaLabel="训练通知">
      <div className="px-5 pt-2 pb-3 border-b border-light-outline-variant/60 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-headline text-2xl font-extrabold text-light-on-surface">
            训练提醒与动态
          </h2>
          <p className="text-xs text-light-on-surface-variant">
            教练反馈与俱乐部更新
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onMarkAllRead}
            className="px-3 py-1.5 rounded-full text-xs text-light-secondary active:opacity-60"
          >
            全部已读
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭通知"
            className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="p-4 flex flex-col gap-2.5 overflow-y-auto ios-scroll">
        {notifications.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectNotification(item)}
            className={`w-full text-left rounded-2xl border p-3.5 flex items-start justify-between gap-3 active:scale-[0.99] transition-all ${
              item.read
                ? 'bg-light-surface-container-low border-light-outline-variant/60'
                : 'bg-light-surface-container-lowest border-light-primary'
            }`}
          >
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                {!item.read ? (
                  <span className="w-2 h-2 rounded-full bg-light-secondary-container shrink-0" />
                ) : null}
                <h3 className="font-title text-sm text-light-on-surface">
                  {item.title}
                </h3>
              </div>
              <p className="text-xs text-light-on-surface-variant leading-relaxed">
                {item.body}
              </p>
              <span className="font-mono text-[11px] text-light-outline">
                {item.time}
              </span>
            </div>
            <ChevronRight
              className="w-4 h-4 text-light-outline shrink-0 mt-1"
              aria-hidden="true"
            />
          </button>
        ))}
      </div>
    </IOSSheet>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Active Guided Training Runner Sheet                                     */
/* -------------------------------------------------------------------------- */

export interface ActiveSessionConfig {
  mode: 'daily' | 'batting' | 'pitching';
  title: string;
  subtitle: string;
  pitchCap?: number;
  steps: {
    id: string;
    title: string;
    cue: string;
    durationSec: number;
    targetReps: number;
    repUnit: string;
  }[];
}

interface ActiveSessionModalProps {
  session: ActiveSessionConfig | null;
  onClose: () => void;
  onCompleteStep: (stepId: string) => void;
  onFinishSession: (totalRepsLogged: number) => void;
}

export function ActiveSessionModal({
  session,
  onClose,
  onCompleteStep,
  onFinishSession,
}: ActiveSessionModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [running, setRunning] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [repsLogged, setRepsLogged] = useState(0);
  const [totalRepsLogged, setTotalRepsLogged] = useState(0);
  const [finished, setFinished] = useState(false);
  const prevSecondsRef = useRef(60);

  useEffect(() => {
    if (!session) return;
    const initialSec = session.steps[0]?.durationSec ?? 60;
    setStepIndex(0);
    setSecondsLeft(initialSec);
    prevSecondsRef.current = initialSec;
    setRunning(true);
    setRepsLogged(0);
    setTotalRepsLogged(0);
    setFinished(false);
  }, [session]);

  useEffect(() => {
    if (!session || !running || finished) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session, running, finished]);

  useEffect(() => {
    if (soundEnabled && prevSecondsRef.current > 0 && secondsLeft === 0 && session && !finished) {
      playKidSound('timer');
    }
    prevSecondsRef.current = secondsLeft;
  }, [secondsLeft, soundEnabled, session, finished]);

  const currentStep = session?.steps[stepIndex];
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedTime = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const handleLogRep = (delta: number) => {
    setRepsLogged((prev) => {
      const next = Math.max(0, prev + delta);
      const actualDelta = next - prev;
      setTotalRepsLogged((total) => Math.max(0, total + actualDelta));
      return next;
    });
  };

  const handleCompleteCurrentStep = () => {
    if (!session) return;
    if (soundEnabled) {
      playKidSound('success');
    }
    if (currentStep) {
      onCompleteStep(currentStep.id);
    }
    if (stepIndex + 1 < session.steps.length) {
      const nextIndex = stepIndex + 1;
      const nextDur = session.steps[nextIndex].durationSec;
      setStepIndex(nextIndex);
      setSecondsLeft(nextDur);
      prevSecondsRef.current = nextDur;
      setRepsLogged(0);
    } else {
      setFinished(true);
      setRunning(false);
      onFinishSession(totalRepsLogged);
    }
  };

  return (
    <IOSSheet
      open={!!session}
      onClose={onClose}
      ariaLabel={session?.title ?? '训练课程'}
      dark
    >
      {session ? (
        <>
          <div className="px-5 pt-2 pb-3 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="font-mono text-xs text-blaze">{session.subtitle}</span>
              <h2 className="font-headline text-2xl font-extrabold truncate">{session.title}</h2>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                aria-label={soundEnabled ? '关闭提示音' : '开启提示音'}
                className={`w-8 h-8 rounded-full flex items-center justify-center active:opacity-70 ${
                  soundEnabled ? 'bg-white/15 text-white' : 'bg-white/5 text-white/45'
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="退出训练课"
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center active:opacity-70"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {finished ? (
            <div className="p-6 flex flex-col items-center text-center gap-4">
              <div className="w-14 h-14 rounded-full bg-turf/20 text-turf flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="font-headline text-3xl font-extrabold">训练完成！</h3>
                <p className="text-sm text-white/75">
                  已完成全部 {session.steps.length} 个项目，累计记录 {totalRepsLogged} 次有效动作。
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium active:scale-95 transition-transform"
              >
                返回训练中心
              </button>
            </div>
          ) : currentStep ? (
            <div className="p-5 flex flex-col gap-4 overflow-y-auto ios-scroll">
              <div className="flex items-center justify-between text-xs text-white/70 font-mono tabular-nums">
                <span>
                  第 {stepIndex + 1} / {session.steps.length} 项
                </span>
                {session.pitchCap ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    安全球数 {totalRepsLogged}/{session.pitchCap}
                  </span>
                ) : null}
              </div>

              <div className="rounded-2xl bg-white/5 border border-white/10 p-4 flex flex-col gap-1.5">
                <h3 className="font-title text-base text-white">{currentStep.title}</h3>
                <p className="text-xs text-white/75 leading-relaxed">{currentStep.cue}</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 flex flex-col items-center gap-2">
                  <span className="text-xs text-white/60">倒计时</span>
                  <span className="font-mono text-2xl font-bold tabular-nums">
                    {formattedTime}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRunning((r) => !r)}
                      aria-label={running ? '暂停计时' : '继续计时'}
                      className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center active:scale-95"
                    >
                      {running ? (
                        <Pause className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSecondsLeft(currentStep.durationSec)}
                      aria-label="重置计时"
                      className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center active:scale-95"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 flex flex-col items-center gap-2">
                  <span className="text-xs text-white/60">
                    目标 {currentStep.targetReps} {currentStep.repUnit}
                  </span>
                  <span className="font-mono text-2xl font-bold tabular-nums">
                    {repsLogged}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleLogRep(-1)}
                      disabled={repsLogged <= 0}
                      aria-label="减少 1 次"
                      className="min-w-[34px] min-h-[34px] px-2 rounded-full bg-white/10 text-xs font-mono disabled:opacity-35 active:scale-95"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLogRep(1)}
                      className="min-w-[40px] min-h-[34px] px-3 rounded-full bg-white/15 text-xs font-mono font-semibold active:scale-95"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLogRep(5)}
                      className="min-w-[42px] min-h-[34px] px-3 rounded-full bg-blaze text-white text-xs font-mono font-semibold active:scale-95"
                    >
                      +5
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCompleteCurrentStep}
                className="w-full min-h-[46px] py-3 rounded-full bg-turf text-white text-sm font-medium flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>
                  {stepIndex + 1 < session.steps.length ? '完成并进入下一项' : '完成今日训练'}
                </span>
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </IOSSheet>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Swing / Pitch Video Recorder Sheet                                      */
/* -------------------------------------------------------------------------- */

interface CapturedFrame {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string;
  previewUrl: string;
  timestampSec?: number;
}

interface UploadedVideoMeta {
  file: File;
  url: string;
  duration: number;
  sizeMb: number;
  canDecode: boolean;
}

const VIDEO_EXT_RE = /\.(mov|mp4|m4v|webm|3gp|3g2|mkv|avi|mts)$/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|heic|heif|gif)$/i;
const MAX_DIRECT_VIDEO_BYTES = 18 * 1024 * 1024;

function detectMediaKind(file: File): 'image' | 'video' | 'unknown' {
  const mime = (file.type || '').toLowerCase();
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  if (VIDEO_EXT_RE.test(file.name)) return 'video';
  if (IMAGE_EXT_RE.test(file.name)) return 'image';
  return 'unknown';
}

function inferVideoMimeType(file: File): string {
  const mime = (file.type || '').toLowerCase();
  if (
    mime === 'video/mp4' ||
    mime === 'video/quicktime' ||
    mime === 'video/webm' ||
    mime === 'video/x-m4v' ||
    mime === 'video/3gpp'
  ) {
    return mime;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.3gp')) return 'video/3gpp';
  return 'video/mp4';
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (base64) resolve(base64);
      else reject(new Error('视频编码读取失败'));
    };
    reader.onerror = () => reject(new Error('读取本地视频文件失败'));
    reader.readAsDataURL(file);
  });
}

function captureElementToFrame(
  source: HTMLVideoElement | HTMLImageElement,
  maxWidth = 600,
  quality = 0.76,
  timestampSec?: number,
): CapturedFrame | null {
  const srcW =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const srcH =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!srcW || !srcH) return null;

  const scale = Math.min(1, maxWidth / srcW);
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1] ?? '';
  if (!base64 || base64.length < 120) return null;
  return { mimeType: 'image/jpeg', data: base64, previewUrl: dataUrl, timestampSec };
}

function estimateFramesKb(frames: CapturedFrame[]): number {
  const totalBase64Bytes = frames.reduce((sum, f) => sum + f.data.length, 0);
  return Math.max(1, Math.round((totalBase64Bytes * 0.75) / 1024));
}

async function extractImageFrame(file: File): Promise<CapturedFrame[]> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const frame = captureElementToFrame(img, 720, 0.8);
      URL.revokeObjectURL(url);
      if (frame) resolve([frame]);
      else reject(new Error('无法读取该图片画面'));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('图片加载失败（如为 HEIC 照片请在相册导出为 JPG 或直接截图）'));
    };
    img.src = url;
  });
}

async function extractVideoFramesInRange(
  videoUrl: string,
  startSec?: number,
  endSec?: number,
  frameCount = 4,
): Promise<{ frames: CapturedFrame[]; duration: number; totalKb: number }> {
  const video = document.createElement('video');
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.setAttribute('muted', '');
  video.preload = 'auto';
  video.style.position = 'fixed';
  video.style.top = '-9999px';
  video.style.left = '0';
  video.style.width = '320px';
  video.style.height = '180px';
  video.style.opacity = '0.01';
  video.style.pointerEvents = 'none';
  document.body.appendChild(video);

  const cleanup = () => {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // ignore cleanup errors
    }
    if (video.parentNode) {
      video.parentNode.removeChild(video);
    }
  };

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('error', onErr);
        if (err) reject(err);
        else resolve();
      };
      const onReady = () => {
        if (video.videoWidth > 0 && video.readyState >= 2) {
          done();
        }
      };
      const onMeta = () => {
        if (video.videoWidth > 0 && video.readyState >= 2) {
          done();
        }
      };
      const onErr = () => done(new Error('VIDEO_DECODE_UNSUPPORTED'));
      const timeoutId = window.setTimeout(() => {
        if (video.videoWidth > 0) done();
        else done(new Error('VIDEO_DECODE_TIMEOUT'));
      }, 7500);

      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('error', onErr);
      video.src = videoUrl;
      video.load();
    });

    // iOS Safari hardware decoder warm-up so canvas.drawImage paints real pixels
    try {
      await video.play();
      video.pause();
    } catch {
      // Autoplay may be blocked; seeking still works on readyState >= 2
    }

    const duration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const safeStart = Math.max(0, Math.min(startSec ?? 0, Math.max(0, duration - 0.1)));
    const safeEnd = Math.max(
      safeStart + 0.1,
      Math.min(endSec ?? duration, duration),
    );
    const span = Math.max(0.1, safeEnd - safeStart);

    const ratios =
      duration > 0.5 && frameCount >= 4
        ? [0.12, 0.38, 0.64, 0.88]
        : duration > 0.4
          ? [0.2, 0.5, 0.8]
          : [0.5];

    const frames: CapturedFrame[] = [];
    for (const ratio of ratios) {
      const targetTime = Math.min(
        Math.max(0.03, safeStart + span * ratio),
        Math.max(0.03, duration - 0.04),
      );
      await new Promise<void>((resSeek) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          window.clearTimeout(seekTimer);
          video.removeEventListener('seeked', finish);
          video.removeEventListener('timeupdate', onTimeUpdate);
          resSeek();
        };
        const onTimeUpdate = () => {
          if (Math.abs(video.currentTime - targetTime) < 0.25) {
            finish();
          }
        };
        const seekTimer = window.setTimeout(finish, 2400);
        video.addEventListener('seeked', finish);
        video.addEventListener('timeupdate', onTimeUpdate);
        try {
          video.currentTime = targetTime;
        } catch {
          finish();
        }
      });

      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      const frame = captureElementToFrame(video, 600, 0.76, Number(targetTime.toFixed(1)));
      if (frame) frames.push(frame);
    }

    if (frames.length === 0) {
      throw new Error('VIDEO_NO_FRAMES');
    }

    return {
      frames,
      duration,
      totalKb: estimateFramesKb(frames),
    };
  } finally {
    cleanup();
  }
}

interface SwingRecorderModalProps {
  open: boolean;
  playerAgeGroup?: string;
  onClose: () => void;
  onSaveRecording: (session: RecordedSession) => void;
}

export function SwingRecorderModal({
  open,
  playerAgeGroup,
  onClose,
  onSaveRecording,
}: SwingRecorderModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedUrlRef = useRef<string | null>(null);

  const [captureType, setCaptureType] = useState<'swing' | 'pitch'>('swing');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [selfTimerSec, setSelfTimerSec] = useState<0 | 3 | 5>(0);
  const [countdownLeft, setCountdownLeft] = useState(0);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [recording, setRecording] = useState(false);
  const [repProgress, setRepProgress] = useState(0);
  const [capturedFrames, setCapturedFrames] = useState<CapturedFrame[]>([]);
  const [uploadedVideo, setUploadedVideo] = useState<UploadedVideoMeta | null>(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(5);
  const [extractingMedia, setExtractingMedia] = useState(false);
  const [compressionInfo, setCompressionInfo] = useState<string | null>(null);
  const [userNote, setUserNote] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const revokeUploadedUrl = () => {
    if (uploadedUrlRef.current) {
      URL.revokeObjectURL(uploadedUrlRef.current);
      uploadedUrlRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      revokeUploadedUrl();
      setCameraReady(false);
      setCameraError(false);
      setCountdownLeft(0);
      setRecording(false);
      setRepProgress(0);
      setCapturedFrames([]);
      setUploadedVideo(null);
      setTrimStart(0);
      setTrimEnd(5);
      setExtractingMedia(false);
      setCompressionInfo(null);
      setUserNote('');
      setAnalyzing(false);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    async function initCamera() {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCameraReady(false);
      setCameraError(false);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(true);
        return;
      }

      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        // Fallback for desktop webcams or devices that reject facingMode/resolution constraints
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } catch {
          if (!cancelled) setCameraError(true);
          return;
        }
      }

      if (cancelled || !stream) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      setCameraReady(true);
    }

    void initCamera();
    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open, facingMode]);

  // Attach MediaStream to <video> AFTER it mounts into the DOM (fixes black viewfinder)
  useEffect(() => {
    const videoEl = videoRef.current;
    const stream = streamRef.current;
    if (
      !open ||
      !cameraReady ||
      capturedFrames.length > 0 ||
      uploadedVideo !== null ||
      !videoEl ||
      !stream
    ) {
      return;
    }
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    void videoEl.play().catch(() => {
      // Autoplay handled by muted + playsInline
    });
  }, [open, cameraReady, capturedFrames.length, uploadedVideo, facingMode]);

  const runGeminiAnalysis = async (
    framesToSend: CapturedFrame[],
    directVideo?: File | null,
  ) => {
    if (framesToSend.length === 0 && !directVideo) {
      setErrorMsg('请先拍摄或从相册上传挥棒/投球视频或照片。');
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      let requestPayload: Record<string, unknown>;
      if (framesToSend.length > 0) {
        requestPayload = {
          captureType,
          userNote: userNote.trim(),
          frames: framesToSend.map((f) => ({
            mimeType: f.mimeType,
            data: f.data,
          })),
        };
      } else if (directVideo) {
        const videoBase64 = await readFileAsBase64(directVideo);
        requestPayload = {
          captureType,
          userNote: userNote.trim(),
          video: {
            mimeType: inferVideoMimeType(directVideo),
            data: videoBase64,
          },
        };
      } else {
        throw new Error('缺少可分析的视频或画面数据');
      }

      const response = await fetch('/api/analyze-form', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });
      const payload = (await response.json()) as {
        title?: string;
        score?: number;
        speedMph?: number;
        notes?: string;
        phases?: RecordedSession['phases'];
        findings?: RecordedSession['findings'];
        error?: string;
      };

      if (!response.ok || !payload.title) {
        throw new Error(payload.error || 'AI 动作分析失败，请稍后重试。');
      }

      const now = new Date();
      const timeStr = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes(),
      ).padStart(2, '0')}`;

      const newSession: RecordedSession = {
        id: `ai-rec-${now.getTime()}`,
        type: captureType,
        title: payload.title,
        timestamp: timeStr,
        createdAtMs: now.getTime(),
        dateKey: toLocalDateKey(now),
        ageGroup: playerAgeGroup,
        score: payload.score ?? 84,
        speedMph: payload.speedMph,
        aiPowered: true,
        notes: payload.notes ?? '',
        phases: payload.phases ?? [],
        findings: payload.findings ?? [],
      };
      onSaveRecording(newSession);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : '分析请求失败，请检查网络后重试。',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  // Optional 3s/5s self-timer countdown for solo kid practice
  useEffect(() => {
    if (countdownLeft <= 0) return;
    playKidSound('tick');
    const id = window.setTimeout(() => {
      if (countdownLeft <= 1) {
        setCountdownLeft(0);
        playKidSound('timer');
        setRepProgress(0);
        setRecording(true);
      } else {
        setCountdownLeft((n) => n - 1);
      }
    }, 1000);
    return () => window.clearTimeout(id);
  }, [countdownLeft]);

  useEffect(() => {
    if (!recording) return;
    const collected: CapturedFrame[] = [];
    let count = 0;

    const timer = window.setInterval(() => {
      count += 1;
      setRepProgress(count);
      if (videoRef.current && cameraReady && !cameraError) {
        const frame = captureElementToFrame(videoRef.current, 600, 0.78);
        if (frame) collected.push(frame);
      }

      if (count >= 3) {
        window.clearInterval(timer);
        setRecording(false);
        if (collected.length > 0) {
          setCapturedFrames(collected);
          void runGeminiAnalysis(collected);
        } else {
          setErrorMsg(
            '当前设备未开启摄像头，请点击下方“从相册上传视频 / 照片”进行 AI 动作分析。',
          );
        }
      }
    }, 850);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  const handleApplyTrim = async (nextStart = trimStart, nextEnd = trimEnd) => {
    if (!uploadedVideo || !uploadedVideo.canDecode || extractingMedia) return;
    setExtractingMedia(true);
    setErrorMsg(null);
    try {
      const safeStart = Math.max(0, Math.min(nextStart, uploadedVideo.duration - 0.3));
      const safeEnd = Math.max(
        safeStart + 0.3,
        Math.min(nextEnd, uploadedVideo.duration),
      );
      const { frames, totalKb } = await extractVideoFramesInRange(
        uploadedVideo.url,
        safeStart,
        safeEnd,
        4,
      );
      setCapturedFrames(frames);
      setCompressionInfo(
        `原视频 ${uploadedVideo.sizeMb.toFixed(1)} MB (${uploadedVideo.duration.toFixed(1)}s) → 已剪切 ${safeStart.toFixed(1)}s~${safeEnd.toFixed(1)}s 并压缩为 ${frames.length} 帧 (${totalKb} KB)`,
      );
    } catch {
      setErrorMsg('重新提取剪切片段失败，可直接点击下方按钮开始分析当前已提取画面。');
    } finally {
      setExtractingMedia(false);
    }
  };

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const kind = detectMediaKind(file);
    if (kind === 'unknown') {
      setErrorMsg('请选择视频（MP4/MOV）或动作照片（JPG/PNG）。');
      return;
    }

    setErrorMsg(null);
    setCompressionInfo(null);
    setExtractingMedia(true);
    revokeUploadedUrl();
    setUploadedVideo(null);
    setCapturedFrames([]);

    try {
      if (kind === 'image') {
        const frames = await extractImageFrame(file);
        const kb = estimateFramesKb(frames);
        setCapturedFrames(frames);
        setCompressionInfo(`照片已自动压缩为 ${kb} KB，可直接开始 AI 分析`);
        return;
      }

      // Video file (including iPhone/iPad Apple Photos .MOV / 4K HEVC clips)
      const sizeMb = file.size / (1024 * 1024);
      const url = URL.createObjectURL(file);
      uploadedUrlRef.current = url;

      try {
        const { frames, duration, totalKb } = await extractVideoFramesInRange(
          url,
          0,
          undefined,
          4,
        );
        const roundedDuration = Number(duration.toFixed(1));
        setUploadedVideo({
          file,
          url,
          duration: roundedDuration,
          sizeMb,
          canDecode: true,
        });
        setTrimStart(0);
        setTrimEnd(roundedDuration);
        setCapturedFrames(frames);
        setCompressionInfo(
          `原视频 ${sizeMb.toFixed(1)} MB (${roundedDuration}s) → 已智能压缩为 ${frames.length} 帧关键画面 (${totalKb} KB)`,
        );
      } catch {
        // Browser could not locally decode this video codec (e.g. HEVC .MOV on non-Safari desktop)
        if (file.size <= MAX_DIRECT_VIDEO_BYTES) {
          setUploadedVideo({
            file,
            url,
            duration: 0,
            sizeMb,
            canDecode: false,
          });
          setCompressionInfo(
            `已切换苹果视频直传模式（${sizeMb.toFixed(1)} MB），将直接交由 Gemini AI 解析完整视频动作`,
          );
        } else {
          revokeUploadedUrl();
          setErrorMsg(
            `该苹果视频为 ${sizeMb.toFixed(1)} MB，当前浏览器不支持本地解码此编码。建议用 iPhone/iPad 的 Safari 打开本页面（可自动压缩任意大小视频），或在相册先将视频剪短至 5 秒内再上传。`,
          );
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '读取视频或照片失败');
    } finally {
      setExtractingMedia(false);
    }
  };

  const hasReadyMedia =
    capturedFrames.length > 0 || (uploadedVideo !== null && !uploadedVideo.canDecode);

  return (
    <IOSSheet open={open} onClose={onClose} ariaLabel="AI 动作分析器" dark>
      <div className="px-5 pt-2 pb-3 border-b border-white/10 flex items-center justify-between">
        <div>
          <span className="font-mono text-xs text-blaze">Gemini AI 动作诊断</span>
          <h2 className="font-headline text-2xl font-extrabold">录制或上传动作</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭录制"
          className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3.5 overflow-y-auto ios-scroll">
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-white/10">
          <button
            type="button"
            onClick={() => setCaptureType('swing')}
            className={`py-2 rounded-full text-xs font-medium transition-colors ${
              captureType === 'swing' ? 'bg-white text-black' : 'text-white/75'
            }`}
          >
            挥棒动作分析
          </button>
          <button
            type="button"
            onClick={() => setCaptureType('pitch')}
            className={`py-2 rounded-full text-xs font-medium transition-colors ${
              captureType === 'pitch' ? 'bg-white text-black' : 'text-white/75'
            }`}
          >
            投球护臂分析
          </button>
        </div>

        {/* Live Camera or Uploaded Keyframe Preview */}
        <div className="relative w-full h-44 rounded-2xl overflow-hidden bg-black border border-white/15 flex items-center justify-center">
          {extractingMedia ? (
            <div className="flex flex-col items-center justify-center gap-2 text-white/85 px-4 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-blaze" aria-hidden="true" />
              <p className="text-xs font-medium">正在解码视频并自动压缩关键帧...</p>
            </div>
          ) : capturedFrames.length > 0 ? (
            <div
              className={`w-full h-full grid gap-0.5 bg-black ${
                capturedFrames.length === 1
                  ? 'grid-cols-1'
                  : capturedFrames.length === 2
                    ? 'grid-cols-2'
                    : capturedFrames.length === 3
                      ? 'grid-cols-3'
                      : 'grid-cols-4'
              }`}
            >
              {capturedFrames.map((f, idx) => (
                <div key={idx} className="relative w-full h-full overflow-hidden">
                  <img
                    src={f.previewUrl}
                    alt={`动作关键帧 ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  {typeof f.timestampSec === 'number' ? (
                    <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-mono text-white tabular-nums">
                      {f.timestampSec.toFixed(1)}s
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : uploadedVideo && !uploadedVideo.canDecode ? (
            <div className="flex flex-col items-center justify-center gap-2 text-center px-5">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center">
                <Video className="w-6 h-6" aria-hidden="true" />
              </div>
              <p className="text-xs font-semibold text-white truncate max-w-full">
                {uploadedVideo.file.name}
              </p>
              <p className="text-[11px] text-white/70">
                视频已就绪（{uploadedVideo.sizeMb.toFixed(1)} MB），点击下方即可直接传给 AI 分析
              </p>
            </div>
          ) : cameraReady && !cameraError ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          ) : (
            <ResilientImage
              src={
                captureType === 'swing'
                  ? ASSETS.heroTraining
                  : ASSETS.pitchingDrill
              }
              alt="动作捕捉参考画面"
              fallbackTitle="动作捕捉镜头"
              className="w-full h-full object-cover opacity-70"
            />
          )}

          <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-black/75 text-white font-mono text-[11px] tabular-nums flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 text-blaze" aria-hidden="true" />
            <span>
              {extractingMedia
                ? '自动压缩抽帧中...'
                : capturedFrames.length > 0
                  ? `已压缩提取 ${capturedFrames.length} 帧关键画面`
                  : uploadedVideo && !uploadedVideo.canDecode
                    ? '原视频直传已就绪'
                    : cameraError
                      ? '请从相册上传视频或照片'
                      : !cameraReady
                        ? '正在启动摄像头...'
                        : recording
                          ? `抓拍中 · ${repProgress}/3`
                          : '摄像头就绪 · 侧面机位'}
            </span>
          </div>

          {countdownLeft > 0 ? (
            <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-1">
              <span className="font-mono text-5xl font-extrabold text-blaze tabular-nums">
                {countdownLeft}
              </span>
              <span className="text-xs text-white/90">请迅速站好侧面挥棒 / 投球位置！</span>
            </div>
          ) : null}

          {cameraReady && !cameraError && !hasReadyMedia && !recording && countdownLeft === 0 && !extractingMedia ? (
            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) =>
                  prev === 'environment' ? 'user' : 'environment',
                )
              }
              className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/75 border border-white/20 text-white text-[11px] font-medium active:scale-95 transition-transform"
            >
              切换镜头
            </button>
          ) : null}
        </div>

        {/* Compression Status Pill */}
        {compressionInfo ? (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-3 py-2 text-[11px] text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
            <span className="leading-snug">{compressionInfo}</span>
          </div>
        ) : null}

        {/* Interactive Video Trim Panel (for 3s+ Apple Photos / gallery videos) */}
        {uploadedVideo && uploadedVideo.canDecode && uploadedVideo.duration > 1.5 ? (
          <div className="rounded-2xl bg-white/8 border border-white/15 p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Scissors className="w-3.5 h-3.5 text-blaze" aria-hidden="true" />
                <span>视频片段剪切</span>
              </div>
              <span className="font-mono text-[11px] text-white/75 tabular-nums">
                {trimStart.toFixed(1)}s — {trimEnd.toFixed(1)}s（共 {Math.max(0.2, trimEnd - trimStart).toFixed(1)}s）
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-white/65 font-mono tabular-nums">
                  起点：{trimStart.toFixed(1)}s
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, Number((trimEnd - 0.4).toFixed(1)))}
                  step={0.2}
                  value={trimStart}
                  onChange={(e) => setTrimStart(Number(e.target.value))}
                  className="w-full accent-blaze touch-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-white/65 font-mono tabular-nums">
                  终点：{trimEnd.toFixed(1)}s
                </span>
                <input
                  type="range"
                  min={Math.min(uploadedVideo.duration, Number((trimStart + 0.4).toFixed(1)))}
                  max={uploadedVideo.duration}
                  step={0.2}
                  value={trimEnd}
                  onChange={(e) => setTrimEnd(Number(e.target.value))}
                  className="w-full accent-blaze touch-none"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                {uploadedVideo.duration > 4.5 ? (
                  <button
                    type="button"
                    disabled={extractingMedia}
                    onClick={() => {
                      const mid = uploadedVideo.duration / 2;
                      const s = Number(Math.max(0, mid - 2).toFixed(1));
                      const en = Number(Math.min(uploadedVideo.duration, mid + 2).toFixed(1));
                      setTrimStart(s);
                      setTrimEnd(en);
                      void handleApplyTrim(s, en);
                    }}
                    className="px-2.5 py-1 rounded-full bg-white/10 text-[11px] text-white/85 active:scale-95"
                  >
                    截取中段 4 秒
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={extractingMedia}
                  onClick={() => {
                    setTrimStart(0);
                    setTrimEnd(uploadedVideo.duration);
                    void handleApplyTrim(0, uploadedVideo.duration);
                  }}
                  className="px-2.5 py-1 rounded-full bg-white/10 text-[11px] text-white/85 active:scale-95"
                >
                  完整视频
                </button>
              </div>
              <button
                type="button"
                disabled={extractingMedia}
                onClick={() => void handleApplyTrim(trimStart, trimEnd)}
                className="px-3 py-1 rounded-full bg-blaze text-white text-[11px] font-semibold active:scale-95 disabled:opacity-60"
              >
                应用剪切并重抽帧
              </button>
            </div>
          </div>
        ) : null}

        {/* Optional Note Input */}
        <input
          type="text"
          value={userNote}
          onChange={(e) => setUserNote(e.target.value)}
          maxLength={200}
          placeholder="可选：补充想问教练的问题（如：内角球总打慢）"
          className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/45 focus:outline-none focus:border-blaze"
        />

        {errorMsg ? (
          <div
            role="alert"
            className="rounded-xl bg-red-500/20 border border-red-400/40 px-3 py-2 text-xs text-red-100 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,image/*,.mov,.mp4,.m4v,.heic"
          onChange={handleFileSelected}
          className="hidden"
        />

        {/* Action Buttons */}
        <div className="flex flex-col gap-2">
          {hasReadyMedia ? (
            <button
              type="button"
              disabled={analyzing || extractingMedia}
              onClick={() =>
                void runGeminiAnalysis(
                  capturedFrames,
                  uploadedVideo && !uploadedVideo.canDecode ? uploadedVideo.file : null,
                )
              }
              className="w-full min-h-[46px] py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-65 active:scale-95 transition-transform"
            >
              {analyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {analyzing ? 'AI 教练正在逐帧分析动作...' : '开始 AI 动作诊断'}
              </span>
            </button>
          ) : cameraReady && !cameraError ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="inline-flex items-center gap-1 text-[11px] text-white/75">
                  <Timer className="w-3.5 h-3.5 text-blaze" aria-hidden="true" />
                  <span>单人自拍延迟开拍</span>
                </span>
                <div className="inline-flex p-0.5 rounded-full bg-white/10 gap-0.5">
                  {([0, 3, 5] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={recording || countdownLeft > 0}
                      onClick={() => setSelfTimerSec(sec)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-mono tabular-nums transition-colors ${
                        selfTimerSec === sec
                          ? 'bg-blaze text-white font-semibold'
                          : 'text-white/70'
                      }`}
                    >
                      {sec === 0 ? '立即' : `${sec}秒`}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={recording || countdownLeft > 0 || analyzing || extractingMedia}
                onClick={() => {
                  setErrorMsg(null);
                  setRepProgress(0);
                  if (selfTimerSec > 0) {
                    setCountdownLeft(selfTimerSec);
                  } else {
                    setRecording(true);
                  }
                }}
                className="w-full min-h-[46px] py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-65 active:scale-95 transition-transform"
              >
                {analyzing ? (
                  <>
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>AI 教练正在逐帧分析动作...</span>
                  </>
                ) : countdownLeft > 0 ? (
                  <>
                    <Timer className="w-4 h-4" aria-hidden="true" />
                    <span className="font-mono tabular-nums">
                      {countdownLeft} 秒后自动开始抓拍...
                    </span>
                  </>
                ) : recording ? (
                  <>
                    <Video className="w-4 h-4" aria-hidden="true" />
                    <span className="font-mono tabular-nums">
                      正在抓拍第 {Math.min(repProgress + 1, 3)} / 3 帧...
                    </span>
                  </>
                ) : (
                  <>
                    <Video className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {selfTimerSec > 0
                        ? `倒计时 ${selfTimerSec} 秒后抓拍 3 帧`
                        : '实时拍摄 3 帧并 AI 分析'}
                    </span>
                  </>
                )}
              </button>
            </div>
          ) : null}

          <button
            type="button"
            disabled={recording || analyzing || extractingMedia}
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[44px] py-2.5 rounded-full bg-white/12 border border-white/20 text-white text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-60 active:scale-95 transition-transform"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>
              {hasReadyMedia
                ? '重新选择相册视频 / 照片'
                : '从手机相册上传视频或照片（支持自动剪辑压缩）'}
            </span>
          </button>
        </div>
      </div>
    </IOSSheet>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Pro Breakdown & Comparison Sheet                                        */
/* -------------------------------------------------------------------------- */

interface ProBreakdownModalProps {
  breakdown: ProBreakdown | null;
  allBreakdowns: ProBreakdown[];
  onSelectBreakdown: (item: ProBreakdown) => void;
  compareMode?: boolean;
  playerName?: string;
  latestSpeedMph?: number;
  onClose: () => void;
  onJumpToPlanner?: (view: AppView, drillId?: string) => void;
}

export function ProBreakdownModal({
  breakdown,
  allBreakdowns,
  onSelectBreakdown,
  compareMode = false,
  playerName = '球员',
  latestSpeedMph,
  onClose,
  onJumpToPlanner,
}: ProBreakdownModalProps) {
  const [phaseIdx, setPhaseIdx] = useState(0);

  useEffect(() => {
    setPhaseIdx(0);
  }, [breakdown]);

  const activePhase = breakdown?.phases[phaseIdx] ?? breakdown?.phases[0];

  return (
    <IOSSheet
      open={!!breakdown}
      onClose={onClose}
      ariaLabel={breakdown?.title ?? '球星动作拆解'}
    >
      {breakdown && activePhase ? (
        <>
          <div className="px-5 pt-2 pb-3 border-b border-light-outline-variant/60 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="font-mono text-xs text-light-secondary">
                {compareMode ? `${playerName} vs 职业球星对比` : breakdown.team}
              </span>
              <h2 className="font-headline text-2xl font-extrabold text-light-on-surface truncate">
                {breakdown.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭动作拆解"
              className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="p-4 flex flex-col gap-3.5 overflow-y-auto ios-scroll">
            {/* Quick Pro Switcher Strip */}
            <div className="flex gap-1.5 overflow-x-auto ios-scroll -mx-4 px-4 pb-0.5">
              {allBreakdowns.map((pro) => {
                const active = pro.id === breakdown.id;
                return (
                  <button
                    key={pro.id}
                    type="button"
                    onClick={() => onSelectBreakdown(pro)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-light-secondary text-light-on-secondary'
                        : 'bg-light-surface-container text-light-on-surface-variant'
                    }`}
                  >
                    {pro.player}
                  </button>
                );
              })}
            </div>

            <ProMechanicsPlayer
              breakdown={breakdown}
              compareMode={compareMode}
              playerName={playerName}
              latestSpeedMph={latestSpeedMph}
              activePhaseIndex={phaseIdx}
              onPhaseChange={setPhaseIdx}
            />

            <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-title text-sm text-light-on-surface">
                  {activePhase.name}
                </h3>
                <span className="font-mono text-xs text-light-on-tertiary-container font-semibold">
                  {activePhase.keyAngle}
                </span>
              </div>
              <p className="text-xs text-light-on-surface-variant leading-relaxed">
                {activePhase.cue}
              </p>
            </div>

            {onJumpToPlanner ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onJumpToPlanner(
                    breakdown.category === 'pitching'
                      ? 'pitching-builder'
                      : 'batting-planner',
                    breakdown.category === 'pitching'
                      ? 'high-leg-balance'
                      : 'high-tee-liner',
                  );
                }}
                className="w-full min-h-[44px] py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium active:scale-95 transition-transform"
              >
                {breakdown.category === 'pitching'
                  ? '安排同款「高抬腿平衡」投球练习'
                  : '安排同款「打击座」练习'}
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </IOSSheet>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Recorded Session Detail Sheet                                           */
/* -------------------------------------------------------------------------- */

interface SessionDetailModalProps {
  session: RecordedSession | null;
  onClose: () => void;
  onToggleMilestone?: (id: string) => void;
  onDeleteSession?: (id: string) => void;
}

export function SessionDetailModal({
  session,
  onClose,
  onToggleMilestone,
  onDeleteSession,
}: SessionDetailModalProps) {
  return (
    <IOSSheet
      open={!!session}
      onClose={onClose}
      ariaLabel={session?.title ?? '录制详情'}
    >
      {session ? (
        <>
          <div className="px-5 pt-2 pb-3 border-b border-light-outline-variant/60 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                  {formatSessionTimestamp(session)} · 综合评分 {session.score}
                </span>
                {session.ageGroup ? (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-mono text-[10px] font-semibold">
                    {session.ageGroup}
                  </span>
                ) : null}
                {session.isMilestone ? (
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#FEF7E6] text-[#B45309] text-[10px] font-bold">
                    <Flag className="w-3 h-3" aria-hidden="true" />
                    <span>里程碑</span>
                  </span>
                ) : null}
              </div>
              <h2 className="font-headline text-2xl font-extrabold text-light-on-surface truncate">
                {session.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情"
              className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="p-4 flex flex-col gap-3 overflow-y-auto ios-scroll">
            <p className="text-xs text-light-on-surface bg-light-surface-container-low rounded-2xl p-3.5 leading-relaxed">
              {session.notes}
            </p>

            <div className="flex flex-col gap-2">
              {session.phases.map((p) => (
                <div
                  key={p.label}
                  className="rounded-xl border border-light-outline-variant p-3 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-title text-sm text-light-on-surface">
                      {p.label}
                    </span>
                    <span className="font-mono text-xs text-light-on-tertiary-container tabular-nums">
                      {p.leoMetric}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-light-on-surface-variant">
                    <span>{p.feedback}</span>
                    <span className="font-mono tabular-nums">参考 {p.proMetric}</span>
                  </div>
                </div>
              ))}
            </div>

            {onToggleMilestone || onDeleteSession ? (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {onToggleMilestone ? (
                  <button
                    type="button"
                    onClick={() => onToggleMilestone(session.id)}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border active:scale-95 transition-transform ${
                      session.isMilestone
                        ? 'bg-[#FEF7E6] border-[#F59E0B] text-[#B45309]'
                        : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{session.isMilestone ? '取消里程碑' : '标记里程碑'}</span>
                  </button>
                ) : null}
                {onDeleteSession ? (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteSession(session.id);
                      onClose();
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 bg-red-50 border border-red-200 text-red-600 active:scale-95 transition-transform"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>删除此分析</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </IOSSheet>
  );
}
