import { FileText, Pause, Play, Square } from "lucide-react";
import { formatClock } from "../../shared/types.ts";
import { downloadTextFile } from "../lib/audio.ts";
import type { OfflineBeat } from "../lib/offlineSpeech.ts";

export interface OfflinePlaybackState {
  beats: OfflineBeat[];
  activeIndex: number;
  status: "playing" | "paused" | "stopped";
  voiceLabel: string;
  estimatedSeconds: number;
  srtContent: string;
  filename: string;
}

interface OfflinePlayerProps {
  playback: OfflinePlaybackState;
  onPauseToggle: () => void;
  onReplay: () => void;
  onStop: () => void;
}

export function OfflinePlayer({
  playback,
  onPauseToggle,
  onReplay,
  onStop,
}: OfflinePlayerProps) {
  const total = playback.beats.length;
  const currentBeat =
    playback.activeIndex >= 0 && playback.activeIndex < total
      ? playback.beats[playback.activeIndex]
      : null;
  const progressPct =
    playback.status === "stopped"
      ? 0
      : Math.min(100, Math.round(((playback.activeIndex + 1) / Math.max(1, total)) * 100));

  const handleDownloadSrt = () => {
    if (!playback.srtContent.trim()) return;
    downloadTextFile(
      playback.srtContent,
      playback.filename,
      "application/x-subrip;charset=utf-8"
    );
  };

  return (
    <section
      aria-label="Офлайн-плеер речи браузера"
      className="bg-surface border border-line rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-ink">
          Офлайн-воспроизведение
        </div>
        <div className="text-xs font-mono tabular-nums text-ink-muted flex items-center gap-2 whitespace-nowrap">
          <span>Без лимитов</span>
          <span aria-hidden="true">·</span>
          <span>{playback.voiceLabel}</span>
          <span aria-hidden="true">·</span>
          <span>~{formatClock(playback.estimatedSeconds)}</span>
        </div>
      </div>

      {/* Linear phrase progress bar */}
      <div className="space-y-2">
        <div className="h-1.5 w-full bg-surface-subtle rounded-full overflow-hidden">
          <div
            className="h-full bg-accent transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        {currentBeat ? (
          <div className="space-y-1">
            <div className="text-[11px] text-ink-muted flex items-center gap-2">
              <span className="font-mono tabular-nums">
                {playback.activeIndex + 1} / {total}
              </span>
              <span aria-hidden="true">·</span>
              <span>{currentBeat.emotionRu}</span>
            </div>
            <p className="font-serif text-[16px] leading-relaxed text-ink">
              {currentBeat.text}
            </p>
          </div>
        ) : (
          <p className="text-xs text-ink-secondary">
            Воспроизведение завершено. Нажмите «Воспроизвести», чтобы прослушать снова, или скачайте субтитры SRT.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {playback.status === "stopped" ? (
            <button
              type="button"
              onClick={onReplay}
              className="px-4 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-hover rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Воспроизвести
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onPauseToggle}
                className="px-4 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-hover rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
              >
                {playback.status === "playing" ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    Пауза
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Продолжить
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onStop}
                className="px-3.5 py-2 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                Стоп
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={handleDownloadSrt}
          className="px-3.5 py-2 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <FileText className="w-3.5 h-3.5 text-ink-secondary" />
          Скачать SRT
        </button>
      </div>

      <p className="text-[11px] text-ink-muted">
        Системная речь браузера работает без интернета и без лимитов, но браузеры не позволяют сохранить её напрямую в WAV — для студийного WAV используйте режимы «Студийный» или «Быстрый».
      </p>
    </section>
  );
}
