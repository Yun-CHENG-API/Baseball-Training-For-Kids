import { useEffect, useState } from 'react';
import { Check, ClipboardCheck, Lock, RotateCcw, Ruler, X } from 'lucide-react';
import type { PlayerBaseStats, PlayerStatKey } from '../types';
import {
  ABILITY_STANDARDS_BY_AGE,
  AGE_GROUP_LABELS,
  computeScoreFromMeasurement,
  estimateQuickOvrFromBaseStats,
  getAbilityTierLabel,
  resolveAgeStandardGroup,
  type AgeStandardGroup,
} from '../data/abilityStandards';
import { getPesStatColor } from '../utils/playerRatings';

interface AbilityStandardAssessorProps {
  ageGroup: string;
  age: number;
  currentBaseStats: PlayerBaseStats;
  manualLocked: boolean;
  onApplyBaseStats: (
    nextBaseStats: PlayerBaseStats,
    options: { lockManualAfterApply: boolean; evaluatedGroup: AgeStandardGroup },
  ) => void;
  onClose: () => void;
}

const STAT_ORDER: readonly PlayerStatKey[] = [
  'contact',
  'power',
  'control',
  'fielding',
  'speed',
  'stamina',
];

const AGE_GROUPS: readonly AgeStandardGroup[] = ['U8', 'U10', 'U12', 'U14'];

