import { badRequest } from '../../platform/errors.js';
import {
  DETECTOR_IDS,
  DETECTOR_META,
  applyPlan,
  emptyTrash,
  listTrash,
  makePlan,
  readProfile,
  restoreItems,
  scan,
  undoBatch,
  writeProfile,
} from '../../organize/index.js';
import type { DetectorId } from '../../organize/index.js';
import type { FastifyInstance } from 'fastify';
import type { Store } from '../../db/index.js';

/** 整理：规范、体检、计划、执行、撤销、批次。 */
export function registerOrganize(app: FastifyInstance, store: Store) {
  app.get('/api/organize/profile', async () => ({
    profile: readProfile(store),
    detectors: DETECTOR_META,
  }));

  app.put('/api/organize/profile', async (req) => ({
    profile: writeProfile(store, req.body ?? {}),
  }));

  app.post('/api/organize/scan', async (req) => {
    const body = (req.body ?? {}) as { roots?: unknown; detectors?: unknown };

    const roots = Array.isArray(body.roots)
      ? body.roots.filter((r): r is string => typeof r === 'string' && !!r.trim())
      : undefined;

    let detectors: DetectorId[] | undefined;
    if (body.detectors !== undefined) {
      if (!Array.isArray(body.detectors)) throw badRequest('detectors 必须是数组');
      detectors = body.detectors.filter((d): d is DetectorId => typeof d === 'string' && DETECTOR_IDS.has(d as DetectorId));
      if (!detectors.length) throw badRequest('没有可用的检测器');
    }

    return scan(store, { roots, detectors });
  });

  app.post('/api/organize/plan', async (req) => {
    const body = (req.body ?? {}) as { scanId?: unknown; keys?: unknown; keep?: unknown };
    if (typeof body.scanId !== 'string' || !body.scanId) throw badRequest('scanId 必填');
    if (!Array.isArray(body.keys)) throw badRequest('keys 必须是数组');
    const keys = body.keys.filter((k): k is string => typeof k === 'string' && !!k);
    if (!keys.length) throw badRequest('没有选中任何问题');

    let keep: Record<string, string> | undefined;
    if (body.keep !== undefined) {
      if (typeof body.keep !== 'object' || body.keep === null || Array.isArray(body.keep)) {
        throw badRequest('keep 必须是对象');
      }
      keep = {};
      for (const [id, path] of Object.entries(body.keep as Record<string, unknown>)) {
        if (typeof path === 'string' && path) keep[id] = path;
      }
    }

    return makePlan(body.scanId, keys, keep);
  });

  app.post('/api/organize/apply', async (req) => {
    const body = (req.body ?? {}) as { planId?: unknown };
    if (typeof body.planId !== 'string' || !body.planId) throw badRequest('planId 必填');
    return applyPlan(store, body.planId);
  });

  app.get('/api/organize/batches', async () => ({ items: store.listRecentBatches(10) }));

  app.post('/api/organize/undo', async (req) => {
    const body = (req.body ?? {}) as { batchId?: unknown };
    if (typeof body.batchId !== 'string' || !body.batchId) throw badRequest('batchId 必填');
    return undoBatch(store, body.batchId);
  });

  /* ---- 回收站 ---- */

  app.get('/api/organize/trash', async () => listTrash(store));

  app.post('/api/organize/trash/restore', async (req) => {
    const body = (req.body ?? {}) as { ids?: unknown };
    if (!Array.isArray(body.ids)) throw badRequest('ids 必须是数组');
    const ids = body.ids.filter((n): n is number => Number.isInteger(n) && (n as number) > 0);
    if (!ids.length) throw badRequest('没有选中要还原的文件');
    return restoreItems(store, ids);
  });

  app.post('/api/organize/trash/empty', async (req) => {
    const body = (req.body ?? {}) as { batchId?: unknown };
    if (body.batchId !== undefined && typeof body.batchId !== 'string') throw badRequest('batchId 必须是字符串');
    const batchId = typeof body.batchId === 'string' && body.batchId ? body.batchId : undefined;
    return emptyTrash(store, batchId);
  });
}
