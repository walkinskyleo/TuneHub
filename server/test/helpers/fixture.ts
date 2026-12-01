import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** 测试用的临时资料库：每次一个独立目录，结束整棵删掉。 */
export async function makeTempRoot(prefix = 'tunehub-test-'): Promise<string> {
  return await mkdtemp(join(tmpdir(), prefix));
}

export async function rmTemp(root: string): Promise<void> {
  await rm(root, { recursive: true, force: true });
}

/** 在 root 下写文件（自动建父目录），返回绝对路径。 */
export async function writeFileAt(root: string, rel: string, content: string | Buffer): Promise<string> {
  const full = join(root, rel);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, content);
  return full;
}

export async function mkdirAt(root: string, rel: string): Promise<string> {
  const full = join(root, rel);
  await mkdir(full, { recursive: true });
  return full;
}

/**
 * 生成一个能被 music-metadata 解析的最小 PCM WAV。
 * 测试要验证「元数据真的被读出来了」，不能只写几个假字节。
 */
export function wavBuffer(seconds = 0.2, sampleRate = 8000, channels = 1): Buffer {
  const bitsPerSample = 16;
  const dataLength = Math.round(seconds * sampleRate) * channels * (bitsPerSample / 8);
  const buf = Buffer.alloc(44 + dataLength);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataLength, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
  buf.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataLength, 40);
  return buf;
}
