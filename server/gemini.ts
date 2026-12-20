import { GoogleGenAI } from "@google/genai";
import type {
  ApiLocaleCode,
  DialogueAnalysisResult,
  DialogueLine,
  DialogueSpeaker,
  EngineMode,
  ProsodyAnalysisResult,
  ProsodySegment,
  SpeechLanguage,
  VideoStylePresetId,
  VoiceId,
} from "../shared/types.ts";
import { getPresetHint, VOICE_OPTIONS } from "../shared/types.ts";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const VALID_VOICES = new Set<VoiceId>(VOICE_OPTIONS.map((v) => v.id));
const VOICE_IDS_ARRAY = VOICE_OPTIONS.map((v) => v.id);

function sanitizeVoice(voice: string | undefined): VoiceId {
  if (voice && VALID_VOICES.has(voice as VoiceId)) {
    return voice as VoiceId;
  }
  return "Kore";
}

function sanitizeStylePreset(preset: string | undefined): VideoStylePresetId {
  const allowed: VideoStylePresetId[] = [
    "auto",
    "youtube",
    "shorts",
    "tutorial",
    "documentary",
    "commercial",
    "storytelling",
    "calm",
  ];
  if (preset && allowed.includes(preset as VideoStylePresetId)) {
    return preset as VideoStylePresetId;
  }
  return "auto";
}

/**
 * Normalizes any user or API locale code to:
 * - language: 'en' | 'ru' | 'uz'
 * - ttsLanguage: BCP-47 code accepted by Gemini 3.8 TTS ('en-US' | 'en-GB' | 'en-AU' | 'ru-RU' | 'uzn')
 * - displayLocale: human-facing locale code
 */
export function resolveLocale(
  rawLanguage?: string,
  rawLocale?: string
): { language: SpeechLanguage; ttsLanguage: string; displayLocale: ApiLocaleCode } {
  const combined = `${rawLocale ?? ""} ${rawLanguage ?? ""}`.trim().toLowerCase();
  if (combined.includes("uzn") || combined.includes("uz-uz") || /\buz\b/.test(combined) || combined.includes("uzbek")) {
    return { language: "uz", ttsLanguage: "uzn", displayLocale: "uz-UZ" };
  }
  if (combined.includes("ru-ru") || /\bru\b/.test(combined) || combined.includes("russian")) {
    return { language: "ru", ttsLanguage: "ru-RU", displayLocale: "ru-RU" };
  }
  if (combined.includes("en-gb")) {
    return { language: "en", ttsLanguage: "en-GB", displayLocale: "en-GB" };
  }
  if (combined.includes("en-au")) {
    return { language: "en", ttsLanguage: "en-AU", displayLocale: "en-AU" };
  }
  return { language: "en", ttsLanguage: "en-US", displayLocale: "en-US" };
}

function languageDirective(language: SpeechLanguage): string {
  if (language === "ru") {
    return "The script language is RUSSIAN (Русский). Keep every single word in Russian Cyrillic exactly as written. Never translate to English.";
  }
  if (language === "uz") {
    return "The script language is UZBEK (Northern Uzbek). CRITICAL: Preserve the EXACT original script/alphabet of the input text — if the user wrote in Uzbek Latin (O'zbekcha), output Uzbek Latin; if the user wrote in Uzbek Cyrillic (Ўзбекча), output Uzbek Cyrillic. Never transliterate or translate.";
  }
  return "The script language is ENGLISH. Keep every single word in English exactly as written. Never translate.";
}

