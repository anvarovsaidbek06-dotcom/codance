import { VOICE_OPTIONS } from "../shared/types.ts";

const ALL_VOICE_IDS = VOICE_OPTIONS.map((v) => v.id);
const VOICE_DESC =
  "Studio voice (16 voices). Female: Kore (warm confident), Zephyr (bright energetic), Aoede (soft smooth), Leda (youthful light), Callirrhoe (relaxed conversational), Despina (velvet melodic), Sulafat (warm soulful), Autonoe (bright crisp). Male: Puck (lively host), Charon (deep documentary), Fenrir (bold energetic), Orus (confident authoritative), Achird (friendly warm), Algenib (textured cinematic), Enceladus (soft atmospheric), Iapetus (crisp narrator).";

export function buildOpenApiSpec(baseUrl: string) {
  const normalizedBase = baseUrl.replace(/\/+$/, "");

  return {
    openapi: "3.1.0",
    info: {
      title: "Cadence Multilingual Voiceover API",
      description:
        "Expressive video voiceover API in English, Russian, and Uzbek (Latin & Cyrillic) with 16 studio voices, automatic intonation directing, 24 kHz mono WAV output, and synchronized SRT subtitles.",
      version: "1.1.0",
    },
    servers: [
      {
        url: normalizedBase,
        description: "Cadence Voiceover Studio",
      },
    ],
    paths: {
      "/api/v1/voiceover": {
        post: {
          operationId: "createVoiceover",
          summary: "Generate expressive EN/RU/UZ voiceover (WAV + SRT) for video",
          description:
            "Analyzes the script in English, Russian, or Uzbek (Latin or Cyrillic) for natural human intonation (optional autoDirect), synthesizes studio 24 kHz WAV audio with one of 16 voices and synchronized SRT subtitles, and returns temporary download links valid for 30 minutes.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    mode: {
                      type: "string",
                      enum: ["monologue", "dialogue"],
                      default: "monologue",
                      description: "Use 'monologue' for single narrator or 'dialogue' for two speakers.",
                    },
                    text: {
                      type: "string",
                      description:
                        "Video script in English, Russian, or Uzbek (Latin or Cyrillic preserved as-is; required for monologue mode).",
                    },
                    language: {
                      type: "string",
                      enum: ["en", "ru", "uz"],
                      default: "en",
                      description: "Manual speech language: 'en' (English), 'ru' (Russian), 'uz' (Uzbek — both Latin and Cyrillic supported).",
                    },
                    voice: {
                      type: "string",
                      enum: ALL_VOICE_IDS,
                      default: "Kore",
                      description: VOICE_DESC,
                    },
                    accent: {
                      type: "string",
                      enum: ["en-US", "en-GB", "en-AU", "ru-RU", "uz-UZ", "uzn"],
                      default: "en-US",
                      description: "Locale/accent code. Use en-US/en-GB/en-AU for English, ru-RU for Russian, uz-UZ or uzn for Uzbek.",
                    },
                    stylePreset: {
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
                      default: "auto",
                    },
                    customDirection: {
                      type: "string",
                      description:
                        "Optional extra acting direction (e.g. 'confident late-night documentary host').",
                    },
                    engine: {
                      type: "string",
                      enum: ["studio", "fast"],
                      default: "studio",
                      description:
                        "Use 'studio' for highest expressiveness and vocal cues, 'fast' for long narration.",
                    },
                    autoDirect: {
                      type: "boolean",
                      default: true,
                      description:
                        "When true, automatically directs sentence-by-sentence intonation, pauses, and stress before synthesis.",
                    },
                    speakers: {
                      type: "array",
                      description: "Optional two-speaker configuration for dialogue mode.",
                      items: {
                        type: "object",
                        properties: {
                          id: { type: "string", enum: ["a", "b"] },
                          name: { type: "string" },
                          voice: { type: "string", enum: ALL_VOICE_IDS },
                          defaultStyle: { type: "string" },
                        },
                        required: ["id", "name", "voice"],
                      },
                    },
                    lines: {
                      type: "array",
                      description: "Ordered dialogue lines (required for dialogue mode).",
                      items: {
                        type: "object",
                        properties: {
                          speakerId: { type: "string", enum: ["a", "b"] },
                          text: { type: "string" },
                          style: { type: "string" },
                        },
                        required: ["speakerId", "text"],
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Voiceover generated successfully with temporary download links.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      id: { type: "string" },
                      wavUrl: {
                        type: "string",
                        description: "Direct download URL for 24 kHz WAV file (valid 30 min).",
                      },
                      srtUrl: {
                        type: "string",
                        description: "Direct download URL for synchronized SRT subtitles (valid 30 min).",
                      },
                      durationSeconds: { type: "number" },
                      sampleRate: { type: "integer" },
                      languageUsed: { type: "string" },
                      voiceUsed: { type: "string" },
                      modelUsed: { type: "string" },
                      directorSummaryRu: { type: "string" },
                      pacingRu: { type: "string" },
                      srtContent: { type: "string" },
                      segments: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            roleRu: { type: "string" },
                            text: { type: "string" },
                            style: { type: "string" },
                            emotionRu: { type: "string" },
                            noteRu: { type: "string" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            "400": { description: "Invalid request parameters." },
            "401": { description: "Unauthorized when CHATGPT_ACTION_KEY is configured." },
          },
        },
      },
      "/api/v1/prosody": {
        post: {
          operationId: "directScriptIntonation",
          summary: "Analyze an EN/RU/UZ video script and return intonation cues per beat",
          description:
            "Splits a script in English, Russian, or Uzbek (Latin or Cyrillic) into beats with acting/intonation instructions, pauses, and recommended voice from the 16-voice catalog.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["text"],
                  properties: {
                    text: { type: "string", description: "Script to analyze (EN, RU, or UZ)." },
                    language: {
                      type: "string",
                      enum: ["en", "ru", "uz"],
                      default: "en",
                    },
                    accent: {
                      type: "string",
                      enum: ["en-US", "en-GB", "en-AU", "ru-RU", "uz-UZ", "uzn"],
                      default: "en-US",
                    },
                    stylePreset: {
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
                      default: "auto",
                    },
                    customDirection: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Intonation storyboard returned successfully.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      summaryRu: { type: "string" },
                      recommendedVoice: { type: "string", enum: ALL_VOICE_IDS },
                      recommendedStyle: { type: "string" },
                      pacingRu: { type: "string" },
                      segments: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            roleRu: { type: "string" },
                            text: { type: "string" },
                            style: { type: "string" },
                            emotionRu: { type: "string" },
                            noteRu: { type: "string" },
                            stressWords: {
                              type: "array",
                              items: { type: "string" },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}
