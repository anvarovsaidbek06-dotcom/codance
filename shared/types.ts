export type VoiceId =
  | "Kore"
  | "Zephyr"
  | "Aoede"
  | "Leda"
  | "Callirrhoe"
  | "Despina"
  | "Sulafat"
  | "Autonoe"
  | "Puck"
  | "Charon"
  | "Fenrir"
  | "Orus"
  | "Achird"
  | "Algenib"
  | "Enceladus"
  | "Iapetus";

export type VoiceGender = "female" | "male";
export type TimbreTag = "warm" | "energetic" | "deep" | "soft" | "clear";

export type SpeechLanguage = "en" | "ru" | "uz";
export type AccentCode = "en-US" | "en-GB" | "en-AU";
export type ApiLocaleCode = "en-US" | "en-GB" | "en-AU" | "ru-RU" | "uz-UZ" | "uzn";
export type EngineMode = "studio" | "fast" | "offline";
export type AppTab = "studio" | "storyboard" | "dialogue" | "chatgpt";

export type ApiErrorCode =
  | "RATE_LIMIT_RPM"
  | "RATE_LIMIT_RPD"
  | "QUOTA_BILLING"
  | "AUTH"
  | "NOT_FOUND"
  | "OFFLINE_NETWORK"
  | "SERVER";

export interface ApiErrorDiagnostic {
  error: string;
  errorCode: ApiErrorCode;
  errorTitle: string;
  retryAfterSeconds?: number;
  suggestion?: string;
}

export type VideoStylePresetId =
  | "auto"
  | "youtube"
  | "shorts"
  | "tutorial"
  | "documentary"
  | "commercial"
  | "storytelling"
  | "calm";

export interface VoiceOption {
  id: VoiceId;
  label: string;
  gender: VoiceGender;
  genderRu: string;
  timbreTags: TimbreTag[];
  timbreRu: string;
  bestForRu: string;
}

export interface LanguageOption {
  id: SpeechLanguage;
  shortLabel: string;
  label: string;
  defaultLocale: ApiLocaleCode;
  noteRu: string;
  previewLine: string;
  placeholder: string;
  wpmFactor: number;
}

export interface AccentOption {
  code: AccentCode;
  shortLabel: string;
  label: string;
  previewLine: string;
}

export interface VideoStylePreset {
  id: VideoStylePresetId;
  label: string;
  wpm: number;
  englishHint: string;
}

export interface ProsodySegment {
  id: string;
  text: string;
  style: string;
  emotionRu: string;
  noteRu: string;
  stressWords: string[];
  roleRu?: string;
}

export interface DialogueSpeaker {
  id: "a" | "b";
  name: string;
  voice: VoiceId;
  defaultStyle: string;
}

export interface DialogueLine {
  id: string;
  speakerId: "a" | "b";
  text: string;
  style: string;
  noteRu: string;
}

export interface VoiceSettings {
  language: SpeechLanguage;
  voice: VoiceId;
  accent: AccentCode;
  stylePreset: VideoStylePresetId;
  customDirection: string;
  engine: EngineMode;
  naturalBreaths: boolean;
  wordEmphasis: boolean;
  autoDirect: boolean;
  offlineVoiceURI?: string;
  offlineRate?: number;
  offlinePitch?: number;
}

export interface ProsodyAnalysisResult {
  summaryRu: string;
  recommendedVoice: VoiceId;
  recommendedStyle: VideoStylePresetId;
  pacingRu: string;
  segments: ProsodySegment[];
}

export interface DialogueAnalysisResult {
  summaryRu: string;
  lines: Array<{
    id: string;
    speakerId: "a" | "b";
    text: string;
    style: string;
    noteRu: string;
  }>;
}

export interface SynthesizedAudioResponse {
  audioBase64: string;
  mimeType: string;
  sampleRate: number;
  durationSeconds: number;
  modelUsed: string;
  filename: string;
  srtContent: string;
  directorSummaryRu?: string;
  pacingRu?: string;
  recommendedVoice?: VoiceId;
  segments?: ProsodySegment[];
}

