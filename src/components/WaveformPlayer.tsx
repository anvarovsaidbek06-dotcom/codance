import { useEffect, useRef, useState } from "react";
import { Download, FileText, Pause, Play, Repeat, Volume2, VolumeX } from "lucide-react";
import { formatClock } from "../../shared/types.ts";
import { downloadTextFile } from "../lib/audio.ts";

export interface ActiveAudioTrack {
  url: string;
  filename: string;
  durationSeconds: number;
  sampleRate: number;
  voiceLabel: string;
  engineLabel: string;
  srtContent: string;
  peaks: number[];
}

interface WaveformPlayerProps {
  track: ActiveAudioTrack;
  compact?: boolean;
}

const SPEEDS = [0.75, 1, 1.2, 1.5] as const;

export function WaveformPlayer({ track, compact = false }: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(track.durationSeconds || 0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [loop, setLoop] = useState(false);
  const [muted, setMuted] = useState(false);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(track.durationSeconds || 0);
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
      el.playbackRate = playbackRate;
      el.loop = loop;
      el.muted = muted;
    }
  }, [track.url, track.durationSeconds]);

  useEffect(() => {
    const el = audioRef.current;
    if (el) el.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    const el = audioRef.current;
    if (el) el.loop = loop;
  }, [loop]);

  useEffect(() => {
    const el = audioRef.current;
    if (el) el.muted = muted;
  }, [muted]);

  // Draw crisp acoustic waveform on high-DPI canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(200, Math.floor(rect.width));
      const height = compact ? 64 : 84;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const peaks = track.peaks.length > 0 ? track.peaks : Array.from({ length: 96 }, () => 0.2);
      const count = peaks.length;
      const gap = 2;
      const barWidth = Math.max(1.5, (width - gap * (count - 1)) / count);
      const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
      const midY = height / 2;
      const maxAmp = height * 0.42;

      for (let i = 0; i < count; i += 1) {
        const ratio = i / Math.max(1, count - 1);
        const amp = Math.max(3, peaks[i] * maxAmp);
        const x = i * (barWidth + gap);
        const y = midY - amp;
        const barHeight = amp * 2;

        if (ratio <= progress) {
          ctx.fillStyle = "#161614";
        } else if (hoverRatio !== null && ratio <= hoverRatio) {
          ctx.fillStyle = "#A9A9A1";
        } else {
          ctx.fillStyle = "#DCDCD6";
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, Math.min(2, barWidth / 2));
        ctx.fill();
      }

      if (hoverRatio !== null) {
        const hx = Math.round(hoverRatio * width) + 0.5;
        ctx.strokeStyle = "rgba(22, 22, 20, 0.25)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, 6);
        ctx.lineTo(hx, height - 6);
        ctx.stroke();
      }

      const px = Math.round(progress * width);
      ctx.fillStyle = "#C83E2B";
      ctx.fillRect(Math.max(0, Math.min(width - 2, px - 1)), 4, 2, height - 8);
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(container);
    return () => ro.disconnect();
  }, [track.peaks, currentTime, duration, hoverRatio, compact]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const seekByClientX = (clientX: number) => {
    const container = containerRef.current;
    const el = audioRef.current;
    if (!container || !el || duration <= 0) return;
    const rect = container.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const nextTime = ratio * duration;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleDownloadWav = () => {
    const anchor = document.createElement("a");
    anchor.href = track.url;
    anchor.download = track.filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleDownloadSrt = () => {
    if (!track.srtContent.trim()) return;
    const srtFilename = track.filename.replace(/\.wav$/i, ".srt");
    downloadTextFile(track.srtContent, srtFilename, "application/x-subrip;charset=utf-8");
  };

  return (
    <section
      aria-label="Аудиоплеер готовой озвучки"
      className="bg-surface border border-line rounded-xl p-5"
    >
      <audio
        ref={audioRef}
        src={track.url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="text-sm font-semibold text-ink truncate max-w-md">
          {track.filename}
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-muted font-mono tabular-nums whitespace-nowrap">
          <span>{Math.round(track.sampleRate / 1000)} кГц</span>
          <span aria-hidden="true">·</span>
          <span>WAV</span>
          <span aria-hidden="true">·</span>
          <span>{track.voiceLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{track.engineLabel}</span>
        </div>
      </div>

      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Позиция воспроизведения"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        onClick={(e) => seekByClientX(e.clientX)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setHoverRatio(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)));
        }}
        onMouseLeave={() => setHoverRatio(null)}
        onKeyDown={(e) => {
          const el = audioRef.current;
          if (!el || duration <= 0) return;
          if (e.key === "ArrowRight") {
            el.currentTime = Math.min(duration, el.currentTime + 2);
          } else if (e.key === "ArrowLeft") {
            el.currentTime = Math.max(0, el.currentTime - 2);
          } else if (e.key === " ") {
            e.preventDefault();
            void togglePlay();
          }
        }}
        className="relative cursor-pointer select-none py-1 mb-4 rounded-md"
      >
        <canvas ref={canvasRef} className="block w-full" />
        {hoverRatio !== null && duration > 0 && (
          <div
            style={{ left: `${Math.min(92, Math.max(4, hoverRatio * 100))}%` }}
            className="pointer-events-none absolute -top-5 -translate-x-1/2 text-[11px] font-mono tabular-nums text-ink-secondary bg-surface border border-line px-1.5 py-0.5 rounded"
          >
            {formatClock(hoverRatio * duration)}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void togglePlay()}
            aria-label={isPlaying ? "Пауза" : "Воспроизвести"}
            className="h-10 w-10 rounded-lg bg-accent hover:bg-accent-hover text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>

          <div className="font-mono text-xs tabular-nums text-ink whitespace-nowrap">
            <span>{formatClock(currentTime)}</span>
            <span className="text-ink-muted mx-1.5">/</span>
            <span className="text-ink-muted">{formatClock(duration)}</span>
          </div>

          <div className="flex items-center gap-0.5 p-0.5 bg-surface-subtle rounded-lg ml-1">
            {SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                onClick={() => setPlaybackRate(speed)}
                className={`px-2 py-1 text-[11px] font-mono tabular-nums rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  playbackRate === speed
                    ? "bg-surface text-ink font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {speed}×
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLoop((v) => !v)}
            aria-label="Повтор"
            aria-pressed={loop}
            className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              loop ? "bg-ink text-white" : "text-ink-secondary hover:text-ink hover:bg-surface-subtle"
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setMuted((v) => !v)}
            aria-label={muted ? "Включить звук" : "Выключить звук"}
            className="h-8 w-8 rounded-md flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {track.srtContent.trim().length > 0 && (
            <button
              type="button"
              onClick={handleDownloadSrt}
              className="px-3.5 py-2 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-ink-secondary" />
              Скачать SRT
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadWav}
            className="px-4 py-2 text-xs font-medium text-white bg-ink hover:bg-[#2a2a26] rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Скачать WAV
          </button>
        </div>
      </div>
    </section>
  );
}