export function getWavInfo(wavBuffer: Buffer): { sampleRate: number; durationSeconds: number } {
  let sampleRate = 24000;
  let byteRate = 48000;
  let dataSize = Math.max(0, wavBuffer.length - 44);

  if (
    wavBuffer.length >= 44 &&
    wavBuffer.toString("ascii", 0, 4) === "RIFF" &&
    wavBuffer.toString("ascii", 8, 12) === "WAVE"
  ) {
    let offset = 12;
    while (offset + 8 <= wavBuffer.length) {
      const chunkId = wavBuffer.toString("ascii", offset, offset + 4);
      const chunkSize = wavBuffer.readUInt32LE(offset + 4);
      if (chunkId === "fmt " && offset + 8 + 16 <= wavBuffer.length) {
        sampleRate = wavBuffer.readUInt32LE(offset + 12) || 24000;
        byteRate = wavBuffer.readUInt32LE(offset + 16) || sampleRate * 2;
      } else if (chunkId === "data") {
        dataSize = Math.min(chunkSize, wavBuffer.length - (offset + 8));
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }

  const durationSeconds = byteRate > 0 ? Number((dataSize / byteRate).toFixed(2)) : 0;
  return { sampleRate, durationSeconds };
}

export interface ApiErrorInfo {
  status: number;
  errorCode:
    | "RATE_LIMIT_RPM"
    | "RATE_LIMIT_RPD"
    | "QUOTA_BILLING"
    | "AUTH"
    | "NOT_FOUND"
    | "SERVER";
  errorTitle: string;
  message: string;
  retryAfterSeconds?: number;
  suggestion?: string;
}

function extractRetrySeconds(error: unknown, rawMessage: string): number | undefined {
  const errObj = error as {
    headers?: { get?: (name: string) => string | null; [k: string]: unknown };
    response?: { headers?: { get?: (name: string) => string | null } };
    details?: Array<{ retryDelay?: string }>;
  } | null;

  const headerRetry =
    errObj?.response?.headers?.get?.("retry-after") ??
    (typeof errObj?.headers?.get === "function" ? errObj.headers.get("retry-after") : undefined);
  if (headerRetry) {
    const parsedHeader = Number(headerRetry);
    if (Number.isFinite(parsedHeader) && parsedHeader > 0) {
      return Math.ceil(parsedHeader);
    }
  }

  if (Array.isArray(errObj?.details)) {
    for (const detail of errObj.details) {
      if (typeof detail?.retryDelay === "string") {
        const m = detail.retryDelay.match(/(\d+(?:\.\d+)?)s/i);
        if (m) return Math.max(1, Math.ceil(Number(m[1])));
      }
    }
  }

  const msgMatch =
    rawMessage.match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i) ||
    rawMessage.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i);
  if (msgMatch) {
    return Math.max(1, Math.ceil(Number(msgMatch[1])));
  }

  return undefined;
}