export const TIMBRE_FILTERS: Array<{ id: TimbreTag | "all"; label: string }> = [
  { id: "all", label: "Все тембры" },
  { id: "warm", label: "Тёплый" },
  { id: "energetic", label: "Энергичный" },
  { id: "deep", label: "Глубокий" },
  { id: "soft", label: "Мягкий" },
  { id: "clear", label: "Чёткий" },
];

export const VOICE_OPTIONS: VoiceOption[] = [
  // Female (8)
  {
    id: "Kore",
    label: "Kore",
    gender: "female",
    genderRu: "Жен.",
    timbreTags: ["warm", "clear"],
    timbreRu: "Тёплый, уверенный, чистая дикция",
    bestForRu: "YouTube, туториалы, реклама",
  },
  {
    id: "Zephyr",
    label: "Zephyr",
    gender: "female",
    genderRu: "Жен.",
    timbreTags: ["energetic", "clear"],
    timbreRu: "Светлый, воздушный, энергичный",
    bestForRu: "Reels, лайфстайл, обзоры",
  },
  {
    id: "Aoede",
    label: "Aoede",
    gender: "female",
    genderRu: "Жен.",
    timbreTags: ["soft", "warm"],
    timbreRu: "Мягкий, плавный, располагающий",
    bestForRu: "Эссе, блоги, сторителлинг",
  },
  {
    id: "Leda",
    label: "Leda",
    gender: "female",
    genderRu: "Жен.",
    timbreTags: ["energetic", "soft"],
    timbreRu: "Молодой, лёгкий, живой",
    bestForRu: "Shorts, влоги, динамичные видео",
  },
  {
    id: "Callirrhoe",
    label: "Callirrhoe",
    gender: "female",
    genderRu: "Жен.",
    timbreTags: ["warm", "soft"],
    timbreRu: "Расслабленный, естественный, разговорный",
    bestForRu: "Подкасты, интервью, беседы",
  },
  {
    id: "Despina",
    label: "Despina",
    gender: "female",
    genderRu: "Жен.",
    timbreTags: ["deep", "soft"],
    timbreRu: "Бархатный, ровный, мелодичный",
    bestForRu: "Документалки, озвучка книг",
  },
  {
    id: "Sulafat",
    label: "Sulafat",
    gender: "female",
    genderRu: "Жен.",
    timbreTags: ["warm"],
    timbreRu: "Душевный, тёплый, доверительный",
    bestForRu: "Истории, брендовые ролики",
  },
  {
    id: "Autonoe",
    label: "Autonoe",
    gender: "female",
    genderRu: "Жен.",
    timbreTags: ["energetic", "clear"],
    timbreRu: "Яркий, выразительный, чёткий",
    bestForRu: "Реклама, анонсы, презентации",
  },
  // Male (8)
  {
    id: "Puck",
    label: "Puck",
    gender: "male",
    genderRu: "Муж.",
    timbreTags: ["energetic", "warm"],
    timbreRu: "Живой, харизматичный, разговорный",
    bestForRu: "YouTube, Shorts, подкасты",
  },
  {
    id: "Charon",
    label: "Charon",
    gender: "male",
    genderRu: "Муж.",
    timbreTags: ["deep", "clear"],
    timbreRu: "Глубокий, спокойный, информативный",
    bestForRu: "Документалки, наука, кино",
  },
  {
    id: "Fenrir",
    label: "Fenrir",
    gender: "male",
    genderRu: "Муж.",
    timbreTags: ["energetic", "deep"],
    timbreRu: "Плотный, энергичный, драйвовый",
    bestForRu: "Трейлеры, Shorts, акценты",
  },
  {
    id: "Orus",
    label: "Orus",
    gender: "male",
    genderRu: "Муж.",
    timbreTags: ["deep", "clear"],
    timbreRu: "Уверенный, собранный, авторитетный",
    bestForRu: "Бизнес, обзоры, новости",
  },
  {
    id: "Achird",
    label: "Achird",
    gender: "male",
    genderRu: "Муж.",
    timbreTags: ["warm", "soft"],
    timbreRu: "Дружелюбный, мягкий, естественный",
    bestForRu: "Обучение, блоги, диалоги",
  },
  {
    id: "Algenib",
    label: "Algenib",
    gender: "male",
    genderRu: "Муж.",
    timbreTags: ["deep"],
    timbreRu: "Характерный, с лёгкой хрипотцой",
    bestForRu: "Кинематограф, сторителлинг",
  },
  {
    id: "Enceladus",
    label: "Enceladus",
    gender: "male",
    genderRu: "Муж.",
    timbreTags: ["soft", "deep"],
    timbreRu: "Тихий, атмосферный, с дыханием",
    bestForRu: "Драма, ночные эссе, кино",
  },
  {
    id: "Iapetus",
    label: "Iapetus",
    gender: "male",
    genderRu: "Муж.",
    timbreTags: ["clear", "warm"],
    timbreRu: "Чёткий, дикторский, сбалансированный",
    bestForRu: "Туториалы, курсы, дикторский",
  },
];

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    id: "en",
    shortLabel: "EN",
    label: "Английский",
    defaultLocale: "en-US",
    noteRu: "Выберите акцент ниже",
    previewLine:
      "Most people skip the first three seconds of a video. Let's make sure yours stops the scroll.",
    placeholder: "Write or paste your English video script here...",
    wpmFactor: 1,
  },
  {
    id: "ru",
    shortLabel: "RU",
    label: "Русский",
    defaultLocale: "ru-RU",
    noteRu: "Русский язык · ru-RU",
    previewLine:
      "Большинство зрителей закрывают видео в первые три секунды — давайте сделаем так, чтобы ваше досмотрели до конца.",
    placeholder: "Вставьте сценарий видео на русском языке...",
    wpmFactor: 0.82,
  },
  {
    id: "uz",
    shortLabel: "UZ",
    label: "Узбекский",
    defaultLocale: "uz-UZ",
    noteRu: "Латиница и кириллица · uzn",
    previewLine:
      "Ko'pchilik videoni birinchi uch soniyada yopadi — keling, sizning ovozingiz e'tiborni darhol tortsin.",
    placeholder: "O'zbekcha ssenariyni lotin yoki kirill alifbosida kiriting...",
    wpmFactor: 0.84,
  },
];

