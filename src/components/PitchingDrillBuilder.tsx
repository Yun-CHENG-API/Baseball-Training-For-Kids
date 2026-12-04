import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Hand,
  PersonStanding,
  Play,
  Plus,
  ShieldCheck,
  Target,
  Wind,
} from 'lucide-react';
import type { PitchLogEntry, PitchingDrill } from '../types';
import {
  ASSETS,
  PITCHING_DRILLS,
  PITCHING_FOCUS_OPTIONS,
} from '../data/trainingData';
import {
  computePitchSmartStatus,
  getRequiredRestDaysForAge,
  resolveAgePitchSmartSpec,
  toLocalDateKey,
} from '../utils/pitchSmart';
import { ResilientImage } from './ResilientImage';

interface PitchingDrillBuilderProps {
  playerAgeGroup: string;
  playerAge: number;
  selectedDrillIds: string[];
  onChangeSelectedDrills: (ids: string[]) => void;
  pitchLogs: PitchLogEntry[];
  onLogPitches: (entry: Omit<PitchLogEntry, 'id'>) => void;
  onBack: () => void;
  onStartPitchingSession: (plan: {
    focus: string;
    pitchCap: number;
    drills: PitchingDrill[];
    totalThrows: number;
    totalMinutes: number;
  }) => void;
}

