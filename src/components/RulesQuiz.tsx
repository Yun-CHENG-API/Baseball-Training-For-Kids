import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  Crop,
  Eye,
  Footprints,
  Loader2,
  RefreshCw,
  Shuffle,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react';
import type { BaseballRule, RuleDifficulty, RuleQuizItem } from '../types';
import { ASSETS } from '../data/trainingData';
import {
  DIFFICULTY_META,
  RULE_LIBRARY_CATALOG,
  RULE_QUIZ_BANK,
  getNextCuratedRuleWave,
} from '../data/rulesLibrary';
import { ResilientImage } from './ResilientImage';
import { RuleDiagramSvg } from './RuleDiagramSvg';

interface RulesQuizProps {
  rules: BaseballRule[];
  onToggleMastered: (id: string) => void;
  onReplaceRulesWave: (nextRules: BaseballRule[]) => void;
  seenRuleIds: string[];
  waveNumber: number;
  totalMasteredLifetime: number;
}

const DIFFICULTY_ORDER: RuleDifficulty[] = ['beginner', 'intermediate', 'pro'];

const CATALOG_BY_ID = new Map(RULE_LIBRARY_CATALOG.map((r) => [r.id, r]));

const AI_QUIZZES_STORAGE_KEY = 'diamond_club_ai_quizzes_v1';
const LAST_QUIZ_ID_KEY = 'diamond_club_last_quiz_id_v1';

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function shuffleQuizOptions(quiz: RuleQuizItem): RuleQuizItem {
  const letters = ['A', 'B', 'C', 'D'];
  const shuffled = shuffleArray(quiz.options).map((opt, idx) => {
    const letter = letters[idx] ?? String(idx + 1);
    const bareText = opt.label.replace(/^[A-D][.、)\s]+/i, '').trim();
    return {
      ...opt,
      id: letter,
      label: `${letter}. ${bareText}`,
    };
  });
  return {
    ...quiz,
    options: shuffled,
  };
}

function loadStoredAiQuizzes(): RuleQuizItem[] {
  try {
    const raw = window.localStorage.getItem(AI_QUIZZES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RuleQuizItem[]).slice(-36) : [];
  } catch {
    return [];
  }
}

function buildShuffledQuizBank(extraQuizzes: RuleQuizItem[]): RuleQuizItem[] {
  let lastShownId = '';
  try {
    lastShownId = window.localStorage.getItem(LAST_QUIZ_ID_KEY) ?? '';
  } catch {
    // ignore storage errors
  }

  const dedupedMap = new Map<string, RuleQuizItem>();
  for (const q of [...RULE_QUIZ_BANK, ...extraQuizzes]) {
    dedupedMap.set(q.id, q);
  }
  const all = Array.from(dedupedMap.values());

  const result: RuleQuizItem[] = [];
  for (const level of DIFFICULTY_ORDER) {
    const levelItems = shuffleArray(
      all.filter((q) => q.difficulty === level),
    ).map(shuffleQuizOptions);

    // Guarantee the first card after a page refresh is never the exact same question as last time
    if (levelItems.length > 1 && levelItems[0].id === lastShownId) {
      const swapIdx = 1 + Math.floor(Math.random() * (levelItems.length - 1));
      const tmp = levelItems[0];
      levelItems[0] = levelItems[swapIdx];
      levelItems[swapIdx] = tmp;
    }
    result.push(...levelItems);
  }
  return result;
}