export const ACCENT_OPTIONS: AccentOption[] = [
  {
    code: "en-US",
    shortLabel: "США",
    label: "Американский (en-US)",
    previewLine:
      "Most people skip the first three seconds of a video. Let's make sure yours stops the scroll.",
  },
  {
    code: "en-GB",
    shortLabel: "Британия",
    label: "Британский (en-GB)",
    previewLine:
      "Quietly brilliant storytelling begins long before the camera starts rolling.",
  },
  {
    code: "en-AU",
    shortLabel: "Австралия",
    label: "Австралийский (en-AU)",
    previewLine:
      "Here's the simple trick that makes a script sound like a real conversation, not a brochure.",
  },
];

export const VIDEO_STYLE_PRESETS: VideoStylePreset[] = [
  {
    id: "auto",
    label: "Авто по смыслу",
    wpm: 150,
    englishHint: "Automatically choose the most natural human delivery matching the meaning of each line.",
  },
  {
    id: "youtube",
    label: "YouTube подача",
    wpm: 158,
    englishHint: "Engaging, conversational YouTube host with natural energy, curiosity, and varied pitch.",
  },
  {
    id: "shorts",
    label: "Shorts динамика",
    wpm: 175,
    englishHint: "Punchy, brisk, hook-driven vertical video voiceover with crisp pauses before key reveals.",
  },
  {
    id: "tutorial",
    label: "Объяснение",
    wpm: 145,
    englishHint: "Clear, warm, articulate explainer video narrator who makes complex ideas effortless.",
  },
  {
    id: "documentary",
    label: "Документалка",
    wpm: 132,
    englishHint: "Thoughtful, grounded documentary narrator with measured pacing and quiet dramatic weight.",
  },
  {
    id: "commercial",
    label: "Реклама",
    wpm: 152,
    englishHint: "Confident, modern brand voice with subtle smile, clean rhythm, and crisp closing emphasis.",
  },
  {
    id: "storytelling",
    label: "Сторителлинг",
    wpm: 138,
    englishHint: "Intimate, cinematic storyteller drawing the listener in with dynamic tone and gentle pauses.",
  },
  {
    id: "calm",
    label: "Спокойно",
    wpm: 126,
    englishHint: "Unrushed, warm, calm voiceover with relaxed phrasing and soft melodic contours.",
  },
];

