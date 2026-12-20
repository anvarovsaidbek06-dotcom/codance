import { useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import type {
  ApiErrorDiagnostic,
  AppTab,
  DialogueAnalysisResult,
  DialogueLine,
  DialogueSpeaker,
  ProsodyAnalysisResult,
  ProsodySegment,
  SampleScript,
  SynthesizedAudioResponse,
  VoiceSettings,
} from "../shared/types.ts";
import {
  buildSrtFromSegments,
  DEFAULT_DIALOGUE_LINES,
  DEFAULT_DIALOGUE_SPEAKERS,
  estimateDurationSeconds,
  getEffectiveLocale,
  SAMPLE_SCRIPTS,
} from "../shared/types.ts";
import { ChatGPTView } from "./components/ChatGPTView.tsx";
import { DialogueView } from "./components/DialogueView.tsx";
import { ErrorNotice } from "./components/ErrorNotice.tsx";
import { InspectorSidebar } from "./components/InspectorSidebar.tsx";
import type { OfflinePlaybackState } from "./components/OfflinePlayer.tsx";
import { PWAInstallButton } from "./components/PWAInstallButton.tsx";
import { StoryboardView } from "./components/StoryboardView.tsx";
import { StudioView } from "./components/StudioView.tsx";
import type { ActiveAudioTrack } from "./components/WaveformPlayer.tsx";
import { useOnlineStatus } from "./hooks/usePWAInstall.ts";
import { base64ToBlob, extractWaveformPeaks } from "./lib/audio.ts";
import type { OfflineBeat } from "./lib/offlineSpeech.ts";
import {
  buildOfflineBeats,
  getSystemVoices,
  isOfflineSpeechSupported,
  pickDefaultOfflineVoice,
  stopOfflineSpeech,
} from "./lib/offlineSpeech.ts";

const NAV_TABS: Array<{ id: AppTab; label: string }> = [
  { id: "studio", label: "Студия" },
  { id: "storyboard", label: "Раскадровка" },
  { id: "dialogue", label: "Диалог" },
  { id: "chatgpt", label: "ChatGPT" },
];

function getAnalysisKey(text: string, s: VoiceSettings): string {
  return JSON.stringify({
    text: text.trim(),
    language: s.language,
    accent: getEffectiveLocale(s.language, s.accent),
    stylePreset: s.stylePreset,
    customDirection: s.customDirection.trim(),
    naturalBreaths: s.naturalBreaths,
    wordEmphasis: s.wordEmphasis,
    engine: s.engine === "offline" ? "studio" : s.engine,
  });
}

function parseApiDiagnostic(
  data: Partial<ApiErrorDiagnostic>,
  fallbackError: string,
  fallbackTitle: string
): ApiErrorDiagnostic {
  return {
    error: data.error || fallbackError,
    errorCode: data.errorCode || "SERVER",
    errorTitle: data.errorTitle || fallbackTitle,
    retryAfterSeconds: data.retryAfterSeconds,
    suggestion: data.suggestion,
  };
}

function buildNetworkDiagnostic(err: unknown, fallback: string): ApiErrorDiagnostic {
  return {
    error: err instanceof Error ? err.message : fallback,
    errorCode: "OFFLINE_NETWORK",
    errorTitle: "Нет связи с сервером",
    suggestion:
      "Проверьте подключение к интернету или переключитесь на Офлайн-движок для работы без сети и лимитов.",
  };
}

function parseOfflineStyleNumbers(style: string): {
  rateMultiplier: number;
  pitchMultiplier: number;
  pauseAfterMs: number;
} {
  const rateMatch = style.match(/rate\s+([\d.]+)/i);
  const pitchMatch = style.match(/pitch\s+([\d.]+)/i);
  const pauseMatch = style.match(/pause\s+(\d+)/i);
  return {
    rateMultiplier: rateMatch ? Number(rateMatch[1]) || 1 : 1,
    pitchMultiplier: pitchMatch ? Number(pitchMatch[1]) || 1 : 1,
    pauseAfterMs: pauseMatch ? Number(pauseMatch[1]) || 320 : 320,
  };
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<AppTab>("studio");
  const [script, setScript] = useState<string>(SAMPLE_SCRIPTS[0].text);
  const [settings, setSettings] = useState<VoiceSettings>({
    language: "en",
    voice: "Puck",
    accent: "en-US",
    stylePreset: "youtube",
    customDirection: "",
    engine: "studio",
    naturalBreaths: true,
    wordEmphasis: true,
    autoDirect: true,
    offlineRate: 1,
    offlinePitch: 1,
  });

  // Monologue storyboard state
  const [segments, setSegments] = useState<ProsodySegment[]>([]);
  const [directorSummaryRu, setDirectorSummaryRu] = useState<string>("");
  const [pacingRu, setPacingRu] = useState<string>("");
  const lastAnalysisKeyRef = useRef<string | null>(null);

  // Dialogue state
  const [speakers, setSpeakers] = useState<[DialogueSpeaker, DialogueSpeaker]>(
    DEFAULT_DIALOGUE_SPEAKERS
  );
  const [dialogueLines, setDialogueLines] = useState<DialogueLine[]>(DEFAULT_DIALOGUE_LINES);
  const [dialogueSummaryRu, setDialogueSummaryRu] = useState<string>("");

  // Active synthesized cloud track (no persistent history — in-memory only)
  const [audioTrack, setAudioTrack] = useState<ActiveAudioTrack | null>(null);
  const currentUrlRef = useRef<string | null>(null);

  // Offline Web Speech playback state
  const [offlinePlayback, setOfflinePlayback] = useState<OfflinePlaybackState | null>(null);
  const offlineRunIdRef = useRef<number>(0);
  const offlineTimerRef = useRef<number | null>(null);
  const offlinePausedRef = useRef<boolean>(false);
  const offlineWaitingNextRef = useRef<boolean>(false);
  const offlineBeatsRef = useRef<OfflineBeat[]>([]);
  const offlineIndexRef = useRef<number>(0);

  // Loading & diagnostic error states
  const [busyPhase, setBusyPhase] = useState<"idle" | "analyzing" | "synthesizing">("idle");
  const [errorDiagnostic, setErrorDiagnostic] = useState<ApiErrorDiagnostic | null>(null);
  const retryActionRef = useRef<(() => void) | null>(null);

  const showError = (diag: ApiErrorDiagnostic, retryFn?: () => void) => {
    retryActionRef.current = retryFn ?? null;
    setErrorDiagnostic(diag);
  };

  const clearError = () => {
    retryActionRef.current = null;
    setErrorDiagnostic(null);
  };

  const clearOfflineGapTimer = () => {
    if (offlineTimerRef.current !== null) {
      window.clearTimeout(offlineTimerRef.current);
      offlineTimerRef.current = null;
    }
  };

  const stopOfflineEngine = () => {
    offlineRunIdRef.current += 1;
    offlinePausedRef.current = false;
    offlineWaitingNextRef.current = false;
    clearOfflineGapTimer();
    stopOfflineSpeech();
  };

  useEffect(() => {
    return () => {
      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current);
      }
      stopOfflineEngine();
    };
  }, []);

  useEffect(() => {
    if (settings.engine !== "offline") {
      stopOfflineEngine();
      setOfflinePlayback(null);
    }
  }, [settings.engine]);

  const installAudioResponse = async (
    data: SynthesizedAudioResponse,
    voiceLabel: string,
    engineLabel: string
  ) => {
    const { blob, buffer } = base64ToBlob(data.audioBase64, data.mimeType || "audio/wav");
    const nextUrl = URL.createObjectURL(blob);
    let peaks: number[] = [];
    let decodedDuration = data.durationSeconds;

    try {
      const extracted = await extractWaveformPeaks(buffer, 128);
      peaks = extracted.peaks;
      if (extracted.duration > 0) decodedDuration = extracted.duration;
    } catch {
      peaks = Array.from({ length: 96 }, (_, i) => 0.25 + 0.45 * Math.abs(Math.sin(i * 0.35)));
    }

    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current);
    }
    currentUrlRef.current = nextUrl;

    setAudioTrack({
      url: nextUrl,
      filename: data.filename,
      durationSeconds: decodedDuration,
      sampleRate: data.sampleRate,
      voiceLabel,
      engineLabel,
      srtContent: data.srtContent || "",
      peaks,
    });
  };

  const updateSettings = (patch: Partial<VoiceSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const playOfflineBeatAt = (runId: number, index: number) => {
    if (runId !== offlineRunIdRef.current) return;
    const beats = offlineBeatsRef.current;
    if (index >= beats.length) {
      offlineWaitingNextRef.current = false;
      setOfflinePlayback((prev) =>
        prev ? { ...prev, activeIndex: Math.max(0, beats.length - 1), status: "stopped" } : null
      );
      return;
    }

    const beat = beats[index];
    offlineIndexRef.current = index;
    offlineWaitingNextRef.current = false;
    setOfflinePlayback((prev) =>
      prev ? { ...prev, activeIndex: index, status: "playing" } : null
    );

    const effectiveLocale = getEffectiveLocale(settings.language, settings.accent);
    const voice = pickDefaultOfflineVoice(
      getSystemVoices(),
      settings.language,
      settings.offlineVoiceURI
    );

    const utter = new SpeechSynthesisUtterance(beat.text);
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    } else {
      utter.lang = effectiveLocale;
    }

    const baseRate = settings.offlineRate ?? 1;
    const basePitch = settings.offlinePitch ?? 1;
    utter.rate = Math.min(2, Math.max(0.5, baseRate * beat.rateMultiplier));
    utter.pitch = Math.min(1.8, Math.max(0.5, basePitch * beat.pitchMultiplier));

    utter.onend = () => {
      if (runId !== offlineRunIdRef.current) return;
      if (index + 1 >= beats.length) {
        setOfflinePlayback((prev) =>
          prev ? { ...prev, activeIndex: index, status: "stopped" } : null
        );
        return;
      }
      offlineWaitingNextRef.current = true;
      offlineIndexRef.current = index + 1;
      if (offlinePausedRef.current) return;

      offlineTimerRef.current = window.setTimeout(() => {
        if (runId !== offlineRunIdRef.current || offlinePausedRef.current) return;
        playOfflineBeatAt(runId, index + 1);
      }, Math.max(120, beat.pauseAfterMs));
    };

    utter.onerror = (event) => {
      if (runId !== offlineRunIdRef.current) return;
      if (event.error === "canceled" || event.error === "interrupted") return;
      if (index + 1 < beats.length) {
        offlineTimerRef.current = window.setTimeout(() => {
          playOfflineBeatAt(runId, index + 1);
        }, 180);
      } else {
        setOfflinePlayback((prev) => (prev ? { ...prev, status: "stopped" } : null));
      }
    };

    window.speechSynthesis.speak(utter);
  };

  const startOfflineSequence = (
    beats: OfflineBeat[],
    meta: { voiceLabel: string; estimatedSeconds: number; srtContent: string; filename: string },
    startIndex = 0
  ) => {
    if (!isOfflineSpeechSupported()) {
      showError({
        error: "Этот браузер не поддерживает локальный синтез речи (Web Speech API).",
        errorCode: "SERVER",
        errorTitle: "Офлайн-озвучка недоступна",
        suggestion: "Откройте приложение в Chrome, Edge или Safari либо используйте облачный движок.",
      });
      return;
    }
    if (beats.length === 0) return;

    stopOfflineEngine();
    const runId = offlineRunIdRef.current;
    offlineBeatsRef.current = beats;
    offlineIndexRef.current = startIndex;

    setOfflinePlayback({
      beats,
      activeIndex: startIndex,
      status: "playing",
      voiceLabel: meta.voiceLabel,
      estimatedSeconds: meta.estimatedSeconds,
      srtContent: meta.srtContent,
      filename: meta.filename,
    });

    playOfflineBeatAt(runId, startIndex);
  };

  const handleOfflinePauseToggle = () => {
    if (!offlinePlayback) return;
    if (offlinePlayback.status === "playing") {
      offlinePausedRef.current = true;
      clearOfflineGapTimer();
      if (isOfflineSpeechSupported()) {
        window.speechSynthesis.pause();
      }
      setOfflinePlayback((prev) => (prev ? { ...prev, status: "paused" } : null));
      return;
    }

    if (offlinePlayback.status === "paused") {
      offlinePausedRef.current = false;
      setOfflinePlayback((prev) => (prev ? { ...prev, status: "playing" } : null));
      if (offlineWaitingNextRef.current) {
        playOfflineBeatAt(offlineRunIdRef.current, offlineIndexRef.current);
      } else if (isOfflineSpeechSupported() && window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      } else {
        playOfflineBeatAt(offlineRunIdRef.current, offlineIndexRef.current);
      }
    }
  };

  const handleOfflineStop = () => {
    stopOfflineEngine();
    setOfflinePlayback((prev) => (prev ? { ...prev, status: "stopped" } : null));
  };

  const handleOfflineReplay = () => {
    if (!offlinePlayback || offlinePlayback.beats.length === 0) return;
    startOfflineSequence(
      offlinePlayback.beats,
      {
        voiceLabel: offlinePlayback.voiceLabel,
        estimatedSeconds: offlinePlayback.estimatedSeconds,
        srtContent: offlinePlayback.srtContent,
        filename: offlinePlayback.filename,
      },
      0
    );
  };

  const getOfflineVoiceLabel = () => {
    const voice = pickDefaultOfflineVoice(
      getSystemVoices(),
      settings.language,
      settings.offlineVoiceURI
    );
    return voice ? voice.name : `Системный · ${settings.language.toUpperCase()}`;
  };

  const handleSelectSample = (sample: SampleScript) => {
    clearError();
    lastAnalysisKeyRef.current = null;
    setScript(sample.text);
    setSegments([]);
    setDirectorSummaryRu("");
    setPacingRu("");
    updateSettings({
      language: sample.language,
      stylePreset: sample.stylePreset,
      voice: sample.recommendedVoice,
    });
  };

  const handleResetText = () => {
    clearError();
    stopOfflineEngine();
    setOfflinePlayback(null);
    if (activeTab === "dialogue") {
      setDialogueLines([
        {
          id: `line-${Date.now()}`,
          speakerId: "a",
          text: "",
          style: speakers[0].defaultStyle,
          noteRu: "",
        },
      ]);
      setDialogueSummaryRu("");
      return;
    }
    lastAnalysisKeyRef.current = null;
    setScript("");
    setSegments([]);
    setDirectorSummaryRu("");
    setPacingRu("");
    if (activeTab === "chatgpt") {
      setActiveTab("studio");
    }
  };

  const effectiveLocale = getEffectiveLocale(settings.language, settings.accent);

  const runAnalyzeMonologue = async (openStoryboardAfter: boolean) => {
    if (!script.trim()) {
      showError({
        error: "Введите текст сценария для разбора интонации.",
        errorCode: "SERVER",
        errorTitle: "Пустой сценарий",
      });
      return;
    }
    clearError();

    if (settings.engine === "offline") {
      const plan = buildOfflineBeats(script, settings.stylePreset, settings.language);
      lastAnalysisKeyRef.current = null;
      setSegments(plan.segments);
      setDirectorSummaryRu(
        "Локальный разбор по знакам препинания и ритму видео: вопросы с подъёмом тона, акценты на восклицаниях и паузы на многоточиях."
      );
      setPacingRu("Офлайн-ритм без запросов к серверу");
      if (openStoryboardAfter) setActiveTab("storyboard");
      return;
    }

    setBusyPhase("analyzing");
    try {
      const response = await fetch("/api/prosody/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "monologue",
          text: script,
          language: settings.language,
          accent: effectiveLocale,
          stylePreset: settings.stylePreset,
          customDirection: settings.customDirection,
          naturalBreaths: settings.naturalBreaths,
          wordEmphasis: settings.wordEmphasis,
          engine: settings.engine,
        }),
      });
      const data = (await response.json()) as ProsodyAnalysisResult & Partial<ApiErrorDiagnostic>;
      if (!response.ok) {
        showError(
          parseApiDiagnostic(data, "Не удалось разобрать интонацию.", "Ошибка анализа"),
          () => void runAnalyzeMonologue(openStoryboardAfter)
        );
        return;
      }

      setSegments(data.segments);
      setDirectorSummaryRu(data.summaryRu);
      setPacingRu(data.pacingRu);
      lastAnalysisKeyRef.current = getAnalysisKey(script, settings);
      if (openStoryboardAfter) {
        setActiveTab("storyboard");
      }
    } catch (err) {
      showError(
        buildNetworkDiagnostic(err, "Ошибка анализа интонации."),
        () => void runAnalyzeMonologue(openStoryboardAfter)
      );
    } finally {
      setBusyPhase("idle");
    }
  };

  const handleGenerateAuto = async () => {
    if (!script.trim()) {
      showError({
        error: "Введите текст сценария для озвучки.",
        errorCode: "SERVER",
        errorTitle: "Пустой сценарий",
      });
      return;
    }
    clearError();

    if (settings.engine === "offline") {
      const plan = buildOfflineBeats(script, settings.stylePreset, settings.language);
      lastAnalysisKeyRef.current = null;
      setSegments(plan.segments);
      setDirectorSummaryRu(
        "Озвучка выполняется голосом устройства с локальными паузами и интонацией — без интернета и без лимитов."
      );
      setPacingRu("Офлайн-режим");
      startOfflineSequence(plan.beats, {
        voiceLabel: getOfflineVoiceLabel(),
        estimatedSeconds: plan.estimatedSeconds,
        srtContent: plan.srtContent,
        filename: `cadence-offline-${settings.language}.srt`,
      });
      return;
    }

    // Quota-saving reuse: if the exact same script & style were already analyzed, skip gemini-helium
    const currentKey = getAnalysisKey(script, settings);
    const canReuseAnalysis =
      settings.autoDirect &&
      segments.length > 0 &&
      lastAnalysisKeyRef.current === currentKey;

    setBusyPhase(canReuseAnalysis || !settings.autoDirect ? "synthesizing" : "analyzing");

    let phaseTimer: number | undefined;
    if (settings.autoDirect && !canReuseAnalysis) {
      phaseTimer = window.setTimeout(() => {
        setBusyPhase((prev) => (prev === "analyzing" ? "synthesizing" : prev));
      }, 2200);
    }

    try {
      const response = canReuseAnalysis
        ? await fetch("/api/tts/synthesize", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "monologue",
              segments,
              voice: settings.voice,
              language: settings.language,
              accent: effectiveLocale,
              engine: settings.engine,
              customDirection: settings.customDirection,
            }),
          })
        : await fetch("/api/tts/auto", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: script,
              voice: settings.voice,
              language: settings.language,
              accent: effectiveLocale,
              stylePreset: settings.stylePreset,
              customDirection: settings.customDirection,
              engine: settings.engine,
              naturalBreaths: settings.naturalBreaths,
              wordEmphasis: settings.wordEmphasis,
              autoDirect: settings.autoDirect,
            }),
          });

      const data = (await response.json()) as SynthesizedAudioResponse &
        Partial<ApiErrorDiagnostic>;
      if (!response.ok || !data.audioBase64) {
        showError(
          parseApiDiagnostic(data, "Не удалось синтезировать аудио.", "Ошибка озвучки"),
          () => void handleGenerateAuto()
        );
        return;
      }

      if (!canReuseAnalysis && data.segments) {
        setSegments(data.segments);
        lastAnalysisKeyRef.current = currentKey;
      }
      if (data.directorSummaryRu) setDirectorSummaryRu(data.directorSummaryRu);
      if (data.pacingRu) setPacingRu(data.pacingRu);

      await installAudioResponse(
        data,
        `${settings.voice} · ${settings.language.toUpperCase()}`,
        settings.engine === "fast" ? "Быстрый" : "Студийный"
      );
    } catch (err) {
      showError(
        buildNetworkDiagnostic(err, "Ошибка при озвучке текста."),
        () => void handleGenerateAuto()
      );
    } finally {
      if (phaseTimer) window.clearTimeout(phaseTimer);
      setBusyPhase("idle");
    }
  };

  const handleSynthesizeStoryboard = async () => {
    const filled = segments.filter((s) => s.text.trim().length > 0);
    if (filled.length === 0) {
      showError({
        error: "Добавьте хотя бы одну непустую фразу в раскадровку.",
        errorCode: "SERVER",
        errorTitle: "Нет фраз для озвучки",
      });
      return;
    }
    clearError();

    if (settings.engine === "offline") {
      const beats: OfflineBeat[] = filled.map((seg, idx) => {
        const parsed = parseOfflineStyleNumbers(seg.style);
        return {
          id: seg.id || `offline-seg-${idx}`,
          text: seg.text.trim(),
          roleRu: seg.roleRu || `Фраза ${idx + 1}`,
          emotionRu: seg.emotionRu || "Ровный ритм",
          noteRu: seg.noteRu || "",
          rateMultiplier: parsed.rateMultiplier,
          pitchMultiplier: parsed.pitchMultiplier,
          pauseAfterMs: parsed.pauseAfterMs,
        };
      });
      const combinedText = filled.map((s) => s.text).join(" ");
      const estimatedSeconds = Math.max(
        beats.length * 0.8,
        estimateDurationSeconds(combinedText, settings.stylePreset, settings.language)
      );
      const srtContent = buildSrtFromSegments(
        beats.map((b) => ({ text: b.text })),
        estimatedSeconds
      );
      setActiveTab("studio");
      startOfflineSequence(beats, {
        voiceLabel: getOfflineVoiceLabel(),
        estimatedSeconds,
        srtContent,
        filename: `cadence-storyboard-${settings.language}.srt`,
      });
      return;
    }

    setBusyPhase("synthesizing");
    try {
      const response = await fetch("/api/tts/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "monologue",
          segments: filled,
          voice: settings.voice,
          language: settings.language,
          accent: effectiveLocale,
          engine: settings.engine,
          customDirection: settings.customDirection,
        }),
      });
      const data = (await response.json()) as SynthesizedAudioResponse &
        Partial<ApiErrorDiagnostic>;
      if (!response.ok || !data.audioBase64) {
        showError(
          parseApiDiagnostic(data, "Не удалось собрать WAV из раскадровки.", "Ошибка синтеза"),
          () => void handleSynthesizeStoryboard()
        );
        return;
      }

      await installAudioResponse(
        data,
        `${settings.voice} · ${settings.language.toUpperCase()}`,
        settings.engine === "fast" ? "Быстрый" : "Студийный"
      );
    } catch (err) {
      showError(
        buildNetworkDiagnostic(err, "Ошибка синтеза раскадровки."),
        () => void handleSynthesizeStoryboard()
      );
    } finally {
      setBusyPhase("idle");
    }
  };

  const handleAnalyzeDialogue = async () => {
    const filled = dialogueLines.filter((l) => l.text.trim().length > 0);
    if (filled.length === 0) {
      showError({
        error: "Добавьте хотя бы одну реплику для разбора диалога.",
        errorCode: "SERVER",
        errorTitle: "Пустой диалог",
      });
      return;
    }
    clearError();

    if (settings.engine === "offline") {
      showError({
        error: "Авто-разбор диалога с двумя разными голосами требует облачный движок.",
        errorCode: "OFFLINE_NETWORK",
        errorTitle: "Офлайн-режим",
        suggestion:
          "Вы можете сразу нажать «Озвучить диалог» для чтения реплик голосом устройства или переключиться на «Быстрый» / «Студийный».",
      });
      return;
    }

    setBusyPhase("analyzing");
    try {
      const response = await fetch("/api/prosody/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "dialogue",
          language: settings.language,
          accent: effectiveLocale,
          speakers,
          lines: filled,
          customDirection: settings.customDirection,
        }),
      });
      const data = (await response.json()) as DialogueAnalysisResult & Partial<ApiErrorDiagnostic>;
      if (!response.ok) {
        showError(
          parseApiDiagnostic(data, "Не удалось разобрать интонацию диалога.", "Ошибка анализа"),
          () => void handleAnalyzeDialogue()
        );
        return;
      }
      setDialogueLines(data.lines);
      setDialogueSummaryRu(data.summaryRu);
    } catch (err) {
      showError(
        buildNetworkDiagnostic(err, "Ошибка разбора диалога."),
        () => void handleAnalyzeDialogue()
      );
    } finally {
      setBusyPhase("idle");
    }
  };

  const handleSynthesizeDialogue = async () => {
    const filled = dialogueLines.filter((l) => l.text.trim().length > 0);
    if (filled.length === 0) {
      showError({
        error: "Добавьте хотя бы одну непустую реплику в диалог.",
        errorCode: "SERVER",
        errorTitle: "Пустой диалог",
      });
      return;
    }
    clearError();

    if (settings.engine === "offline") {
      const beats: OfflineBeat[] = filled.map((line, idx) => {
        const sp = line.speakerId === "b" ? speakers[1] : speakers[0];
        const clean = line.text.replace(/<[^>]+>/g, " ").replace(/\|[^|]+\|/g, " ").trim();
        return {
          id: line.id || `dlg-offline-${idx}`,
          text: clean,
          roleRu: sp.name || (line.speakerId === "b" ? "Спикер B" : "Спикер A"),
          emotionRu: `${sp.name || sp.id.toUpperCase()} · офлайн`,
          noteRu: line.noteRu || "",
          rateMultiplier: line.speakerId === "b" ? 0.98 : 1.03,
          pitchMultiplier: line.speakerId === "b" ? 1.08 : 0.94,
          pauseAfterMs: 380,
        };
      });
      const combinedText = beats.map((b) => b.text).join(" ");
      const estimatedSeconds = Math.max(
        beats.length * 1.2,
        estimateDurationSeconds(combinedText, settings.stylePreset, settings.language)
      );
      const srtContent = buildSrtFromSegments(
        beats.map((b) => ({ text: b.text, speakerName: b.roleRu })),
        estimatedSeconds
      );
      setActiveTab("studio");
      startOfflineSequence(beats, {
        voiceLabel: `${getOfflineVoiceLabel()} (диалог)`,
        estimatedSeconds,
        srtContent,
        filename: `cadence-dialogue-${settings.language}.srt`,
      });
      return;
    }

    setBusyPhase("synthesizing");
    try {
      const response = await fetch("/api/tts/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "dialogue",
          language: settings.language,
          accent: effectiveLocale,
          speakers,
          lines: filled,
          customDirection: settings.customDirection,
        }),
      });
      const data = (await response.json()) as SynthesizedAudioResponse &
        Partial<ApiErrorDiagnostic>;
      if (!response.ok || !data.audioBase64) {
        showError(
          parseApiDiagnostic(data, "Не удалось синтезировать диалог.", "Ошибка синтеза"),
          () => void handleSynthesizeDialogue()
        );
        return;
      }

      await installAudioResponse(
        data,
        `${speakers[0].voice} + ${speakers[1].voice} · ${settings.language.toUpperCase()}`,
        "Диалог"
      );
    } catch (err) {
      showError(
        buildNetworkDiagnostic(err, "Ошибка озвучки диалога."),
        () => void handleSynthesizeDialogue()
      );
    } finally {
      setBusyPhase("idle");
    }
  };

  const handleSwitchToFast = () => {
    clearError();
    updateSettings({ engine: "fast" });
  };

  const handleSwitchToOffline = () => {
    clearError();
    updateSettings({ engine: "offline" });
  };

  const showInspector = activeTab !== "chatgpt";

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Top Bar Contract: 3 zones, single row */}
      <header className="sticky top-0 z-20 bg-canvas/95 backdrop-blur-sm border-b border-line">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => setActiveTab("studio")}
            className="text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cadence
          </button>

          <nav aria-label="Разделы студии" className="flex items-center gap-5 sm:gap-7 overflow-x-auto">
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    clearError();
                    setActiveTab(tab.id);
                  }}
                  className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? "text-ink" : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-accent"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={handleResetText}
              className="hidden sm:inline-flex px-3.5 py-1.5 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Новый текст
            </button>
          </div>
        </div>
      </header>

      {/* Main workspace */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-5 sm:px-8 py-8">
        {!isOnline && (
          <div className="mb-6 bg-surface border border-line-strong rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2.5 text-ink">
              <WifiOff className="w-4 h-4 text-ink-secondary shrink-0" />
              <span>Нет подключения к интернету — доступен локальный режим без лимитов.</span>
            </div>
            {settings.engine !== "offline" && (
              <button
                type="button"
                onClick={handleSwitchToOffline}
                className="px-3 py-1.5 text-xs font-medium text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Перейти в Офлайн
              </button>
            )}
          </div>
        )}

        {errorDiagnostic && (
          <ErrorNotice
            diagnostic={errorDiagnostic}
            canRetry={retryActionRef.current !== null}
            onRetry={() => {
              const fn = retryActionRef.current;
              clearError();
              fn?.();
            }}
            onSwitchFast={handleSwitchToFast}
            onSwitchOffline={handleSwitchToOffline}
            onDismiss={clearError}
          />
        )}

        <div
          className={
            showInspector
              ? "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_336px] gap-8 items-start"
              : "block"
          }
        >
          <div className="min-w-0">
            {activeTab === "studio" && (
              <StudioView
                script={script}
                onChangeScript={setScript}
                onSelectSample={handleSelectSample}
                settings={settings}
                onToggleAutoDirect={(autoDirect) => updateSettings({ autoDirect })}
                onGenerateAuto={() => void handleGenerateAuto()}
                onAnalyzeOnly={() => void runAnalyzeMonologue(true)}
                busyPhase={busyPhase}
                audioTrack={audioTrack}
                offlinePlayback={offlinePlayback}
                onOfflinePauseToggle={handleOfflinePauseToggle}
                onOfflineReplay={handleOfflineReplay}
                onOfflineStop={handleOfflineStop}
                directorSummaryRu={directorSummaryRu}
                pacingRu={pacingRu}
                segments={segments}
                onOpenStoryboard={() => setActiveTab("storyboard")}
              />
            )}

            {activeTab === "storyboard" && (
              <StoryboardView
                segments={segments}
                onChangeSegments={setSegments}
                directorSummaryRu={directorSummaryRu}
                pacingRu={pacingRu}
                settings={settings}
                hasSourceScript={script.trim().length > 0}
                isAnalyzing={busyPhase === "analyzing"}
                isSynthesizing={busyPhase === "synthesizing"}
                onAnalyzeFromScript={() => void runAnalyzeMonologue(false)}
                onSynthesizeStoryboard={() => void handleSynthesizeStoryboard()}
                audioTrack={audioTrack}
                onError={showError}
              />
            )}

            {activeTab === "dialogue" && (
              <DialogueView
                language={settings.language}
                speakers={speakers}
                onChangeSpeakers={setSpeakers}
                lines={dialogueLines}
                onChangeLines={setDialogueLines}
                summaryRu={dialogueSummaryRu}
                isAnalyzing={busyPhase === "analyzing"}
                isSynthesizing={busyPhase === "synthesizing"}
                onAnalyzeDialogue={() => void handleAnalyzeDialogue()}
                onSynthesizeDialogue={() => void handleSynthesizeDialogue()}
                audioTrack={audioTrack}
              />
            )}

            {activeTab === "chatgpt" && <ChatGPTView />}
          </div>

          {showInspector && (
            <InspectorSidebar
              settings={settings}
              onChangeSettings={updateSettings}
              onError={showError}
            />
          )}
        </div>
      </main>
    </div>
  );
}
