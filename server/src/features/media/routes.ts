import { createReadStream, existsSync, statSync } from 'node:fs';
import { noteImageRequest } from '../../jobs/prewarm.js';
import { IMAGE_EXTS, isThumbSize, thumbSizeFor, type ThumbCache } from '../../platform/thumbs.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AssetRow } from '../../db/types.js';
import { Store } from '../../db/index.js';
const MIME: Record<string, string> = {
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.flac': 'audio/flac',
  '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.wma': 'audio/x-ms-wma',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.bmp': 'image/bmp',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
};

function streamFile(
  path: string,
  mime: string,
  req: FastifyRequest,
  reply: FastifyReply,
  cache: { etag?: string; control?: string } = {},
) {
  const st = statSync(path);
  const total = st.size;
  reply.header('Accept-Ranges', 'bytes').header('Content-Type', mime);
  if (cache.etag) reply.header('ETag', cache.etag);
  if (cache.control) reply.header('Cache-Control', cache.control);
  // 条件请求：同一个 asset 反复进视区（虚拟列表复用 DOM）时省掉整段传输
  if (cache.etag && req.headers['if-none-match'] === cache.etag) {
    return reply.code(304).send();
  }
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : total - 1;
    if (Number.isNaN(start) || start < 0) start = 0;
    if (Number.isNaN(end) || end >= total) end = total - 1;
    if (start > end) start = end;
    reply
      .code(206)
      .header('Content-Range', `bytes ${start}-${end}/${total}`)
      .header('Content-Length', end - start + 1);
    return reply.send(createReadStream(path, { start, end }));
  }
  reply.header('Content-Length', total);
  return reply.send(createReadStream(path));
}

function mediaVersion(a: AssetRow): string {
  return `${a.id}-${a.size}-${Math.round(a.mtime)}`;
}

/**
 * 缓存实例由 index.ts 构造后注入：预热任务要用同一个实例，
 * 否则两份 ThumbCache 各有一套闸门，并发就翻倍了。
 */
export function registerMedia(app: FastifyInstance, store: Store, thumbs: ThumbCache) {
  app.get('/media/:id', async (req, reply) => {
    noteImageRequest();
    const a = store.getAsset(Number((req.params as { id: string }).id));
    if (!a) return reply.code(404).send({ error: 'not found' });
    if (!existsSync(a.path)) return reply.code(404).send({ error: 'file missing' });
    const etag = `"m${mediaVersion(a)}"`;
    return streamFile(a.path, store.mimeFor(a.ext) ?? MIME[a.ext] ?? 'application/octet-stream', req, reply, {
      etag,
      // 图/音原图按 id+mtime 版本化：变了就换 etag，没变就整周不再回源
      control: 'public, max-age=604800',
    });
  });

  /**
   * 缩略图：`/thumb/:id?w=384`。w 会被收拢到 128 / 384 / 768 / 1280 四档之一。
   * 非图片资产、或生成失败时退回原图，不让首页出现破图。
   */
  app.get('/thumb/:id', async (req, reply) => {
    noteImageRequest();
    const q = req.query as { w?: string };
    const a = store.getAsset(Number((req.params as { id: string }).id));
    if (!a) return reply.code(404).send({ error: 'not found' });
    if (!existsSync(a.path)) return reply.code(404).send({ error: 'file missing' });

    const size = isThumbSize(Number(q.w)) ? Number(q.w) : thumbSizeFor(q.w ? Number(q.w) : undefined);
    if (!IMAGE_EXTS.has(a.ext.toLowerCase())) {
      return reply.redirect(`/media/${a.id}`);
    }

    try {
      const out = await thumbs.ensure(a.id, a.path, size, a.mtime);
      const st = statSync(out);
      return streamFile(out, 'image/jpeg', req, reply, {
        etag: `"t${a.id}-${size}-${Math.round(a.mtime)}"`,
        // 文件名里已经带了 mtime 与档位，内容不会再变
        control: 'public, max-age=31536000, immutable',
      });
    } catch (e) {
      req.log.warn(`缩略图生成失败 ${a.path}: ${(e as Error).message}`);
      return streamFile(a.path, store.mimeFor(a.ext) ?? MIME[a.ext] ?? 'application/octet-stream', req, reply, {
        etag: `"m${mediaVersion(a)}"`,
        control: 'public, max-age=604800',
      });
    }
  });
}