export interface SampleScript {
  id: string;
  language: SpeechLanguage;
  label: string;
  stylePreset: VideoStylePresetId;
  recommendedVoice: VoiceId;
  text: string;
}

export const SAMPLE_SCRIPTS: SampleScript[] = [
  // English (6)
  {
    id: "en-youtube-hook",
    language: "en",
    label: "YouTube хук",
    stylePreset: "youtube",
    recommendedVoice: "Puck",
    text: `Have you ever noticed how some videos keep you glued to the screen for twenty minutes, while others lose you in four seconds? It almost never comes down to the camera or the lighting. It's the invisible rhythm of the voice — where it leans in, where it pauses, and when it lets a single sentence breathe. Today, I'm going to show you why flat narration quietly kills retention, and how to fix it in under five minutes.`,
  },
  {
    id: "en-shorts",
    language: "en",
    label: "Shorts / Reels",
    stylePreset: "shorts",
    recommendedVoice: "Fenrir",
    text: `Stop recording your voiceovers like you're reading a textbook. Watch what happens when you drop one pause right before the punchline. Nobody remembers the fastest speaker in the room — they remember the one who actually meant what they said. Try it on your very next upload.`,
  },
  {
    id: "en-tutorial",
    language: "en",
    label: "Туториал",
    stylePreset: "tutorial",
    recommendedVoice: "Kore",
    text: `Before we export this timeline, let's fix the one mistake almost every beginner makes. Look at the audio track right under the intro title. It starts loud, rushes straight through the main promise, and never leaves room for the visual to land. Watch how clean the entire edit feels once we pull the tempo back just a touch.`,
  },
  {
    id: "en-documentary",
    language: "en",
    label: "Документалка",
    stylePreset: "documentary",
    recommendedVoice: "Charon",
    text: `At two in the morning, the ocean floor goes completely dark. No sunlight has reached this depth for millions of years. And yet, listen closely — the silence is an illusion. Across thousands of miles, faint low-frequency songs drift through the cold water, carrying warnings, memories, and maps no human ever drew.`,
  },
  {
    id: "en-commercial",
    language: "en",
    label: "Реклама",
    stylePreset: "commercial",
    recommendedVoice: "Autonoe",
    text: `Great ideas shouldn't get trapped in a robotic voice track. Meet Cadence — a voice studio built for creators who care about how every word feels. Paste your script, let the pacing snap into place, and export clean studio audio in seconds. Sound human, from the very first frame.`,
  },
  {
    id: "en-storytelling",
    language: "en",
    label: "Сторителлинг",
    stylePreset: "storytelling",
    recommendedVoice: "Aoede",
    text: `She found the cassette tape taped underneath the bottom drawer of her grandfather's desk. No label. No date. Just a faded red dot drawn in marker on side A. When she finally pressed play, expecting old jazz or a forgotten lecture, she heard something far stranger — the sound of someone laughing in the exact room she was standing in.`,
  },
  // Russian (6)
  {
    id: "ru-youtube-hook",
    language: "ru",
    label: "YouTube хук",
    stylePreset: "youtube",
    recommendedVoice: "Puck",
    text: `Замечали, как одни ролики держат внимание двадцать минут подряд, а другие хочется закрыть на четвёртой секунде? Дело почти никогда не в камере и не в цвете. Всё решает ритм голоса — где он приближается, где делает паузу и когда даёт одной фразе спокойно прозвучать. Сейчас покажу, почему плоская озвучка убивает удержание, и как это исправить за пять минут.`,
  },
  {
    id: "ru-shorts",
    language: "ru",
    label: "Shorts / Reels",
    stylePreset: "shorts",
    recommendedVoice: "Fenrir",
    text: `Хватит озвучивать ролики так, будто вы читаете инструкцию к холодильнику! Просто поставьте одну короткую паузу перед главной мыслью — и услышите разницу. Зритель запоминает не того, кто говорит быстрее всех, а того, кто говорит по-настоящему.`,
  },
  {
    id: "ru-tutorial",
    language: "ru",
    label: "Обзор",
    stylePreset: "tutorial",
    recommendedVoice: "Iapetus",
    text: `Перед тем как отправлять проект на экспорт, исправим одну ошибку, которую совершают почти все новички. Посмотрите на звуковую дорожку прямо под заставкой. Она врывается слишком резко и не оставляет кадру воздуха. А теперь чуть притормозим темп — и монтаж сразу начнёт дышать.`,
  },
  {
    id: "ru-documentary",
    language: "ru",
    label: "Документалка",
    stylePreset: "documentary",
    recommendedVoice: "Charon",
    text: `На глубине четырёх километров океан погружается в абсолютную тьму. Сюда никогда не доходил солнечный луч. Но прислушайтесь внимательнее — эта тишина обманчива. Через ледяную толщу воды на сотни километров разносятся низкие сигналы, похожие на далёкие голоса, которых не наносил на карту ни один человек.`,
  },
  {
    id: "ru-commercial",
    language: "ru",
    label: "Реклама",
    stylePreset: "commercial",
    recommendedVoice: "Kore",
    text: `Сильным идеям не место в роботизированной озвучке. Cadence — студия голоса для тех, кому важно, как звучит каждое слово в кадре. Вставьте сценарий, поймайте живой ритм и скачайте чистый WAV вместе с субтитрами. Звучите по-человечески с первой секунды.`,
  },
  {
    id: "ru-storytelling",
    language: "ru",
    label: "История",
    stylePreset: "storytelling",
    recommendedVoice: "Sulafat",
    text: `Она нашла старую кассету под нижним ящиком дедушкиного стола. Ни подписи, ни даты — только выцветшая красная точка маркером. Когда она нажала «Play», ожидая услышать забытую лекцию или джаз, из динамиков донёсся тихий смех... точно из той же комнаты, в которой она стояла.`,
  },
  // Uzbek (4 — Latin + Cyrillic)
  {
    id: "uz-youtube-latin",
    language: "uz",
    label: "YouTube (lotin)",
    stylePreset: "youtube",
    recommendedVoice: "Puck",
    text: `Ba'zi videolar sizni yigirma daqiqa davomida ekranga mixlab qo'yishini, boshqalari esa to'rt soniyada zeriktirishini payqaganmisiz? Gap deyarli hech qachon kamerada yoki yorug'likda emas. Asosiy sir — ovoz ritmida: qayerda tezlashtirish, qayerda to'xtash va qaysi so'zga urg'u berishda. Bugun buni besh daqiqada qanday to'g'rilashni ko'rsataman.`,
  },
  {
    id: "uz-shorts-latin",
    language: "uz",
    label: "Shorts (lotin)",
    stylePreset: "shorts",
    recommendedVoice: "Fenrir",
    text: `Matnni darslik o'qigandek ovoz berishni to'xtating! Asosiy fikrdan oldin bitta qisqa pauza qilib ko'ring — farqni darhol sezasiz. Tomoshabin eng tez gapirgan odamni emas, chin dildan gapirgan odamni eslab qoladi.`,
  },
  {
    id: "uz-tutorial-cyrillic",
    language: "uz",
    label: "Туториал (кирилл)",
    stylePreset: "tutorial",
    recommendedVoice: "Kore",
    text: `Лойиҳани экспорт қилишдан олдин, деярли барча бошловчилар қиладиган битта хатони тузатайлик. Кириш қисми остидаги овоз йўлагига эътибор беринг. У жуда шошилиб бошланади ва кадрга нафас олишга жой қолдирмайди. Энди суръатни бироз пасайтирсак — монтаж дарҳол жонланади.`,
  },
  {
    id: "uz-story-cyrillic",
    language: "uz",
    label: "Ҳикоя (кирилл)",
    stylePreset: "storytelling",
    recommendedVoice: "Despina",
    text: `У бобосининг ёзув столи тагидан эски аудио кассетани топиб олди. На ёзув бор, на сана — фақат қизил маркер билан қўйилган кичик нуқта. «Play» тугмасини босганида эса, эски мусиқа ўрнига... худди шу хонанинг ичида кимнингдир секин кулаётган овози эшитилди.`,
  },
];

