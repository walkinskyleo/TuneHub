export interface PcmSource {
  sampleRate: number;
  length: number;
  numberOfChannels: number;
  getChannelData(channel: number): Float32Array;
}

export interface TimeRange {
  start: number;
  end: number;
}

export interface TrimmedBuffer extends PcmSource {
  channels: Float32Array[];
}

export function clampRange(start: number, end: number, duration: number): TimeRange {
  const max = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  let a = Number.isFinite(start) ? start : 0;
  let b = Number.isFinite(end) ? end : 0;
  if (a > b) [a, b] = [b, a];
  a = Math.min(max, Math.max(0, a));
  b = Math.min(max, Math.max(0, b));
  return { start: a, end: b };
}

export function trimBuffer(source: PcmSource, range: TimeRange): TrimmedBuffer {
  const duration = source.sampleRate > 0 ? source.length / source.sampleRate : 0;
  const safe = clampRange(range.start, range.end, duration);
  const startSample = Math.min(source.length, Math.max(0, Math.floor(safe.start * source.sampleRate)));
  const endSample = Math.min(source.length, Math.max(0, Math.floor(safe.end * source.sampleRate)));
  const length = Math.max(0, endSample - startSample);
  const channelCount = Math.max(1, Math.min(2, source.numberOfChannels));
  const channels: Float32Array[] = [];

  for (let channel = 0; channel < channelCount; channel += 1) {
    const data = new Float32Array(length);
    if (length > 0) {
      data.set(source.getChannelData(channel).subarray(startSample, endSample));
    }
    channels.push(data);
  }

  return {
    sampleRate: source.sampleRate,
    length,
    numberOfChannels: channelCount,
    channels,
    getChannelData(channel: number): Float32Array {
      return channels[channel] ?? new Float32Array(0);
    },
  };
}

export function peakLevel(source: PcmSource, range?: TimeRange): number {
  const duration = source.sampleRate > 0 ? source.length / source.sampleRate : 0;
  const safe = range ? clampRange(range.start, range.end, duration) : { start: 0, end: duration };
  const start = Math.max(0, Math.floor(safe.start * source.sampleRate));
  const end = Math.min(source.length, Math.ceil(safe.end * source.sampleRate));
  let peak = 0;
  for (let channel = 0; channel < source.numberOfChannels; channel += 1) {
    const data = source.getChannelData(channel);
    for (let i = start; i < end; i += 1) {
      const value = Math.abs(data[i] ?? 0);
      if (value > peak) peak = value;
    }
  }
  return peak;
}