export function mapGeminiError(error: unknown): ApiErrorInfo {
  const errObj = error as { status?: number; code?: number; message?: string } | null;
  const rawMessage = typeof errObj?.message === "string" ? errObj.message : String(error ?? "");
  const lower = rawMessage.toLowerCase();

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      errorCode: "AUTH",
      errorTitle: "Ключ API не настроен",
      message: "Не найден ключ API на сервере.",
      suggestion: "Проверьте настройки в панели Settings > Secrets или переключитесь на Офлайн-режим.",
    };
  }
  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || errObj?.status === 403) {
    return {
      status: 403,
      errorCode: "AUTH",
      errorTitle: "Доступ к API отклонён",
      message: "Ключ API отклонён или не имеет доступа к выбранной модели.",
      suggestion: "Проверьте ключ в панели Settings > Secrets или используйте Офлайн-режим без ключа.",
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("quota") || lower.includes("rate limit") || errObj?.status === 429) {
    const retryAfterSeconds = extractRetrySeconds(error, rawMessage);
    const isDaily =
      lower.includes("perday") ||
      lower.includes("per day") ||
      lower.includes("daily") ||
      lower.includes("requestsperday");
    const isPerMinute =
      lower.includes("perminute") ||
      lower.includes("per minute") ||
      lower.includes("requestsperminute") ||
      lower.includes("tokensperminute");

    if (isDaily) {
      return {
        status: 429,
        errorCode: "RATE_LIMIT_RPD",
        errorTitle: "Исчерпан дневной лимит запросов (RPD)",
        message: "Закончилась суточная квота бесплатного тарифа Gemini API для этого ключа.",
        retryAfterSeconds,
        suggestion:
          "Чтобы снять жёсткие ограничения, выберите ключ с биллингом в Settings > Secrets — либо переключитесь на Быстрый или безлимитный Офлайн-движок.",
      };
    }

    if (isPerMinute || retryAfterSeconds !== undefined) {
      return {
        status: 429,
        errorCode: "RATE_LIMIT_RPM",
        errorTitle: "Превышен минутный лимит запросов (RPM)",
        message: "Слишком много запросов к модели озвучки за последнюю минуту.",
        retryAfterSeconds: retryAfterSeconds ?? 30,
        suggestion:
          "Подождите окончания таймера и нажмите «Повторить запрос», либо переключитесь на Офлайн-режим без лимитов.",
      };
    }

    return {
      status: 429,
      errorCode: "QUOTA_BILLING",
      errorTitle: "Превышена квота тарифа API",
      message: "Бесплатный тариф Gemini API временно ограничил запросы на озвучку.",
      retryAfterSeconds: 30,
      suggestion:
        "Подключите ключ с включённым биллингом в Settings > Secrets для высоких лимитов, попробуйте Быстрый движок или перейдите в Офлайн-режим.",
    };
  }
  if (lower.includes("not_found") || errObj?.status === 404) {
    return {
      status: 404,
      errorCode: "NOT_FOUND",
      errorTitle: "Модель временно недоступна",
      message: "Запрошенная облачная модель озвучки вернула ошибку 404.",
      suggestion: "Попробуйте Быстрый движок или перейдите в Офлайн-режим.",
    };
  }
  return {
    status: 500,
    errorCode: "SERVER",
    errorTitle: "Ошибка сервиса озвучки",
    message: rawMessage || "Не удалось выполнить запрос к сервису озвучки.",
    suggestion: "Попробуйте повторить запрос через пару секунд или включите Офлайн-режим.",
  };
}

