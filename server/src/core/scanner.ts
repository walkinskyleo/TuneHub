import { readdir, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { classifyRole, getExt, isMaster, isStem } from './classify.js';
import type { ExtType } from './filetypes.js';
import { normalizeTitle } from './normalize.js';
import type { ScannedFile } from './types.js';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.data', '.acl-out', '$recycle.bin', 'system volume information']);
const SKIP_FILES = new Set(['desktop.ini', 'thumbs.db', '.ds_store']);
// 波形缓存 / DAW 预设等非音乐资产，直接跳过（未接入 ext_types 时的回退）
const SKIP_EXT = new Set(['.peak', '.pkf', '.reapeaks', '.asd', '.pk', '.studioonemacro', '.studioonepackage', '.preset']);

/** types 由 ext_types 表提供；传了就按表的 enabled 判断是否忽略 */
function shouldSkip(ext: string, types?: Map<string, ExtType>): boolean {
  if (types) return types.get(ext)?.enabled === 0;
  return SKIP_EXT.has(ext);
}

export async function scanRoot(root: string, types?: Map<string, ExtType>): Promise<ScannedFile[]> {
  const out: ScannedFile[] = [];
  const stack: string[] = [root];
  while (stack.length) {
    const dir = stack.pop()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue; // 无权限/不存在目录直接跳过
    }
    for (const e of entries) {
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name.toLowerCase())) stack.push(full);
        continue;
      }
      if (!e.isFile()) continue;
      if (SKIP_FILES.has(e.name.toLowerCase())) continue;
      const ext = getExt(e.name);
      if (!ext) continue;
      if (shouldSkip(ext, types)) continue; // 跳过缓存/预设文件
      try {
        const st = await stat(full);
        const nameNoExt = e.name.slice(0, e.name.length - ext.length);
        const { base, version } = normalizeTitle(nameNoExt);
        out.push({
          path: full,
          rel: relative(root, full).split(sep).join('/'),
          ext,
          size: st.size,
          mtime: st.mtimeMs,
          role: classifyRole(ext, e.name, types),
          stem: isStem(e.name),
          master: isMaster(e.name),
          versionTag: version,
          baseTitle: base,
        });
      } catch {
        continue;
      }
    }
  }
  return out;
}
