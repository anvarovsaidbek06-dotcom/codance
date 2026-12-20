import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Loader2,
  Pause,
  Play,
  Plus,
  Trash2,
  Volume2,
} from "lucide-react";
import type {
  ApiErrorDiagnostic,
  ProsodySegment,
  VoiceSettings,
} from "../../shared/types.ts";
import {
  countWords,
  formatClock,
  getEffectiveLocale,
  VOCAL_CUES,
} from "../../shared/types.ts";
import { base64ToBlob } from "../lib/audio.ts";
import {
  getSystemVoices,
  pickDefaultOfflineVoice,
  previewOfflineVoice,
  stopOfflineSpeech,
} from "../lib/offlineSpeech.ts";
import type { ActiveAudioTrack } from "./WaveformPlayer.tsx";
import { WaveformPlayer } from "./WaveformPlayer.tsx";

interface StoryboardViewProps {
  segments: ProsodySegment[];
  onChangeSegments: (next: ProsodySegment[]) => void;
  directorSummaryRu: string;
  pacingRu: string;
  settings: VoiceSettings;
  hasSourceScript: boolean;
  isAnalyzing: boolean;
  isSynthesizing: boolean;
  onAnalyzeFromScript: () => void;
  onSynthesizeStoryboard: () => void;
  audioTrack: ActiveAudioTrack | null;
  onError: (diag: ApiErrorDiagnostic, retryFn?: () => void) => void;
}

