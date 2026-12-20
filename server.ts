import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import { createServer as createViteServer } from "vite";
import type {
  DialogueLine,
  DialogueSpeaker,
  EngineMode,
  ProsodySegment,
  VideoStylePresetId,
  VoiceId,
} from "./shared/types.ts";
import {
  ACCENT_OPTIONS,
  buildSrtFromSegments,
  DEFAULT_DIALOGUE_SPEAKERS,
  getPresetHint,
  LANGUAGE_OPTIONS,
} from "./shared/types.ts";
import { getTempAudio, saveTempAudio } from "./server/audioCache.ts";
import {
  analyzeDialogueProsody,
  analyzeMonologueProsody,
  mapGeminiError,
  resolveLocale,
  synthesizeDialogueWav,
  synthesizeMonologueWav,
} from "./server/gemini.ts";
import { buildOpenApiSpec } from "./server/openapi.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_SCRIPT_CHARS = 8000;
const MAX_LINES = 40;

const app = express();
app.set("trust proxy", true);
app.use(express.json({ limit: "2mb" }));

function resolveBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes("MY_APP_URL")) {
    return configured.replace(/\/+$/, "");
  }
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || req.protocol || "http";
  const host = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host") || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function setPublicCors(res: Response): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function verifyExternalKey(req: Request, res: Response, next: NextFunction): void {
  const configuredKey = process.env.CHATGPT_ACTION_KEY?.trim();
  if (!configuredKey) {
    next();
    return;
  }
  const authHeader = req.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    res.status(401).json({ error: "Требуется заголовок Authorization: Bearer <token>." });
    return;
  }
  const expectedBuf = Buffer.from(configuredKey, "utf8");
  const actualBuf = Buffer.from(token, "utf8");
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    res.status(401).json({ error: "Неверный токен доступа." });
    return;
  }
  next();
}

function makeFilename(prefix: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `cadence-${prefix}-${stamp}.wav`;
}

// Public CORS preflight for ChatGPT Actions
app.options(["/openapi.json", "/api/v1/*"], (_req, res) => {
  setPublicCors(res);
  res.status(204).end();
});

app.get("/openapi.json", (req, res) => {
  setPublicCors(res);
  res.json(buildOpenApiSpec(resolveBaseUrl(req)));
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    hasAuthToken: Boolean(process.env.CHATGPT_ACTION_KEY?.trim()),
  });
});

// Internal Studio: analyze monologue or dialogue prosody
app.post("/api/prosody/analyze", async (req, res) => {
  try {
    const mode = req.body?.mode === "dialogue" ? "dialogue" : "monologue";
    const loc = resolveLocale(req.body?.language, req.body?.accent);

    if (mode === "dialogue") {
      const rawLines = Array.isArray(req.body?.lines) ? (req.body.lines as DialogueLine[]) : [];
      const speakers = (
        Array.isArray(req.body?.speakers) && req.body.speakers.length === 2
          ? req.body.speakers
          : DEFAULT_DIALOGUE_SPEAKERS
      ) as [DialogueSpeaker, DialogueSpeaker];

      if (rawLines.length === 0 || rawLines.length > MAX_LINES) {
        res.status(400).json({ error: "Укажите от 1 до 40 реплик диалога." });
        return;
      }
      const totalChars = rawLines.reduce((sum, l) => sum + (l.text?.length ?? 0), 0);
      if (totalChars > MAX_SCRIPT_CHARS) {
        res.status(400).json({ error: `Слишком длинный диалог (максимум ${MAX_SCRIPT_CHARS} символов).` });
        return;
      }

      const result = await analyzeDialogueProsody({
        language: loc.language,
        speakers,
        lines: rawLines,
        customDirection: String(req.body?.customDirection ?? ""),
      });
      res.json(result);
      return;
    }

    const text = String(req.body?.text ?? "").trim();
    if (!text) {
      res.status(400).json({ error: "Введите текст сценария для разбора интонации." });
      return;
    }
    if (text.length > MAX_SCRIPT_CHARS) {
      res.status(400).json({ error: `Текст слишком длинный (максимум ${MAX_SCRIPT_CHARS} символов).` });
      return;
    }

    const result = await analyzeMonologueProsody({
      text,
      language: loc.language,
      localeLabel: loc.displayLocale,
      stylePreset: (req.body?.stylePreset || "auto") as VideoStylePresetId,
      customDirection: String(req.body?.customDirection ?? ""),
      naturalBreaths: req.body?.naturalBreaths !== false,
      wordEmphasis: req.body?.wordEmphasis !== false,
      engine: req.body?.engine === "fast" ? "fast" : "studio",
    });
    res.json(result);
  } catch (error) {
    const info = mapGeminiError(error);
    res.status(info.status).json({
      error: info.message,
      errorCode: info.errorCode,
      errorTitle: info.errorTitle,
      retryAfterSeconds: info.retryAfterSeconds,
      suggestion: info.suggestion,
    });
  }
});

