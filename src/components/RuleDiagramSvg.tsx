import type { RuleDiagramSpec } from '../types';

interface RuleDiagramSvgProps {
  spec: RuleDiagramSpec;
  compact?: boolean;
  darkSurface?: boolean;
}

const BASE_COORDS = {
  HOME: { x: 160, y: 174, label: '本垒' },
  '1B': { x: 226, y: 122, label: '一垒' },
  '2B': { x: 160, y: 74, label: '二垒' },
  '3B': { x: 94, y: 122, label: '三垒' },
} as const;

function getToneColors(tone: 'safe' | 'out' | 'info' | 'warn') {
  if (tone === 'safe') {
    return { bg: '#16A34A', text: '#FFFFFF', border: '#86EFAC' };
  }
  if (tone === 'out') {
    return { bg: '#DC2626', text: '#FFFFFF', border: '#FCA5A5' };
  }
  if (tone === 'warn') {
    return { bg: '#D97706', text: '#FFFFFF', border: '#FDE68A' };
  }
  return { bg: '#0F1C34', text: '#FFFFFF', border: '#93C5FD' };
}

function getArrowColor(style: 'run' | 'ball' | 'throw' | 'blocked') {
  if (style === 'run') return '#22C55E';
  if (style === 'ball') return '#FDE047';
  if (style === 'throw') return '#FB923C';
  return '#F87171';
}

