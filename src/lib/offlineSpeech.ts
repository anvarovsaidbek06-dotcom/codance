import type {
  ProsodySegment,
  SpeechLanguage,
  VideoStylePresetId,
} from "../../shared/types.ts";
import {
  buildSrtFromSegments,
  countWords,
  estimateDurationSeconds,
} from "../../shared/types.ts";

export interface OfflineBeat {
  id: string;
  text: string;
  roleRu: string;
  emotionRu: string;
  noteRu: string;
  rateMultiplier: number;
  pitchMultiplier: number;
  pauseAfterMs: number;
}

export function isOfflineSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

export function getSystemVoices(): SpeechSynthesisVoice[] {
  if (!isOfflineSpeechSupported()) return [];
  return window.speechSynthesis.getVoices();
}

export function filterVoicesForLanguage(
  voices: SpeechSynthesisVoice[],
  language: SpeechLanguage
): { matched: SpeechSynthesisVoice[]; isFallback: boolean } {
  const prefix = language === "uz" ? "uz" : language === "ru" ? "ru" : "en";
  const matched = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  if (matched.length > 0) {
    return { matched, isFallback: false };
  }
  return { matched: voices, isFallback: voices.length > 0 };
}

export function pickDefaultOfflineVoice(
  voices: SpeechSynthesisVoice[],
  language: SpeechLanguage,
  preferredURI?: string
): SpeechSynthesisVoice | undefined {
  if (preferredURI) {
    const exact = voices.find((v) => v.voiceURI === preferredURI);
    if (exact) return exact;
  }
  const { matched } = filterVoicesForLanguage(voices, language);
  return matched[0] ?? voices[0];
}

function splitIntoBeats(rawText: string): string[] {
  const cleaned = rawText
    .replace(/<[^>]+>/g, " ")
    .replace(/\|[^|]+\|/g, " ")
    .replace(/\r\n/g, "\n")
    .trim();

  if (!cleaned) return [];

  const paragraphs = cleaned.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const beats: string[] = [];

  for (const para of paragraphs) {
    const parts = para.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) ?? [para];
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      // Split very long sentences at em-dashes for smoother breathing
      if (trimmed.length > 150 && trimmed.includes("—")) {
        const subParts = trimmed.split(/\s*—\s*/).map((s) => s.trim()).filter(Boolean);
        subParts.forEach((sp, i) => {
          beats.push(i < subParts.length - 1 ? `${sp} —` : sp);
        });
      } else {
        beats.push(trimmed);
      }
    }
  }
  return beats;
}

/**
 * Local offline prosody planner (zero API calls, zero internet):
 * Shapes pitch, rate, and pause timing per beat from punctuation and video position.
 */
