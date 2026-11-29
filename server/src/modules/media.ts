import { createReadStream, existsSync, statSync } from 'node:fs';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Store } from '../core/db.js';

const MIME: Record<string, string> = {
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.flac': 'audio/flac',
  '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.wma': 'audio/x-ms-wma',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.bmp': 'image/bmp',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
};

function streamFile(path: string, mime: string, req: FastifyRequest, reply: FastifyReply) {
  const total = statSync(path).size;
  const range = req.headers.range;
  reply.header('Accept-Ranges', 'bytes').header('Content-Type', mime);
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

export function registerMedia(app: FastifyInstance, store: Store) {
  app.get('/media/:id', async (req, reply) => {
    const a = store.getAsset(Number((req.params as { id: string }).id));
    if (!a) return reply.code(404).send({ error: 'not found' });
    if (!existsSync(a.path)) return reply.code(404).send({ error: 'file missing' });
    return streamFile(a.path, store.mimeFor(a.ext) ?? MIME[a.ext] ?? 'application/octet-stream', req, reply);
  });
}
