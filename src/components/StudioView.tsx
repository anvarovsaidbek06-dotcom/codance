import { useRef } from "react";
import { ArrowRight, Loader2, SlidersHorizontal, Volume2 } from "lucide-react";
import type {
  ProsodySegment,
  SampleScript,
  VoiceSettings,
} from "../../shared/types.ts";
import {
  countWords,
  estimateDurationSeconds,
  formatClock,
  getLanguageWpm,
  LANGUAGE_OPTIONS,
  SAMPLE_SCRIPTS,
  VOCAL_CUES,
} from "../../shared/types.ts";
import type { OfflinePlaybackState } from "./OfflinePlayer.tsx";
import { OfflinePlayer } from "./OfflinePlayer.tsx";
import type { ActiveAudioTrack } from "./WaveformPlayer.tsx";
import { WaveformPlayer } from "./WaveformPlayer.tsx";

interface StudioViewProps {
  script: string;
  onChangeScript: (next: string) => void;
  onSelectSample: (sample: SampleScript) => void;
  settings: VoiceSettings;
  onToggleAutoDirect: (value: boolean) => void;
  onGenerateAuto: () => void;
  onAnalyzeOnly: () => void;
  busyPhase: "idle" | "analyzing" | "synthesizing";
  audioTrack: ActiveAudioTrack | null;
  offlinePlayback: OfflinePlaybackState | null;
  onOfflinePauseToggle: () => void;
  onOfflineReplay: () => void;
  onOfflineStop: () => void;
  directorSummaryRu: string;
  pacingRu: string;
  segments: ProsodySegment[];
  onOpenStoryboard: () => void;
}

