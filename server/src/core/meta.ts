import { parseFile } from 'music-metadata';
import type { AudioMeta } from './types.js';

const AUDIO_EXT = new Set(['.wav', '.mp3', '.m4a', '.flac', '.aac', '.ogg', '.wma']);

export async function readAudioMeta(path: string, ext: string): Promise<AudioMeta | null> {
  if (!AUDIO_EXT.has(ext)) return null;
  try {
    const mm = await parseFile(path, { duration: true });
    return {
      duration: mm.format.duration,
      sampleRate: mm.format.sampleRate,
      bitDepth: mm.format.bitsPerSample,
      bitrate: mm.format.bitrate,
      codec: mm.format.codec,
      channels: mm.format.numberOfChannels,
    };
  } catch {
    return null;
  }
}