// Internal Studio: one-click auto-direction + synthesis
app.post("/api/tts/auto", async (req, res) => {
  try {
    const text = String(req.body?.text ?? "").trim();
    if (!text) {
      res.status(400).json({ error: "Введите текст сценария для озвучки." });
      return;
    }
    if (text.length > MAX_SCRIPT_CHARS) {
      res.status(400).json({ error: `Текст слишком длинный (максимум ${MAX_SCRIPT_CHARS} символов).` });
      return;
    }

    const loc = resolveLocale(req.body?.language, req.body?.accent);
    const voice = (req.body?.voice || "Kore") as VoiceId;
    const stylePreset = (req.body?.stylePreset || "auto") as VideoStylePresetId;
    const customDirection = String(req.body?.customDirection ?? "");
    const engine: EngineMode = req.body?.engine === "fast" ? "fast" : "studio";
    const autoDirect = req.body?.autoDirect !== false;
    const naturalBreaths = req.body?.naturalBreaths !== false;
    const wordEmphasis = req.body?.wordEmphasis !== false;

    let segments: ProsodySegment[];
    let directorSummaryRu = "";
    let pacingRu = "";
    let recommendedVoice: VoiceId = voice;
    let voiceToUse: VoiceId = voice;

    if (autoDirect) {
      const analysis = await analyzeMonologueProsody({
        text,
        language: loc.language,
        localeLabel: loc.displayLocale,
        stylePreset,
        customDirection,
        naturalBreaths,
        wordEmphasis,
        engine,
      });
      segments = analysis.segments;
      directorSummaryRu = analysis.summaryRu;
      pacingRu = analysis.pacingRu;
      recommendedVoice = analysis.recommendedVoice;
      voiceToUse = req.body?.useRecommendedVoice ? analysis.recommendedVoice : voice;
    } else {
      segments = [
        {
          id: `seg-${Date.now()}-0`,
          roleRu: "Основной текст",
          text,
          style: getPresetHint(stylePreset),
          emotionRu: "Прямое чтение",
          noteRu: "Озвучено без автоматической разбивки по фразам.",
          stressWords: [],
        },
      ];
      directorSummaryRu = "Прямой синтез с выбранным видео-стилем без авто-разбора.";
    }

    const audio = await synthesizeMonologueWav({
      segments,
      voice: voiceToUse,
      ttsLanguage: loc.ttsLanguage,
      engine,
      customDirection,
    });

    const srtContent = buildSrtFromSegments(
      segments.map((s) => ({ text: s.text })),
      audio.durationSeconds
    );

    res.json({
      audioBase64: audio.wavBuffer.toString("base64"),
      mimeType: "audio/wav",
      sampleRate: audio.sampleRate,
      durationSeconds: audio.durationSeconds,
      modelUsed: audio.modelUsed,
      filename: makeFilename(`${loc.language}-${stylePreset === "auto" ? "video" : stylePreset}`),
      srtContent,
      directorSummaryRu,
      pacingRu,
      recommendedVoice,
      segments,
    });
  } catch (error) {
    const info = mapGeminiError(error);
    res.status(info.status).json({
      error: info.message,
      errorCode: info.errorCode,
      errorTitle: info.errorTitle,
      retryAfterSeconds: info.retryAfterSeconds,
      suggestion: info.suggestion,
    });
  }
});

