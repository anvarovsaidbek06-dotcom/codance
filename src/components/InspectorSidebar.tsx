import { useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import type {
  ApiErrorDiagnostic,
  SpeechLanguage,
  TimbreTag,
  VoiceGender,
  VoiceId,
  VoiceSettings,
} from "../../shared/types.ts";
import {
  ACCENT_OPTIONS,
  getEffectiveLocale,
  LANGUAGE_OPTIONS,
  TIMBRE_FILTERS,
  VIDEO_STYLE_PRESETS,
  VOICE_OPTIONS,
} from "../../shared/types.ts";
import { base64ToBlob } from "../lib/audio.ts";
import {
  filterVoicesForLanguage,
  getSystemVoices,
  isOfflineSpeechSupported,
  previewOfflineVoice,
  stopOfflineSpeech,
} from "../lib/offlineSpeech.ts";

interface InspectorSidebarProps {
  settings: VoiceSettings;
  onChangeSettings: (patch: Partial<VoiceSettings>) => void;
  onError: (diag: ApiErrorDiagnostic, retryFn?: () => void) => void;
}

export function InspectorSidebar({
  settings,
  onChangeSettings,
  onError,
}: InspectorSidebarProps) {
  const [genderFilter, setGenderFilter] = useState<"all" | VoiceGender>("all");
  const [timbreFilter, setTimbreFilter] = useState<"all" | TimbreTag>("all");
  const [loadingVoice, setLoadingVoice] = useState<string | null>(null);
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());

  const activeLanguage =
    LANGUAGE_OPTIONS.find((l) => l.id === settings.language) ?? LANGUAGE_OPTIONS[0];
  const effectiveLocale = getEffectiveLocale(settings.language, settings.accent);
  const isOffline = settings.engine === "offline";

  useEffect(() => {
    if (!isOfflineSpeechSupported()) return;
    const loadVoices = () => setSystemVoices(getSystemVoices());
    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
    };
  }, []);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    stopOfflineSpeech();
    setPlayingVoice(null);
  };

  useEffect(() => {
    stopPreview();
  }, [settings.language, settings.accent, settings.engine]);

  const filteredCloudVoices = VOICE_OPTIONS.filter((voice) => {
    if (genderFilter !== "all" && voice.gender !== genderFilter) return false;
    if (timbreFilter !== "all" && !voice.timbreTags.includes(timbreFilter)) return false;
    return true;
  });

  const selectedCloudVoice = VOICE_OPTIONS.find((v) => v.id === settings.voice);
  const offlineFiltered = filterVoicesForLanguage(systemVoices, settings.language);

  const previewCloudVoice = async (voiceId: VoiceId) => {
    const cacheKey = `${voiceId}:${effectiveLocale}`;
    if (playingVoice === voiceId) {
      stopPreview();
      return;
    }
    stopPreview();

    // Keep current-session memory cache only (no persistent browser storage per user preference)
    const cachedUrl = cacheRef.current.get(cacheKey);
    if (cachedUrl) {
      const audio = new Audio(cachedUrl);
      audioRef.current = audio;
      setPlayingVoice(voiceId);
      audio.onended = () => setPlayingVoice(null);
      audio.onerror = () => setPlayingVoice(null);
      await audio.play().catch(() => setPlayingVoice(null));
      return;
    }

    setLoadingVoice(voiceId);
    try {
      const response = await fetch("/api/tts/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voice: voiceId,
          language: settings.language,
          accent: effectiveLocale,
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
            error: data.error || "Не удалось загрузить пример голоса.",
            errorCode: data.errorCode || "SERVER",
            errorTitle: data.errorTitle || "Ошибка предпрослушивания",
            retryAfterSeconds: data.retryAfterSeconds,
            suggestion: data.suggestion,
          },
          () => void previewCloudVoice(voiceId)
        );
        return;
      }

      const { blob } = base64ToBlob(data.audioBase64, "audio/wav");
      const url = URL.createObjectURL(blob);
      cacheRef.current.set(cacheKey, url);

      const audio = new Audio(url);
      audioRef.current = audio;
      setPlayingVoice(voiceId);
      audio.onended = () => setPlayingVoice(null);
      audio.onerror = () => setPlayingVoice(null);
      await audio.play();
    } catch (err) {
      onError(
        {
          error: err instanceof Error ? err.message : "Нет связи с сервером озвучки.",
          errorCode: "OFFLINE_NETWORK",
          errorTitle: "Ошибка сети",
          suggestion: "Проверьте интернет или переключитесь на Офлайн-режим.",
        },
        () => void previewCloudVoice(voiceId)
      );
    } finally {
      setLoadingVoice(null);
    }
  };

  const handlePreviewSystemVoice = (voice: SpeechSynthesisVoice) => {
    if (playingVoice === voice.voiceURI) {
      stopPreview();
      return;
    }
    stopPreview();
    setPlayingVoice(voice.voiceURI);
    const sampleLine =
      settings.language === "en"
        ? (ACCENT_OPTIONS.find((a) => a.code === settings.accent) ?? ACCENT_OPTIONS[0]).previewLine
        : activeLanguage.previewLine;
    previewOfflineVoice({
      text: sampleLine,
      voice,
      rate: settings.offlineRate ?? 1,
      pitch: settings.offlinePitch ?? 1,
      langFallback: effectiveLocale,
      onEnd: () => setPlayingVoice(null),
    });
  };

  return (
    <aside
      aria-label="Параметры языка, звука и голоса"
      className="space-y-5 lg:border-l lg:border-line lg:pl-7"
    >
      {/* Manual language switcher */}
      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xs font-semibold text-ink">Язык озвучки</h2>
          <span className="text-[11px] text-ink-muted">{activeLanguage.label}</span>
        </div>
        <div
          className="grid grid-cols-3 gap-1 p-1 bg-surface-subtle rounded-lg"
          role="group"
          aria-label="Выбор языка озвучки"
        >
          {LANGUAGE_OPTIONS.map((lang) => (
            <button
              key={lang.id}
              type="button"
              onClick={() => onChangeSettings({ language: lang.id as SpeechLanguage })}
              className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                settings.language === lang.id
                  ? "bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              {lang.shortLabel}
            </button>
          ))}
        </div>

        {settings.language === "en" ? (
          <div className="grid grid-cols-3 gap-1 p-1 bg-surface-subtle/70 rounded-lg">
            {ACCENT_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => onChangeSettings({ accent: opt.code })}
                className={`py-1 px-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  settings.accent === opt.code
                    ? "bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-ink-muted">{activeLanguage.noteRu}</p>
        )}
      </div>

      {/* 3-mode Engine switch */}
      <div className="space-y-2 border-t border-line pt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-semibold text-ink">Движок озвучки</h2>
          <span className="text-[11px] text-ink-muted truncate">
            {settings.engine === "studio" && "Макс. выразительность"}
            {settings.engine === "fast" && "Экономия квоты"}
            {settings.engine === "offline" && "Без лимитов и сети"}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1 p-1 bg-surface-subtle rounded-lg">
          {(
            [
              { id: "studio", label: "Студийный" },
              { id: "fast", label: "Быстрый" },
              { id: "offline", label: "Офлайн" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onChangeSettings({ engine: mode.id })}
              className={`py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                settings.engine === mode.id
                  ? "bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Voices section: Offline system voices OR Cloud 16 voices */}
      {isOffline ? (
        <div className="space-y-3 border-t border-line pt-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xs font-semibold text-ink">Голоса системы</h2>
            <span className="text-[11px] text-ink-muted font-mono tabular-nums">
              {offlineFiltered.matched.length}
            </span>
          </div>

          {!isOfflineSpeechSupported() ? (
            <p className="text-xs text-accent">
              Этот браузер не поддерживает локальный синтез речи. Попробуйте Chrome, Edge или Safari.
            </p>
          ) : offlineFiltered.matched.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Системные голоса не обнаружены. Проверьте языковые пакеты устройства.
            </p>
          ) : (
            <>
              {offlineFiltered.isFallback && (
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  В этой ОС нет отдельного голоса для «{activeLanguage.label}» — показаны все доступные голоса устройства.
                </p>
              )}

              <div className="border border-line rounded-xl bg-surface overflow-y-auto max-h-[240px] divide-y divide-line">
                {offlineFiltered.matched.map((voice) => {
                  const active = settings.offlineVoiceURI === voice.voiceURI;
                  const isPlaying = playingVoice === voice.voiceURI;
                  return (
                    <div
                      key={voice.voiceURI}
                      className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                        active ? "bg-accent-soft/55" : "hover:bg-canvas/70"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onChangeSettings({ offlineVoiceURI: voice.voiceURI })}
                        className="flex-1 text-left cursor-pointer min-w-0"
                      >
                        <div className={`text-xs font-semibold truncate ${active ? "text-accent" : "text-ink"}`}>
                          {voice.name}
                        </div>
                        <div className="text-[11px] text-ink-muted font-mono">
                          {voice.lang}
                          {voice.localService ? " · локально" : ""}
                        </div>
                      </button>

                      <button
                        type="button"
                        aria-label={isPlaying ? `Остановить ${voice.name}` : `Прослушать ${voice.name}`}
                        onClick={() => handlePreviewSystemVoice(voice)}
                        className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          isPlaying
                            ? "bg-accent text-white"
                            : "text-ink-secondary hover:text-ink hover:bg-surface-subtle"
                        }`}
                      >
                        {isPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3 pt-1">
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-ink-secondary font-medium">Базовый темп</span>
                    <span className="font-mono tabular-nums text-ink">
                      {(settings.offlineRate ?? 1).toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.7}
                    max={1.4}
                    step={0.05}
                    value={settings.offlineRate ?? 1}
                    onChange={(e) => onChangeSettings({ offlineRate: Number(e.target.value) })}
                    className="w-full accent-accent cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-ink-secondary font-medium">Высота тона</span>
                    <span className="font-mono tabular-nums text-ink">
                      {(settings.offlinePitch ?? 1).toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={1.25}
                    step={0.05}
                    value={settings.offlinePitch ?? 1}
                    onChange={(e) => onChangeSettings({ offlinePitch: Number(e.target.value) })}
                    className="w-full accent-accent cursor-pointer"
                  />
                </label>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-2.5 border-t border-line pt-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xs font-semibold text-ink">Голос диктора</h2>
            <span className="text-[11px] text-ink-muted font-mono tabular-nums">
              {filteredCloudVoices.length} из {VOICE_OPTIONS.length}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-surface-subtle rounded-lg">
            {(
              [
                { id: "all", label: "Все" },
                { id: "female", label: "Жен." },
                { id: "male", label: "Муж." },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setGenderFilter(item.id)}
                className={`py-1 px-2 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  genderFilter === item.id
                    ? "bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1">
            {TIMBRE_FILTERS.map((tag) => {
              const active = timbreFilter === tag.id;
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => setTimbreFilter(tag.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-ink text-white border-ink"
                      : "bg-surface text-ink-secondary border-line hover:border-line-strong hover:text-ink"
                  }`}
                >
                  {tag.label}
                </button>
              );
            })}
          </div>

          <div className="border border-line rounded-xl bg-surface overflow-y-auto max-h-[280px] divide-y divide-line">
            {filteredCloudVoices.length === 0 ? (
              <div className="p-4 text-center space-y-2">
                <p className="text-xs text-ink-muted">Нет голосов под эти фильтры.</p>
                <button
                  type="button"
                  onClick={() => {
                    setGenderFilter("all");
                    setTimbreFilter("all");
                  }}
                  className="text-xs font-medium text-accent hover:text-accent-hover cursor-pointer"
                >
                  Сбросить фильтры
                </button>
              </div>
            ) : (
              filteredCloudVoices.map((voice) => {
                const active = settings.voice === voice.id;
                const isLoading = loadingVoice === voice.id;
                const isPlaying = playingVoice === voice.id;
                return (
                  <div
                    key={voice.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 transition-colors ${
                      active ? "bg-accent-soft/55" : "hover:bg-canvas/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onChangeSettings({ voice: voice.id })}
                      className="flex-1 text-left cursor-pointer min-w-0"
                    >
                      <div className="flex items-baseline gap-2">
                        <span
                          className={`text-sm font-semibold ${
                            active ? "text-accent" : "text-ink"
                          }`}
                        >
                          {voice.label}
                        </span>
                        <span className="text-[11px] text-ink-muted">{voice.genderRu}</span>
                      </div>
                      <div className="text-[11px] text-ink-secondary truncate mt-0.5">
                        {voice.timbreRu}
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-label={
                        isPlaying
                          ? `Остановить ${voice.label}`
                          : `Прослушать ${voice.label} (${activeLanguage.shortLabel})`
                      }
                      title={`Прослушать на ${activeLanguage.label.toLowerCase()}м`}
                      onClick={() => void previewCloudVoice(voice.id)}
                      disabled={isLoading}
                      className={`h-8 w-8 rounded-md flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                        isPlaying
                          ? "bg-accent text-white"
                          : "text-ink-secondary hover:text-ink hover:bg-surface-subtle"
                      }`}
                    >
                      {isLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {selectedCloudVoice && (
            <p className="text-[11px] text-ink-muted">
              Выбран: <span className="font-medium text-ink">{selectedCloudVoice.label}</span> · {selectedCloudVoice.bestForRu}
            </p>
          )}
        </div>
      )}

      {/* Video style presets */}
      <div className="space-y-2 border-t border-line pt-4">
        <h2 className="text-xs font-semibold text-ink">Стиль подачи видео</h2>
        <div className="flex flex-wrap gap-1.5">
          {VIDEO_STYLE_PRESETS.map((preset) => {
            const active = settings.stylePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeSettings({ stylePreset: preset.id })}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-ink text-white border-ink"
                    : "bg-surface text-ink-secondary border-line hover:border-line-strong hover:text-ink"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cloud-only options */}
      {!isOffline && (
        <>
          <div className="space-y-2 border-t border-line pt-4">
            <label htmlFor="custom-direction" className="block text-xs font-semibold text-ink">
              Подсказка режиссёру
            </label>
            <textarea
              id="custom-direction"
              value={settings.customDirection}
              onChange={(e) => onChangeSettings({ customDirection: e.target.value })}
              rows={2}
              placeholder="Например: warm smile, slightly slower before the final thought"
              className="w-full resize-none px-3 py-2 text-xs leading-relaxed text-ink bg-surface border border-line rounded-lg placeholder:text-ink-muted/75 focus:outline-none focus:border-line-strong"
            />
          </div>

          <div className="space-y-3 border-t border-line pt-4">
            <h2 className="text-xs font-semibold text-ink">Естественность речи</h2>

            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-ink">Дыхание и паузы</div>
                <div className="text-[11px] text-ink-muted mt-0.5">
                  Умеренные вдохи и драматические паузы в студийном режиме
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.naturalBreaths}
                onChange={(e) => onChangeSettings({ naturalBreaths: e.target.checked })}
                className="mt-0.5 accent-accent h-4 w-4 rounded cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-ink">Акценты на словах</div>
                <div className="text-[11px] text-ink-muted mt-0.5">
                  Подсвечивать ударные слова в разборе интонации
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.wordEmphasis}
                onChange={(e) => onChangeSettings({ wordEmphasis: e.target.checked })}
                className="mt-0.5 accent-accent h-4 w-4 rounded cursor-pointer shrink-0"
              />
            </label>
          </div>
        </>
      )}
    </aside>
  );
}