export function AbilityStandardAssessor({
  ageGroup,
  age,
  currentBaseStats,
  manualLocked,
  onApplyBaseStats,
  onClose,
}: AbilityStandardAssessorProps) {
  const defaultGroup = resolveAgeStandardGroup(ageGroup, age);
  const [selectedGroup, setSelectedGroup] =
    useState<AgeStandardGroup>(defaultGroup);
  const [draftStats, setDraftStats] = useState<PlayerBaseStats>({
    ...currentBaseStats,
  });
  const [rawMeasurements, setRawMeasurements] = useState<
    Partial<Record<PlayerStatKey, string>>
  >({});
  const [activeStatKey, setActiveStatKey] = useState<PlayerStatKey>('contact');
  const [lockAfterApply, setLockAfterApply] = useState<boolean>(
    manualLocked || true,
  );

  useEffect(() => {
    setSelectedGroup(resolveAgeStandardGroup(ageGroup, age));
  }, [ageGroup, age]);

  const standard = ABILITY_STANDARDS_BY_AGE[selectedGroup];
  const activeCriterion = standard.criteria[activeStatKey];
  const activeScore = draftStats[activeStatKey];
  const activePalette = getPesStatColor(activeScore);
  const activeTier = getAbilityTierLabel(activeScore);

  const currentOvr = estimateQuickOvrFromBaseStats(currentBaseStats);
  const nextOvr = estimateQuickOvrFromBaseStats(draftStats);

  const handleSelectLevel = (key: PlayerStatKey, score: number) => {
    setDraftStats((prev) => ({ ...prev, [key]: score }));
    setRawMeasurements((prev) => {
      if (prev[key] === undefined) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleMeasurementChange = (key: PlayerStatKey, raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    setRawMeasurements((prev) => ({ ...prev, [key]: cleaned }));
    const parsed = Number(cleaned);
    if (cleaned !== '' && Number.isFinite(parsed)) {
      const criterion = standard.criteria[key];
      const computed = computeScoreFromMeasurement(
        parsed,
        criterion.metricInput,
      );
      setDraftStats((prev) => ({ ...prev, [key]: computed }));
    }
  };

  const handleFillAgeBaseline = () => {
    setDraftStats({
      contact: standard.benchmarkScore,
      power: standard.benchmarkScore,
      control: standard.benchmarkScore,
      fielding: standard.benchmarkScore,
      speed: standard.benchmarkScore,
      stamina: standard.benchmarkScore,
    });
    setRawMeasurements({});
  };

  const activeIdx = STAT_ORDER.indexOf(activeStatKey);

  return (
    <div className="rounded-2xl bg-[#F8FAFC] border border-[#CBD5E1] p-3.5 space-y-3.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[#0F1C34]">
            <ClipboardCheck className="w-4 h-4 text-[#12803E] shrink-0" aria-hidden="true" />
            <h4 className="font-headline text-[13px] font-extrabold tracking-tight">
              家长实测 · 按年龄标准定级
            </h4>
          </div>
          <p className="text-[11px] text-[#475569] mt-0.5 leading-snug">
            {standard.ageRangeLabel} · {standard.referenceNote}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="收起年龄标准测评"
          className="w-8 h-8 rounded-full bg-white border border-[#E2E8F0] text-[#475569] inline-flex items-center justify-center shrink-0 active:scale-95 transition-transform"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Age Group Segmented Selector + Baseline Quick Fill */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          role="tablist"
          aria-label="选择测评年龄组别"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-[#E2E8F0]"
        >
          {AGE_GROUPS.map((grp) => {
            const active = selectedGroup === grp;
            return (
              <button
                key={grp}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedGroup(grp)}
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#0F1C34] text-white'
                    : 'text-[#475569] hover:text-[#0F1C34]'
                }`}
              >
                {grp}
                <span className="ml-0.5 font-normal opacity-75">
                  {AGE_GROUP_LABELS[grp].ages.replace('岁', '')}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleFillAgeBaseline}
          className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#CBD5E1] text-[11px] font-semibold text-[#1C2D4A] inline-flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 transition-transform"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>全项设为同龄达标 ({standard.benchmarkScore})</span>
        </button>
      </div>

      {/* 6-Dimension Compact Stepper Tabs */}
      <div className="grid grid-cols-3 gap-1.5">
        {STAT_ORDER.map((key) => {
          const item = standard.criteria[key];
          const val = draftStats[key];
          const isActive = activeStatKey === key;
          const color = getPesStatColor(val);
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveStatKey(key)}
              className={`min-h-[46px] px-2.5 py-1.5 rounded-xl border text-left transition-colors ${
                isActive
                  ? 'bg-[#0F1C34] text-white border-[#0F1C34]'
                  : 'bg-white text-[#1C2D4A] border-[#E2E8F0] hover:border-[#94A3B8]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold truncate">
                  {item.label}
                </span>
                <span
                  className={`font-mono text-[13px] font-extrabold tabular-nums ${
                    isActive ? 'text-[#F5B942]' : color.text
                  }`}
                >
                  {val}
                </span>
              </div>
              <div
                className={`text-[10px] truncate mt-0.5 ${
                  isActive ? 'text-white/75' : 'text-[#64748B]'
                }`}
              >
                {getAbilityTierLabel(val).label}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Dimension Test Rubric & Real-Measurement Input */}
      <div className="rounded-xl bg-white border border-[#E2E8F0] p-3 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[13px] font-extrabold text-[#0F1C34]">
              <span>
                {activeIdx + 1}. {activeCriterion.label}
              </span>
              <span className="text-[#94A3B8]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#64748B]">
                {activeCriterion.enLabel}
              </span>
            </div>
            <p className="text-[11px] font-semibold text-[#12803E] mt-0.5">
              测试方法：{activeCriterion.testMethod}
            </p>
            <p className="text-[10px] text-[#64748B] mt-0.5 leading-snug">
              {activeCriterion.equipmentHint}
            </p>
          </div>
          <div className="text-right shrink-0">
            <div
              className={`font-mono text-lg font-extrabold leading-none tabular-nums ${activePalette.text}`}
            >
              {activeScore}
            </div>
            <div className={`text-[10px] font-semibold mt-0.5 ${activeTier.toneClass}`}>
              {activeTier.label}
            </div>
          </div>
        </div>

        {/* Optional Direct Field Measurement Calculator */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9]">
          <label
            htmlFor={`measure-${activeStatKey}`}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-[#334155] min-w-0"
          >
            <Ruler className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
            <span className="truncate">
              实测直算（{activeCriterion.metricInput.label}）
            </span>
          </label>
          <div className="flex items-center gap-1.5 shrink-0">
            <input
              id={`measure-${activeStatKey}`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={activeCriterion.metricInput.placeholder}
              value={rawMeasurements[activeStatKey] ?? ''}
              onChange={(e) =>
                handleMeasurementChange(activeStatKey, e.target.value)
              }
              className="w-20 h-9 px-2 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] font-mono text-xs font-bold text-center text-[#0F1C34] tabular-nums focus:outline-none focus:border-[#12803E]"
            />
            <span className="text-[11px] font-medium text-[#64748B] w-5">
              {activeCriterion.metricInput.unit}
            </span>
          </div>
        </div>

        {/* 5 Concrete Age-Calibrated Tiers */}
        <div className="space-y-1.5">
          {activeCriterion.levels.map((lvl) => {
            const isSelected =
              activeTier.nearestLevelId === lvl.id &&
              Math.abs(activeScore - lvl.score) <= 5;
            const isExactBenchmark = lvl.id === 'standard';
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => handleSelectLevel(activeStatKey, lvl.score)}
                className={`w-full min-h-[46px] px-3 py-2 rounded-xl border text-left transition-colors flex items-center justify-between gap-2.5 ${
                  isSelected
                    ? 'bg-[#EDF8F1] border-[#16A34A] text-[#0F1C34]'
                    : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#1E293B] hover:border-[#CBD5E1]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap text-[12px]">
                    <span className="font-bold">{lvl.label}</span>
                    <span className="text-[#94A3B8]" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono font-bold text-[#12803E] tabular-nums">
                      {lvl.metric}
                    </span>
                    {isExactBenchmark ? (
                      <span className="text-[10px] font-semibold text-[#B45309]">
                        （{selectedGroup} 基准）
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[10px] text-[#64748B] mt-0.5 leading-snug">
                    {lvl.detail}
                  </p>
                </div>
                <span
                  className={`font-mono text-[13px] font-extrabold tabular-nums shrink-0 ${
                    isSelected ? 'text-[#12803E]' : 'text-[#475569]'
                  }`}
                >
                  {lvl.score}
                </span>
              </button>
            );
          })}
        </div>

        {/* Next Dimension Convenience Button */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[10px] text-[#64748B] font-mono tabular-nums">
            进度 {activeIdx + 1} / 6 项
          </span>
          <div className="flex items-center gap-1.5">
            {activeIdx > 0 ? (
              <button
                type="button"
                onClick={() => setActiveStatKey(STAT_ORDER[activeIdx - 1])}
                className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[11px] font-semibold text-[#334155]"
              >
                上一项
              </button>
            ) : null}
            {activeIdx < STAT_ORDER.length - 1 ? (
              <button
                type="button"
                onClick={() => setActiveStatKey(STAT_ORDER[activeIdx + 1])}
                className="min-h-[34px] px-3 rounded-lg bg-[#1C2D4A] text-white text-[11px] font-semibold"
              >
                下一项：{standard.criteria[STAT_ORDER[activeIdx + 1]].label}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Parent Anti-Tamper Lock Option + Apply CTA */}
      <div className="space-y-2.5 pt-1">
        <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-[#E2E8F0] cursor-pointer">
          <span className="flex items-center gap-2 text-[11px] font-semibold text-[#334155]">
            <Lock className="w-3.5 h-3.5 text-[#1C2D4A] shrink-0" aria-hidden="true" />
            <span>写入后锁定手动滑块（防止小朋友随意乱拉，训练加成仍自动增长）</span>
          </span>
          <input
            type="checkbox"
            checked={lockAfterApply}
            onChange={(e) => setLockAfterApply(e.target.checked)}
            className="w-4 h-4 accent-[#12803E] shrink-0"
          />
        </label>

        <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-[#475569]">
          <span>基础均值预览</span>
          <span className="font-mono font-bold text-[#0F1C34] tabular-nums">
            当前 {currentOvr} → 测评 {nextOvr}（{selectedGroup} 同龄线 {standard.benchmarkScore}）
          </span>
        </div>

        <button
          type="button"
          onClick={() =>
            onApplyBaseStats(draftStats, {
              lockManualAfterApply: lockAfterApply,
              evaluatedGroup: selectedGroup,
            })
          }
          className="w-full min-h-[46px] rounded-xl bg-[#16A34A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98] transition-transform"
        >
          <Check className="w-4 h-4" aria-hidden="true" />
          <span>按 {selectedGroup} 标准写入 6 项基础能力</span>
        </button>
      </div>
    </div>
  );
}