export function StudioView({
  script,
  onChangeScript,
  onSelectSample,
  settings,
  onToggleAutoDirect,
  onGenerateAuto,
  onAnalyzeOnly,
  busyPhase,
  audioTrack,
  offlinePlayback,
  onOfflinePauseToggle,
  onOfflineReplay,
  onOfflineStop,
  directorSummaryRu,
  pacingRu,
  segments,
  onOpenStoryboard,
}: StudioViewProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const words = countWords(script);
  const estSeconds = estimateDurationSeconds(script, settings.stylePreset, settings.language);
  const wpm = getLanguageWpm(settings.stylePreset, settings.language);
  const activeLang = LANGUAGE_OPTIONS.find((l) => l.id === settings.language) ?? LANGUAGE_OPTIONS[0];
  const samplesForLanguage = SAMPLE_SCRIPTS.filter((s) => s.language === settings.language);
  const isBusy = busyPhase !== "idle";
  const isOffline = settings.engine === "offline";

  const insertCue = (tag: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChangeScript(`${script}${script.endsWith(" ") || !script ? "" : " "}${tag} `);
      return;
    }
    const start = el.selectionStart ?? script.length;
    const end = el.selectionEnd ?? script.length;
    const before = script.slice(0, start);
    const after = script.slice(end);
    const prefix =
      before.length > 0 && !before.endsWith(" ") && !before.endsWith("\n") && !tag.startsWith(" ")
        ? " "
        : "";
    const suffix = after.length > 0 && !after.startsWith(" ") && !tag.endsWith(" ") ? " " : "";
    const next = `${before}${prefix}${tag}${suffix}${after}`;
    onChangeScript(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = before.length + prefix.length + tag.length + suffix.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Озвучка для видео
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            {isOffline
              ? "Офлайн-режим: неограниченная озвучка голосами устройства с локальной расстановкой пауз и интонации и экспортом SRT."
              : settings.language === "en"
                ? "Вставьте английский сценарий — программа подберёт живую интонацию, паузы и подготовит WAV с субтитрами SRT."
                : settings.language === "ru"
                  ? "Вставьте русский сценарий — программа расставит естественные ударения, паузы и подготовит WAV с субтитрами SRT."
                  : "Вставьте узбекский сценарий на латинице или кириллице — исходное письмо сохранится в озвучке и субтитрах SRT."}
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-ink-muted flex items-center gap-2 whitespace-nowrap">
          <span>{activeLang.shortLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{words} слов</span>
          <span aria-hidden="true">·</span>
          <span>~{formatClock(estSeconds)}</span>
          <span aria-hidden="true">·</span>
          <span>{wpm} сл/мин</span>
        </div>
      </div>

      {/* Video sample switcher scoped to selected manual language */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Примеры видео-сценариев">
        <span className="text-xs text-ink-muted mr-1.5">
          Примеры ({activeLang.shortLabel}):
        </span>
        {samplesForLanguage.map((sample) => (
          <button
            key={sample.id}
            type="button"
            onClick={() => onSelectSample(sample)}
            className="px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink bg-surface border border-line hover:border-line-strong rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {sample.label}
          </button>
        ))}
      </div>

      {/* Main script editor */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <textarea
          ref={textareaRef}
          value={script}
          onChange={(e) => onChangeScript(e.target.value)}
          placeholder={activeLang.placeholder}
          rows={9}
          spellCheck={true}
          lang={settings.language}
          className="w-full resize-y min-h-[210px] p-6 bg-transparent font-serif text-[18px] leading-[1.65] text-ink placeholder:text-ink-muted/70 focus:outline-none"
        />

        {/* Vocal cue insertion toolbar */}
        <div className="px-4 py-2.5 border-t border-line bg-canvas/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs text-ink-muted mr-1.5 whitespace-nowrap">
              {isOffline ? "Паузы:" : "Живые теги:"}
            </span>
            {VOCAL_CUES.map((cue) => (
              <button
                key={cue.tag}
                type="button"
                title={cue.hintRu}
                onClick={() => insertCue(cue.tag)}
                disabled={cue.tag.startsWith("<") && settings.engine !== "studio"}
                className="px-2.5 py-1 text-xs text-ink-secondary hover:text-ink hover:bg-surface disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {cue.label}
              </button>
            ))}
          </div>

          {!isOffline && (
            <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={settings.autoDirect}
                onChange={(e) => onToggleAutoDirect(e.target.checked)}
                className="accent-accent h-3.5 w-3.5 rounded cursor-pointer"
              />
              <span>Авто-режиссура интонации</span>
            </label>
          )}
        </div>

        {/* Action footer */}
        <div className="px-5 py-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-ink-muted">
            {isOffline && "Локальная интонация по знакам препинания и паузам — без интернета и без лимитов."}
            {!isOffline && busyPhase === "analyzing" && "Шаг 1 из 2: анализируем эмоции, темп и паузы сценария…"}
            {!isOffline && busyPhase === "synthesizing" && "Шаг 2 из 2: синтезируем студийный WAV 24 кГц…"}
            {!isOffline &&
              busyPhase === "idle" &&
              (settings.autoDirect
                ? "Если сценарий уже разобран, повторный анализ не тратит квоту."
                : "Прямой синтез выбранным голосом и видео-стилем без авто-разбора.")}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onAnalyzeOnly}
              disabled={isBusy || !script.trim()}
              className="px-4 py-2.5 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong disabled:opacity-45 disabled:cursor-not-allowed rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-ink-secondary" />
              Разобрать интонацию
            </button>

            <button
              type="button"
              onClick={onGenerateAuto}
              disabled={isBusy || !script.trim()}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-accent hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {busyPhase === "analyzing" ? "Анализируем…" : "Озвучиваем…"}
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  {isOffline
                    ? "Озвучить офлайн"
                    : settings.autoDirect
                      ? "Озвучить с авто-интонацией"
                      : "Озвучить текст"}
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Player slot: Offline player OR Cloud Waveform WAV player */}
      {isOffline && offlinePlayback && (
        <OfflinePlayer
          playback={offlinePlayback}
          onPauseToggle={onOfflinePauseToggle}
          onReplay={onOfflineReplay}
          onStop={onOfflineStop}
        />
      )}
      {!isOffline && audioTrack && <WaveformPlayer track={audioTrack} />}

      {/* Director summary */}
      {(directorSummaryRu || segments.length > 0) && (
        <div className="border-t border-line pt-5 flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="text-xs font-medium text-ink-muted flex items-center gap-2">
              <span>Заметка режиссёра</span>
              {pacingRu && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{pacingRu}</span>
                </>
              )}
              {segments.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{segments.length} фраз</span>
                </>
              )}
            </div>
            <p className="text-sm leading-relaxed text-ink">{directorSummaryRu}</p>
          </div>

          {segments.length > 0 && (
            <button
              type="button"
              onClick={onOpenStoryboard}
              className="text-xs font-medium text-accent hover:text-accent-hover flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 py-1"
            >
              Настроить фразы вручную
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