export const DEFAULT_DIALOGUE_SPEAKERS: [DialogueSpeaker, DialogueSpeaker] = [
  {
    id: "a",
    name: "Alex",
    voice: "Puck",
    defaultStyle: "Energetic, curious video podcast host",
  },
  {
    id: "b",
    name: "Maya",
    voice: "Kore",
    defaultStyle: "Warm, sharp filmmaker and co-host",
  },
];

export const DEFAULT_DIALOGUE_LINES: DialogueLine[] = [
  {
    id: "line-1",
    speakerId: "a",
    text: "Okay, honest question — <breath> why do ninety percent of AI voiceovers instantly make viewers swipe away?",
    style: "Curious, brisk podcast opener with slight amused disbelief",
    noteRu: "Живой вопрос-хук с коротким вдохом и лёгкой усмешкой",
  },
  {
    id: "line-2",
    speakerId: "b",
    text: "Because they never hesitate! |yeah| Real people think mid-sentence. They speed up when they're excited, and slow right down when something actually matters.",
    style: "Insightful, warm, smiling slightly while explaining",
    noteRu: "Уверенный ответ с естественной реакцией и замедлением в финале",
  },
  {
    id: "line-3",
    speakerId: "a",
    text: "So it's not even the tone of the voice... it's the timing between the words?",
    style: "Leaning in, genuine realization, softer ending",
    noteRu: "Момент осознания — чуть тише, мягкая вопросительная интонация",
  },
  {
    id: "line-4",
    speakerId: "b",
    text: "<laugh> Exactly. Give the pause some respect, and suddenly your audience forgets they're listening to a script.",
    style: "Delighted light laugh, crisp and memorable closing punchline",
    noteRu: "Лёгкий смешок и чёткая финальная точка для монтажа",
  },
];