// Internal Studio: synthesize from edited storyboard or dialogue
app.post("/api/tts/synthesize", async (req, res) => {
  try {
    const mode = req.body?.mode === "dialogue" ? "dialogue" : "monologue";
    const loc = resolveLocale(req.body?.language, req.body?.accent);

    if (mode === "dialogue") {
      const speakers = (
        Array.isArray(req.body?.speakers) && req.body.speakers.length === 2
          ? req.body.speakers
          : DEFAULT_DIALOGUE_SPEAKERS
      ) as [DialogueSpeaker, DialogueSpeaker];
      const lines = (Array.isArray(req.body?.lines) ? req.body.lines : []) as DialogueLine[];
      if (lines.length === 0 || lines.length > MAX_LINES) {
        res.status(400).json({ error: "Добавьте от 1 до 40 реплик диалога." });
        return;
      }

      const audio = await synthesizeDialogueWav({
        speakers,
        lines,
        customDirection: String(req.body?.customDirection ?? ""),
      });

      const srtContent = buildSrtFromSegments(
        lines.map((l) => ({
          text: l.text,
          speakerName: l.speakerId === "b" ? speakers[1].name : speakers[0].name,
        })),
        audio.durationSeconds
      );

      res.json({
        audioBase64: audio.wavBuffer.toString("base64"),
        mimeType: "audio/wav",
        sampleRate: audio.sampleRate,
        durationSeconds: audio.durationSeconds,
        modelUsed: audio.modelUsed,
        filename: makeFilename(`${loc.language}-dialogue`),
        srtContent,
      });
      return;
    }

    const segments = (Array.isArray(req.body?.segments) ? req.body.segments : []) as ProsodySegment[];
    if (segments.length === 0) {
      res.status(400).json({ error: "Нет фраз для синтеза аудио." });
      return;
    }

    const audio = await synthesizeMonologueWav({
      segments,
      voice: (req.body?.voice || "Kore") as VoiceId,
      ttsLanguage: loc.ttsLanguage,
      engine: req.body?.engine === "fast" ? "fast" : "studio",
      customDirection: String(req.body?.customDirection ?? ""),
    });

    const srtContent = buildSrtFromSegments(
      segments.map((s) => ({ text: s.text })),
      audio.durationSeconds
    );

    res.json({
      audioBase64: audio.wavBuffer.toString("base64"),
      mimeType: "audio/wav",
      sampleRate: audio.sampleRate,
      durationSeconds: audio.durationSeconds,
      modelUsed: audio.modelUsed,
      filename: makeFilename(`${loc.language}-storyboard`),
      srtContent,
    });
  } catch (error) {
    const info = mapGeminiError(error);
    res.status(info.status).json({
      error: info.message,
      errorCode: info.errorCode,
      errorTitle: info.errorTitle,
      retryAfterSeconds: info.retryAfterSeconds,
      suggestion: info.suggestion,
    });
  }
});

// Internal Studio: single segment audition
app.post("/api/tts/segment", async (req, res) => {
  try {
    const text = String(req.body?.text ?? "").trim();
    if (!text) {
      res.status(400).json({ error: "Фраза пустая." });
      return;
    }
    const loc = resolveLocale(req.body?.language, req.body?.accent);
    const audio = await synthesizeMonologueWav({
      segments: [{ text, style: String(req.body?.style ?? "Natural expressive human delivery") }],
      voice: (req.body?.voice || "Kore") as VoiceId,
      ttsLanguage: loc.ttsLanguage,
      engine: req.body?.engine === "fast" ? "fast" : "studio",
      customDirection: String(req.body?.customDirection ?? ""),
    });
    res.json({
      audioBase64: audio.wavBuffer.toString("base64"),
      mimeType: "audio/wav",
      sampleRate: audio.sampleRate,
      durationSeconds: audio.durationSeconds,
      modelUsed: audio.modelUsed,
    });
  } catch (error) {
    const info = mapGeminiError(error);
    res.status(info.status).json({
      error: info.message,
      errorCode: info.errorCode,
      errorTitle: info.errorTitle,
      retryAfterSeconds: info.retryAfterSeconds,
      suggestion: info.suggestion,
    });
  }
});

// Internal Studio: real voice preview sample in the selected language/accent
app.post("/api/tts/preview", async (req, res) => {
  try {
    const voice = (req.body?.voice || "Kore") as VoiceId;
    const loc = resolveLocale(req.body?.language, req.body?.accent);

    let previewText: string;
    if (loc.language === "en") {
      const accentObj = ACCENT_OPTIONS.find((a) => a.code === loc.displayLocale) ?? ACCENT_OPTIONS[0];
      previewText = accentObj.previewLine;
    } else {
      const langObj = LANGUAGE_OPTIONS.find((l) => l.id === loc.language) ?? LANGUAGE_OPTIONS[0];
      previewText = langObj.previewLine;
    }

    const audio = await synthesizeMonologueWav({
      segments: [
        {
          text: previewText,
          style: "Natural, warm, engaging studio voiceover demo with subtle pause and clear native diction.",
        },
      ],
      voice,
      ttsLanguage: loc.ttsLanguage,
      engine: "studio",
    });

    res.json({
      audioBase64: audio.wavBuffer.toString("base64"),
      mimeType: "audio/wav",
      sampleRate: audio.sampleRate,
      durationSeconds: audio.durationSeconds,
    });
  } catch (error) {
    const info = mapGeminiError(error);
    res.status(info.status).json({
      error: info.message,
      errorCode: info.errorCode,
      errorTitle: info.errorTitle,
      retryAfterSeconds: info.retryAfterSeconds,
      suggestion: info.suggestion,
    });
  }
});