export function buildOfflineBeats(
  text: string,
  stylePreset: VideoStylePresetId,
  language: SpeechLanguage
): { beats: OfflineBeat[]; segments: ProsodySegment[]; srtContent: string; estimatedSeconds: number } {
  const rawBeats = splitIntoBeats(text);
  const styleRateBase =
    stylePreset === "shorts"
      ? 1.12
      : stylePreset === "youtube"
        ? 1.04
        : stylePreset === "documentary"
          ? 0.92
          : stylePreset === "calm"
            ? 0.88
            : stylePreset === "storytelling"
              ? 0.95
              : 1.0;

  const beats: OfflineBeat[] = rawBeats.map((beatText, idx) => {
    const isFirst = idx === 0;
    const isLast = idx === rawBeats.length - 1;
    const isQuestion = beatText.endsWith("?");
    const isExclamation = beatText.endsWith("!");
    const isEllipsis = beatText.endsWith("...") || beatText.endsWith("…");
    const isDashPause = beatText.endsWith("—");

    let rateMultiplier = styleRateBase;
    let pitchMultiplier = 1.0;
    let pauseAfterMs = 340;
    let emotionRu = "Ровный ритм";
    let noteRu = "Естественная пауза в конце фразы.";

    if (isQuestion) {
      pitchMultiplier = 1.09;
      rateMultiplier = styleRateBase * 0.98;
      pauseAfterMs = 460;
      emotionRu = "Вопросительный подъём";
      noteRu = "Лёгкий подъём тона вверх и пауза на осмысление.";
    } else if (isExclamation) {
      pitchMultiplier = 1.06;
      rateMultiplier = styleRateBase * 1.06;
      pauseAfterMs = 420;
      emotionRu = "Энергичный акцент";
      noteRu = "Чуть выше и быстрее для акцента в кадре.";
    } else if (isEllipsis) {
      pitchMultiplier = 0.95;
      rateMultiplier = styleRateBase * 0.9;
      pauseAfterMs = 620;
      emotionRu = "Задумчивая пауза";
      noteRu = "Замедление темпа и увеличенная пауза.";
    } else if (isDashPause) {
      pitchMultiplier = 1.02;
      rateMultiplier = styleRateBase * 0.97;
      pauseAfterMs = 380;
      emotionRu = "Связка / интрига";
      noteRu = "Короткая смысловая пауза перед продолжением.";
    } else if (isFirst) {
      pitchMultiplier = 1.04;
      rateMultiplier = styleRateBase * 1.03;
      emotionRu = "Хук / старт";
      noteRu = "Живое начало для удержания внимания.";
    } else if (isLast) {
      pitchMultiplier = 0.96;
      rateMultiplier = styleRateBase * 0.94;
      pauseAfterMs = 200;
      emotionRu = "Финальная точка";
      noteRu = "Чуть спокойнее и ниже к концу ролика.";
    }

    const roleRu = isFirst
      ? "Старт"
      : isLast
        ? "Финал"
        : isQuestion
          ? "Вопрос"
          : `Фраза ${idx + 1}`;

    return {
      id: `offline-${idx}`,
      text: beatText,
      roleRu,
      emotionRu,
      noteRu,
      rateMultiplier: Number(rateMultiplier.toFixed(2)),
      pitchMultiplier: Number(pitchMultiplier.toFixed(2)),
      pauseAfterMs,
    };
  });

  const segments: ProsodySegment[] = beats.map((b) => ({
    id: b.id,
    roleRu: b.roleRu,
    text: b.text,
    style: `Offline prosody: rate ${b.rateMultiplier}x, pitch ${b.pitchMultiplier}x, pause ${b.pauseAfterMs}ms`,
    emotionRu: b.emotionRu,
    noteRu: b.noteRu,
    stressWords: [],
  }));

  const estimatedSeconds = Math.max(
    beats.length * 0.8,
    estimateDurationSeconds(text, stylePreset, language) || beats.reduce((s, b) => s + Math.max(1, countWords(b.text) * 0.45), 0)
  );
  const srtContent = buildSrtFromSegments(
    beats.map((b) => ({ text: b.text })),
    estimatedSeconds
  );

  return { beats, segments, srtContent, estimatedSeconds };
}

export function stopOfflineSpeech(): void {
  if (!isOfflineSpeechSupported()) return;
  window.speechSynthesis.cancel();
}

export function previewOfflineVoice(params: {
  text: string;
  voice?: SpeechSynthesisVoice;
  rate: number;
  pitch: number;
  langFallback: string;
  onEnd?: () => void;
}): void {
  if (!isOfflineSpeechSupported()) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(params.text);
  if (params.voice) {
    utter.voice = params.voice;
    utter.lang = params.voice.lang;
  } else {
    utter.lang = params.langFallback;
  }
  utter.rate = Math.min(2, Math.max(0.5, params.rate));
  utter.pitch = Math.min(1.8, Math.max(0.5, params.pitch));
  utter.onend = () => params.onEnd?.();
  utter.onerror = () => params.onEnd?.();
  window.speechSynthesis.speak(utter);
}