export const VOCAL_CUES = [
  { tag: "<breath>", label: "Вдох", hintRu: "Естественный вдох перед фразой" },
  { tag: "<laugh>", label: "Смех", hintRu: "Лёгкий смешок или усмешка" },
  { tag: "<gasp>", label: "Удивление", hintRu: "Короткий вдох от удивления" },
  { tag: "<sigh>", label: "Выдох", hintRu: "Тихий выдох / задумчивость" },
  { tag: " — ", label: "Пауза", hintRu: "Смысловая пауза внутри фразы" },
  { tag: "...", label: "Многоточие", hintRu: "Мягкое замирание и интрига" },
] as const;

export const DIALOGUE_CUES = [
  { tag: "|yeah|", label: "|yeah|", hintRu: "Короткое согласие на фоне" },
  { tag: "|mhm|", label: "|mhm|", hintRu: "Естественное поддакивание" },
] as const;

export function getEffectiveLocale(language: SpeechLanguage, accent: AccentCode): ApiLocaleCode {
  if (language === "ru") return "ru-RU";
  if (language === "uz") return "uz-UZ";
  return accent;
}

export function getLanguageLabelRu(language: SpeechLanguage): string {
  return LANGUAGE_OPTIONS.find((l) => l.id === language)?.label ?? "Английский";
}