// Public API v1 for ChatGPT Custom GPT Actions
app.post("/api/v1/prosody", verifyExternalKey, async (req, res) => {
  setPublicCors(res);
  try {
    const text = String(req.body?.text ?? "").trim();
    if (!text) {
      res.status(400).json({ error: "Field 'text' is required." });
      return;
    }
    if (text.length > MAX_SCRIPT_CHARS) {
      res.status(400).json({ error: `Text exceeds maximum length of ${MAX_SCRIPT_CHARS} characters.` });
      return;
    }

    const loc = resolveLocale(req.body?.language, req.body?.accent);
    const analysis = await analyzeMonologueProsody({
      text,
      language: loc.language,
      localeLabel: loc.displayLocale,
      stylePreset: (req.body?.stylePreset || "auto") as VideoStylePresetId,
      customDirection: String(req.body?.customDirection ?? ""),
      naturalBreaths: true,
      wordEmphasis: true,
      engine: "studio",
    });
    res.json(analysis);
  } catch (error) {
    const info = mapGeminiError(error);
    res.status(info.status).json({
      error: info.message,
      errorCode: info.errorCode,
      errorTitle: info.errorTitle,
      retryAfterSeconds: info.retryAfterSeconds,
      suggestion: info.suggestion,
    });
  }
});

