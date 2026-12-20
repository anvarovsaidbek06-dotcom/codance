import { Loader2, Plus, Trash2, Volume2 } from "lucide-react";
import type {
  DialogueLine,
  DialogueSpeaker,
  SpeechLanguage,
  VoiceId,
} from "../../shared/types.ts";
import {
  countWords,
  DIALOGUE_CUES,
  getLanguageLabelRu,
  VOICE_OPTIONS,
  VOCAL_CUES,
} from "../../shared/types.ts";
import type { ActiveAudioTrack } from "./WaveformPlayer.tsx";
import { WaveformPlayer } from "./WaveformPlayer.tsx";

interface DialogueViewProps {
  language: SpeechLanguage;
  speakers: [DialogueSpeaker, DialogueSpeaker];
  onChangeSpeakers: (next: [DialogueSpeaker, DialogueSpeaker]) => void;
  lines: DialogueLine[];
  onChangeLines: (next: DialogueLine[]) => void;
  summaryRu: string;
  isAnalyzing: boolean;
  isSynthesizing: boolean;
  onAnalyzeDialogue: () => void;
  onSynthesizeDialogue: () => void;
  audioTrack: ActiveAudioTrack | null;
}

export function DialogueView({
  language,
  speakers,
  onChangeSpeakers,
  lines,
  onChangeLines,
  summaryRu,
  isAnalyzing,
  isSynthesizing,
  onAnalyzeDialogue,
  onSynthesizeDialogue,
  audioTrack,
}: DialogueViewProps) {
  const totalWords = lines.reduce((sum, l) => sum + countWords(l.text), 0);
  const busy = isAnalyzing || isSynthesizing;
  const femaleVoices = VOICE_OPTIONS.filter((v) => v.gender === "female");
  const maleVoices = VOICE_OPTIONS.filter((v) => v.gender === "male");

  const updateSpeaker = (idx: 0 | 1, patch: Partial<DialogueSpeaker>) => {
    const next: [DialogueSpeaker, DialogueSpeaker] = [
      idx === 0 ? { ...speakers[0], ...patch } : speakers[0],
      idx === 1 ? { ...speakers[1], ...patch } : speakers[1],
    ];
    onChangeSpeakers(next);
  };

  const updateLine = (id: string, patch: Partial<DialogueLine>) => {
    onChangeLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const addLine = (speakerId: "a" | "b") => {
    onChangeLines([
      ...lines,
      {
        id: `line-${Date.now()}`,
        speakerId,
        text: "",
        style: speakerId === "b" ? speakers[1].defaultStyle : speakers[0].defaultStyle,
        noteRu: "",
      },
    ]);
  };

  const removeLine = (id: string) => {
    if (lines.length <= 1) return;
    onChangeLines(lines.filter((l) => l.id !== id));
  };

  const nextSpeaker: "a" | "b" = lines[lines.length - 1]?.speakerId === "a" ? "b" : "a";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Диалог двух спикеров
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Выбирайте из всех 16 голосов для видео-подкастов, интервью и диалоговых Shorts.
            {language === "uz" ? " Узбекские реплики поддерживаются на латинице и кириллице." : ""}
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-ink-muted flex items-center gap-2 whitespace-nowrap">
          <span>{getLanguageLabelRu(language)}</span>
          <span aria-hidden="true">·</span>
          <span>{lines.length} реплик</span>
          <span aria-hidden="true">·</span>
          <span>{totalWords} слов</span>
        </div>
      </div>

      {/* Speakers configuration */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {([0, 1] as const).map((idx) => {
          const sp = speakers[idx];
          return (
            <div key={sp.id} className="bg-surface border border-line rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">
                  Спикер {idx + 1}
                </span>
                <span className="text-xs font-mono text-ink-muted">
                  {sp.id === "a" ? "Роль A" : "Роль B"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={sp.name}
                  onChange={(e) => updateSpeaker(idx, { name: e.target.value })}
                  placeholder="Имя спикера"
                  className="px-3 py-1.5 text-sm font-medium text-ink bg-canvas/60 border border-line rounded-lg focus:bg-surface focus:outline-none focus:border-line-strong"
                />
                <select
                  value={sp.voice}
                  onChange={(e) => updateSpeaker(idx, { voice: e.target.value as VoiceId })}
                  className="px-3 py-1.5 text-sm text-ink bg-canvas/60 border border-line rounded-lg focus:bg-surface focus:outline-none focus:border-line-strong cursor-pointer"
                >
                  <optgroup label="Женские голоса (8)">
                    {femaleVoices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} — {v.timbreRu.split(",")[0].toLowerCase()}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Мужские голоса (8)">
                    {maleVoices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} — {v.timbreRu.split(",")[0].toLowerCase()}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <input
                type="text"
                value={sp.defaultStyle}
                onChange={(e) => updateSpeaker(idx, { defaultStyle: e.target.value })}
                placeholder="Базовый характер подачи (на английском)"
                className="w-full px-3 py-1.5 text-xs text-ink-secondary bg-surface border border-line rounded-lg focus:outline-none focus:border-line-strong"
              />
            </div>
          );
        })}
      </div>

      {/* Dialogue lines */}
      <div className="bg-surface border border-line rounded-xl divide-y divide-line">
        {lines.map((line, index) => {
          const speaker = line.speakerId === "b" ? speakers[1] : speakers[0];
          const cues = language === "en"
            ? [...DIALOGUE_CUES, VOCAL_CUES[0], VOCAL_CUES[1]]
            : [VOCAL_CUES[0], VOCAL_CUES[1], VOCAL_CUES[4]];
          return (
            <div key={line.id} className="p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {String(index + 1).padStart(2, "0")}.
                  </span>
                  <div className="flex items-center gap-0.5 p-0.5 bg-surface-subtle rounded-md">
                    {speakers.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => updateLine(line.id, { speakerId: sp.id })}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                          line.speakerId === sp.id
                            ? "bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                            : "text-ink-secondary hover:text-ink"
                        }`}
                      >
                        {sp.name || (sp.id === "a" ? "A" : "B")}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-ink-muted font-mono">{speaker.voice}</span>
                </div>

                <div className="flex items-center gap-1">
                  {cues.map((cue) => (
                    <button
                      key={cue.tag}
                      type="button"
                      title={cue.hintRu}
                      onClick={() =>
                        updateLine(line.id, {
                          text: `${line.text}${line.text.endsWith(" ") || !line.text ? "" : " "}${cue.tag} `,
                        })
                      }
                      className="px-2 py-1 text-[11px] text-ink-secondary hover:text-ink hover:bg-surface-subtle rounded cursor-pointer whitespace-nowrap"
                    >
                      {cue.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label="Удалить реплику"
                    disabled={lines.length <= 1}
                    onClick={() => removeLine(line.id)}
                    className="p-1.5 ml-1 text-ink-muted hover:text-accent disabled:opacity-30 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                value={line.text}
                onChange={(e) => updateLine(line.id, { text: e.target.value })}
                rows={2}
                lang={language}
                placeholder={`Реплика для ${speaker.name}...`}
                className="w-full resize-y px-3 py-2 bg-canvas/70 border border-line rounded-lg font-serif text-[16px] leading-relaxed text-ink focus:bg-surface focus:outline-none focus:border-line-strong"
              />

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={line.style}
                  onChange={(e) => updateLine(line.id, { style: e.target.value })}
                  placeholder="Acting note in English..."
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs text-ink-secondary bg-surface border border-line rounded-lg focus:outline-none focus:border-line-strong"
                />
                {line.noteRu && (
                  <span className="text-xs text-ink-muted max-w-sm">{line.noteRu}</span>
                )}
              </div>
            </div>
          );
        })}

        <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-canvas/40">
          <button
            type="button"
            onClick={() => addLine(nextSpeaker)}
            className="px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить реплику ({nextSpeaker === "b" ? speakers[1].name : speakers[0].name})
          </button>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onAnalyzeDialogue}
              disabled={busy || lines.length === 0}
              className="px-4 py-2 text-xs font-medium text-ink bg-surface border border-line hover:border-line-strong disabled:opacity-45 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {isAnalyzing ? "Расставляем эмоции…" : "Авто-интонация диалога"}
            </button>
            <button
              type="button"
              onClick={onSynthesizeDialogue}
              disabled={busy || lines.length === 0}
              className="px-5 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-hover disabled:opacity-50 rounded-lg flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isSynthesizing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              {isSynthesizing ? "Синтезируем диалог…" : "Озвучить диалог"}
            </button>
          </div>
        </div>
      </div>

      {summaryRu && (
        <p className="text-xs text-ink-secondary border-t border-line pt-4">
          <strong className="font-medium text-ink">Заметка режиссёра:</strong> {summaryRu}
        </p>
      )}

      {audioTrack && <WaveformPlayer track={audioTrack} />}
    </div>
  );
}