function PitchIcon({ icon, selected }: { icon: PitchingDrill['icon']; selected: boolean }) {
  const cls = 'w-5 h-5';
  const boxCls = selected
    ? 'bg-light-tertiary-container text-light-on-tertiary-container'
    : 'bg-light-surface-container-low text-light-on-surface';

  return (
    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${boxCls}`}>
      {icon === 'gesture' ? (
        <Hand className={cls} aria-hidden="true" />
      ) : icon === 'balance' ? (
        <PersonStanding className={cls} aria-hidden="true" />
      ) : icon === 'target' ? (
        <Target className={cls} aria-hidden="true" />
      ) : (
        <Wind className={cls} aria-hidden="true" />
      )}
    </div>
  );
}

export function PitchingDrillBuilder({
  playerAgeGroup,
  playerAge,
  selectedDrillIds,
  onChangeSelectedDrills,
  pitchLogs,
  onLogPitches,
  onBack,
  onStartPitchingSession,
}: PitchingDrillBuilderProps) {
  const ageSpec = resolveAgePitchSmartSpec(playerAgeGroup || playerAge);
  const defaultCap = ageSpec.capOptions[1] ?? ageSpec.capOptions[0] ?? 35;

  const [focus, setFocus] = useState<string>(PITCHING_FOCUS_OPTIONS[0]);
  const [pitchCap, setPitchCap] = useState<number>(defaultCap);
  const [logOpen, setLogOpen] = useState(false);
  const [logPitchesCount, setLogPitchesCount] = useState(Math.min(30, ageSpec.dailyMax));
  const [logContext, setLogContext] = useState<'bullpen' | 'game'>('game');
  const [logArmFeel, setLogArmFeel] = useState<'great' | 'normal' | 'tired'>('great');

  useEffect(() => {
    if (!ageSpec.capOptions.includes(pitchCap)) {
      setPitchCap(ageSpec.capOptions[1] ?? ageSpec.capOptions[0] ?? 35);
    }
    setLogPitchesCount((prev) => Math.min(prev, ageSpec.dailyMax));
  }, [ageSpec.ageGroup, ageSpec.capOptions, ageSpec.dailyMax, pitchCap]);

  const pitchStatus = computePitchSmartStatus(
    pitchLogs,
    toLocalDateKey(),
    playerAgeGroup || playerAge,
  );

  const selectedDrills = PITCHING_DRILLS.filter((d) => selectedDrillIds.includes(d.id));
  const totalMinutes = selectedDrills.reduce((sum, d) => sum + d.durationMin, 0);
  const totalThrows = selectedDrills.reduce((sum, d) => sum + d.throws, 0);
  const exceedsCap = totalThrows > pitchCap;

  const handleToggleDrill = (id: string) => {
    if (selectedDrillIds.includes(id)) {
      onChangeSelectedDrills(selectedDrillIds.filter((x) => x !== id));
    } else {
      onChangeSelectedDrills([...selectedDrillIds, id]);
    }
  };

  const handleReset = () => {
    setFocus(PITCHING_FOCUS_OPTIONS[0]);
    setPitchCap(defaultCap);
    onChangeSelectedDrills(
      PITCHING_DRILLS.filter((d) => d.defaultSelected).map((d) => d.id),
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
            牛棚热身设置
          </span>
          <h1 className="font-headline text-[20px] leading-[22px] font-extrabold text-light-on-surface truncate">
            投球技能训练生成器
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

      {/* Scrollable Builder Content */}
      <div className="flex-1 overflow-y-auto ios-scroll px-4 py-4 flex flex-col gap-5">
        {/* Pitching Banner */}
        <section aria-label="投球训练概览">
          <div className="rounded-[22px] bg-light-primary-container text-light-on-primary overflow-hidden">
            <div className="relative w-full h-36">
              <ResilientImage
                src={ASSETS.pitchingDrill}
                alt="少年投手在投手丘上保持高抬腿平衡姿势"
                fallbackTitle="投球技能训练生成器"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-light-primary-container via-light-primary-container/65 to-transparent" />
              <div className="absolute bottom-3.5 left-4 right-4 flex flex-col items-start gap-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-mono text-xs tabular-nums">
                  {ageSpec.ageRangeLabel} · 每日上限 {ageSpec.dailyMax} 球
                </span>
                <p className="text-sm text-light-on-primary text-balance">
                  {ageSpec.offspeedAdvice}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Pitch Smart Age-Adaptive Mandatory Rest Countdown Card */}
        <section aria-label="Pitch Smart 护臂休息倒计时" className="flex flex-col gap-2">
          <div
            className={`rounded-2xl border p-3.5 flex flex-col gap-2 ${
              pitchStatus.canPitchToday
                ? 'bg-[#EDF8F1] border-[#BBE5CB] text-[#115E30]'
                : 'bg-[#FFF2F0] border-[#F5C2C0] text-[#931F0E]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-title text-sm">
                <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{pitchStatus.statusHeadline}</span>
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0">
                {pitchStatus.nextEligibleDateLabel}
              </span>
            </div>
            <p className="text-xs leading-relaxed opacity-90">{pitchStatus.statusDetail}</p>
            <div className="pt-1 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] opacity-80 leading-snug">
                {ageSpec.restSummary}
              </span>
              <button
                type="button"
                onClick={() => setLogOpen((v) => !v)}
                className="px-2.5 py-1 rounded-full bg-white border border-black/10 text-light-on-surface text-[11px] font-medium shrink-0 active:scale-95"
              >
                {logOpen ? '收起记录' : '+ 记录球数'}
              </button>
            </div>
          </div>

          {logOpen ? (
            <div className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-title text-sm text-light-on-surface">
                  记录今日比赛 / 牛棚投球数
                </span>
                <span className="font-mono text-xs text-light-secondary tabular-nums">
                  需休 {getRequiredRestDaysForAge(logPitchesCount, ageSpec.ageGroup)} 天
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(['game', 'bullpen'] as const).map((ctx) => (
                  <button
                    key={ctx}
                    type="button"
                    onClick={() => setLogContext(ctx)}
                    className={`min-h-[36px] rounded-xl text-xs font-medium ${
                      logContext === ctx
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container text-light-on-surface-variant'
                    }`}
                  >
                    {ctx === 'game' ? '正式比赛投球' : '牛棚练习投球'}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-light-on-surface-variant">今日总球数</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLogPitchesCount((n) => Math.max(5, n - 5))}
                    className="w-8 h-8 rounded-full bg-light-surface-container text-sm font-mono"
                  >
                    -5
                  </button>
                  <span className="font-mono text-base font-bold text-light-on-surface w-14 text-center tabular-nums">
                    {logPitchesCount} 球
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setLogPitchesCount((n) => Math.min(ageSpec.dailyMax, n + 5))
                    }
                    className="w-8 h-8 rounded-full bg-light-surface-container text-sm font-mono"
                  >
                    +5
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'great', label: '手臂轻松' },
                  { id: 'normal', label: '正常疲劳' },
                  { id: 'tired', label: '略有酸胀' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLogArmFeel(opt.id as 'great' | 'normal' | 'tired')}
                    className={`min-h-[34px] rounded-xl text-xs ${
                      logArmFeel === opt.id
                        ? 'bg-light-tertiary-container text-light-on-tertiary-container font-medium'
                        : 'bg-light-surface-container text-light-on-surface-variant'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  onLogPitches({
                    dateKey: toLocalDateKey(),
                    pitches: logPitchesCount,
                    context: logContext,
                    armFeel: logArmFeel,
                    ageGroup: ageSpec.ageGroup,
                  });
                  setLogOpen(false);
                }}
                className="w-full min-h-[42px] rounded-full bg-light-primary text-light-on-primary text-xs font-medium active:scale-95 transition-transform"
              >
                保存球数并计算 {ageSpec.ageGroup} 护臂休息期
              </button>
            </div>
          ) : null}
        </section>

        {/* Step 1: Skill Focus */}
        <section aria-label="选择投球训练重点" className="flex flex-col gap-2">
          <h2 className="font-headline text-[22px] leading-[25px] font-bold text-light-on-surface">
            1. 训练重点
          </h2>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="训练重点">
            {PITCHING_FOCUS_OPTIONS.map((opt) => {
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

        {/* Step 2: Pitch Count Cap */}
        <section aria-label="选择投球数上限" className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-headline text-[22px] leading-[25px] font-bold text-light-on-surface">
              2. 投球上限
            </h2>
            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
              {ageSpec.ageGroup} 每日最多 {ageSpec.dailyMax} 球
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="投球上限">
            {ageSpec.capOptions.map((cap) => {
              const selected = pitchCap === cap;
              return (
                <button
                  key={cap}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setPitchCap(cap)}
                  className={`min-h-[42px] py-2 px-2.5 rounded-xl font-mono text-xs tabular-nums text-center transition-colors duration-150 whitespace-nowrap active:scale-95 ${
                    selected
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface'
                  }`}
                >
                  {cap} 球
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 3: Select Drills */}
        <section aria-label="选择投球训练项目" className="flex flex-col gap-2.5 pb-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-headline text-[22px] leading-[25px] font-bold text-light-on-surface">
              3. 选择训练动作
            </h2>
            <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
              已选 {selectedDrills.length} 项 · {totalThrows} 球
            </span>
          </div>

          {exceedsCap ? (
            <div
              role="alert"
              className="rounded-xl bg-light-error-container text-light-on-error-container px-3.5 py-2.5 flex items-start gap-2 text-xs leading-relaxed"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                累计 {totalThrows} 球已超过 {pitchCap} 球上限，建议减少 1 项或改用毛巾空挥保护手臂。
              </span>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            {PITCHING_DRILLS.map((drill) => {
              const selected = selectedDrillIds.includes(drill.id);
              return (
                <article
                  key={drill.id}
                  className={`rounded-2xl bg-light-surface-container-lowest border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                    selected ? 'border-light-primary' : 'border-light-outline-variant'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PitchIcon icon={drill.icon} selected={selected} />
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <h3 className="font-title text-[15px] text-light-on-surface">
                        {drill.title}
                      </h3>
                      <p className="text-xs text-light-on-surface-variant">
                        {drill.cue}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleDrill(drill.id)}
                    aria-label={selected ? `取消选择${drill.title}` : `添加${drill.title}`}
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
            <span className="text-[11px] text-light-on-surface-variant">训练方案</span>
            <span className="font-mono text-sm font-semibold text-light-on-surface tabular-nums">
              {selectedDrills.length} 项训练 · {totalMinutes} 分钟
            </span>
          </div>

          <button
            type="button"
            disabled={selectedDrills.length === 0}
            onClick={() =>
              onStartPitchingSession({
                focus,
                pitchCap,
                drills: selectedDrills,
                totalThrows,
                totalMinutes,
              })
            }
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-light-secondary-container text-light-on-secondary-container text-sm font-medium disabled:opacity-45 active:scale-95 transition-transform whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>开始投球训练</span>
          </button>
        </div>

        <div aria-hidden="true" className="hidden sm:flex justify-center pt-2.5">
          <span className="w-[132px] h-[4.5px] rounded-full bg-light-on-surface/85" />
        </div>
      </footer>
    </div>
  );
}
