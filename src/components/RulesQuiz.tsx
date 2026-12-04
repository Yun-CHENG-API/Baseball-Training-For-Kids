import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Crop,
  Footprints,
  RefreshCw,
  Target,
} from 'lucide-react';
import type { BaseballRule } from '../types';
import { ASSETS, RULE_QUIZZES } from '../data/trainingData';
import { ResilientImage } from './ResilientImage';

interface RulesQuizProps {
  rules: BaseballRule[];
  onToggleMastered: (id: string) => void;
}

function RuleIcon({ icon, mastered }: { icon: BaseballRule['icon']; mastered: boolean }) {
  const cls = 'w-5 h-5';
  const boxCls = mastered
    ? 'bg-light-tertiary-container text-light-on-tertiary-container'
    : 'bg-light-surface-container-low text-light-on-surface';

  return (
    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${boxCls}`}>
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

export function RulesQuiz({ rules, onToggleMastered }: RulesQuizProps) {
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<'baserunning' | 'pitching'>(
    'baserunning',
  );
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);

  const currentQuiz = RULE_QUIZZES[quizIndex];
  const selectedOption = currentQuiz.options.find(
    (o) => o.id === selectedOptionId,
  );

  const masteredCount = 6 + rules.filter((r) => r.mastered).length;
  const filteredRules = rules.filter((r) => r.category === activeCategory);

  const handleNextQuiz = () => {
    setSelectedOptionId(null);
    setQuizIndex((prev) => (prev + 1) % RULE_QUIZZES.length);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Daily Rule Quiz Hero Card */}
      <section aria-label="每日规则挑战">
        <article className="rounded-[24px] bg-light-primary-container text-light-on-primary overflow-hidden flex flex-col">
          <div className="relative w-full h-36">
            <ResilientImage
              src={ASSETS.rulesDiamond}
              alt="阳光下的棒球内野钻石场地"
              fallbackTitle="棒球规则挑战"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-light-primary-container via-light-primary-container/70 to-transparent" />
            <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-2">
              <div className="flex flex-col items-start gap-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-mono text-xs tabular-nums">
                  {currentQuiz.badge}
                </span>
                <h2 className="font-headline text-[26px] leading-[28px] font-extrabold text-light-on-primary">
                  {currentQuiz.questionTitle}
                </h2>
              </div>
              <span className="font-mono text-xs text-light-on-primary/80 tabular-nums shrink-0">
                {quizIndex + 1}/{RULE_QUIZZES.length}
              </span>
            </div>
          </div>

          <div className="p-4 flex flex-col gap-2.5">
            <p className="text-sm text-light-on-primary text-pretty leading-relaxed">
              {currentQuiz.scenario}
            </p>

            <div className="flex flex-col gap-2" role="radiogroup" aria-label="规则选项">
              {currentQuiz.options.map((opt) => {
                const isPicked = selectedOptionId === opt.id;
                let optStyle =
                  'bg-light-surface-container-lowest/10 border-light-on-primary/20';

                if (isPicked) {
                  optStyle = opt.isCorrect
                    ? 'bg-turf border-turf text-white'
                    : 'bg-light-secondary-container border-light-secondary-container text-white';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={isPicked}
                    onClick={() => setSelectedOptionId(opt.id)}
                    className={`min-h-[44px] text-left px-3.5 py-2.5 rounded-xl border text-light-on-primary text-sm active:scale-[0.99] transition-all ${optStyle}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {selectedOption ? (
              <div className="pt-1 flex flex-col gap-2.5">
                <p
                  role="status"
                  className={`text-xs leading-relaxed text-pretty ${
                    selectedOption.isCorrect ? 'text-emerald-300' : 'text-amber-200'
                  }`}
                >
                  {selectedOption.isCorrect
                    ? currentQuiz.correctFeedback
                    : currentQuiz.wrongFeedback}
                </p>
                <button
                  type="button"
                  onClick={handleNextQuiz}
                  className="self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-surface-container-lowest/15 text-light-on-primary text-xs font-medium active:scale-95 transition-transform"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>切换下一题</span>
                </button>
              </div>
            ) : null}
          </div>
        </article>
      </section>

      {/* Rule Categories Tabs */}
      <section aria-label="棒球规则图解" className="flex flex-col gap-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-headline text-[26px] leading-[28px] font-extrabold text-light-on-surface">
            必学规则库
          </h2>
          <span className="font-mono text-xs text-light-on-surface-variant tabular-nums">
            已掌握 {masteredCount} / 12
          </span>
        </div>

        <div className="w-full flex flex-col gap-3">
          <div
            role="tablist"
            aria-label="规则分类"
            className="inline-flex self-start p-1 rounded-full bg-light-surface-container-high gap-1"
          >
            <button
              role="tab"
              type="button"
              aria-selected={activeCategory === 'baserunning'}
              onClick={() => setActiveCategory('baserunning')}
              className={`min-h-[38px] px-5 py-1.5 rounded-full text-sm font-medium transition-colors whitespace-nowrap ${
                activeCategory === 'baserunning'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant'
              }`}
            >
              跑垒与出局
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={activeCategory === 'pitching'}
              onClick={() => setActiveCategory('pitching')}
              className={`min-h-[38px] px-5 py-1.5 rounded-full text-sm font-medium transition-colors whitespace-nowrap ${
                activeCategory === 'pitching'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant'
              }`}
            >
              好坏球判罚
            </button>
          </div>

          <div role="tabpanel" className="flex flex-col gap-2">
            {filteredRules.map((rule) => {
              const expanded = expandedRuleId === rule.id;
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
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex items-center gap-1">
                          <h3 className="font-title text-[15px] text-light-on-surface">
                            {rule.title}
                          </h3>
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
                    <div className="pt-2 border-t border-light-outline-variant/60 text-xs text-light-on-surface-variant leading-relaxed">
                      <span className="font-medium text-light-on-surface">实战情景：</span>
                      {rule.example}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
