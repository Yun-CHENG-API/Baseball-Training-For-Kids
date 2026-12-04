import { useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Film,
  GitCompareArrows,
  Video,
} from 'lucide-react';
import type { FormFinding, RecordedSession } from '../types';
import { ASSETS } from '../data/trainingData';
import { ResilientImage } from './ResilientImage';

interface FormLabProps {
  sessions: RecordedSession[];
  findings: FormFinding[];
  onOpenRecorder: () => void;
  onOpenComparison: () => void;
  onSelectSession: (session: RecordedSession) => void;
  onJumpToPlanner: (
    targetView: 'batting-planner' | 'pitching-builder',
    drillId?: string,
  ) => void;
}

export function FormLab({
  sessions,
  findings,
  onOpenRecorder,
  onOpenComparison,
  onSelectSession,
  onJumpToPlanner,
}: FormLabProps) {
  const [activeTab, setActiveTab] = useState<'swing' | 'pitch'>('swing');

  const filteredFindings: FormFinding[] = findings.filter(
    (f) => f.category === activeTab,
  );
  const latestSwing = sessions.find((s) => s.type === 'swing') ?? sessions[0];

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
                最新录制 · 挥棒 3 次
              </span>
              <h2 className="font-headline text-[32px] leading-[34px] font-extrabold text-light-on-primary">
                挥棒动作诊断
              </h2>
            </div>
          </div>

          <div className="p-4 flex flex-col gap-3.5">
            <p className="text-sm text-light-on-primary text-pretty">
              录制训练视频，AI 自动对比职业球星动作，找出需要改进的细节。
            </p>

            <footer className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenRecorder}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium active:scale-95 transition-transform whitespace-nowrap"
              >
                <Video className="w-4 h-4" aria-hidden="true" />
                <span>录制新动作</span>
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

      {/* Swing vs Pitch Analysis Tabs */}
      <section aria-label="动作问题与改进建议" className="flex flex-col gap-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-headline text-[26px] leading-[28px] font-extrabold text-light-on-surface">
            问题与改进
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant">
            AI 教练反馈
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
              onClick={() => setActiveTab('swing')}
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
              onClick={() => setActiveTab('pitch')}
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
            {filteredFindings.map((finding) => (
              <article
                key={finding.id}
                className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-4 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      finding.status === 'needs-work'
                        ? 'bg-light-error-container text-light-on-error-container'
                        : 'bg-light-tertiary-container text-light-on-tertiary-container'
                    }`}
                  >
                    {finding.statusLabel}
                  </span>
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
                        onJumpToPlanner(finding.targetView!, finding.targetDrillId)
                      }
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-light-secondary active:opacity-70"
                    >
                      <span>{finding.actionLabel}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Recent Recorded Sessions */}
      <section aria-label="历史录制记录" className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-headline text-[22px] leading-[25px] font-bold text-light-on-surface">
            最近录制
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
            共 {sessions.length} 条
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {sessions.map((session) => (
            <button
              key={session.id}
              type="button"
              onClick={() => onSelectSession(session)}
              className="w-full text-left rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex items-center justify-between gap-3 active:bg-light-surface-container-low transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-light-surface-container-low flex items-center justify-center text-light-on-surface shrink-0">
                  <Film className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="flex flex-col min-w-0">
                  <h3 className="font-title text-[15px] text-light-on-surface truncate">
                    {session.title}
                  </h3>
                  <p className="font-mono text-xs text-light-on-surface-variant tabular-nums">
                    {session.timestamp} · {session.score} 分
                  </p>
                </div>
              </div>
              <ChevronRight
                className="w-4 h-4 text-light-outline shrink-0"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