function RuleIcon({
  icon,
  mastered,
}: {
  icon: BaseballRule['icon'];
  mastered: boolean;
}) {
  const cls = 'w-5 h-5';
  const boxCls = mastered
    ? 'bg-light-tertiary-container text-light-on-tertiary-container'
    : 'bg-light-surface-container-low text-light-on-surface';

  return (
    <div
      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${boxCls}`}
    >
      {icon === 'check' ? (
        <CheckCircle2 className={cls} aria-hidden="true" />
      ) : icon === 'sprint' ? (
        <Footprints className={cls} aria-hidden="true" />
      ) : icon === 'zone' ? (
        <Crop className={cls} aria-hidden="true" />
      ) : (
        <Target className={cls} aria-hidden="true" />
      )}
    </div>
  );
}

export function RulesQuiz({
  rules,
  onToggleMastered,
  onReplaceRulesWave,
  seenRuleIds,
  waveNumber,
  totalMasteredLifetime,
}: RulesQuizProps) {
  const [difficulty, setDifficulty] = useState<RuleDifficulty>('beginner');
  const [aiQuizzes, setAiQuizzes] = useState<RuleQuizItem[]>(() =>
    loadStoredAiQuizzes(),
  );
  const [quizBank, setQuizBank] = useState<RuleQuizItem[]>(() =>
    buildShuffledQuizBank(loadStoredAiQuizzes()),
  );
  const [quizIndexByLevel, setQuizIndexByLevel] = useState<
    Record<RuleDifficulty, number>
  >({
    beginner: 0,
    intermediate: 0,
    pro: 0,
  });
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [showDiagramEarly, setShowDiagramEarly] = useState(false);
  const [solvedQuizIds, setSolvedQuizIds] = useState<string[]>([]);
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState(false);
  const [quizStatusMsg, setQuizStatusMsg] = useState<string | null>(null);

  const [activeCategory, setActiveCategory] = useState<
    'all' | 'baserunning' | 'pitching'
  >('all');
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(
    rules[0]?.id ?? null,
  );
  const [isRefreshingRules, setIsRefreshingRules] = useState(false);
  const [ruleRefreshNotice, setRuleRefreshNotice] = useState<string | null>(
    null,
  );

  const quizzesForLevel = useMemo(
    () => quizBank.filter((q) => q.difficulty === difficulty),
    [quizBank, difficulty],
  );

  const currentQuizIndex =
    quizzesForLevel.length > 0
      ? quizIndexByLevel[difficulty] % quizzesForLevel.length
      : 0;
  const currentQuiz = quizzesForLevel[currentQuizIndex] ?? quizBank[0];

  useEffect(() => {
    if (!currentQuiz) return;
    try {
      window.localStorage.setItem(LAST_QUIZ_ID_KEY, currentQuiz.id);
    } catch {
      // ignore storage errors
    }
  }, [currentQuiz]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        AI_QUIZZES_STORAGE_KEY,
        JSON.stringify(aiQuizzes.slice(-36)),
      );
    } catch {
      // ignore storage errors
    }
  }, [aiQuizzes]);

  const selectedOption = currentQuiz?.options.find(
    (o) => o.id === selectedOptionId,
  );

  const solvedInCurrentLevel = useMemo(() => {
    const solvedSet = new Set(solvedQuizIds);
    return quizzesForLevel.filter((q) => solvedSet.has(q.id)).length;
  }, [quizzesForLevel, solvedQuizIds]);

  const currentWaveMastered = rules.filter((r) => r.mastered).length;
  const allCurrentWaveMastered =
    rules.length > 0 && currentWaveMastered === rules.length;

  const remainingCuratedCount = useMemo(() => {
    const seen = new Set([...seenRuleIds, ...rules.map((r) => r.id)]);
    return RULE_LIBRARY_CATALOG.filter((r) => !seen.has(r.id)).length;
  }, [seenRuleIds, rules]);

  const filteredRules = useMemo(() => {
    if (activeCategory === 'all') return rules;
    return rules.filter((r) => r.category === activeCategory);
  }, [rules, activeCategory]);

  const handleSelectDifficulty = (nextDiff: RuleDifficulty) => {
    setDifficulty(nextDiff);
    setSelectedOptionId(null);
    setShowDiagramEarly(false);
    setQuizStatusMsg(null);
  };

  const handlePickOption = (optId: string) => {
    if (!currentQuiz) return;
    setSelectedOptionId(optId);
    const chosen = currentQuiz.options.find((o) => o.id === optId);
    if (chosen?.isCorrect) {
      setSolvedQuizIds((prev) =>
        prev.includes(currentQuiz.id) ? prev : [...prev, currentQuiz.id],
      );
    }
  };

  const handleNextQuiz = () => {
    if (quizzesForLevel.length === 0) return;
    setSelectedOptionId(null);
    setShowDiagramEarly(false);
    setQuizStatusMsg(null);

    const nextIdx = quizIndexByLevel[difficulty] + 1;
    if (nextIdx >= quizzesForLevel.length) {
      // Finished the current shuffled round: reshuffle this difficulty with fresh option order!
      const lastId = currentQuiz?.id;
      setQuizBank((prev) => {
        const others = prev.filter((q) => q.difficulty !== difficulty);
        const reshuffled = shuffleArray(
          prev.filter((q) => q.difficulty === difficulty),
        ).map(shuffleQuizOptions);
        if (reshuffled.length > 1 && reshuffled[0].id === lastId) {
          const tmp = reshuffled[0];
          reshuffled[0] = reshuffled[1];
          reshuffled[1] = tmp;
        }
        return [...others, ...reshuffled];
      });
      setQuizIndexByLevel((prev) => ({
        ...prev,
        [difficulty]: 0,
      }));
      setQuizStatusMsg('本轮题目已完成，已为你随机洗牌并打乱选项顺序！');
      return;
    }

    setQuizIndexByLevel((prev) => ({
      ...prev,
      [difficulty]: nextIdx,
    }));
  };

  const handleRandomJumpQuiz = () => {
    if (quizzesForLevel.length <= 1) return;
    setSelectedOptionId(null);
    setShowDiagramEarly(false);
    setQuizStatusMsg(null);

    const solvedSet = new Set(solvedQuizIds);
    const candidates = quizzesForLevel
      .map((q, idx) => ({ q, idx }))
      .filter(({ idx }) => idx !== currentQuizIndex);

    // Prioritize unsolved questions first for fresher random picks
    const unsolvedCandidates = candidates.filter(
      ({ q }) => !solvedSet.has(q.id),
    );
    const pool = unsolvedCandidates.length > 0 ? unsolvedCandidates : candidates;
    const picked = pool[Math.floor(Math.random() * pool.length)];

    // Also reshuffle option order of the picked question so kids don't memorize A/B/C
    setQuizBank((prev) =>
      prev.map((q) => (q.id === picked.q.id ? shuffleQuizOptions(q) : q)),
    );
    setQuizIndexByLevel((prev) => ({
      ...prev,
      [difficulty]: picked.idx,
    }));
  };

  const handleGenerateMoreQuizzes = async () => {
    if (isGeneratingQuiz) return;
    setIsGeneratingQuiz(true);
    setQuizStatusMsg(null);

    try {
      const excludeTitles = quizBank
        .filter((q) => q.difficulty === difficulty)
        .map((q) => q.questionTitle);

      const res = await fetch('/api/generate-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'quiz',
          difficulty,
          excludeTitles,
        }),
      });
      const data = (await res.json()) as {
        quizzes?: RuleQuizItem[];
        error?: string;
      };

      if (!res.ok || !Array.isArray(data.quizzes) || data.quizzes.length === 0) {
        throw new Error(data.error || 'AI 出题暂时不可用，请先复习当前题库。');
      }

      const freshShuffled = data.quizzes.map(shuffleQuizOptions);
      const prevCount = quizzesForLevel.length;
      setAiQuizzes((prev) => [...prev, ...freshShuffled].slice(-36));
      setQuizBank((prev) => [...prev, ...freshShuffled]);
      setQuizIndexByLevel((prev) => ({
        ...prev,
        [difficulty]: prevCount,
      }));
      setSelectedOptionId(null);
      setShowDiagramEarly(false);
      setQuizStatusMsg(
        `已为「${DIFFICULTY_META[difficulty].label}」难度新增并保存 ${freshShuffled.length} 道带矢量图解的新题！`,
      );
    } catch (err) {
      setQuizStatusMsg(
        err instanceof Error
          ? err.message
          : '网络开小差了，稍后再试试生成新题。',
      );
    } finally {
      setIsGeneratingQuiz(false);
    }
  };

  const handleRefreshNextRulesWave = async () => {
    if (isRefreshingRules) return;
    setIsRefreshingRules(true);
    setRuleRefreshNotice(null);

    try {
      const mergedSeen = Array.from(
        new Set([...seenRuleIds, ...rules.map((r) => r.id)]),
      );
      const nextCurated = getNextCuratedRuleWave(mergedSeen, 6);

      if (nextCurated.length > 0) {
        onReplaceRulesWave(nextCurated);
        setActiveCategory('all');
        setExpandedRuleId(nextCurated[0]?.id ?? null);
        setRuleRefreshNotice(
          `已解锁第 ${waveNumber + 1} 批共 ${nextCurated.length} 条图解新规则！`,
        );
        return;
      }

      // All 24 curated rules completed — ask Gemini AI for a fresh wave of 6 rules with vector diagrams
      const excludeTitles = [
        ...RULE_LIBRARY_CATALOG.map((r) => r.title),
        ...rules.map((r) => r.title),
      ];
      const res = await fetch('/api/generate-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'rules',
          excludeTitles,
        }),
      });
      const data = (await res.json()) as {
        rules?: BaseballRule[];
        error?: string;
      };

      if (res.ok && Array.isArray(data.rules) && data.rules.length > 0) {
        onReplaceRulesWave(data.rules);
        setActiveCategory('all');
        setExpandedRuleId(data.rules[0]?.id ?? null);
        setRuleRefreshNotice(
          `AI 教练已为你定制第 ${waveNumber + 1} 批 ${data.rules.length} 条全新规则！`,
        );
        return;
      }

      // Graceful offline fallback: pick a shuffled review wave of 6 rules from the 24-rule catalog
      const currentIdSet = new Set(rules.map((r) => r.id));
      const pool = RULE_LIBRARY_CATALOG.filter((r) => !currentIdSet.has(r.id));
      const shuffled = [...(pool.length >= 6 ? pool : RULE_LIBRARY_CATALOG)]
        .sort(() => Math.random() - 0.5)
        .slice(0, 6)
        .map((r) => ({ ...r, mastered: false }));

      onReplaceRulesWave(shuffled);
      setActiveCategory('all');
      setExpandedRuleId(shuffled[0]?.id ?? null);
      setRuleRefreshNotice(
        '精选 24 条规则已全部通关！当前为你随机组卷 6 条规则巩固复习。',
      );
    } catch {
      const currentIdSet = new Set(rules.map((r) => r.id));
      const pool = RULE_LIBRARY_CATALOG.filter((r) => !currentIdSet.has(r.id));
      const reviewWave = (pool.length >= 6 ? pool : RULE_LIBRARY_CATALOG)
        .slice(0, 6)
        .map((r) => ({ ...r, mastered: false }));
      onReplaceRulesWave(reviewWave);
      setActiveCategory('all');
      setExpandedRuleId(reviewWave[0]?.id ?? null);
      setRuleRefreshNotice('网络暂时不可用，已切换为 6 条精选规则巩固练习。');
    } finally {
      setIsRefreshingRules(false);
    }
  };

  const activeMeta = DIFFICULTY_META[difficulty];
  const isLastInLevel = currentQuizIndex === quizzesForLevel.length - 1;

  return (
    <div className="flex flex-col gap-6">
      {/* Section 1: 3-Tier Difficulty Rule Quiz with Vector Diagram Explanations */}
      <section aria-label="分级规则挑战">
        <article className="rounded-[24px] bg-light-primary-container text-light-on-primary overflow-hidden flex flex-col">
          {/* Header Banner */}
          <div className="relative w-full h-36">
            <ResilientImage
              src={ASSETS.rulesDiamond}
              alt="阳光下的棒球内野钻石场地"
              fallbackTitle="棒球规则挑战"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-light-primary-container via-light-primary-container/75 to-transparent" />
            <div className="absolute top-3 left-4 right-4 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-sm text-white text-[11px] font-medium">
                <span>{activeMeta.label}级</span>
                <span className="opacity-60">·</span>
                <span className="opacity-90">{activeMeta.subtitle}</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-sm text-emerald-300 font-mono text-[11px] tabular-nums">
                <Award className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  答对 {solvedInCurrentLevel}/{quizzesForLevel.length}
                </span>
              </span>
            </div>

            <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
              <div className="flex flex-col items-start gap-1 min-w-0">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-mono text-[11px] tabular-nums">
                  {currentQuiz.badge}
                </span>
                <h2 className="font-headline text-[23px] leading-[27px] font-extrabold text-light-on-primary text-balance">
                  {currentQuiz.questionTitle}
                </h2>
              </div>
              <span className="font-mono text-xs text-light-on-primary/80 tabular-nums shrink-0">
                {currentQuizIndex + 1}/{quizzesForLevel.length}
              </span>
            </div>
          </div>

          <div className="p-4 flex flex-col gap-3">
            {/* 3-Tier Difficulty Selector */}
            <div
              role="tablist"
              aria-label="选择题目难度"
              className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-white/10"
            >
              {DIFFICULTY_ORDER.map((level) => {
                const meta = DIFFICULTY_META[level];
                const isSelected = difficulty === level;
                const count = quizBank.filter(
                  (q) => q.difficulty === level,
                ).length;

                return (
                  <button
                    key={level}
                    role="tab"
                    type="button"
                    aria-selected={isSelected}
                    onClick={() => handleSelectDifficulty(level)}
                    className={`min-h-[42px] rounded-xl px-2 py-1.5 flex flex-col items-center justify-center transition-all ${
                      isSelected
                        ? `${meta.pillActive} shadow-sm`
                        : 'text-white/75 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-xs font-bold leading-tight">
                      {meta.label}
                    </span>
                    <span className="text-[10px] opacity-85 leading-tight mt-0.5 tabular-nums">
                      {count} 题
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Scenario Text */}
            <p className="text-sm text-light-on-primary text-pretty leading-relaxed">
              {currentQuiz.scenario}
            </p>

            {/* Answer Choices */}
            <div
              className="flex flex-col gap-2"
              role="radiogroup"
              aria-label="规则选项"
            >
              {currentQuiz.options.map((opt) => {
                const isPicked = selectedOptionId === opt.id;
                const revealCorrect =
                  Boolean(selectedOptionId) && opt.isCorrect;

                let optStyle =
                  'bg-white/10 border-white/20 text-light-on-primary';

                if (isPicked) {
                  optStyle = opt.isCorrect
                    ? 'bg-[#16A34A] border-[#4ADE80] text-white'
                    : 'bg-[#D97706] border-[#FCD34D] text-white';
                } else if (revealCorrect) {
                  optStyle =
                    'bg-[#16A34A]/35 border-[#4ADE80]/80 text-white';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={isPicked}
                    onClick={() => handlePickOption(opt.id)}
                    className={`min-h-[44px] text-left px-3.5 py-2.5 rounded-xl border text-sm active:scale-[0.99] transition-all flex items-center justify-between gap-2 ${optStyle}`}
                  >
                    <span className="leading-snug">{opt.label}</span>
                    {isPicked ? (
                      opt.isCorrect ? (
                        <CheckCircle2
                          className="w-4 h-4 shrink-0 text-white"
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle
                          className="w-4 h-4 shrink-0 text-white"
                          aria-hidden="true"
                        />
                      )
                    ) : revealCorrect ? (
                      <CheckCircle2
                        className="w-4 h-4 shrink-0 text-emerald-300"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Pre-answer optional diagram peek & random switch */}
            {!selectedOption ? (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowDiagramEarly((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs text-white/75 hover:text-white transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {showDiagramEarly ? '收起图解提示' : '文字太难？先看矢量图解'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleRandomJumpQuiz}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-xs text-white/90 hover:bg-white/15 active:scale-95 transition-all"
                >
                  <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>随机换一题</span>
                </button>
              </div>
            ) : null}

            {!selectedOption && showDiagramEarly ? (
              <RuleDiagramSvg spec={currentQuiz.diagram} darkSurface />
            ) : null}

            {/* Answer Feedback + Vector Diagram Demonstration */}
            {selectedOption ? (
              <div className="pt-1 flex flex-col gap-3">
                <div
                  role="status"
                  className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed text-pretty border ${
                    selectedOption.isCorrect
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-100'
                      : 'bg-amber-500/20 border-amber-300/40 text-amber-100'
                  }`}
                >
                  {selectedOption.isCorrect
                    ? currentQuiz.correctFeedback
                    : currentQuiz.wrongFeedback}
                </div>

                {/* Kid-friendly SVG Vector Diagram demonstrating the answer */}
                <RuleDiagramSvg spec={currentQuiz.diagram} darkSurface />

                {/* Next Question & Endless AI Question Generator Controls */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleNextQuiz}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-light-primary-container text-xs font-bold active:scale-95 transition-transform"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isLastInLevel ? '重新刷本级题目' : '下一题'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleGenerateMoreQuizzes()}
                    disabled={isGeneratingQuiz}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 border border-white/25 text-light-on-primary text-xs font-medium active:scale-95 transition-transform disabled:opacity-60"
                  >
                    {isGeneratingQuiz ? (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isGeneratingQuiz
                        ? 'AI 正在出新题...'
                        : `刷新 3 道「${activeMeta.label}」新题`}
                    </span>
                  </button>
                </div>
              </div>
            ) : null}

            {quizStatusMsg ? (
              <p className="text-[11px] text-emerald-200 leading-snug">
                {quizStatusMsg}
              </p>
            ) : null}
          </div>
        </article>
      </section>

      {/* Section 2: Continuous-Refresh Rule Library with SVG Vector Diagrams */}
      <section aria-label="棒球规则图解" className="flex flex-col gap-3.5">
        <div className="flex items-end justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <h2 className="font-headline text-[24px] leading-[28px] font-extrabold text-light-on-surface">
                必学规则库
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-surface-container-high text-light-on-surface-variant font-mono text-[11px] font-semibold tabular-nums">
                第 {waveNumber} 批
              </span>
            </div>
            <p className="text-xs text-light-on-surface-variant">
              点开任意规则即可查看矢量图解，全部掌握后可解锁新一批规则
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="block font-mono text-xs font-semibold text-light-on-surface tabular-nums">
              本批 {currentWaveMastered}/{rules.length}
            </span>
            {totalMasteredLifetime > currentWaveMastered ? (
              <span className="block font-mono text-[11px] text-[#16A34A] tabular-nums">
                累计 {totalMasteredLifetime} 条
              </span>
            ) : null}
          </div>
        </div>

        {/* Celebration Unlock Banner when all rules in current wave are mastered */}
        {allCurrentWaveMastered ? (
          <div className="rounded-2xl bg-[#E6F6EC] border border-[#16A34A]/35 p-4 flex flex-col gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <h3 className="font-title text-[15px] font-bold text-[#0D6E36]">
                  太棒了！第 {waveNumber} 批规则已全部掌握
                </h3>
                <p className="text-xs text-[#115E30] leading-relaxed">
                  {remainingCuratedCount > 0
                    ? `进阶图解库还有 ${remainingCuratedCount} 条精选规则等你挑战，点击立刻解锁下一批！`
                    : '24 条精选图解规则已全部通关！现在可以由 AI 棒球教练继续为你生成全新的图解规则。'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRefreshNextRulesWave()}
              disabled={isRefreshingRules}
              className="w-full min-h-[44px] rounded-xl bg-[#16A34A] text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-65"
            >
              {isRefreshingRules ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {isRefreshingRules
                  ? '正在准备下一批规则...'
                  : '解锁下一批 6 条新规则'}
              </span>
            </button>
          </div>
        ) : null}

        {ruleRefreshNotice ? (
          <div
            role="status"
            className="rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2.5 text-xs text-light-on-surface flex items-center gap-2"
          >
            <Sparkles
              className="w-4 h-4 text-light-secondary shrink-0"
              aria-hidden="true"
            />
            <span>{ruleRefreshNotice}</span>
          </div>
        ) : null}

        {/* Category Filter Pills */}
        <div className="w-full flex flex-col gap-3">
          <div
            role="tablist"
            aria-label="规则分类"
            className="inline-flex self-start p-1 rounded-full bg-light-surface-container-high gap-1"
          >
            {(
              [
                { id: 'all', label: `全部 (${rules.length})` },
                { id: 'baserunning', label: '跑垒与出局' },
                { id: 'pitching', label: '好坏球判罚' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={activeCategory === tab.id}
                onClick={() => setActiveCategory(tab.id)}
                className={`min-h-[36px] px-4 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                  activeCategory === tab.id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Rule Cards List */}
          <div role="tabpanel" className="flex flex-col gap-2.5">
            {filteredRules.map((rule) => {
              const expanded = expandedRuleId === rule.id;
              const catalogMatch = CATALOG_BY_ID.get(rule.id);
              const resolvedDifficulty: RuleDifficulty =
                rule.difficulty ?? catalogMatch?.difficulty ?? 'beginner';
              const diffMeta = DIFFICULTY_META[resolvedDifficulty];
              const resolvedDiagram = rule.diagram ?? catalogMatch?.diagram;

              return (
                <article
                  key={rule.id}
                  className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRuleId(expanded ? null : rule.id)
                      }
                      aria-expanded={expanded}
                      className="flex-1 text-left flex items-start gap-3 min-w-0"
                    >
                      <RuleIcon icon={rule.icon} mastered={rule.mastered} />
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <h3 className="font-title text-[15px] text-light-on-surface">
                            {rule.title}
                          </h3>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${diffMeta.badgeBg} ${diffMeta.badgeText}`}
                          >
                            {diffMeta.label}
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 text-light-outline transition-transform shrink-0 ${
                              expanded ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </div>
                        <p className="text-xs text-light-on-surface-variant text-pretty leading-relaxed">
                          {rule.summary}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleMastered(rule.id)}
                      aria-label={
                        rule.mastered
                          ? `${rule.title}已掌握，点击取消`
                          : `标记${rule.title}已掌握`
                      }
                      aria-pressed={rule.mastered}
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 active:scale-90 transition-all ${
                        rule.mastered
                          ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                          : 'border border-light-outline-variant text-light-on-surface-variant'
                      }`}
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  {expanded ? (
                    <div className="pt-2.5 border-t border-light-outline-variant/60 flex flex-col gap-2.5">
                      <p className="text-xs text-light-on-surface-variant leading-relaxed">
                        <span className="font-semibold text-light-on-surface">
                          实战情景：
                        </span>
                        {rule.example}
                      </p>
                      {resolvedDiagram ? (
                        <RuleDiagramSvg spec={resolvedDiagram} compact />
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>

          {/* Always-available Refresh Next Wave Button */}
          {!allCurrentWaveMastered ? (
            <button
              type="button"
              onClick={() => void handleRefreshNextRulesWave()}
              disabled={isRefreshingRules}
              className="mt-1 w-full min-h-[44px] rounded-2xl border border-dashed border-light-outline-variant bg-light-surface-container-low/70 text-light-on-surface text-xs font-semibold flex items-center justify-center gap-2 active:scale-[0.99] transition-transform disabled:opacity-60"
            >
              {isRefreshingRules ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {isRefreshingRules
                  ? '正在刷新下一批规则...'
                  : remainingCuratedCount > 0
                    ? `换一批新规则（还有 ${remainingCuratedCount} 条精选 + AI 无限扩展）`
                    : '由 AI 教练生成下一批 6 条新规则'}
              </span>
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}