export async function analyzeMonologueProsody(params: {
  text: string;
  language: SpeechLanguage;
  localeLabel: string;
  stylePreset: VideoStylePresetId;
  customDirection: string;
  naturalBreaths: boolean;
  wordEmphasis: boolean;
  engine: EngineMode;
}): Promise<ProsodyAnalysisResult> {
  const canUseVocalTags = params.engine === "studio" && params.naturalBreaths;
  const presetHint = getPresetHint(params.stylePreset);

  const voiceCatalogSummary = VOICE_OPTIONS.map(
    (v) => `${v.id} (${v.gender}, ${v.timbreTags.join("/")})`
  ).join(", ");

  const systemInstruction = [
    "You are an elite multilingual voiceover director for video creators (YouTube, Shorts/Reels, tutorials, documentaries, commercials, storytelling).",
    languageDirective(params.language),
    "Your job is to take raw narration text and direct it so it sounds unmistakably HUMAN — never flat, never robotic, never monotonous.",
    "Break the script into natural dramatic beats (usually 1-2 sentences each, 2 to 10 beats total) so the speaker's intonation, pace, warmth, and energy evolve naturally across the video.",
    "Keep the exact wording and alphabet intact — never rewrite, transliterate, or drop sentences.",
    canUseVocalTags
      ? "Because the Studio TTS engine supports natural vocal tags, subtly insert at most 1-3 well-placed tags across the entire script ONLY where truly natural: <breath> before a longer thought or shift, <laugh> for warm humor, <gasp> for genuine surprise, <sigh> for quiet reflection. Use em-dashes (—) or ellipses (...) for dramatic timing pauses."
      : "Do NOT insert angle-bracket vocal tags like <breath> or <laugh>. Use only clean natural punctuation (em-dashes —, commas, ellipses ...) for pacing.",
    params.wordEmphasis
      ? "Highlight 1-3 key stress words per segment in stressWords so the creator can see which words carry the emotional punch (in the original script's language and alphabet)."
      : "Return an empty stressWords array if emphasis is turned off.",
    "For each segment's `style` field, write a vivid, concise ENGLISH acting/prosody instruction (6-16 words) describing tone, pacing, pitch movement, warmth/gravity, and pauses (e.g., 'Warm, curious opener; slight pause before the question, bright rising finish.').",
    "For `summaryRu`, `pacingRu`, `emotionRu`, `noteRu`, and `roleRu`, write crisp, natural RUSSIAN explanations tailored for a video editor.",
    `Choose the best \`recommendedVoice\` from these 16 studio voices: ${voiceCatalogSummary}.`,
  ].join(" ");

  const prompt = [
    `Target language/locale: ${params.localeLabel}`,
    `Requested video style preset: ${params.stylePreset} (${presetHint})`,
    params.customDirection.trim() ? `Creator direction note: ${params.customDirection.trim()}` : "",
    "",
    "Video script:",
    params.text.trim(),
  ]
    .filter(Boolean)
    .join("\n");

  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    system_instruction: systemInstruction,
    input: prompt,
    generation_config: {
      thinking_level: "low",
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          summaryRu: {
            type: "string",
            description: "Краткое пояснение режиссёра на русском (1-2 предложения), какая интонация выбрана и почему.",
          },
          recommendedVoice: {
            type: "string",
            enum: VOICE_IDS_ARRAY,
          },
          recommendedStyle: {
            type: "string",
            enum: [
              "auto",
              "youtube",
              "shorts",
              "tutorial",
              "documentary",
              "commercial",
              "storytelling",
              "calm",
            ],
          },
          pacingRu: {
            type: "string",
            description: "Короткая заметка о темпе речи для видео на русском.",
          },
          segments: {
            type: "array",
            items: {
              type: "object",
              properties: {
                roleRu: {
                  type: "string",
                  description: "Роль фрагмента в видео (Хук, Контекст, Интрига, Вывод, Финал).",
                },
                text: {
                  type: "string",
                  description: "Spoken text in the original language and alphabet.",
                },
                style: {
                  type: "string",
                  description: "Vivid English delivery instruction for speech_metadata.",
                },
                emotionRu: {
                  type: "string",
                  description: "Короткий оттенок эмоции на русском (1-3 слова).",
                },
                noteRu: {
                  type: "string",
                  description: "Пояснение интонации и пауз на русском.",
                },
                stressWords: {
                  type: "array",
                  items: { type: "string" },
                },
              },
              required: ["roleRu", "text", "style", "emotionRu", "noteRu", "stressWords"],
            },
          },
        },
        required: ["summaryRu", "recommendedVoice", "recommendedStyle", "pacingRu", "segments"],
      },
    },
    store: false,
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error("AI-режиссёр не вернул разбор интонации.");
  }

  const parsed = JSON.parse(rawJson) as {
    summaryRu?: string;
    recommendedVoice?: string;
    recommendedStyle?: string;
    pacingRu?: string;
    segments?: Array<{
      roleRu?: string;
      text?: string;
      style?: string;
      emotionRu?: string;
      noteRu?: string;
      stressWords?: string[];
    }>;
  };

  const segments: ProsodySegment[] = (parsed.segments ?? [])
    .filter((s) => typeof s.text === "string" && s.text.trim().length > 0)
    .map((s, idx) => ({
      id: `seg-${Date.now()}-${idx}`,
      roleRu: s.roleRu?.trim() || `Фраза ${idx + 1}`,
      text: s.text!.trim(),
      style: s.style?.trim() || presetHint,
      emotionRu: s.emotionRu?.trim() || "Живая подача",
      noteRu: s.noteRu?.trim() || "Естественный ритм и пауза в конце.",
      stressWords: Array.isArray(s.stressWords) ? s.stressWords.slice(0, 4) : [],
    }));

  if (segments.length === 0) {
    segments.push({
      id: `seg-${Date.now()}-0`,
      roleRu: "Основной текст",
      text: params.text.trim(),
      style: presetHint,
      emotionRu: "Естественная подача",
      noteRu: "Плавное чтение с паузами по знакам препинания.",
      stressWords: [],
    });
  }

  return {
    summaryRu: parsed.summaryRu?.trim() || "Интонация настроена под ритм и смысл видео-сценария.",
    recommendedVoice: sanitizeVoice(parsed.recommendedVoice),
    recommendedStyle: sanitizeStylePreset(parsed.recommendedStyle),
    pacingRu: parsed.pacingRu?.trim() || "Сбалансированный видео-темп",
    segments,
  };
}

