import { useState } from "react";
import { Check, Copy, Download, Loader2, Play } from "lucide-react";
import type { ProsodyAnalysisResult, SpeechLanguage } from "../../shared/types.ts";
import { VOICE_OPTIONS } from "../../shared/types.ts";
import { downloadTextFile } from "../lib/audio.ts";

export function ChatGPTView() {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://your-app-url";
  const schemaUrl = `${origin}/openapi.json`;

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [curlLang, setCurlLang] = useState<SpeechLanguage>("uz");
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<ProsodyAnalysisResult | null>(null);

  const femaleList = VOICE_OPTIONS.filter((v) => v.gender === "female")
    .map((v) => `${v.id} (${v.timbreRu.split(",")[0].toLowerCase()})`)
    .join(", ");
  const maleList = VOICE_OPTIONS.filter((v) => v.gender === "male")
    .map((v) => `${v.id} (${v.timbreRu.split(",")[0].toLowerCase()})`)
    .join(", ");

  const customGptInstructions = `You are my multilingual video voiceover producer connected to the Cadence Voiceover API.
Supported manual languages:
- 'en' (English, accents: en-US, en-GB, en-AU)
- 'ru' (Russian, locale: ru-RU)
- 'uz' (Uzbek — both Latin O'zbekcha and Cyrillic Ўзбекча supported; locale: uz-UZ / uzn). NEVER transliterate Uzbek Latin into Cyrillic or vice versa — preserve the user's original alphabet.

Available 16 studio voices:
- Female (8): ${femaleList}
- Male (8): ${maleList}

Whenever I ask you to voice a script:
1. Polish the script in the requested language so it sounds natural for spoken video (hooks, clear rhythm, natural pauses).
2. Always pass the explicit 'language' ('en' | 'ru' | 'uz'), 'accent' (en-US / en-GB / en-AU / ru-RU / uz-UZ), best matching 'voice', 'stylePreset' (youtube, shorts, tutorial, documentary, commercial, storytelling, calm, or auto), and autoDirect: true.
3. Call createVoiceover and reply with:
   - Direct clickable download link for the WAV file (wavUrl)
   - Direct clickable download link for SRT subtitles (srtUrl)
   - Duration in seconds and a brief note on the selected language, voice, and intonation.
Download links stay active for 30 minutes.`;

  const curlExamples: Record<SpeechLanguage, string> = {
    en: `curl -X POST "${origin}/api/v1/voiceover" \\
  -H "Content-Type: application/json" \\
  -d '{
    "language": "en",
    "accent": "en-US",
    "text": "Stop recording flat voiceovers. One well-placed pause changes everything.",
    "voice": "Puck",
    "stylePreset": "shorts",
    "autoDirect": true
  }'`,
    ru: `curl -X POST "${origin}/api/v1/voiceover" \\
  -H "Content-Type: application/json" \\
  -d '{
    "language": "ru",
    "accent": "ru-RU",
    "text": "Хватит читать текст монотонно — одна короткая пауза меняет всё видео.",
    "voice": "Charon",
    "stylePreset": "documentary",
    "autoDirect": true
  }'`,
    uz: `curl -X POST "${origin}/api/v1/voiceover" \\
  -H "Content-Type: application/json" \\
  -d '{
    "language": "uz",
    "accent": "uz-UZ",
    "text": "Asosiy fikrdan oldin bitta qisqa pauza qiling — farqni darhol sezasiz.",
    "voice": "Kore",
    "stylePreset": "shorts",
    "autoDirect": true
  }'`,
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard may be restricted in sandboxed frames
    }
  };

  const handleDownloadSchema = async () => {
    try {
      const response = await fetch("/openapi.json");
      const json = await response.json();
      downloadTextFile(
        JSON.stringify(json, null, 2),
        "cadence-openapi.json",
        "application/json;charset=utf-8"
      );
    } catch {
      setTestError("Не удалось загрузить файл схемы OpenAPI.");
    }
  };

  const handleTestEndpoint = async () => {
    setTesting(true);
    setTestError(null);
    setTestResult(null);
    try {
      const response = await fetch("/api/v1/prosody", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: "uz",
          accent: "uz-UZ",
          text: "Ko'pchilik videoni birinchi uch soniyada yopadi. Mana bitta pauza qanday qilib hammasini o'zgartiradi.",
          stylePreset: "shorts",
        }),
      });
      const data = (await response.json()) as ProsodyAnalysisResult & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Ошибка при проверке API.");
      }
      setTestResult(data);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : "Не удалось проверить API.");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          Подключение к ChatGPT
        </h1>
        <p className="text-sm text-ink-secondary mt-1.5 leading-relaxed">
          Схема OpenAPI обновлена под все <strong className="font-medium text-ink">16 студийных голосов</strong> и три языка — <strong className="font-medium text-ink">EN</strong>, <strong className="font-medium text-ink">RU</strong> и <strong className="font-medium text-ink">UZ</strong> (латиница и кириллица).
        </p>
      </div>

      {/* Important note about public URL */}
      <div className="bg-surface border border-line rounded-xl p-4 text-xs leading-relaxed text-ink-secondary">
        <strong className="font-semibold text-ink">Важно про адрес сервера:</strong> для подключения из внешнего ChatGPT используйте опубликованный (публичный) адрес приложения. Временный dev-адрес предпросмотра доступен только внутри AI Studio. Если задать переменную окружения <code className="font-mono text-[11px] bg-surface-subtle px-1 rounded">CHATGPT_ACTION_KEY</code> в Settings &gt; Secrets, API автоматически начнёт требовать <code className="font-mono text-[11px] bg-surface-subtle px-1 rounded">Authorization: Bearer ...</code>.
      </div>

      {/* Step 1: OpenAPI URL */}
      <section className="space-y-3 border-t border-line pt-6">
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-xs text-ink-muted">01.</span>
          <h2 className="text-base font-semibold text-ink">
            Обновите или импортируйте схему OpenAPI в Custom GPT
          </h2>
        </div>
        <p className="text-sm text-ink-secondary">
          В ChatGPT откройте <em>My GPTs → Edit → Configure → Actions → Import from URL</em> и вставьте ссылку ниже (или загрузите JSON-файл).
        </p>

        <div className="flex flex-wrap items-center gap-2 bg-surface border border-line rounded-xl p-3">
          <code className="flex-1 min-w-[220px] font-mono text-xs text-ink truncate px-2">
            {schemaUrl}
          </code>
          <button
            type="button"
            onClick={() => void copyText("schema", schemaUrl)}
            className="px-3.5 py-2 text-xs font-medium text-white bg-ink hover:bg-[#2a2a26] rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedKey === "schema" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === "schema" ? "Скопировано" : "Копировать URL"}
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadSchema()}
            className="px-3.5 py-2 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-ink-secondary" />
            Скачать JSON
          </button>
        </div>
      </section>

      {/* Step 2: Custom GPT Instructions */}
      <section className="space-y-3 border-t border-line pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-xs text-ink-muted">02.</span>
            <h2 className="text-base font-semibold text-ink">
              Инструкция для поля Instructions (16 голосов + EN / RU / UZ)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void copyText("instructions", customGptInstructions)}
            className="px-3 py-1.5 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedKey === "instructions" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedKey === "instructions" ? "Скопировано" : "Копировать текст"}
          </button>
        </div>
        <pre className="bg-surface border border-line rounded-xl p-4 font-mono text-xs leading-relaxed text-ink whitespace-pre-wrap overflow-x-auto">
          {customGptInstructions}
        </pre>
      </section>

      {/* Step 3: Endpoint table & live check */}
      <section className="space-y-4 border-t border-line pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-xs text-ink-muted">03.</span>
            <h2 className="text-base font-semibold text-ink">
              Доступные методы и проверка API
            </h2>
          </div>

          <button
            type="button"
            onClick={() => void handleTestEndpoint()}
            disabled={testing}
            className="px-4 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-hover disabled:opacity-50 rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {testing ? "Проверяем…" : "Тестовый запрос (UZ)"}
          </button>
        </div>

        <div className="bg-surface border border-line rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-ink-muted">
                <th className="py-2.5 px-4 font-medium">Метод</th>
                <th className="py-2.5 px-4 font-medium">Путь</th>
                <th className="py-2.5 px-4 font-medium">Назначение</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              <tr>
                <td className="py-2.5 px-4 font-mono text-ink">GET</td>
                <td className="py-2.5 px-4 font-mono text-ink">/openapi.json</td>
                <td className="py-2.5 px-4 text-ink-secondary">Схема OpenAPI 3.1 (16 голосов, EN / RU / UZ)</td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-mono text-ink">POST</td>
                <td className="py-2.5 px-4 font-mono text-ink">/api/v1/voiceover</td>
                <td className="py-2.5 px-4 text-ink-secondary">Авто-интонация + синтез WAV и SRT (ссылки живут 30 минут)</td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-mono text-ink">POST</td>
                <td className="py-2.5 px-4 font-mono text-ink">/api/v1/prosody</td>
                <td className="py-2.5 px-4 text-ink-secondary">Разбор сценария на фразы с режиссёрскими акцентами</td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-mono text-ink">GET</td>
                <td className="py-2.5 px-4 font-mono text-ink">/api/v1/audio/:id.wav</td>
                <td className="py-2.5 px-4 text-ink-secondary">Прямое скачивание готового WAV (24 кГц, моно)</td>
              </tr>
              <tr>
                <td className="py-2.5 px-4 font-mono text-ink">GET</td>
                <td className="py-2.5 px-4 font-mono text-ink">/api/v1/audio/:id.srt</td>
                <td className="py-2.5 px-4 text-ink-secondary">Прямое скачивание субтитров SRT с тайм-кодами</td>
              </tr>
            </tbody>
          </table>
        </div>

        {testError && (
          <div className="bg-accent-soft border border-accent/25 text-accent text-xs rounded-xl px-4 py-3">
            {testError}
          </div>
        )}

        {testResult && (
          <div className="bg-surface border border-line rounded-xl p-4 space-y-2">
            <div className="text-xs font-medium text-ink flex items-center gap-2">
              <span>Ответ /api/v1/prosody получен</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span className="font-mono text-ink-muted">
                голос {testResult.recommendedVoice} · {testResult.segments.length} фраз
              </span>
            </div>
            <p className="text-xs text-ink-secondary">{testResult.summaryRu}</p>
            <pre className="bg-canvas border border-line rounded-lg p-3 font-mono text-[11px] leading-relaxed text-ink overflow-x-auto max-h-56">
              {JSON.stringify(testResult, null, 2)}
            </pre>
          </div>
        )}

        <div className="space-y-2 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-ink-secondary">Пример запроса (cURL)</span>
              <div className="flex items-center gap-0.5 p-0.5 bg-surface-subtle rounded-md">
                {(["en", "ru", "uz"] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setCurlLang(lang)}
                    className={`px-2 py-0.5 text-[11px] font-mono uppercase rounded transition-colors cursor-pointer ${
                      curlLang === lang
                        ? "bg-surface text-ink font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyText("curl", curlExamples[curlLang])}
              className="text-xs text-ink-secondary hover:text-ink flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === "curl" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copiedKey === "curl" ? "Скопировано" : "Копировать"}
            </button>
          </div>
          <pre className="bg-surface border border-line rounded-xl p-4 font-mono text-xs leading-relaxed text-ink overflow-x-auto">
            {curlExamples[curlLang]}
          </pre>
        </div>
      </section>
    </div>
  );
}
