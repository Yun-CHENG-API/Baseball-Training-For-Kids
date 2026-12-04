import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronRight,
  Pause,
  Play,
  PlusSquare,
  RotateCcw,
  Share,
  ShieldCheck,
  Sparkles,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  AppView,
  NotificationItem,
  ProBreakdown,
  RecordedSession,
} from '../types';
import { ASSETS } from '../data/trainingData';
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
  const [repsLogged, setRepsLogged] = useState(0);
  const [totalRepsLogged, setTotalRepsLogged] = useState(0);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (!session) return;
    setStepIndex(0);
    setSecondsLeft(session.steps[0]?.durationSec ?? 60);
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

  const currentStep = session?.steps[stepIndex];
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedTime = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const handleLogRep = (delta: number) => {
    setRepsLogged((prev) => Math.max(0, prev + delta));
    setTotalRepsLogged((prev) => Math.max(0, prev + delta));
  };

  const handleCompleteCurrentStep = () => {
    if (!session) return;
    if (currentStep) {
      onCompleteStep(currentStep.id);
    }
    if (stepIndex + 1 < session.steps.length) {
      const nextIndex = stepIndex + 1;
      setStepIndex(nextIndex);
      setSecondsLeft(session.steps[nextIndex].durationSec);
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
          <div className="px-5 pt-2 pb-3 border-b border-white/10 flex items-center justify-between">
            <div>
              <span className="font-mono text-xs text-blaze">{session.subtitle}</span>
              <h2 className="font-headline text-2xl font-extrabold">{session.title}</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="退出训练课"
              className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center active:opacity-70"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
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
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleLogRep(1)}
                      className="px-3 py-1.5 rounded-full bg-white/15 text-xs font-mono active:scale-95"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLogRep(5)}
                      className="px-3 py-1.5 rounded-full bg-blaze text-white text-xs font-mono active:scale-95"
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
}

function captureElementToFrame(
  source: HTMLVideoElement | HTMLImageElement,
  maxWidth = 640,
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
  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  const base64 = dataUrl.split(',')[1] ?? '';
  if (!base64) return null;
  return { mimeType: 'image/jpeg', data: base64, previewUrl: dataUrl };
}

async function extractFramesFromFile(file: File): Promise<CapturedFrame[]> {
  if (file.type.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const frame = captureElementToFrame(img, 720);
        URL.revokeObjectURL(url);
        if (frame) resolve([frame]);
        else reject(new Error('无法读取该图片画面'));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('图片加载失败，请更换其他照片'));
      };
      img.src = url;
    });
  }

  if (file.type.startsWith('video/')) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';

      const cleanup = () => {
        URL.revokeObjectURL(url);
      };

      video.onerror = () => {
        cleanup();
        reject(new Error('视频解码失败，请上传 MP4 或 MOV 格式短视频'));
      };

      video.onloadedmetadata = async () => {
        try {
          const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
          const ratios = duration > 0.6 ? [0.2, 0.5, 0.8] : [0.5];
          const frames: CapturedFrame[] = [];

          for (const ratio of ratios) {
            const targetTime = Math.min(Math.max(0.05, duration * ratio), Math.max(0.05, duration - 0.05));
            await new Promise<void>((resSeek) => {
              const onSeeked = () => {
                video.removeEventListener('seeked', onSeeked);
                resSeek();
              };
              video.addEventListener('seeked', onSeeked);
              video.currentTime = targetTime;
            });
            const frame = captureElementToFrame(video, 640);
            if (frame) frames.push(frame);
          }

          cleanup();
          if (frames.length > 0) resolve(frames);
          else reject(new Error('未能从视频中提取到清晰画面'));
        } catch (err) {
          cleanup();
          reject(err instanceof Error ? err : new Error('提取视频关键帧失败'));
        }
      };

      video.src = url;
    });
  }

  throw new Error('请选择视频（MP4/MOV）或动作照片（JPG/PNG）');
}

interface SwingRecorderModalProps {
  open: boolean;
  onClose: () => void;
  onSaveRecording: (session: RecordedSession) => void;
}

