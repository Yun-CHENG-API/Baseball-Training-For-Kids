import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  Play,
  Plus,
  Target,
  Timer,
  Zap,
} from 'lucide-react';
import type { BattingRound } from '../types';
import {
  ASSETS,
  BATTING_FOCUS_OPTIONS,
  BATTING_ROUNDS,
  BATTING_SETUP_OPTIONS,
} from '../data/trainingData';
import { ResilientImage } from './ResilientImage';

interface BattingPracticePlannerProps {
  selectedRoundIds: string[];
  onChangeSelectedRounds: (ids: string[]) => void;
  onBack: () => void;
  onStartBattingSession: (plan: {
    focus: string;
    setup: string;
    rounds: BattingRound[];
    totalSwings: number;
    totalMinutes: number;
  }) => void;
}

function RoundIcon({ icon, selected }: { icon: BattingRound['icon']; selected: boolean }) {
  const cls = 'w-5 h-5';
  const boxCls = selected
    ? 'bg-light-tertiary-container text-light-on-tertiary-container'
    : 'bg-light-surface-container-low text-light-on-surface';

  return (
    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${boxCls}`}>
      {icon === 'bolt' ? (
        <Zap className={cls} aria-hidden="true" />
      ) : icon === 'timer' ? (
        <Timer className={cls} aria-hidden="true" />
      ) : (
        <Target className={cls} aria-hidden="true" />
      )}
    </div>
  );
}

export function BattingPracticePlanner({
  selectedRoundIds,
  onChangeSelectedRounds,
  onBack,
  onStartBattingSession,
}: BattingPracticePlannerProps) {
  const [focus, setFocus] = useState<string>(BATTING_FOCUS_OPTIONS[0]);
  const [setup, setSetup] = useState<string>(BATTING_SETUP_OPTIONS[1]);

  const selectedRounds = BATTING_ROUNDS.filter((r) => selectedRoundIds.includes(r.id));
  const totalSwings = selectedRounds.reduce((sum, r) => sum + r.swings, 0);
  const totalMinutes = selectedRounds.reduce((sum, r) => sum + r.durationMin, 0);

  const handleToggleRound = (id: string) => {
    if (selectedRoundIds.includes(id)) {
      onChangeSelectedRounds(selectedRoundIds.filter((x) => x !== id));
    } else {
      onChangeSelectedRounds([...selectedRoundIds, id]);
    }
  };

  const handleReset = () => {
    setFocus(BATTING_FOCUS_OPTIONS[0]);
    setSetup(BATTING_SETUP_OPTIONS[1]);
    onChangeSelectedRounds(
      BATTING_ROUNDS.filter((r) => r.defaultSelected).map((r) => r.id),
    );
  };

  return (
    <div className="h-full flex flex-col bg-light-surface">
      {/* Native iOS Sub-flow Navigation Bar */}
      <header className="px-3 pt-2.5 pb-2.5 bg-light-surface/92 backdrop-blur-xl border-b border-light-outline-variant/50 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label="返回"
          className="min-h-[40px] inline-flex items-center gap-0.5 pl-1 pr-2.5 rounded-full text-light-primary text-sm font-medium active:opacity-60"
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          <span>返回</span>
        </button>

        <div className="flex flex-col items-center min-w-0">
          <span className="text-[10px] text-light-on-surface-variant leading-tight">
            打击笼训练
          </span>
          <h1 className="font-headline text-[20px] leading-[22px] font-extrabold text-light-on-surface truncate">
            打击练习计划器
          </h1>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="min-h-[40px] px-3 rounded-full text-light-secondary text-xs font-medium active:opacity-60"
        >
          重置
        </button>
      </header>

      {/* Scrollable Planner Content */}
      <div className="flex-1 overflow-y-auto ios-scroll px-4 py-4 flex flex-col gap-5">
        {/* Batting Banner */}
        <section aria-label="打击练习概览">
          <div className="rounded-[22px] bg-light-primary-container text-light-on-primary overflow-hidden">
            <div className="relative w-full h-36">
              <ResilientImage
                src={ASSETS.battingCage}
                alt="少年棒球手在户外打击笼里准备击球"
                fallbackTitle="打击练习计划器"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-light-primary-container via-light-primary-container/65 to-transparent" />
              <div className="absolute bottom-3.5 left-4 right-4 flex flex-col items-start gap-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-mono text-xs tabular-nums">
                  目标 · 强劲平飞球
                </span>
                <p className="text-sm text-light-on-primary text-balance">
                  自由搭配练习方式、打击重点和挥棒组数。
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Step 1: Hitting Focus */}
        <section aria-label="选择打击重点" className="flex flex-col gap-2">
          <h2 className="font-headline text-[22px] leading-[25px] font-bold text-light-on-surface">
            1. 打击重点
          </h2>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="打击重点">
            {BATTING_FOCUS_OPTIONS.map((opt) => {
              const selected = focus === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setFocus(opt)}
                  className={`min-h-[38px] px-4 py-1.5 rounded-full text-sm transition-colors duration-150 whitespace-nowrap active:scale-95 ${
                    selected
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 2: Setup Mode */}
        <section aria-label="选择练习方式" className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-headline text-[22px] leading-[25px] font-bold text-light-on-surface">
              2. 练习方式
            </h2>
            <span className="font-mono text-xs text-light-on-surface-variant">
              球场或后院
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="练习方式">
            {BATTING_SETUP_OPTIONS.map((opt) => {
              const selected = setup === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setSetup(opt)}
                  className={`min-h-[42px] py-2 px-2.5 rounded-xl font-mono text-xs text-center transition-colors duration-150 whitespace-nowrap active:scale-95 ${
                    selected
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 3: Swing Rounds */}
        <section aria-label="选择挥棒组次" className="flex flex-col gap-2.5 pb-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-headline text-[22px] leading-[25px] font-bold text-light-on-surface">
              3. 挥棒组次
            </h2>
            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
              已选 {selectedRounds.length} 组
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {BATTING_ROUNDS.map((round) => {
              const selected = selectedRoundIds.includes(round.id);
              return (
                <article
                  key={round.id}
                  className={`rounded-2xl bg-light-surface-container-lowest border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                    selected ? 'border-light-primary' : 'border-light-outline-variant'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <RoundIcon icon={round.icon} selected={selected} />
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <h3 className="font-title text-[15px] text-light-on-surface">
                        {round.title}
                      </h3>
                      <p className="text-xs text-light-on-surface-variant">
                        {round.cue}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleRound(round.id)}
                    aria-label={selected ? `取消选择${round.title}` : `添加${round.title}`}
                    aria-pressed={selected}
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 active:scale-90 transition-all ${
                      selected
                        ? 'bg-light-primary text-light-on-primary'
                        : 'border border-light-outline-variant text-light-on-surface-variant'
                    }`}
                  >
                    {selected ? (
                      <Check className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Plus className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      {/* Docked iOS Bottom Action Bar */}
      <footer className="bg-light-surface-container-lowest/92 backdrop-blur-xl border-t border-light-outline-variant/80 px-4 pt-3 pb-2.5 safe-pb shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="text-[11px] text-light-on-surface-variant">打击计划</span>
            <span className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
              {totalSwings} 次挥棒 · {totalMinutes} 分钟
            </span>
          </div>

          <button
            type="button"
            disabled={selectedRounds.length === 0}
            onClick={() =>
              onStartBattingSession({
                focus,
                setup,
                rounds: selectedRounds,
                totalSwings,
                totalMinutes,
              })
            }
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium disabled:opacity-45 active:scale-95 transition-transform whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>开始打击练习</span>
          </button>
        </div>

        <div aria-hidden="true" className="hidden sm:flex justify-center pt-2.5">
          <span className="w-[132px] h-[4.5px] rounded-full bg-light-on-surface/85" />
        </div>
      </footer>
    </div>
  );
}
