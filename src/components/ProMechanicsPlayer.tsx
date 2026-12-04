import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ExternalLink, Upload } from 'lucide-react';
import type { ProBreakdown } from '../types';
import { ASSETS } from '../data/trainingData';
import { ResilientImage } from './ResilientImage';

interface ProMechanicsPlayerProps {
  breakdown: ProBreakdown;
  compareMode?: boolean;
  playerName?: string;
  latestSpeedMph?: number;
  activePhaseIndex: number;
  onPhaseChange: (index: number) => void;
}

export function ProMechanicsPlayer({
  breakdown,
  compareMode = false,
  playerName = '球员',
  latestSpeedMph,
  activePhaseIndex,
  onPhaseChange,
}: ProMechanicsPlayerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [seekStartSec, setSeekStartSec] = useState<number>(0);
  const [seekNonce, setSeekNonce] = useState<number>(0);
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);

  useEffect(() => {
    setSeekStartSec(0);
    setSeekNonce((n) => n + 1);
    setLocalVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [breakdown.id]);

  useEffect(() => {
    return () => {
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    };
  }, [localVideoUrl]);

  const handlePhaseJump = (idx: number) => {
    onPhaseChange(idx);
    const phase = breakdown.phases[idx];
    if (phase) {
      setSeekStartSec(phase.startSec);
      setSeekNonce((n) => n + 1);
    }
  };

  const handleUploadLocalVideo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    setLocalVideoUrl(URL.createObjectURL(file));
  };

  const embedUrl = `https://www.youtube.com/embed/${breakdown.youtubeId}?autoplay=1&rel=0&modestbranding=1&playsinline=1&start=${seekStartSec}`;
  const watchUrl = `https://www.youtube.com/watch?v=${breakdown.youtubeId}&t=${seekStartSec}s`;

  return (
    <div className="flex flex-col gap-3">
      {/* Real YouTube HD Video Player */}
      <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-light-outline-variant/40">
        <iframe
          key={`${breakdown.youtubeId}-${seekStartSec}-${seekNonce}`}
          src={embedUrl}
          title={breakdown.title}
          className="w-full h-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      </div>

      {/* Compare Mode: Leo's Own Swing Clip Card Below YouTube Video */}
      {compareMode ? (
        <div className="rounded-2xl bg-light-primary-container text-light-on-primary p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-white/85">
              {playerName} 挥棒对比视频
              {latestSpeedMph ? ` · ${latestSpeedMph} MPH` : ''}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              onChange={handleUploadLocalVideo}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-white text-xs font-medium active:scale-95 transition-transform"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{localVideoUrl ? '更换视频' : '导入相册视频'}</span>
            </button>
          </div>

          {localVideoUrl ? (
            <video
              src={localVideoUrl}
              controls
              playsInline
              loop
              className="w-full aspect-video rounded-xl bg-black object-cover"
            />
          ) : (
            <div className="relative w-full h-28 rounded-xl overflow-hidden bg-black/50">
              <ResilientImage
                src={ASSETS.heroTraining}
                alt={`${playerName} 最近挥棒画面`}
                fallbackTitle={`${playerName} 最近挥棒`}
                className="w-full h-full object-cover opacity-85"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
              <span className="absolute bottom-2 left-2.5 text-[11px] text-white/90">
                可点击右上角从 iPhone 相册导入自己的挥棒视频对照观看
              </span>
            </div>
          )}
        </div>
      ) : null}

      {/* Timestamp Chapter Jumps + Open in YouTube */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          className="flex flex-wrap gap-1.5"
          role="tablist"
          aria-label="YouTube 动作节点跳转"
        >
          {breakdown.phases.map((phase, idx) => {
            const selected = idx === activePhaseIndex;
            return (
              <button
                key={phase.name}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => handlePhaseJump(idx)}
                className={`px-3 py-1.5 rounded-full text-xs font-mono tabular-nums transition-colors active:scale-95 ${
                  selected
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {phase.timestamp}
              </button>
            );
          })}
        </div>

        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-light-secondary active:opacity-70 whitespace-nowrap"
        >
          <span>YouTube 原片</span>
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