app.post("/api/v1/voiceover", verifyExternalKey, async (req, res) => {
  setPublicCors(res);
  try {
    const mode = req.body?.mode === "dialogue" ? "dialogue" : "monologue";
    const baseUrl = resolveBaseUrl(req);
    const loc = resolveLocale(req.body?.language, req.body?.accent);

    if (mode === "dialogue") {
      const speakers = (
        Array.isArray(req.body?.speakers) && req.body.speakers.length === 2
          ? req.body.speakers
          : DEFAULT_DIALOGUE_SPEAKERS
      ) as [DialogueSpeaker, DialogueSpeaker];
      const rawLines = Array.isArray(req.body?.lines) ? (req.body.lines as DialogueLine[]) : [];
      if (rawLines.length === 0) {
        res.status(400).json({ error: "Field 'lines' is required for dialogue mode." });
        return;
      }

      const normalizedLines: DialogueLine[] = rawLines.slice(0, MAX_LINES).map((line, i) => ({
        id: `api-line-${i}`,
        speakerId: line.speakerId === "b" ? "b" : "a",
        text: String(line.text ?? "").trim(),
        style: String(line.style ?? ""),
        noteRu: "",
      }));

      const autoDirect = req.body?.autoDirect !== false;
      let linesToSpeak = normalizedLines;
      let summaryRu = "Многоголосый диалог синтезирован напрямую.";

      if (autoDirect) {
        const directed = await analyzeDialogueProsody({
          language: loc.language,
          speakers,
          lines: normalizedLines,
          customDirection: String(req.body?.customDirection ?? ""),
        });
        linesToSpeak = directed.lines;
        summaryRu = directed.summaryRu;
      }

      const audio = await synthesizeDialogueWav({
        speakers,
        lines: linesToSpeak,
        customDirection: String(req.body?.customDirection ?? ""),
      });

      const srtContent = buildSrtFromSegments(
        linesToSpeak.map((l) => ({
          text: l.text,
          speakerName: l.speakerId === "b" ? speakers[1].name : speakers[0].name,
        })),
        audio.durationSeconds
      );

      const filename = makeFilename(`${loc.language}-dialogue`);
      const cached = saveTempAudio({
        wavBuffer: audio.wavBuffer,
        srtContent,
        filename,
        durationSeconds: audio.durationSeconds,
        sampleRate: audio.sampleRate,
      });

      res.json({
        id: cached.id,
        wavUrl: `${baseUrl}/api/v1/audio/${cached.id}.wav`,
        srtUrl: `${baseUrl}/api/v1/audio/${cached.id}.srt`,
        durationSeconds: audio.durationSeconds,
        sampleRate: audio.sampleRate,
        languageUsed: loc.displayLocale,
        voiceUsed: `${speakers[0].name} (${speakers[0].voice}), ${speakers[1].name} (${speakers[1].voice})`,
        modelUsed: audio.modelUsed,
        directorSummaryRu: summaryRu,
        srtContent,
        segments: linesToSpeak.map((l) => ({
          roleRu: l.speakerId === "b" ? speakers[1].name : speakers[0].name,
          text: l.text,
          style: l.style,
          emotionRu: "Диалог",
          noteRu: l.noteRu,
        })),
      });
      return;
    }

    const text = String(req.body?.text ?? "").trim();
    if (!text) {
      res.status(400).json({ error: "Field 'text' is required for monologue mode." });
      return;
    }
    if (text.length > MAX_SCRIPT_CHARS) {
      res.status(400).json({ error: `Text exceeds maximum length of ${MAX_SCRIPT_CHARS} characters.` });
      return;
    }

    const voice = (req.body?.voice || "Kore") as VoiceId;
    const stylePreset = (req.body?.stylePreset || "auto") as VideoStylePresetId;
    const customDirection = String(req.body?.customDirection ?? "");
    const engine: EngineMode = req.body?.engine === "fast" ? "fast" : "studio";
    const autoDirect = req.body?.autoDirect !== false;

    let segments: ProsodySegment[];
    let directorSummaryRu = "";
    let pacingRu = "";
    let chosenVoice: VoiceId = voice;

    if (autoDirect) {
      const analysis = await analyzeMonologueProsody({
        text,
        language: loc.language,
        localeLabel: loc.displayLocale,
        stylePreset,
        customDirection,
        naturalBreaths: true,
        wordEmphasis: true,
        engine,
      });
      segments = analysis.segments;
      directorSummaryRu = analysis.summaryRu;
      pacingRu = analysis.pacingRu;
      if (!req.body?.voice) {
        chosenVoice = analysis.recommendedVoice;
      }
    } else {
      segments = [
        {
          id: `api-seg-0`,
          roleRu: "Основной текст",
          text,
          style: getPresetHint(stylePreset),
          emotionRu: "Прямая подача",
          noteRu: "",
          stressWords: [],
        },
      ];
      directorSummaryRu = "Прямой синтез речи без авто-разбора.";
    }

    const audio = await synthesizeMonologueWav({
      segments,
      voice: chosenVoice,
      ttsLanguage: loc.ttsLanguage,
      engine,
      customDirection,
    });

    const srtContent = buildSrtFromSegments(
      segments.map((s) => ({ text: s.text })),
      audio.durationSeconds
    );

    const filename = makeFilename(`${loc.language}-${stylePreset === "auto" ? "video" : stylePreset}`);
    const cached = saveTempAudio({
      wavBuffer: audio.wavBuffer,
      srtContent,
      filename,
      durationSeconds: audio.durationSeconds,
      sampleRate: audio.sampleRate,
    });

    if (req.query?.format === "wav") {
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.send(audio.wavBuffer);
      return;
    }

    res.json({
      id: cached.id,
      wavUrl: `${baseUrl}/api/v1/audio/${cached.id}.wav`,
      srtUrl: `${baseUrl}/api/v1/audio/${cached.id}.srt`,
      durationSeconds: audio.durationSeconds,
      sampleRate: audio.sampleRate,
      languageUsed: loc.displayLocale,
      voiceUsed: chosenVoice,
      modelUsed: audio.modelUsed,
      directorSummaryRu,
      pacingRu,
      srtContent,
      segments,
    });
  } catch (error) {
    const info = mapGeminiError(error);
    res.status(info.status).json({
      error: info.message,
      errorCode: info.errorCode,
      errorTitle: info.errorTitle,
      retryAfterSeconds: info.retryAfterSeconds,
      suggestion: info.suggestion,
    });
  }
});

app.get("/api/v1/audio/:id.wav", (req, res) => {
  setPublicCors(res);
  const item = getTempAudio(req.params.id);
  if (!item) {
    res.status(404).json({ error: "Срок действия ссылки на аудио истёк (30 минут)." });
    return;
  }
  res.setHeader("Content-Type", "audio/wav");
  res.setHeader("Content-Disposition", `inline; filename="${item.filename}"`);
  res.setHeader("Cache-Control", "private, max-age=1800");
  res.send(item.wavBuffer);
});

app.get("/api/v1/audio/:id.srt", (req, res) => {
  setPublicCors(res);
  const item = getTempAudio(req.params.id);
  if (!item) {
    res.status(404).json({ error: "Срок действия ссылки на субтитры истёк (30 минут)." });
    return;
  }
  const srtName = item.filename.replace(/\.wav$/i, ".srt");
  res.setHeader("Content-Type", "application/x-subrip; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${srtName}"`);
  res.setHeader("Cache-Control", "private, max-age=1800");
  res.send(item.srtContent);
});

async function start(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Cadence server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start Cadence server:", err);
  process.exit(1);
});
