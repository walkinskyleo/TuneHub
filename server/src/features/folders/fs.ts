import { existsSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { classifyRole, getExt } from '../../core/classify.js';
import { libraryRoots, withinAnyRoot } from '../../platform/paths.js';
import { openFolder, revealFile } from '../../platform/shell.js';
import type { FastifyInstance } from 'fastify';
import { Store } from '../../db/index.js';
const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  '.data',
  '.acl-out',
  '$recycle.bin',
  'system volume information',
  // 整理功能的回收站：目录浏览里不显示
  '.tunethub-trash',
  // 旧版 MusicianManager 的回收站目录名；保留跳过，避免把历史回收站内容当资产
  '.mm-trash',
]);
const SKIP_FILES = new Set(['desktop.ini', 'thumbs.db', '.ds_store']);

/** 只读目录浏览（P0）。写操作在 P1。 */
export function registerFolders(app: FastifyInstance, store: Store) {
  app.get('/api/fs/list', async (req, reply) => {
    const q = req.query as { path?: string; anywhere?: string };
    const target = q.path ? resolve(q.path) : '';
    if (!target) return reply.code(400).send({ error: 'path 必填' });

    const roots = libraryRoots(store);
    // 一个资料库都没有时放开浏览：否则用户永远走不到「标记根目录」那一步。
    const bootstrap = roots.length === 0;
    // 「添加资料库」用的是选目录对话框：它必须能走到资料库之外，否则永远加不了新库。
    // 这只是只读列目录，不写任何东西；扫描依然只认 folders 里的 root 标记。
    const anywhere = q.anywhere === '1';
    if (!bootstrap && !anywhere && !withinAnyRoot(target, roots)) {
      return reply.code(400).send({ error: '路径不在已配置的资料库内' });
    }

    let entries;
    try {
      entries = await readdir(target, { withFileTypes: true });
    } catch {
      return reply.code(404).send({ error: '无法读取目录' });
    }

    // 子项标记与作品 id 一次查完：之前是每项一条 SQL，大目录会明显变慢
    const childMarks = store.foldersUnder(target);
    // 文件角色的字典也一次取完：客户端据此决定用播放器 / 浮层 / 文本页打开
    const types = store.extTypeMap();
    const dirPaths = entries.filter((e) => e.isDirectory()).map((e) => join(target, e.name));
    const workIds = store.workIdsByFolders(dirPaths);

    const items = [];
    for (const e of entries) {
      if (e.isDirectory() && SKIP_DIRS.has(e.name.toLowerCase())) continue;
      if (e.isFile() && SKIP_FILES.has(e.name.toLowerCase())) continue;
      const full = join(target, e.name);
      let st;
      try {
        st = await stat(full);
      } catch {
        continue;
      }
      const isDir = e.isDirectory();
      const ext = isDir ? '' : getExt(e.name);
      items.push({
        name: e.name,
        path: full,
        isDir,
        size: st.size,
        mtime: st.mtimeMs,
        ext,
        // 文件角色：客户端靠它决定「播放 / 浮层 / 文本页 / 无预览」
        role: isDir ? null : classifyRole(ext, e.name, types),
        level: isDir ? (childMarks.get(full)?.level ?? 'unmarked') : null,
        categoryId: isDir ? (childMarks.get(full)?.categoryId ?? null) : null,
        workId: isDir ? (workIds.get(full) ?? null) : null,
        ignored: isDir ? (childMarks.get(full)?.ignored ?? false) : false,
      });
    }
    items.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name, 'zh') : a.isDir ? -1 : 1));

    const parent = dirname(target);
    const parentAllowed = parent !== target && (bootstrap || anywhere || withinAnyRoot(parent, roots));
    return {
      path: target,
      parent: parentAllowed ? parent : null,
      roots,
      bootstrap,
      anywhere,
      // 当前目录本身就是一部作品时（song 标记），给前端直接取详情用
      workId: store.workIdByFolder(target),
      entries: items,
    };
  });

  /**
   * 在系统资源管理器里定位（作品页「本地位置」用）。
   * 传目录就直接打开，传文件就打开所在目录并选中它。
   * 只允许资料库内的路径；一个库都没标时放开，和 /api/fs/list 的引导逻辑一致。
   */
  app.post('/api/fs/reveal', async (req, reply) => {
    const body = (req.body || {}) as { path?: unknown };
    const target = typeof body.path === 'string' ? resolve(body.path) : '';
    if (!target) return reply.code(400).send({ error: 'path 必填' });
    if (!existsSync(target)) return reply.code(404).send({ error: '路径不存在' });
    const roots = libraryRoots(store);
    if (roots.length && !withinAnyRoot(target, roots)) {
      return reply.code(400).send({ error: '路径不在已配置的资料库内' });
    }
    try {
      const st = await stat(target);
      if (st.isDirectory()) await openFolder(target);
      else await revealFile(target);
    } catch (e) {
      return reply.code(422).send({ error: `无法打开这个位置：${e instanceof Error ? e.message : String(e)}` });
    }
    return { ok: true, path: target };
  });

  /**
   * 选目录对话框的起点：有哪些盘符 / 主目录 / 已标记的资料库。
   * 只回路径不列内容，真正的列表走 /api/fs/list。
   */
  app.get('/api/fs/drives', async () => {
    const drives: { path: string; label: string }[] = [];
    if (process.platform === 'win32') {
      // C 排最前，其余按字母序（A/B 可能是软驱或没挂载的设备，放最后）
      for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZAB') {
        const root = `${letter}:\\`;
        if (existsSync(root)) drives.push({ path: root, label: `${letter}:` });
      }
    } else {
      drives.push({ path: '/', label: '/' });
    }
    const home = homedir();
    return {
      drives,
      home: home && existsSync(home) ? home : null,
      roots: libraryRoots(store),
    };
  });
}