export async function analyzeDialogueProsody(params: {
  language: SpeechLanguage;
  speakers: [DialogueSpeaker, DialogueSpeaker];
  lines: DialogueLine[];
  customDirection: string;
}): Promise<DialogueAnalysisResult> {
  const speakerA = params.speakers[0];
  const speakerB = params.speakers[1];

  const systemInstruction = [
    "You are an expert multilingual dialogue and podcast director for video creators.",
    languageDirective(params.language),
    "Take a two-speaker conversation and direct every line so it sounds spontaneous, reactive, and truly human.",
    "Preserve the exact speakerId ('a' or 'b'), keep every line's core meaning and EXACT original alphabet (Latin or Cyrillic) intact.",
    "Subtly add natural conversational cues where helpful: light vocal bursts like <breath>, <laugh>, <gasp> (use sparingly, only where it genuinely elevates realism). For English dialogues you may also add |yeah| or |mhm|.",
    "For each line, write a crisp ENGLISH `style` instruction (6-16 words) describing emotion, pacing, and reaction to the previous line.",
    "Write `summaryRu` and each line's `noteRu` in natural RUSSIAN.",
  ].join(" ");

  const formattedLines = params.lines.map((line, i) => ({
    index: i,
    speakerId: line.speakerId,
    speakerName: line.speakerId === "a" ? speakerA.name : speakerB.name,
    text: line.text,
  }));

  const prompt = [
    `Speaker A (${speakerA.name}): base style "${speakerA.defaultStyle}"`,
    `Speaker B (${speakerB.name}): base style "${speakerB.defaultStyle}"`,
    params.customDirection.trim() ? `Extra direction: ${params.customDirection.trim()}` : "",
    "",
    "Dialogue turns JSON:",
    JSON.stringify(formattedLines, null, 2),
  ]
    .filter(Boolean)
    .join("\n");

  const interaction = await ai.interactions.create({
    model: "gemini-helium",
    system_instruction: systemInstruction,
    input: prompt,
    generation_config: {
      thinking_level: "low",
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          summaryRu: { type: "string" },
          lines: {
            type: "array",
            items: {
              type: "object",
              properties: {
                speakerId: { type: "string", enum: ["a", "b"] },
                text: { type: "string" },
                style: { type: "string" },
                noteRu: { type: "string" },
              },
              required: ["speakerId", "text", "style", "noteRu"],
            },
          },
        },
        required: ["summaryRu", "lines"],
      },
    },
    store: false,
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error("Не удалось разобрать интонацию диалога.");
  }
  const parsed = JSON.parse(rawJson) as {
    summaryRu?: string;
    lines?: Array<{
      speakerId?: "a" | "b";
      text?: string;
      style?: string;
      noteRu?: string;
    }>;
  };

  return {
    summaryRu: parsed.summaryRu?.trim() || "Реплики размечены для естественного диалогового ритма.",
    lines: (parsed.lines ?? []).map((line, idx) => ({
      id: params.lines[idx]?.id || `line-${Date.now()}-${idx}`,
      speakerId: line.speakerId === "b" ? "b" : "a",
      text: line.text?.trim() || params.lines[idx]?.text || "",
      style:
        line.style?.trim() ||
        (line.speakerId === "b" ? speakerB.defaultStyle : speakerA.defaultStyle),
      noteRu: line.noteRu?.trim() || "Естественная реакция на предыдущую реплику.",
    })),
  };
}