function DiamondBoard({ spec }: { spec: RuleDiagramSpec }) {
  const occupied = new Set(spec.occupiedBases ?? []);
  const highlighted = new Set(spec.highlightBases ?? []);

  return (
    <svg
      viewBox="0 0 320 200"
      className="w-full h-auto block select-none"
      role="img"
      aria-label={spec.caption}
    >
      <defs>
        <radialGradient id="ruleTurfGrad" cx="50%" cy="88%" r="90%">
          <stop offset="0%" stopColor="#1F8248" />
          <stop offset="70%" stopColor="#156035" />
          <stop offset="100%" stopColor="#0E4425" />
        </radialGradient>
        <marker
          id="arrowRun"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#22C55E" />
        </marker>
        <marker
          id="arrowBall"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#FDE047" />
        </marker>
        <marker
          id="arrowThrow"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#FB923C" />
        </marker>
        <marker
          id="arrowBlocked"
          viewBox="0 0 10 10"
          refX="7"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#F87171" />
        </marker>
      </defs>

      {/* Stadium Turf */}
      <rect width="320" height="200" rx="14" fill="url(#ruleTurfGrad)" />

      {/* Outfield Fair Territory Arc */}
      <path
        d="M 14 96 A 164 134 0 0 1 306 96 L 160 182 Z"
        fill="#19733F"
        stroke="rgba(255,255,255,0.3)"
        strokeWidth="1.2"
      />

      {/* Infield Clay Arc */}
      <path
        d="M 66 116 A 98 76 0 0 1 254 116 L 160 182 Z"
        fill="#C99866"
        opacity="0.93"
      />

      {/* Inner Infield Grass Diamond */}
      <polygon points="160,78 220,122 160,168 100,122" fill="#1B7A43" />

      {/* Foul Lines */}
      <line
        x1="160"
        y1="176"
        x2="18"
        y2="92"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.8"
      />
      <line
        x1="160"
        y1="176"
        x2="302"
        y2="92"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.8"
      />

      {/* Basepaths */}
      <polygon
        points="160,74 226,122 160,174 94,122"
        fill="none"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1.2"
        strokeDasharray="3 3"
      />

      {/* Pitcher's Mound */}
      <circle cx="160" cy="126" r="10" fill="#C99866" />
      <rect x="155" y="125" width="10" height="2.4" rx="1" fill="#FFFFFF" />

      {/* Bases */}
      {(['1B', '2B', '3B', 'HOME'] as const).map((baseKey) => {
        const b = BASE_COORDS[baseKey];
        const isHighlighted = highlighted.has(baseKey);
        const isOccupied = occupied.has(baseKey);

        return (
          <g key={baseKey}>
            {isHighlighted ? (
              <circle
                cx={b.x}
                cy={b.y}
                r="14"
                fill="rgba(253,224,71,0.28)"
                stroke="#FDE047"
                strokeWidth="1.8"
              />
            ) : null}

            {baseKey === 'HOME' ? (
              <polygon
                points={`${b.x},${b.y + 6} ${b.x - 6},${b.y} ${b.x - 6},${b.y - 5} ${b.x + 6},${b.y - 5} ${b.x + 6},${b.y}`}
                fill={isHighlighted ? '#FDE047' : '#FFFFFF'}
                stroke="#0F1C34"
                strokeWidth="1"
              />
            ) : (
              <rect
                x={b.x - 5.5}
                y={b.y - 5.5}
                width="11"
                height="11"
                transform={`rotate(45 ${b.x} ${b.y})`}
                fill={isHighlighted ? '#FDE047' : '#FFFFFF'}
                stroke="#0F1C34"
                strokeWidth="1"
              />
            )}

            <text
              x={b.x}
              y={baseKey === 'HOME' ? b.y + 17 : baseKey === '2B' ? b.y - 11 : b.y + 18}
              textAnchor="middle"
              className="fill-white/90 text-[9px] font-bold"
            >
              {b.label}
            </text>

            {isOccupied ? (
              <g>
                <circle
                  cx={b.x}
                  cy={b.y}
                  r="8"
                  fill="#FF562A"
                  stroke="#FFFFFF"
                  strokeWidth="1.8"
                />
                <text
                  x={b.x}
                  y={b.y + 3}
                  textAnchor="middle"
                  className="fill-white text-[8px] font-extrabold"
                >
                  跑
                </text>
              </g>
            ) : null}
          </g>
        );
      })}

      {/* Motion / Ball / Throw Arrows */}
      {(spec.arrows ?? []).map((arrow, idx) => {
        const stroke = getArrowColor(arrow.style);
        const marker =
          arrow.style === 'run'
            ? 'url(#arrowRun)'
            : arrow.style === 'ball'
              ? 'url(#arrowBall)'
              : arrow.style === 'throw'
                ? 'url(#arrowThrow)'
                : 'url(#arrowBlocked)';

        const midX = (arrow.fromX + arrow.toX) / 2;
        const midY = arrow.curveY ?? (arrow.fromY + arrow.toY) / 2;
        const d =
          arrow.curveY !== undefined
            ? `M ${arrow.fromX} ${arrow.fromY} Q ${midX} ${arrow.curveY} ${arrow.toX} ${arrow.toY}`
            : `M ${arrow.fromX} ${arrow.fromY} L ${arrow.toX} ${arrow.toY}`;

        return (
          <g key={idx}>
            <path
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth="2.5"
              strokeDasharray={arrow.style === 'ball' || arrow.style === 'blocked' ? '5 3' : undefined}
              strokeLinecap="round"
              markerEnd={marker}
            />
            {arrow.label ? (
              <g>
                <rect
                  x={midX - arrow.label.length * 4.6 - 5}
                  y={midY - 9}
                  width={arrow.label.length * 9.2 + 10}
                  height="16"
                  rx="8"
                  fill="rgba(15,28,52,0.88)"
                  stroke={stroke}
                  strokeWidth="1"
                />
                <text
                  x={midX}
                  y={midY + 2.5}
                  textAnchor="middle"
                  className="fill-white text-[9px] font-bold"
                >
                  {arrow.label}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}

      {/* Actors (Runners, Fielders, Batter, Ball) */}
      {(spec.points ?? []).map((pt, idx) => {
        if (pt.role === 'ball') {
          return (
            <g key={idx}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r="6.5"
                fill="#FFFFFF"
                stroke="#DC2626"
                strokeWidth="1.6"
              />
              <path
                d={`M ${pt.x - 3} ${pt.y - 3} Q ${pt.x} ${pt.y} ${pt.x - 3} ${pt.y + 3} M ${pt.x + 3} ${pt.y - 3} Q ${pt.x} ${pt.y} ${pt.x + 3} ${pt.y + 3}`}
                fill="none"
                stroke="#DC2626"
                strokeWidth="1"
              />
              {pt.label ? (
                <text
                  x={pt.x}
                  y={pt.y - 10}
                  textAnchor="middle"
                  className="fill-[#FEF08A] text-[9px] font-extrabold"
                >
                  {pt.label}
                </text>
              ) : null}
            </g>
          );
        }

        const bg =
          pt.role === 'runner'
            ? '#FF562A'
            : pt.role === 'fielder'
              ? '#1D4ED8'
              : pt.role === 'umpire'
                ? '#111827'
                : '#F59E0B';

        return (
          <g key={idx}>
            <circle
              cx={pt.x}
              cy={pt.y}
              r="10"
              fill={bg}
              stroke="#FFFFFF"
              strokeWidth="1.8"
            />
            <text
              x={pt.x}
              y={pt.y + 3.2}
              textAnchor="middle"
              className="fill-white text-[8.5px] font-extrabold"
            >
              {pt.label}
            </text>
          </g>
        );
      })}

      {/* Callout Badges */}
      {(spec.callouts ?? []).map((c, idx) => {
        const tone = getToneColors(c.tone);
        const w = Math.max(54, c.text.length * 9.5 + 14);
        const clampedX = Math.max(w / 2 + 6, Math.min(314 - w / 2, c.x));
        return (
          <g key={idx}>
            <rect
              x={clampedX - w / 2}
              y={c.y - 10}
              width={w}
              height="20"
              rx="10"
              fill={tone.bg}
              stroke={tone.border}
              strokeWidth="1.2"
            />
            <text
              x={clampedX}
              y={c.y + 3.5}
              textAnchor="middle"
              fill={tone.text}
              className="text-[10px] font-extrabold"
            >
              {c.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function StrikeZoneBoard({ spec }: { spec: RuleDiagramSpec }) {
  return (
    <svg
      viewBox="0 0 320 200"
      className="w-full h-auto block select-none"
      role="img"
      aria-label={spec.caption}
    >
      {/* Stadium Backdrop */}
      <rect width="320" height="200" rx="14" fill="#0F1C34" />
      <rect x="0" y="156" width="320" height="44" rx="0" fill="#8B633F" opacity="0.45" />

      {/* Friendly Youth Batter Silhouette (Left side) */}
      <g opacity="0.9">
        {/* Helmet & Head */}
        <circle cx="84" cy="48" r="14" fill="#2C4773" stroke="#93C5FD" strokeWidth="1.5" />
        <path d="M 70 46 Q 84 30 98 46 L 103 48 L 70 48 Z" fill="#AF2900" />
        {/* Torso */}
        <rect x="70" y="64" width="28" height="44" rx="10" fill="#2C4773" stroke="#93C5FD" strokeWidth="1.2" />
        {/* Chest letters line */}
        <line x1="74" y1="76" x2="94" y2="76" stroke="#F5B942" strokeWidth="2.5" strokeLinecap="round" />
        {/* Bat */}
        <line x1="94" y1="72" x2="62" y2="30" stroke="#F5B942" strokeWidth="4.5" strokeLinecap="round" />
        {/* Legs */}
        <line x1="78" y1="108" x2="73" y2="162" stroke="#CBD5E1" strokeWidth="7" strokeLinecap="round" />
        <line x1="91" y1="108" x2="96" y2="162" stroke="#CBD5E1" strokeWidth="7" strokeLinecap="round" />
        {/* Knee Marker */}
        <circle cx="94" cy="136" r="3" fill="#FDE047" />
      </g>

      {/* Guide Dashed Lines from Chest & Knees */}
      <line x1="98" y1="76" x2="218" y2="76" stroke="#86EFAC" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
      <line x1="98" y1="136" x2="218" y2="136" stroke="#86EFAC" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
      <text x="226" y="79" className="fill-[#86EFAC] text-[9px] font-bold">
        胸部字母下缘
      </text>
      <text x="226" y="139" className="fill-[#86EFAC] text-[9px] font-bold">
        膝盖上沿
      </text>

      {/* 3x3 Glowing Strike Zone Box */}
      <rect
        x="148"
        y="76"
        width="64"
        height="60"
        rx="4"
        fill="rgba(34,197,94,0.16)"
        stroke="#22C55E"
        strokeWidth="2.2"
      />
      <line x1="169.3" y1="76" x2="169.3" y2="136" stroke="#22C55E" strokeWidth="0.9" opacity="0.5" />
      <line x1="190.6" y1="76" x2="190.6" y2="136" stroke="#22C55E" strokeWidth="0.9" opacity="0.5" />
      <line x1="148" y1="96" x2="212" y2="96" stroke="#22C55E" strokeWidth="0.9" opacity="0.5" />
      <line x1="148" y1="116" x2="212" y2="116" stroke="#22C55E" strokeWidth="0.9" opacity="0.5" />

      <text x="180" y="68" textAnchor="middle" className="fill-[#86EFAC] text-[10px] font-extrabold">
        好球区 STRIKE ZONE
      </text>

      {/* Home Plate aligned directly under Strike Zone */}
      <polygon
        points="148,166 212,166 212,175 180,185 148,175"
        fill="#FFFFFF"
        stroke="#94A3B8"
        strokeWidth="1.5"
      />
      <text x="180" y="195" textAnchor="middle" className="fill-white/80 text-[9px] font-bold">
        本垒板宽度
      </text>

      {/* Pitch Locations */}
      {(spec.pitches ?? []).map((p, idx) => {
        const fill =
          p.result === 'strike'
            ? '#16A34A'
            : p.result === 'hbp'
              ? '#EA580C'
              : '#64748B';
        const ring =
          p.result === 'strike'
            ? '#86EFAC'
            : p.result === 'hbp'
              ? '#FED7AA'
              : '#CBD5E1';

        return (
          <g key={idx}>
            <circle cx={p.x} cy={p.y} r="9" fill={fill} stroke={ring} strokeWidth="2" />
            <circle cx={p.x} cy={p.y} r="3.5" fill="#FFFFFF" />
            <rect
              x={p.x - p.label.length * 4.5 - 5}
              y={p.y - 26}
              width={p.label.length * 9 + 10}
              height="15"
              rx="7.5"
              fill={fill}
            />
            <text
              x={p.x}
              y={p.y - 15.5}
              textAnchor="middle"
              className="fill-white text-[9px] font-extrabold"
            >
              {p.label}
            </text>
          </g>
        );
      })}

      {/* Optional Callouts */}
      {(spec.callouts ?? []).map((c, idx) => {
        const tone = getToneColors(c.tone);
        const w = Math.max(60, c.text.length * 9.5 + 14);
        const clampedX = Math.max(w / 2 + 6, Math.min(314 - w / 2, c.x));
        return (
          <g key={idx}>
            <rect
              x={clampedX - w / 2}
              y={c.y - 10}
              width={w}
              height="20"
              rx="10"
              fill={tone.bg}
              stroke={tone.border}
              strokeWidth="1.2"
            />
            <text
              x={clampedX}
              y={c.y + 3.5}
              textAnchor="middle"
              fill={tone.text}
              className="text-[10px] font-extrabold"
            >
              {c.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function ScoreboardDiagram({ spec }: { spec: RuleDiagramSpec }) {
  const balls = spec.balls ?? 0;
  const strikes = spec.strikes ?? 0;
  const outs = spec.outs ?? 0;
  const badgeTone = getToneColors(spec.resultTone ?? 'info');

  return (
    <svg
      viewBox="0 0 320 175"
      className="w-full h-auto block select-none"
      role="img"
      aria-label={spec.caption}
    >
      <rect width="320" height="175" rx="14" fill="#0F1C34" />
      <rect x="14" y="14" width="292" height="147" rx="10" fill="#172847" stroke="#334155" strokeWidth="1.4" />

      <text x="160" y="34" textAnchor="middle" className="fill-[#F5B942] font-mono text-[10px] font-bold tracking-widest">
        BSO 记分板图解
      </text>

      {/* Balls Row (4 lights) */}
      <text x="34" y="64" className="fill-white text-[12px] font-extrabold">
        B 坏球
      </text>
      {[1, 2, 3, 4].map((n) => (
        <g key={`b-${n}`}>
          <circle
            cx={96 + (n - 1) * 30}
            cy={59}
            r="10"
            fill={n <= balls ? '#22C55E' : '#0F1C34'}
            stroke={n <= balls ? '#86EFAC' : '#475569'}
            strokeWidth="1.8"
          />
          <text
            x={96 + (n - 1) * 30}
            y={62.5}
            textAnchor="middle"
            className="fill-white font-mono text-[10px] font-bold"
          >
            {n}
          </text>
        </g>
      ))}
      <text x="220" y="63" className="fill-[#86EFAC] text-[10px] font-bold">
        满 4 球保送
      </text>

      {/* Strikes Row (3 lights) */}
      <text x="34" y="96" className="fill-white text-[12px] font-extrabold">
        S 好球
      </text>
      {[1, 2, 3].map((n) => (
        <g key={`s-${n}`}>
          <circle
            cx={96 + (n - 1) * 30}
            cy={91}
            r="10"
            fill={n <= strikes ? '#F59E0B' : '#0F1C34'}
            stroke={n <= strikes ? '#FDE68A' : '#475569'}
            strokeWidth="1.8"
          />
          <text
            x={96 + (n - 1) * 30}
            y={94.5}
            textAnchor="middle"
            className="fill-white font-mono text-[10px] font-bold"
          >
            {n}
          </text>
        </g>
      ))}
      <text x="192" y="95" className="fill-[#FDE68A] text-[10px] font-bold">
        满 3 球三振
      </text>

      {/* Outs Row (3 lights) */}
      <text x="34" y="128" className="fill-white text-[12px] font-extrabold">
        O 出局
      </text>
      {[1, 2, 3].map((n) => (
        <g key={`o-${n}`}>
          <circle
            cx={96 + (n - 1) * 30}
            cy={123}
            r="10"
            fill={n <= outs ? '#EF4444' : '#0F1C34'}
            stroke={n <= outs ? '#FCA5A5' : '#475569'}
            strokeWidth="1.8"
          />
          <text
            x={96 + (n - 1) * 30}
            y={126.5}
            textAnchor="middle"
            className="fill-white font-mono text-[10px] font-bold"
          >
            {n}
          </text>
        </g>
      ))}
      <text x="192" y="127" className="fill-[#FCA5A5] text-[10px] font-bold">
        3 出局攻守交换
      </text>

      {/* Bottom Outcome Pill */}
      {spec.resultBadge ? (
        <g>
          <rect
            x="40"
            y="141"
            width="240"
            height="24"
            rx="12"
            fill={badgeTone.bg}
            stroke={badgeTone.border}
            strokeWidth="1.3"
          />
          <text
            x="160"
            y="156.5"
            textAnchor="middle"
            fill={badgeTone.text}
            className="text-[11px] font-extrabold"
          >
            {spec.resultBadge}
          </text>
        </g>
      ) : null}
    </svg>
  );
}

export function RuleDiagramSvg({
  spec,
  compact = false,
  darkSurface = false,
}: RuleDiagramSvgProps) {
  return (
    <div
      className={`rounded-2xl overflow-hidden border ${
        darkSurface
          ? 'bg-black/35 border-white/15'
          : 'bg-[#F8FAFC] border-light-outline-variant/80'
      }`}
    >
      <div className={compact ? 'p-1.5' : 'p-2'}>
        {spec.kind === 'strike-zone' ? (
          <StrikeZoneBoard spec={spec} />
        ) : spec.kind === 'scoreboard' ? (
          <ScoreboardDiagram spec={spec} />
        ) : (
          <DiamondBoard spec={spec} />
        )}
      </div>
      <div
        className={`px-3 py-2 text-[11px] leading-snug border-t ${
          darkSurface
            ? 'bg-white/6 border-white/10 text-white/90'
            : 'bg-white border-light-outline-variant/50 text-light-on-surface-variant'
        }`}
      >
        <span className="font-semibold text-[#16A34A] mr-1">图解要点：</span>
        {spec.caption}
      </div>
    </div>
  );
}
