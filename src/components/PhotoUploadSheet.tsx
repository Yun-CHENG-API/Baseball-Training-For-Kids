import { useRef, useState } from 'react';
import { Camera, Check, ImagePlus, Loader2, Users, X } from 'lucide-react';
import type { TrainingPhotoTag } from '../types';
import {
  TRAINING_PHOTO_TAGS,
  compressTrainingPhotoFile,
} from '../utils/clubService';

interface PhotoUploadSheetProps {
  open: boolean;
  onClose: () => void;
  clubName?: string | null;
  hasActiveClub: boolean;
  isSignedIn: boolean;
  todayMinutes: number;
  todaySwings: number;
  onSubmitPhoto: (input: {
    photoUrl: string;
    tag: TrainingPhotoTag;
    caption: string;
    shareToClub: boolean;
    minutes: number;
    swings: number;
  }) => Promise<boolean>;
}

export function PhotoUploadSheet({
  open,
  onClose,
  clubName,
  hasActiveClub,
  isSignedIn,
  todayMinutes,
  todaySwings,
  onSubmitPhoto,
}: PhotoUploadSheetProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [tag, setTag] = useState<TrainingPhotoTag>('batting');
  const [caption, setCaption] = useState('');
  const [shareToClub, setShareToClub] = useState(hasActiveClub);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setPreviewUrl(null);
    setCaption('');
    setError(null);
    setTag('batting');
    setShareToClub(hasActiveClub);
    onClose();
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const compressed = await compressTrainingPhotoFile(file);
      setPreviewUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : '照片处理失败，请重试。');
    } finally {
      setCompressing(false);
    }
  };

  const handleSave = async () => {
    if (!previewUrl) {
      setError('请先拍一张照片或从手机相册选择。');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const ok = await onSubmitPhoto({
        photoUrl: previewUrl,
        tag,
        caption: caption.trim(),
        shareToClub: hasActiveClub && isSignedIn && shareToClub,
        minutes: todayMinutes,
        swings: todaySwings,
      });
      if (ok) {
        resetAndClose();
      } else {
        setError('照片上传未完成，请检查网络后重试。');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '照片保存失败，请稍后重试。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="上传今日训练纪念照"
      className="absolute inset-0 z-50 flex flex-col justify-end bg-black/45 backdrop-blur-[2px]"
    >
      <div className="bg-light-surface rounded-t-[28px] max-h-[88%] flex flex-col overflow-hidden shadow-2xl border-t border-light-outline-variant">
        {/* Header */}
        <div className="px-4 pt-3.5 pb-3 flex items-center justify-between border-b border-light-outline-variant/60 shrink-0">
          <div>
            <h2 className="font-headline text-lg font-extrabold text-light-on-surface">
              记录本次训练相片
            </h2>
            <p className="text-xs text-light-on-surface-variant">
              自动保存进成长相册，日后可一键前后对比变化
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="关闭上传相片弹窗"
            className="w-9 h-9 rounded-full bg-light-surface-container-low flex items-center justify-center text-light-on-surface active:scale-95"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto ios-scroll px-4 py-4 space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              e.target.value = '';
              void handleFileChange(file);
            }}
          />

          {/* Photo Picker / Preview */}
          {previewUrl ? (
            <div className="relative rounded-2xl overflow-hidden bg-[#0F1C34] border border-light-outline-variant">
              <img
                src={previewUrl}
                alt="待上传的训练相片预览"
                className="w-full max-h-60 object-cover"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-3 right-3 min-h-[36px] px-3 py-1.5 rounded-full bg-black/70 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-md active:scale-95"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>重选照片</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={compressing}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[156px] rounded-2xl border-2 border-dashed border-light-outline-variant bg-light-surface-container-lowest flex flex-col items-center justify-center gap-2 text-light-on-surface active:scale-[0.99] transition-transform"
            >
              {compressing ? (
                <>
                  <Loader2 className="w-7 h-7 animate-spin text-light-primary" />
                  <span className="text-xs font-medium text-light-on-surface-variant">
                    正在优化照片画质与体积...
                  </span>
                </>
              ) : (
                <>
                  <div className="w-12 h-12 rounded-2xl bg-[#EEF3F9] text-[#1C2D4A] flex items-center justify-center">
                    <ImagePlus className="w-6 h-6" />
                  </div>
                  <span className="text-sm font-bold text-light-on-surface">
                    拍照或从手机相册选一张
                  </span>
                  <span className="text-xs text-light-on-surface-variant">
                    挥棒姿势、投球瞬间、全队合影都可以
                  </span>
                </>
              )}
            </button>
          )}

          {/* Training Tag Selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-light-on-surface">
              训练主题
            </label>
            <div className="flex flex-wrap gap-1.5">
              {TRAINING_PHOTO_TAGS.map((item) => {
                const active = tag === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTag(item.id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#1C2D4A] text-white'
                        : 'bg-light-surface-container-low text-light-on-surface-variant'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Caption */}
          <div className="space-y-1.5">
            <label
              htmlFor="training-photo-caption"
              className="text-xs font-semibold text-light-on-surface"
            >
              一句话训练日记（选填）
            </label>
            <input
              id="training-photo-caption"
              type="text"
              maxLength={120}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="例如：今天高位打击座挥了 50 棒，后脚重心稳多了！"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant text-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-[#1C2D4A]/25"
            />
            <div className="text-[11px] text-light-on-surface-variant font-mono tabular-nums">
              自动记录今日数据：{todayMinutes} 分钟 · {todaySwings} 次挥棒
            </div>
          </div>

          {/* Share to Club Toggle */}
          {hasActiveClub && isSignedIn ? (
            <button
              type="button"
              onClick={() => setShareToClub((v) => !v)}
              className="w-full p-3 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Users className="w-4 h-4 text-[#12803E] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-light-on-surface truncate">
                    同步晒到「{clubName || '我的球队'}」相片墙
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    仅同队队友可见，顺便帮全队攒 +25 努力分
                  </div>
                </div>
              </div>
              <div
                className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  shareToClub
                    ? 'bg-[#12803E] text-white'
                    : 'bg-light-surface-container-low text-transparent border border-light-outline-variant'
                }`}
              >
                <Check className="w-4 h-4" />
              </div>
            </button>
          ) : null}

          {error ? (
            <p className="text-xs text-[#931F0E] bg-[#FFF2F0] border border-[#F5C2C0] rounded-xl px-3 py-2">
              {error}
            </p>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-light-outline-variant/60 bg-light-surface shrink-0 safe-pb">
          <button
            type="button"
            disabled={!previewUrl || compressing || submitting}
            onClick={() => void handleSave()}
            className="w-full min-h-[46px] rounded-2xl bg-[#12803E] text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50 transition-transform"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>正在保存训练相片...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>保存今日训练纪念照</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
