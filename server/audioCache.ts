import crypto from "node:crypto";

export interface CachedAudioItem {
  id: string;
  wavBuffer: Buffer;
  srtContent: string;
  filename: string;
  createdAt: number;
  expiresAt: number;
  durationSeconds: number;
  sampleRate: number;
}

const TTL_MS = 30 * 60 * 1000;
const MAX_ITEMS = 50;

const store = new Map<string, CachedAudioItem>();

function pruneExpired(now: number): void {
  for (const [key, item] of store.entries()) {
    if (item.expiresAt <= now) {
      store.delete(key);
    }
  }
  while (store.size >= MAX_ITEMS) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
}

export function saveTempAudio(params: {
  wavBuffer: Buffer;
  srtContent: string;
  filename: string;
  durationSeconds: number;
  sampleRate: number;
}): CachedAudioItem {
  const now = Date.now();
  pruneExpired(now);
  const id = crypto.randomBytes(12).toString("base64url");
  const item: CachedAudioItem = {
    id,
    wavBuffer: params.wavBuffer,
    srtContent: params.srtContent,
    filename: params.filename,
    createdAt: now,
    expiresAt: now + TTL_MS,
    durationSeconds: params.durationSeconds,
    sampleRate: params.sampleRate,
  };
  store.set(id, item);
  return item;
}

export function getTempAudio(id: string): CachedAudioItem | null {
  const item = store.get(id);
  if (!item) return null;
  if (item.expiresAt <= Date.now()) {
    store.delete(id);
    return null;
  }
  return item;
}
