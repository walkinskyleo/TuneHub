import { DEFAULT_EXT_MAP, DEFAULT_EXT_TYPES, normalizeExt } from '../core/filetypes.js';
import { ContentPart } from './content.js';
import type { SavedView, SavedViewScope, ScanRule, ScanRuleKind, ScanRuleSet } from './types.js';
import type { ExtType } from '../core/filetypes.js';
import type { AssetRole } from '../core/types.js';
/** 运维面：统计、自检、扩展名字典、保存视图、扫描规则。 */
export abstract class SystemPart extends ContentPart {
  listSavedViews(scope?: SavedViewScope): SavedView[] {
    const rows = this.db
      .prepare(
        `SELECT id, scope, name, config, is_default, sort, created_at AS createdAt, updated_at AS updatedAt
           FROM saved_views ${scope ? 'WHERE scope=?' : ''}
          ORDER BY scope, sort, id`,
      )
      .all(...(scope ? [scope] : [])) as Array<Omit<SavedView, 'isDefault'> & { is_default: number }>;
    return rows.map((r) => ({ ...r, isDefault: r.is_default === 1 }));
  }

  createSavedView(scope: SavedViewScope, name: string, config: string, isDefault = false): SavedView | null {
    const dup = this.db.prepare('SELECT 1 FROM saved_views WHERE scope=? AND name=? COLLATE NOCASE').get(scope, name);
    if (dup) return null;
    const now = new Date().toISOString();
    const tx = this.db.transaction(() => {
      if (isDefault) this.db.prepare('UPDATE saved_views SET is_default=0 WHERE scope=?').run(scope);
      const r = this.db
        .prepare(
          `INSERT INTO saved_views(scope, name, config, is_default, sort, created_at, updated_at)
           VALUES(?, ?, ?, ?, (SELECT COALESCE(MAX(sort),0)+1 FROM saved_views WHERE scope=?), ?, ?)`,
        )
        .run(scope, name, config, isDefault ? 1 : 0, scope, now, now);
      return Number(r.lastInsertRowid);
    });
    const id = tx();
    return this.listSavedViews(scope).find((v) => v.id === id) ?? null;
  }

  updateSavedView(
    id: number,
    patch: { name?: string; config?: string; isDefault?: boolean; sort?: number },
  ): SavedView | null {
    const cur = this.db.prepare('SELECT * FROM saved_views WHERE id=?').get(id) as
      | { scope: SavedViewScope; name: string; config: string; is_default: number; sort: number }
      | undefined;
    if (!cur) return null;
    if (patch.name != null) {
      const dup = this.db
        .prepare('SELECT 1 FROM saved_views WHERE scope=? AND name=? COLLATE NOCASE AND id<>?')
        .get(cur.scope, patch.name, id);
      if (dup) return null;
    }
    const tx = this.db.transaction(() => {
      if (patch.isDefault) this.db.prepare('UPDATE saved_views SET is_default=0 WHERE scope=?').run(cur.scope);
      this.db
        .prepare(
          'UPDATE saved_views SET name=?, config=?, is_default=?, sort=?, updated_at=? WHERE id=?',
        )
        .run(
          patch.name ?? cur.name,
          patch.config ?? cur.config,
          patch.isDefault == null ? cur.is_default : patch.isDefault ? 1 : 0,
          patch.sort ?? cur.sort,
          new Date().toISOString(),
          id,
        );
    });
    tx();
    return this.listSavedViews(cur.scope).find((v) => v.id === id) ?? null;
  }

  deleteSavedView(id: number): boolean {
    return Number(this.db.prepare('DELETE FROM saved_views WHERE id=?').run(id).changes) > 0;
  }

  /* ---- 扫描规则 ---- */