export function StoryboardView({
  segments,
  onChangeSegments,
  directorSummaryRu,
  pacingRu,
  settings,
  hasSourceScript,
  isAnalyzing,
  isSynthesizing,
  onAnalyzeFromScript,
  onSynthesizeStoryboard,
  audioTrack,
  onError,
}: StoryboardViewProps) {
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlCacheRef = useRef<Map<string, string>>(new Map());
  const isOffline = settings.engine === "offline";

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    stopOfflineSpeech();
    setPlayingId(null);
  };

  const handlePreviewSegment = async (segment: ProsodySegment) => {
    if (playingId === segment.id) {
      stopPreview();
      return;
    }
    stopPreview();

    if (isOffline) {
      const voice = pickDefaultOfflineVoice(
        getSystemVoices(),
        settings.language,
        settings.offlineVoiceURI
      );
      setPlayingId(segment.id);
      previewOfflineVoice({
        text: segment.text,
        voice,
        rate: settings.offlineRate ?? 1,
        pitch: settings.offlinePitch ?? 1,
        langFallback: getEffectiveLocale(settings.language, settings.accent),
        onEnd: () => setPlayingId(null),
      });
      return;
    }

    setPreviewingId(segment.id);
    try {
      const response = await fetch("/api/tts/segment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: segment.text,
          style: segment.style,
          voice: settings.voice,
          language: settings.language,
          accent: getEffectiveLocale(settings.language, settings.accent),
          engine: settings.engine,
          customDirection: settings.customDirection,
        }),
      });
      const data = (await response.json()) as {
        audioBase64?: string;
        error?: string;
        errorCode?: ApiErrorDiagnostic["errorCode"];
        errorTitle?: string;
        retryAfterSeconds?: number;
        suggestion?: string;
      };
      if (!response.ok || !data.audioBase64) {
        onError(
          {
            error: data.error || "Не удалось озвучить фрагмент.",
            errorCode: data.errorCode || "SERVER",
            errorTitle: data.errorTitle || "Ошибка озвучки фразы",
            retryAfterSeconds: data.retryAfterSeconds,
            suggestion: data.suggestion,
          },
          () => void handlePreviewSegment(segment)
        );
        return;
      }

      const prevUrl = urlCacheRef.current.get(segment.id);
      if (prevUrl) URL.revokeObjectURL(prevUrl);

      const { blob } = base64ToBlob(data.audioBase64, "audio/wav");
      const url = URL.createObjectURL(blob);
      urlCacheRef.current.set(segment.id, url);

      const audio = new Audio(url);
      audioRef.current = audio;
      setPlayingId(segment.id);
      audio.onended = () => setPlayingId(null);
      audio.onerror = () => setPlayingId(null);
      await audio.play();
    } catch (err) {
      onError(
        {
          error: err instanceof Error ? err.message : "Ошибка сети при озвучке фразы.",
          errorCode: "OFFLINE_NETWORK",
          errorTitle: "Ошибка сети",
          suggestion: "Переключитесь на Офлайн-режим, чтобы слушать фразы без интернета.",
        },
        () => void handlePreviewSegment(segment)
      );
    } finally {
      setPreviewingId(null);
    }
  };

  const updateSegment = (id: string, patch: Partial<ProsodySegment>) => {
    onChangeSegments(segments.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const moveSegment = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= segments.length) return;
    const copy = [...segments];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChangeSegments(copy);
  };

  const removeSegment = (id: string) => {
    onChangeSegments(segments.filter((s) => s.id !== id));
  };

  const addSegment = () => {
    onChangeSegments([
      ...segments,
      {
        id: `seg-${Date.now()}`,
        roleRu: `Фраза ${segments.length + 1}`,
        text: "",
        style: "Natural, expressive human delivery with crisp pacing.",
        emotionRu: "Свободная подача",
        noteRu: "Новая фраза — задайте нужную эмоцию и паузу.",
        stressWords: [],
      },
    ]);
  };

  const timelineRanges = (() => {
    const totalSec = audioTrack?.durationSeconds
      ? audioTrack.durationSeconds
      : Math.max(segments.length * 3, segments.reduce((acc, s) => acc + countWords(s.text) * 0.45, 0));
    const weights = segments.map((s) => Math.max(1, countWords(s.text)));
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    let cursor = 0;
    return segments.map((_, idx) => {
      const share = (weights[idx] / sum) * totalSec;
      const start = cursor;
      const end = idx === segments.length - 1 ? totalSec : cursor + share;
      cursor = end;
      return `${formatClock(start)}–${formatClock(end)}`;
    });
  })();

  if (segments.length === 0) {
    return (
      <div className="bg-surface border border-line rounded-xl p-10 text-center space-y-4">
        <h2 className="text-xl font-semibold text-ink">Раскадровка интонации</h2>
        <p className="text-sm text-ink-secondary max-w-md mx-auto leading-relaxed">
          Разбейте сценарий на смысловые фразы, чтобы вручную править подачу, вставлять дыхание и паузы и прослушивать каждый фрагмент отдельно.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onAnalyzeFromScript}
            disabled={isAnalyzing || !hasSourceScript}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-accent hover:bg-accent-hover disabled:opacity-45 rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
          >
            {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            {isAnalyzing ? "Разбираем сценарий…" : "Разобрать текст из Студии"}
          </button>
          <button
            type="button"
            onClick={addSegment}
            className="px-4 py-2.5 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить вручную
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Раскадровка интонации
          </h1>
          <p className="text-sm text-ink-secondary mt-1 max-w-2xl">
            {directorSummaryRu || "Настройте текст, характер подачи и паузы для каждой фразы ролика."}
          </p>
          {pacingRu && (
            <div className="text-xs text-ink-muted mt-1.5 flex items-center gap-2">
              <span>{pacingRu}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{segments.length} фраз</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onAnalyzeFromScript}
            disabled={isAnalyzing || !hasSourceScript}
            className="px-3.5 py-2 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong disabled:opacity-45 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isAnalyzing ? "Пересчёт…" : "Переразбить"}
          </button>
          <button
            type="button"
            onClick={onSynthesizeStoryboard}
            disabled={isSynthesizing}
            className="px-4 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-hover disabled:opacity-50 rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isSynthesizing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            {isOffline
              ? "Прослушать всё офлайн"
              : isSynthesizing
                ? "Собираем WAV…"
                : "Синтезировать WAV"}
          </button>
        </div>
      </div>

      {!isOffline && audioTrack && <WaveformPlayer track={audioTrack} compact />}

      <div className="bg-surface border border-line rounded-xl divide-y divide-line">
        {segments.map((segment, index) => {
          const isPreviewLoading = previewingId === segment.id;
          const isThisPlaying = playingId === segment.id;

          return (
            <article key={segment.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono tabular-nums font-medium text-ink">
                    {String(index + 1).padStart(2, "0")}.
                  </span>
                  <span className="font-medium text-ink">
                    {segment.roleRu || `Фраза ${index + 1}`}
                  </span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="text-ink-secondary">{segment.emotionRu}</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-mono tabular-nums text-ink-muted">
                    {timelineRanges[index]}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handlePreviewSegment(segment)}
                    disabled={isPreviewLoading || !segment.text.trim()}
                    className="px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-subtle rounded-md flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    {isPreviewLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : isThisPlaying ? (
                      <Pause className="w-3 h-3 fill-current text-accent" />
                    ) : (
                      <Play className="w-3 h-3 fill-current" />
                    )}
                    {isThisPlaying ? "Стоп" : "Прослушать"}
                  </button>

                  <button
                    type="button"
                    aria-label="Переместить выше"
                    onClick={() => moveSegment(index, -1)}
                    disabled={index === 0}
                    className="p-1.5 text-ink-muted hover:text-ink disabled:opacity-30 rounded-md cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Переместить ниже"
                    onClick={() => moveSegment(index, 1)}
                    disabled={index === segments.length - 1}
                    className="p-1.5 text-ink-muted hover:text-ink disabled:opacity-30 rounded-md cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Удалить фразу"
                    onClick={() => removeSegment(segment.id)}
                    className="p-1.5 text-ink-muted hover:text-accent rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                value={segment.text}
                onChange={(e) => updateSegment(segment.id, { text: e.target.value })}
                rows={2}
                lang={settings.language}
                placeholder="Текст фразы..."
                className="w-full resize-y px-3 py-2 bg-canvas/70 border border-line rounded-lg font-serif text-[16px] leading-relaxed text-ink focus:bg-surface focus:outline-none focus:border-line-strong"
              />

              <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3 items-start">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-ink-muted">
                    Инструкция подачи (English direction)
                  </label>
                  <input
                    type="text"
                    value={segment.style}
                    onChange={(e) => updateSegment(segment.id, { style: e.target.value })}
                    placeholder="Warm, curious delivery with a crisp pause before the punchline"
                    className="w-full px-3 py-1.5 text-xs text-ink bg-surface border border-line rounded-lg focus:outline-none focus:border-line-strong"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1 pt-4">
                  {VOCAL_CUES.slice(0, 5).map((cue) => (
                    <button
                      key={cue.tag}
                      type="button"
                      title={cue.hintRu}
                      onClick={() =>
                        updateSegment(segment.id, {
                          text: `${segment.text}${segment.text.endsWith(" ") || !segment.text ? "" : " "}${cue.tag} `,
                        })
                      }
                      disabled={cue.tag.startsWith("<") && settings.engine !== "studio"}
                      className="px-2 py-1 text-[11px] text-ink-secondary hover:text-ink hover:bg-surface-subtle disabled:opacity-35 rounded cursor-pointer whitespace-nowrap"
                    >
                      {cue.label}
                    </button>
                  ))}
                </div>
              </div>

              {(segment.noteRu || segment.stressWords.length > 0) && (
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-ink-muted pt-0.5">
                  <span>{segment.noteRu}</span>
                  {segment.stressWords.length > 0 && (
                    <span className="text-ink-secondary whitespace-nowrap">
                      Акценты:{" "}
                      <em className="font-serif text-[13px] not-italic font-medium text-ink">
                        {segment.stressWords.join(", ")}
                      </em>
                    </span>
                  )}
                </div>
              )}
            </article>
          );
        })}

        <div className="p-4 flex justify-between items-center bg-canvas/40">
          <button
            type="button"
            onClick={addSegment}
            className="px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить фразу
          </button>
          <span className="text-xs text-ink-muted">
            {isOffline
              ? "Офлайн-прослушивание работает без интернета и без лимитов."
              : "После правок нажмите «Синтезировать WAV» для обновления дорожки и субтитров SRT."}
          </span>
        </div>
      </div>
    </div>
  );
}