export async function synthesizeMonologueWav(params: {
  segments: Array<{ text: string; style: string }>;
  voice: VoiceId;
  ttsLanguage: string;
  engine: EngineMode;
  customDirection?: string;
}): Promise<{ wavBuffer: Buffer; modelUsed: string; sampleRate: number; durationSeconds: number }> {
  const modelUsed =
    params.engine === "fast" ? "gemini-3.8-flash-lite-tts" : "gemini-3.8-flash-tts";
  const directionSuffix = params.customDirection?.trim()
    ? `. ${params.customDirection.trim()}`
    : "";

  const inputBlocks = params.segments
    .filter((s) => s.text.trim().length > 0)
    .map((s) => ({
      type: "text" as const,
      text: s.text.trim(),
      annotations: [
        {
          type: "speech_metadata" as const,
          style: `${s.style.trim() || "Natural, expressive human narrator"}${directionSuffix}`,
        },
      ],
    }));

  if (inputBlocks.length === 0) {
    throw new Error("Нет текста для синтеза речи.");
  }

  const interaction = await audioAi.interactions.create({
    model: modelUsed,
    input: inputBlocks,
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [
        {
          language: params.ttsLanguage,
          voice: sanitizeVoice(params.voice),
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error("Модель озвучки не вернула аудиоданные.");
  }

  const wavBuffer = Buffer.from(audio.data, "base64");
  const { sampleRate, durationSeconds } = getWavInfo(wavBuffer);
  return { wavBuffer, modelUsed, sampleRate, durationSeconds };
}

export async function synthesizeDialogueWav(params: {
  speakers: [DialogueSpeaker, DialogueSpeaker];
  lines: Array<{ speakerId: "a" | "b"; text: string; style: string }>;
  customDirection?: string;
}): Promise<{ wavBuffer: Buffer; modelUsed: string; sampleRate: number; durationSeconds: number }> {
  const modelUsed = "gemini-3.8-flash-tts";
  const speakerA = params.speakers[0];
  const speakerB = params.speakers[1];
  const nameA = speakerA.name.trim() || "Alex";
  const nameB = speakerB.name.trim() || "Maya";
  const directionSuffix = params.customDirection?.trim()
    ? `. ${params.customDirection.trim()}`
    : "";

  const inputBlocks = params.lines
    .filter((line) => line.text.trim().length > 0)
    .map((line) => {
      const speakerName = line.speakerId === "b" ? nameB : nameA;
      const baseStyle = line.speakerId === "b" ? speakerB.defaultStyle : speakerA.defaultStyle;
      const cleanedLine = line.text.trim().replace(new RegExp(`^${speakerName}\\s*:\\s*`, "i"), "");
      return {
        type: "text" as const,
        text: `${speakerName}: ${cleanedLine}`,
        annotations: [
          {
            type: "speech_metadata" as const,
            speaker: speakerName,
            style: `${line.style.trim() || baseStyle}${directionSuffix}`,
          },
        ],
      };
    });

  if (inputBlocks.length === 0) {
    throw new Error("Добавьте хотя бы одну реплику для диалога.");
  }

  const interaction = await audioAi.interactions.create({
    model: modelUsed,
    input: inputBlocks,
    response_format: { type: "audio" },
    generation_config: {
      speech_config: {
        speakers: [
          { speaker: nameA, voice: sanitizeVoice(speakerA.voice) },
          { speaker: nameB, voice: sanitizeVoice(speakerB.voice) },
        ],
      },
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error("Модель озвучки не вернула аудио диалога.");
  }

  const wavBuffer = Buffer.from(audio.data, "base64");
  const { sampleRate, durationSeconds } = getWavInfo(wavBuffer);
  return { wavBuffer, modelUsed, sampleRate, durationSeconds };
}