  listScanRules(): ScanRule[] {
    const rows = this.db
      .prepare('SELECT id, kind, pattern, enabled, created_at AS createdAt FROM scan_rules ORDER BY kind, pattern')
      .all() as Array<Omit<ScanRule, 'kind' | 'enabled'> & { kind: string; enabled: number }>;
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind === 'ignore_glob' ? 'ignore_glob' : 'exclude_ext',
      pattern: r.pattern,
      enabled: r.enabled === 1,
      createdAt: r.createdAt,
    }));
  }

  createScanRule(kind: ScanRuleKind, pattern: string, enabled = true): ScanRule | null {
    const dup = this.db.prepare('SELECT 1 FROM scan_rules WHERE kind=? AND pattern=? COLLATE NOCASE').get(kind, pattern);
    if (dup) return null;
    const r = this.db
      .prepare(
        "INSERT INTO scan_rules(kind, pattern, enabled, created_at) VALUES(?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
      )
      .run(kind, pattern, enabled ? 1 : 0);
    return this.listScanRules().find((x) => x.id === Number(r.lastInsertRowid)) ?? null;
  }

  updateScanRule(id: number, patch: { enabled?: boolean; pattern?: string }): ScanRule | null {
    const cur = this.db.prepare('SELECT * FROM scan_rules WHERE id=?').get(id) as
      | { kind: ScanRuleKind; pattern: string; enabled: number }
      | undefined;
    if (!cur) return null;
    const pattern = patch.pattern ?? cur.pattern;
    if (patch.pattern != null) {
      const dup = this.db
        .prepare('SELECT 1 FROM scan_rules WHERE kind=? AND pattern=? COLLATE NOCASE AND id<>?')
        .get(cur.kind, pattern, id);
      if (dup) return null;
    }
    this.db
      .prepare('UPDATE scan_rules SET pattern=?, enabled=? WHERE id=?')
      .run(pattern, patch.enabled == null ? cur.enabled : patch.enabled ? 1 : 0, id);
    return this.listScanRules().find((x) => x.id === id) ?? null;
  }

  deleteScanRule(id: number): boolean {
    return Number(this.db.prepare('DELETE FROM scan_rules WHERE id=?').run(id).changes) > 0;
  }

  scanRuleSet(): ScanRuleSet {
    const rules = this.listScanRules().filter((r) => r.enabled);
    const excludeExts = new Set<string>();
    const ignoreGlobs: string[] = [];
    for (const r of rules) {
      if (r.kind === 'exclude_ext') {
        const ext = r.pattern.trim().toLowerCase();
        excludeExts.add(ext.startsWith('.') ? ext : `.${ext}`);
      } else {
        ignoreGlobs.push(r.pattern.trim());
      }
    }
    return { excludeExts, ignoreGlobs };
  }

  // ---- 统计 / 自检 ----
  stats(): { works: number; assets: number; artists: number; textAssets: number; lastScan: string | null } {
    const c = (sql: string) => (this.db.prepare(sql).get() as { c: number }).c;
    return {
      works: c('SELECT COUNT(*) c FROM works'),
      assets: c('SELECT COUNT(*) c FROM assets'),
      artists: c("SELECT COUNT(DISTINCT artist) c FROM works WHERE artist IS NOT NULL AND artist <> ''"),
      textAssets: c('SELECT COUNT(*) c FROM assets WHERE text_content IS NOT NULL'),
      lastScan: this.getMeta('last_scan'),
    };
  }

  integrityCheck(): string {
    try {
      const rows = this.db.pragma('integrity_check') as { integrity_check: string }[];
      return rows?.[0]?.integrity_check ?? 'unknown';
    } catch {
      return 'unavailable';
    }
  }

  countOrphanAssets(): number {
    const r = this.db
      .prepare(
        `SELECT COUNT(*) c FROM assets a
          WHERE (a.work_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM works w WHERE w.id = a.work_id))
             OR (a.asset_root IS NOT NULL AND NOT EXISTS (
                   SELECT 1 FROM folders f WHERE f.path = a.asset_root AND f.level = 'container'))`,
      )
      .get() as { c: number };
    return r.c;
  }

  countAudioWithoutMeta(): { total: number; missing: number } {
    const r = this.db
      .prepare("SELECT COUNT(*) total, SUM(CASE WHEN duration IS NULL THEN 1 ELSE 0 END) missing FROM assets WHERE role='audio'")
      .get() as { total: number; missing: number | null };
    return { total: r.total, missing: Number(r.missing ?? 0) };
  }

  countImageAssets(): number {
    const r = this.db
      .prepare("SELECT COUNT(*) c FROM assets a JOIN ext_types e ON e.ext=a.ext WHERE e.role='image'")
      .get() as { c: number };
    return r.c;
  }

  listImageAssets(afterId = 0, limit = 200): { id: number; path: string; mtime: number; ext: string }[] {
    return this.db
      .prepare(
        `SELECT a.id, a.path, a.mtime, a.ext
           FROM assets a JOIN ext_types e ON e.ext=a.ext
          WHERE e.role='image' AND a.id > ?
          ORDER BY a.id LIMIT ?`,
      )
      .all(afterId, limit) as { id: number; path: string; mtime: number; ext: string }[];
  }

  listExtTypes(): ExtType[] {
    return this.db.prepare('SELECT * FROM ext_types ORDER BY ext').all() as ExtType[];
  }

  extTypeMap(): Map<string, ExtType> {
    if (!this.extCache) {
      const m = new Map<string, ExtType>();
      for (const t of this.listExtTypes()) m.set(t.ext, t);
      this.extCache = m;
    }
    return this.extCache;
  }

  protected invalidateExtCache(): void {
    this.extCache = null;
  }

  seedExtTypes(): number {
    const ins = this.db.prepare(
      `INSERT OR IGNORE INTO ext_types(ext, role, label, enabled, playable, editable, mime, icon, source)
       VALUES(@ext, @role, @label, @enabled, @playable, @editable, @mime, @icon, 'builtin')`,
    );
    const tx = this.db.transaction((rows: ExtType[]) => {
      for (const row of rows) ins.run(row);
    });
    const before = (this.db.prepare('SELECT COUNT(*) c FROM ext_types').get() as { c: number }).c;
    tx(
      DEFAULT_EXT_TYPES.map((t) => ({
        ext: normalizeExt(t.ext),
        role: t.role,
        label: null,
        enabled: t.enabled,
        playable: t.playable,
        editable: t.editable,
        mime: t.mime ?? null,
        icon: t.icon ?? null,
        source: 'builtin',
      })),
    );
    const after = (this.db.prepare('SELECT COUNT(*) c FROM ext_types').get() as { c: number }).c;
    this.invalidateExtCache();
    return after - before;
  }

  setExtType(
    ext: string,
    patch: {
      role?: AssetRole;
      label?: string | null;
      enabled?: number;
      playable?: number;
      editable?: number;
      mime?: string | null;
      source?: string;
    },
  ): ExtType {
    const e = normalizeExt(ext);
    const cur = this.db.prepare('SELECT * FROM ext_types WHERE ext=?').get(e) as ExtType | undefined;
    const next: ExtType = {
      ext: e,
      role: patch.role ?? cur?.role ?? DEFAULT_EXT_MAP.get(e)?.role ?? 'other',
      label: patch.label ?? cur?.label ?? null,
      enabled: patch.enabled ?? cur?.enabled ?? 1,
      playable: patch.playable ?? cur?.playable ?? (DEFAULT_EXT_MAP.get(e)?.playable ? 1 : 0),
      editable: patch.editable ?? cur?.editable ?? (DEFAULT_EXT_MAP.get(e)?.editable ? 1 : 0),
      mime: patch.mime ?? cur?.mime ?? DEFAULT_EXT_MAP.get(e)?.mime ?? null,
      icon: cur?.icon ?? null,
      source: patch.source ?? 'user',
    };
    this.db
      .prepare(
        `INSERT INTO ext_types(ext, role, label, enabled, playable, editable, mime, icon, source)
         VALUES(@ext, @role, @label, @enabled, @playable, @editable, @mime, @icon, @source)
         ON CONFLICT(ext) DO UPDATE SET role=excluded.role, label=excluded.label, enabled=excluded.enabled,
           playable=excluded.playable, editable=excluded.editable, mime=excluded.mime, source=excluded.source`,
      )
      .run(next);
    this.invalidateExtCache();
    return this.db.prepare('SELECT * FROM ext_types WHERE ext=?').get(e) as ExtType;
  }

  deleteExtType(ext: string): void {
    this.db.prepare("DELETE FROM ext_types WHERE ext=? AND source='user'").run(normalizeExt(ext));
    this.invalidateExtCache();
  }

  /** 把用户改过的扩展名恢复成内置定义（删掉用户行，重新 seed）。 */
  resetExtType(ext: string): ExtType | null {
    this.deleteExtType(ext);
    this.seedExtTypes();
    return (this.db.prepare('SELECT * FROM ext_types WHERE ext=?').get(normalizeExt(ext)) as ExtType | undefined) ?? null;
  }

  extStats(): Map<string, { fileCount: number; bytes: number }> {
    const rows = this.db
      .prepare('SELECT ext, COUNT(*) file_count, COALESCE(SUM(size), 0) bytes FROM assets GROUP BY ext')
      .all() as { ext: string; file_count: number; bytes: number }[];
    const m = new Map<string, { fileCount: number; bytes: number }>();
    for (const r of rows) m.set(r.ext, { fileCount: r.file_count, bytes: r.bytes });
    return m;
  }

  discoveredExts(): { ext: string; fileCount: number; bytes: number }[] {
    return this.db
      .prepare(
        `SELECT a.ext ext, COUNT(*) AS fileCount, COALESCE(SUM(a.size), 0) AS bytes
         FROM assets a LEFT JOIN ext_types t ON t.ext = a.ext
         WHERE t.ext IS NULL
         GROUP BY a.ext ORDER BY fileCount DESC`,
      )
      .all() as { ext: string; fileCount: number; bytes: number }[];
  }

  mimeFor(ext: string): string | null {
    const e = normalizeExt(ext);
    return this.extTypeMap().get(e)?.mime ?? DEFAULT_EXT_MAP.get(e)?.mime ?? null;
  }

  // ---- 扩展名类型字典（ext_types） ----
  protected extCache: Map<string, ExtType> | null = null;
}