export function getLanguageWpm(presetId: VideoStylePresetId, language: SpeechLanguage): number {
  const preset = VIDEO_STYLE_PRESETS.find((p) => p.id === presetId) ?? VIDEO_STYLE_PRESETS[0];
  const lang = LANGUAGE_OPTIONS.find((l) => l.id === language) ?? LANGUAGE_OPTIONS[0];
  return Math.round(preset.wpm * lang.wpmFactor);
}

export function countWords(text: string): number {
  const cleaned = text
    .replace(/<[^>]+>/g, " ")
    .replace(/\|[^|]+\|/g, " ")
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function estimateDurationSeconds(
  text: string,
  presetId: VideoStylePresetId,
  language: SpeechLanguage = "en"
): number {
  const words = countWords(text);
  if (words === 0) return 0;
  const wpm = getLanguageWpm(presetId, language);
  const pauseCount = (text.match(/—|\.\.\.|[.!?]/g) ?? []).length;
  return Math.max(1, Math.round((words / Math.max(60, wpm)) * 60 + pauseCount * 0.25));
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const adjustedMs = ms === 1000 ? 0 : ms;
  const extraSec = ms === 1000 ? 1 : 0;
  const finalSecs = (secs + extraSec) % 60;
  const finalMins = (mins + Math.floor((secs + extraSec) / 60)) % 60;
  const finalHrs = hrs + Math.floor((mins + Math.floor((secs + extraSec) / 60)) / 60);
  return `${String(finalHrs).padStart(2, "0")}:${String(finalMins).padStart(2, "0")}:${String(finalSecs).padStart(2, "0")},${String(adjustedMs).padStart(3, "0")}`;
}

export function cleanTextForSubtitles(text: string): string {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/\|[^|]+\|/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildSrtFromSegments(
  items: Array<{ text: string; speakerName?: string }>,
  totalDurationSeconds: number
): string {
  const validItems = items
    .map((item) => ({
      text: cleanTextForSubtitles(item.text),
      speakerName: item.speakerName?.trim(),
    }))
    .filter((item) => item.text.length > 0);

  if (validItems.length === 0) return "";
  const duration = Math.max(validItems.length * 0.6, totalDurationSeconds || validItems.length * 2.5);

  const weights = validItems.map((item) => {
    const words = Math.max(1, countWords(item.text));
    const pauses = (item.text.match(/—|\.\.\.|[.!?,;]/g) ?? []).length * 0.35;
    return words + pauses;
  });
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;

  let cursor = 0;
  return validItems
    .map((item, index) => {
      const share = (weights[index] / totalWeight) * duration;
      const start = cursor;
      const end = index === validItems.length - 1 ? duration : Math.min(duration, cursor + share);
      cursor = end;
      const lineText = item.speakerName ? `${item.speakerName}: ${item.text}` : item.text;
      return `${index + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(Math.max(start + 0.3, end))}\n${lineText}`;
    })
    .join("\n\n");
}

export function getPresetHint(presetId: VideoStylePresetId): string {
  return VIDEO_STYLE_PRESETS.find((p) => p.id === presetId)?.englishHint ?? VIDEO_STYLE_PRESETS[0].englishHint;
}
