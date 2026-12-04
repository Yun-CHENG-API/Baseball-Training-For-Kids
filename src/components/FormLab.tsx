import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, type PanInfo } from 'motion/react';
import {
  ArrowRight,
  ChevronRight,
  Film,
  Flag,
  GitCompareArrows,
  RotateCcw,
  Trash2,
  Video,
} from 'lucide-react';
import type { FormFinding, RecordedSession } from '../types';
import { ASSETS } from '../data/trainingData';
import { formatSessionTimestamp } from '../utils/pitchSmart';
import { ResilientImage } from './ResilientImage';

interface FormLabProps {
  sessions: RecordedSession[];
  findings: FormFinding[];
  onOpenRecorder: () => void;
  onOpenComparison: () => void;
  onSelectSession: (session: RecordedSession) => void;
  onToggleSessionMilestone: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onRestoreSession: (session: RecordedSession) => void;
  onToggleFindingMilestone: (id: string) => void;
  onDeleteFinding: (id: string) => void;
  onRestoreFinding: (finding: FormFinding) => void;
  onJumpToPlanner: (
    targetView: 'batting-planner' | 'pitching-builder',
    drillId?: string,
  ) => void;
}

const SWIPE_ACTION_WIDTH = 148;

interface SwipeActionRowProps {
  id: string;
  isOpen: boolean;
  isMilestone?: boolean;
  onOpenChange: (id: string | null) => void;
  onToggleMilestone: () => void;
  onDelete: () => void;
  children: ReactNode;
}

function SwipeActionRow({
  id,
  isOpen,
  isMilestone = false,
  onOpenChange,
  onToggleMilestone,
  onDelete,
  children,
}: SwipeActionRowProps) {
  const draggingRef = useRef(false);

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) => {
    const shouldOpen = info.offset.x < -48 || info.velocity.x < -280;
    const shouldClose = info.offset.x > 24 || info.velocity.x > 260;

    if (shouldOpen && !shouldClose) {
      onOpenChange(id);
    } else if (shouldClose || !isOpen) {
      onOpenChange(null);
    }

    window.setTimeout(() => {
      draggingRef.current = false;
    }, 60);
  };

  return (
    <div className="relative rounded-2xl overflow-hidden bg-light-surface-container-low">
      {/* iOS Mail-style underneath right action tray */}
      <div
        className="absolute inset-y-0 right-0 flex items-stretch"
        style={{ width: SWIPE_ACTION_WIDTH }}
      >
        <button
          type="button"
          onClick={() => {
            onToggleMilestone();
            onOpenChange(null);
          }}
          aria-label={isMilestone ? '取消里程碑' : '标记里程碑'}
          className="w-[74px] bg-[#D97706] text-white flex flex-col items-center justify-center gap-1 active:brightness-90 transition-all"
        >
          <Flag
            className={`w-4 h-4 ${isMilestone ? 'fill-current' : ''}`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-semibold leading-none">
            {isMilestone ? '取消标星' : '里程碑'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onDelete();
            onOpenChange(null);
          }}
          aria-label="删除分析记录"
          className="w-[74px] bg-[#DC2626] text-white flex flex-col items-center justify-center gap-1 active:brightness-90 transition-all"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          <span className="text-[11px] font-semibold leading-none">删除</span>
        </button>
      </div>

      {/* Swipeable Foreground Card */}
      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -SWIPE_ACTION_WIDTH, right: 0 }}
        dragElastic={0.12}
        animate={{ x: isOpen ? -SWIPE_ACTION_WIDTH : 0 }}
        transition={{ type: 'spring', stiffness: 460, damping: 38 }}
        onDragStart={() => {
          draggingRef.current = true;
        }}
        onDragEnd={handleDragEnd}
        onClickCapture={(e) => {
          if (draggingRef.current) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (isOpen) {
            e.preventDefault();
            e.stopPropagation();
            onOpenChange(null);
          }
        }}
        className="relative z-10 touch-pan-y cursor-grab active:cursor-grabbing"
      >
        {children}
      </motion.div>
    </div>
  );
}

