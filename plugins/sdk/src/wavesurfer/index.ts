/**
 * wavesurfer.js 的最小封装：统一从宿主 token 取色，Regions 插件按需启用。
 * 插件仍然可以直接 import wavesurfer.js；这里只是减少重复和主题漂移。
 */
import WaveSurfer, { type WaveSurferOptions } from 'wavesurfer.js';
import RegionsPlugin, { type Region } from 'wavesurfer.js/plugins/regions';
import RecordPlugin, { type RecordPluginOptions } from 'wavesurfer.js/plugins/record';

export { WaveSurfer, RegionsPlugin, RecordPlugin };
export type { Region, WaveSurferOptions, RecordPluginOptions };

export interface WaveformColors {
  wave: string;
  progress: string;
  cursor: string;
  region: string;
  background: string;
}

function token(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  return value || fallback;
}

/** 把 #rgb / #rrggbb / rgb(...) 加上透明度；其他格式原样返回。 */
export function withAlpha(color: string, alpha: number): string {
  const hex = color.trim();
  if (/^#[0-9a-f]{3}$/i.test(hex)) {
    const [r, g, b] = hex.slice(1).split('').map((ch) => parseInt(ch + ch, 16));
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (/^#[0-9a-f]{6}$/i.test(hex)) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (/^rgb\(/i.test(hex)) return hex.replace(/^rgb\(/i, 'rgba(').replace(/\)$/, `, ${alpha})`);
  return hex;
}

export function waveformColors(): WaveformColors {
  const accent = token('accent', '#f05a5a');
  return {
    wave: token('text-3', '#717784'),
    progress: accent,
    cursor: token('text', '#e7e9ee'),
    region: withAlpha(accent, 0.22),
    background: token('bg', '#17181c'),
  };
}

export interface WaveformHandle {
  wavesurfer: WaveSurfer;
  regions: ReturnType<typeof RegionsPlugin.create>;
  destroy(): void;
}

/**
 * 创建波形 + Regions 插件。
 * 调用方负责 load()/play()/事件，以及 destroy()。
 */
export function createWaveform(
  container: HTMLElement | string,
  options: Partial<WaveSurferOptions> = {},
): WaveformHandle {
  const colors = waveformColors();
  const wavesurfer = WaveSurfer.create({
    container,
    height: 120,
    waveColor: colors.wave,
    progressColor: colors.progress,
    cursorColor: colors.cursor,
    cursorWidth: 1,
    barWidth: 2,
    barGap: 1,
    barRadius: 2,
    normalize: true,
    ...options,
  });
  const regions = wavesurfer.registerPlugin(RegionsPlugin.create());
  return {
    wavesurfer,
    regions,
    destroy() {
      wavesurfer.destroy();
    },
  };
}

export interface RecorderHandle {
  wavesurfer: WaveSurfer;
  record: RecordPlugin;
  destroy(): void;
}

/**
 * 录音专用波形：持续绘制麦克风输入，不参与播放/交互。
 * 录音结束后调用 destroy()，主波形仍由 createWaveform 负责。
 */
export function createRecorder(
  container: HTMLElement | string,
  options: RecordPluginOptions = {},
): RecorderHandle {
  const colors = waveformColors();
  const wavesurfer = WaveSurfer.create({
    container,
    height: 64,
    waveColor: colors.progress,
    progressColor: 'transparent',
    cursorWidth: 0,
    interact: false,
    barWidth: 2,
    barGap: 1,
    barRadius: 2,
    normalize: true,
  });
  const record = wavesurfer.registerPlugin(
    RecordPlugin.create({
      continuousWaveform: true,
      continuousWaveformDuration: 600,
      ...options,
    }),
  );
  return {
    wavesurfer,
    record,
    destroy() {
      wavesurfer.destroy();
    },
  };
}
