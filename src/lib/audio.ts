export function base64ToBlob(base64: string, mimeType: string): { blob: Blob; buffer: ArrayBuffer } {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const buffer = bytes.buffer.slice(0);
  const blob = new Blob([bytes], { type: mimeType });
  return { blob, buffer };
}

export async function extractWaveformPeaks(
  arrayBuffer: ArrayBuffer,
  barCount = 128
): Promise<{ peaks: number[]; duration: number }> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channelData = audioBuffer.getChannelData(0);
    const totalSamples = channelData.length;
    const samplesPerBar = Math.max(1, Math.floor(totalSamples / barCount));
    const peaks: number[] = [];
    let maxPeak = 0.01;

    for (let i = 0; i < barCount; i += 1) {
      const start = i * samplesPerBar;
      const end = Math.min(totalSamples, start + samplesPerBar);
      let sumSq = 0;
      let localMax = 0;
      for (let j = start; j < end; j += 1) {
        const val = Math.abs(channelData[j]);
        if (val > localMax) localMax = val;
        sumSq += val * val;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));
      const combined = localMax * 0.45 + rms * 0.55;
      peaks.push(combined);
      if (combined > maxPeak) maxPeak = combined;
    }

    const normalized = peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
    return { peaks: normalized, duration: audioBuffer.duration };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  downloadBlob(blob, filename);
}