export function SwingRecorderModal({
  open,
  onClose,
  onSaveRecording,
}: SwingRecorderModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [captureType, setCaptureType] = useState<'swing' | 'pitch'>('swing');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [recording, setRecording] = useState(false);
  const [repProgress, setRepProgress] = useState(0);
  const [capturedFrames, setCapturedFrames] = useState<CapturedFrame[]>([]);
  const [userNote, setUserNote] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCameraReady(false);
      setCameraError(false);
      setRecording(false);
      setRepProgress(0);
      setCapturedFrames([]);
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
    if (!open || !cameraReady || capturedFrames.length > 0 || !videoEl || !stream) {
      return;
    }
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    void videoEl.play().catch(() => {
      // Autoplay handled by muted + playsInline
    });
  }, [open, cameraReady, capturedFrames.length, facingMode]);

  const runGeminiAnalysis = async (framesToSend: CapturedFrame[]) => {
    if (framesToSend.length === 0) {
      setErrorMsg('请先拍摄或从相册上传挥棒/投球视频或照片。');
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const response = await fetch('/api/analyze-form', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          captureType,
          userNote: userNote.trim(),
          frames: framesToSend.map((f) => ({
            mimeType: f.mimeType,
            data: f.data,
          })),
        }),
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
      const timeStr = `今天 ${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes(),
      ).padStart(2, '0')}`;

      const newSession: RecordedSession = {
        id: `ai-rec-${Date.now()}`,
        type: captureType,
        title: payload.title,
        timestamp: timeStr,
        score: payload.score ?? 84,
        speedMph: payload.speedMph,
        aiPowered: true,
        notes: payload.notes ?? '',
        phases: payload.phases ?? [],
        findings: payload.findings ?? [],
      };
      onSaveRecording(newSession);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '分析请求失败，请检查网络后重试。');
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    if (!recording) return;
    const collected: CapturedFrame[] = [];
    let count = 0;

    const timer = window.setInterval(() => {
      count += 1;
      setRepProgress(count);
      if (videoRef.current && cameraReady && !cameraError) {
        const frame = captureElementToFrame(videoRef.current, 640);
        if (frame) collected.push(frame);
      }

      if (count >= 3) {
        window.clearInterval(timer);
        setRecording(false);
        if (collected.length > 0) {
          setCapturedFrames(collected);
          void runGeminiAnalysis(collected);
        } else {
          setErrorMsg('当前设备未开启摄像头，请点击下方“从相册上传视频 / 照片”进行 AI 动作分析。');
        }
      }
    }, 850);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const frames = await extractFramesFromFile(file);
      setCapturedFrames(frames);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '读取视频或照片失败');
    }
  };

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
          {capturedFrames.length > 0 ? (
            <div className="w-full h-full grid grid-cols-3 gap-0.5 bg-black">
              {capturedFrames.map((f, idx) => (
                <img
                  key={idx}
                  src={f.previewUrl}
                  alt={`动作关键帧 ${idx + 1}`}
                  className={`w-full h-full object-cover ${
                    capturedFrames.length === 1 ? 'col-span-3' : ''
                  }`}
                />
              ))}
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
              {capturedFrames.length > 0
                ? `已提取 ${capturedFrames.length} 帧关键画面`
                : cameraError
                  ? '请从相册上传视频或照片'
                  : !cameraReady
                    ? '正在启动摄像头...'
                    : recording
                      ? `抓拍中 · ${repProgress}/3`
                      : '摄像头就绪 · 侧面机位'}
            </span>
          </div>

          {cameraReady && !cameraError && capturedFrames.length === 0 && !recording ? (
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
          accept="video/*,image/*"
          onChange={handleFileSelected}
          className="hidden"
        />

        {/* Action Buttons */}
        <div className="flex flex-col gap-2">
          {capturedFrames.length > 0 ? (
            <button
              type="button"
              disabled={analyzing}
              onClick={() => void runGeminiAnalysis(capturedFrames)}
              className="w-full min-h-[46px] py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-65 active:scale-95 transition-transform"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{analyzing ? 'AI 教练正在逐帧分析动作...' : '开始 AI 动作诊断'}</span>
            </button>
          ) : cameraReady && !cameraError ? (
            <button
              type="button"
              disabled={recording || analyzing}
              onClick={() => {
                setErrorMsg(null);
                setRepProgress(0);
                setRecording(true);
              }}
              className="w-full min-h-[46px] py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-65 active:scale-95 transition-transform"
            >
              {analyzing ? (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>AI 教练正在逐帧分析动作...</span>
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
                  <span>实时拍摄 3 帧并 AI 分析</span>
                </>
              )}
            </button>
          ) : null}

          <button
            type="button"
            disabled={recording || analyzing}
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[44px] py-2.5 rounded-full bg-white/12 border border-white/20 text-white text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-60 active:scale-95 transition-transform"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>
              {capturedFrames.length > 0
                ? '重新选择相册视频 / 照片'
                : '从手机相册上传挥棒 / 投球视频或照片'}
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
  onClose: () => void;
  onJumpToPlanner?: (view: AppView, drillId?: string) => void;
}

export function ProBreakdownModal({
  breakdown,
  allBreakdowns,
  onSelectBreakdown,
  compareMode = false,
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
                {compareMode ? 'Leo vs 职业球星对比' : breakdown.team}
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
}

export function SessionDetailModal({ session, onClose }: SessionDetailModalProps) {
  return (
    <IOSSheet
      open={!!session}
      onClose={onClose}
      ariaLabel={session?.title ?? '录制详情'}
    >
      {session ? (
        <>
          <div className="px-5 pt-2 pb-3 border-b border-light-outline-variant/60 flex items-center justify-between">
            <div>
              <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                {session.timestamp} · 综合评分 {session.score}
              </span>
              <h2 className="font-headline text-2xl font-extrabold text-light-on-surface">
                {session.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭详情"
              className="w-8 h-8 rounded-full bg-light-surface-container flex items-center justify-center text-light-on-surface"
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
          </div>
        </>
      ) : null}
    </IOSSheet>
  );
}
