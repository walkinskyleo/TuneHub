import type { FastifyInstance } from 'fastify';
import type { AudioSort, SortDir, Store } from '../core/db.js';

const MAX_AUDIO_LIMIT = 2000;
const SORTS: AudioSort[] = ['updated', 'name', 'duration', 'size'];

export function registerAudio(app: FastifyInstance, store: Store) {
  app.get('/api/audio', async (req) => {
    const q = req.query as Record<string, string | string[] | undefined>;
    const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
    const sortRaw = text(q.sort);
    const sort: AudioSort = SORTS.includes(sortRaw as AudioSort) ? (sortRaw as AudioSort) : 'updated';
    const dirRaw = text(q.dir);
    const dir: SortDir | undefined = dirRaw === 'asc' || dirRaw === 'desc' ? dirRaw : undefined;
    const rawTags = q.tag === undefined ? [] : Array.isArray(q.tag) ? q.tag : [q.tag];
    const tags = [
      ...new Set(
        rawTags
          .flatMap((v) => String(v).split(','))
          .map((v) => Number(v))
          .filter((v) => Number.isInteger(v) && v > 0),
      ),
    ];
    const limit = Math.min(parseInt(String(q.limit || String(MAX_AUDIO_LIMIT)), 10) || MAX_AUDIO_LIMIT, MAX_AUDIO_LIMIT);
    const offset = Math.max(parseInt(String(q.offset || '0'), 10) || 0, 0);
    const filter = {
      q: text(q.q)?.trim() || undefined,
      artist: text(q.artist)?.trim() || undefined,
      artistMissing: text(q.artistMissing) === '1',
      status: text(q.status)?.trim() || undefined,
      statusMissing: text(q.statusMissing) === '1',
      tags,
      sort,
      dir,
      limit,
      offset,
    };
    return {
      total: store.countAudio(filter),
      stats: store.audioStats(),
      items: store.listAudio(filter),
    };
  });
}
