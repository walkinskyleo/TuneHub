import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { basename } from 'node:path';
import type { Detector, OrganizeIssue, SweepFile } from '../types.js';

/**
 * 重复文件：大小相同 → 比前 64KB → 一样再算全文。
 * 只认内容完全一致，同名不同版本不会误伤；默认只报告，删不删由用户勾。
 */
const PARTIAL_BYTES = 64 * 1024;

function hashOf(path: string, end?: number): Promise<string | null> {
  return new Promise((resolve) => {
    const hash = createHash('sha256');
    const stream = createReadStream(path, end === undefined ? undefined : { end });
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', () => resolve(null));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function depthOf(path: string): number {
  return path.split(/[\\/]/).filter(Boolean).length;
}

/** 留最浅、最老的那份，其它算重复 */
function pickKeeper(group: SweepFile[]): SweepFile {
  return [...group].sort(
    (a, b) => depthOf(a.path) - depthOf(b.path) || a.mtime - b.mtime || a.path.localeCompare(b.path),
  )[0];
}

export const duplicateDetector: Detector = {
  id: 'duplicate',
  name: '重复文件',
  layer: 1,
  async detect({ sweep }) {
    const bySize = new Map<number, SweepFile[]>();
    for (const f of sweep.files) {
      if (f.size <= 0) continue;
      const list = bySize.get(f.size);
      if (list) list.push(f);
      else bySize.set(f.size, [f]);
    }

    const issues: OrganizeIssue[] = [];
    for (const group of bySize.values()) {
      if (group.length < 2) continue;

      const byPartial = new Map<string, SweepFile[]>();
      for (const f of group) {
        const h = await hashOf(f.path, Math.min(PARTIAL_BYTES, f.size) - 1);
        if (!h) continue;
        const list = byPartial.get(h);
        if (list) list.push(f);
        else byPartial.set(h, [f]);
      }

      for (const same of byPartial.values()) {
        if (same.length < 2) continue;
        const byFull = new Map<string, SweepFile[]>();
        for (const f of same) {
          const h = await hashOf(f.path);
          if (!h) continue;
          const list = byFull.get(h);
          if (list) list.push(f);
          else byFull.set(h, [f]);
        }

        for (const exact of byFull.values()) {
          if (exact.length < 2) continue;
          const keeper = pickKeeper(exact);
          const group = {
            id: keeper.path,
            total: exact.length,
            keeper: keeper.path,
            size: keeper.size,
            members: exact.map((f) => f.path),
          };
          for (const f of exact) {
            if (f.path === keeper.path) continue;
            issues.push({
              detector: 'duplicate',
              path: f.path,
              level: 'check',
              reason: `和「${basename(keeper.path)}」内容完全相同`,
              steps: [{ kind: 'trash', from: f.path, reason: `与 ${keeper.path} 重复` }],
              group,
            });
          }
        }
      }
    }
    return issues;
  },
};