export function FormLab({
  sessions,
  findings,
  onOpenRecorder,
  onOpenComparison,
  onSelectSession,
  onToggleSessionMilestone,
  onDeleteSession,
  onRestoreSession,
  onToggleFindingMilestone,
  onDeleteFinding,
  onRestoreFinding,
  onJumpToPlanner,
}: FormLabProps) {
  const [activeTab, setActiveTab] = useState<'swing' | 'pitch'>('swing');
  const [sessionFilter, setSessionFilter] = useState<'all' | 'milestone'>('all');
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<
    | { kind: 'session'; item: RecordedSession }
    | { kind: 'finding'; item: FormFinding }
    | null
  >(null);

  useEffect(() => {
    if (!undoToast) return;
    const timer = window.setTimeout(() => {
      setUndoToast(null);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [undoToast]);

  const filteredFindings: FormFinding[] = findings.filter(
    (f) => f.category === activeTab,
  );
  const latestSwing = sessions.find((s) => s.type === 'swing') ?? sessions[0];

  const milestoneCount = sessions.filter((s) => s.isMilestone).length;
  const visibleSessions =
    sessionFilter === 'milestone'
      ? sessions.filter((s) => s.isMilestone)
      : sessions;

  return (
    <div className="flex flex-col gap-6">
      {/* Hero Video Capture & Latest Analysis Card */}
      <section aria-label="最新动作录制与分析">
        <article className="rounded-[24px] bg-light-primary-container text-light-on-primary overflow-hidden flex flex-col">
          <div className="relative w-full h-44">
            <ResilientImage
              src={ASSETS.heroTraining}
              alt="少年棒球手侧面挥棒击球瞬间"
              fallbackTitle="挥棒动作诊断"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-light-primary-container via-light-primary-container/60 to-transparent" />
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-light-primary-container/90 text-light-on-primary font-mono text-xs tabular-nums">
              评分 {latestSwing?.score ?? 84} · {latestSwing?.speedMph ?? 54} MPH
            </div>
            <div className="absolute bottom-4 left-4 right-4 flex flex-col items-start gap-1">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-mono text-xs tabular-nums">
                最新录制 · {sessions.length} 条记录
              </span>
              <h2 className="font-headline text-[32px] leading-[34px] font-extrabold text-light-on-primary">
                挥棒动作诊断
              </h2>
            </div>
          </div>

          <div className="p-4 flex flex-col gap-3.5">
            <p className="text-sm text-light-on-primary text-pretty">
              录制或上传苹果相册训练视频（自动剪辑压缩），AI 对比职业球星动作找出改进细节。
            </p>

            <footer className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenRecorder}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium active:scale-95 transition-transform whitespace-nowrap"
              >
                <Video className="w-4 h-4" aria-hidden="true" />
                <span>录制 / 上传</span>
              </button>

              <button
                type="button"
                onClick={onOpenComparison}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-full bg-light-surface-container-lowest text-light-on-surface text-sm font-medium active:scale-95 transition-transform whitespace-nowrap"
              >
                <GitCompareArrows className="w-4 h-4" aria-hidden="true" />
                <span>对比球星</span>
              </button>
            </footer>
          </div>
        </article>
      </section>

      {/* Undo Banner when user swipes to delete */}
      {undoToast ? (
        <div
          role="status"
          className="rounded-2xl bg-light-primary text-light-on-primary px-4 py-2.5 flex items-center justify-between gap-3 shadow-sm"
        >
          <span className="text-xs truncate">
            已删除「{undoToast.item.title}」
          </span>
          <button
            type="button"
            onClick={() => {
              if (undoToast.kind === 'session') {
                onRestoreSession(undoToast.item);
              } else {
                onRestoreFinding(undoToast.item);
              }
              setUndoToast(null);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 text-xs font-semibold shrink-0 active:scale-95"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>撤销</span>
          </button>
        </div>
      ) : null}

      {/* Swing vs Pitch Analysis Tabs */}
      <section aria-label="动作问题与改进建议" className="flex flex-col gap-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-headline text-[26px] leading-[28px] font-extrabold text-light-on-surface">
            问题与改进
          </h2>
          <span className="font-mono text-[11px] text-light-on-surface-variant">
            左滑可标里程碑或删除
          </span>
        </div>

        <div className="w-full flex flex-col gap-3">
          <div
            role="tablist"
            aria-label="动作类型"
            className="inline-flex self-start p-1 rounded-full bg-light-surface-container-high gap-1"
          >
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'swing'}
              onClick={() => {
                setActiveTab('swing');
                setOpenSwipeId(null);
              }}
              className={`min-h-[38px] px-5 py-1.5 rounded-full text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'swing'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant'
              }`}
            >
              挥棒分析
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'pitch'}
              onClick={() => {
                setActiveTab('pitch');
                setOpenSwipeId(null);
              }}
              className={`min-h-[38px] px-5 py-1.5 rounded-full text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'pitch'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant'
              }`}
            >
              投球分析
            </button>
          </div>

          <div role="tabpanel" className="flex flex-col gap-2.5">
            {filteredFindings.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-light-outline-variant bg-light-surface-container-low/60 p-5 text-center text-xs text-light-on-surface-variant">
                暂无{activeTab === 'swing' ? '挥棒' : '投球'}分析建议，点击上方「录制 / 上传」生成最新 AI 诊断。
              </div>
            ) : (
              filteredFindings.map((finding) => (
                <SwipeActionRow
                  key={finding.id}
                  id={`finding-${finding.id}`}
                  isOpen={openSwipeId === `finding-${finding.id}`}
                  isMilestone={finding.isMilestone}
                  onOpenChange={setOpenSwipeId}
                  onToggleMilestone={() => onToggleFindingMilestone(finding.id)}
                  onDelete={() => {
                    onDeleteFinding(finding.id);
                    setUndoToast({ kind: 'finding', item: finding });
                  }}
                >
                  <article
                    className={`rounded-2xl bg-light-surface-container-lowest border p-4 flex flex-col gap-2 ${
                      finding.isMilestone
                        ? 'border-[#F59E0B]/70'
                        : 'border-light-outline-variant'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            finding.status === 'needs-work'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-light-tertiary-container text-light-on-tertiary-container'
                          }`}
                        >
                          {finding.statusLabel}
                        </span>
                        {finding.isMilestone ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#FEF7E6] text-[#B45309] text-[11px] font-bold">
                            <Flag className="w-3 h-3 fill-current" aria-hidden="true" />
                            <span>里程碑</span>
                          </span>
                        ) : null}
                      </div>
                      <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                        {finding.metricLabel}
                      </span>
                    </div>

                    <h3 className="font-title text-[15px] text-light-on-surface">
                      {finding.title}
                    </h3>
                    <p className="text-sm text-light-on-surface-variant text-pretty leading-relaxed">
                      {finding.description}
                    </p>

                    {finding.actionLabel && finding.targetView ? (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            onJumpToPlanner(
                              finding.targetView!,
                              finding.targetDrillId,
                            )
                          }
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-light-secondary active:opacity-70"
                        >
                          <span>{finding.actionLabel}</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </article>
                </SwipeActionRow>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Recent Recorded Sessions with iOS Mail-style Swipe-Left Actions */}
      <section aria-label="历史录制记录" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-col">
            <h2 className="font-headline text-[22px] leading-[25px] font-bold text-light-on-surface">
              视频分析记录
            </h2>
            <span className="text-[11px] text-light-on-surface-variant">
              左滑记录可标记「里程碑」或「删除」
            </span>
          </div>

          <div className="inline-flex p-0.5 rounded-full bg-light-surface-container-high text-xs">
            <button
              type="button"
              onClick={() => setSessionFilter('all')}
              className={`px-3 py-1 rounded-full font-medium transition-colors tabular-nums ${
                sessionFilter === 'all'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant'
              }`}
            >
              全部 {sessions.length}
            </button>
            <button
              type="button"
              onClick={() => setSessionFilter('milestone')}
              className={`px-3 py-1 rounded-full font-medium transition-colors tabular-nums flex items-center gap-1 ${
                sessionFilter === 'milestone'
                  ? 'bg-[#D97706] text-white'
                  : 'text-light-on-surface-variant'
              }`}
            >
              <Flag className="w-3 h-3" aria-hidden="true" />
              <span>里程碑 {milestoneCount}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {visibleSessions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-light-outline-variant bg-light-surface-container-low/60 p-5 text-center text-xs text-light-on-surface-variant">
              {sessionFilter === 'milestone'
                ? '还没有标记里程碑的视频分析，左滑任意一条分析记录即可标星收藏！'
                : '暂无视频分析记录，点击上方「录制 / 上传」开始分析。'}
            </div>
          ) : (
            visibleSessions.map((session) => (
              <SwipeActionRow
                key={session.id}
                id={`session-${session.id}`}
                isOpen={openSwipeId === `session-${session.id}`}
                isMilestone={session.isMilestone}
                onOpenChange={setOpenSwipeId}
                onToggleMilestone={() => onToggleSessionMilestone(session.id)}
                onDelete={() => {
                  onDeleteSession(session.id);
                  setUndoToast({ kind: 'session', item: session });
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelectSession(session)}
                  className={`w-full text-left rounded-2xl bg-light-surface-container-lowest border p-3.5 flex items-center justify-between gap-3 active:bg-light-surface-container-low transition-colors ${
                    session.isMilestone
                      ? 'border-[#F59E0B]/70'
                      : 'border-light-outline-variant'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        session.isMilestone
                          ? 'bg-[#FEF7E6] text-[#D97706]'
                          : 'bg-light-surface-container-low text-light-on-surface'
                      }`}
                    >
                      {session.isMilestone ? (
                        <Flag className="w-5 h-5 fill-current" aria-hidden="true" />
                      ) : (
                        <Film className="w-5 h-5" aria-hidden="true" />
                      )}
                    </div>
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="font-title text-[15px] text-light-on-surface truncate">
                          {session.title}
                        </h3>
                        {session.ageGroup ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-mono text-[10px] font-semibold shrink-0">
                            {session.ageGroup}
                          </span>
                        ) : null}
                        {session.isMilestone ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-[#FEF7E6] text-[#B45309] text-[10px] font-bold shrink-0">
                            里程碑
                          </span>
                        ) : null}
                      </div>
                      <p className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                        {formatSessionTimestamp(session)} · {session.score} 分
                        {session.speedMph ? ` · ${session.speedMph} MPH` : ''}
                      </p>
                      {session.notes ? (
                        <p className="text-xs text-light-on-surface-variant line-clamp-1 mt-0.5">
                          {session.notes}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <ChevronRight
                    className="w-4 h-4 text-light-outline shrink-0"
                    aria-hidden="true"
                  />
                </button>
              </SwipeActionRow>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
