const ROLE_LABEL: Record<string, string> = {
  audio: '音频', lyric: '歌词', note: '笔记/灵感', cover: '封面', auth: '授权/版权',
  document: '文档', project: '工程', video: '视频', image: '图片', archive: '压缩包', other: '其他',
};

export function roleLabel(role: string): string {
  return ROLE_LABEL[role] || role;
}

export function fmtSize(bytes: number): string {
  if (!bytes) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
}

export function fmtDuration(sec: number | null): string {
  if (!sec) return '—';
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const mm = String(m).padStart(2, '0');
  const sss = String(ss).padStart(2, '0');
  return h ? `${h}:${mm}:${sss}` : `${m}:${sss}`;
}

export function fileName(a: { rel_path?: string | null; path?: string | null; base_title?: string | null }): string {
  const rel = a.rel_path ?? a.path ?? '';
  return rel.split('/').pop() || a.base_title || '';
}

/**
 * 音频显示名：文件名的去扩展名原串，保留“伴奏/母带”等版本后缀。
 * 与 base_title 不同：base_title 是归一化后的基础名，用于搜索/排序/版本分组。
 */
export function audioName(a: { rel_path?: string | null; path?: string | null; base_title?: string | null }): string {
  const raw = a.rel_path?.split('/').pop() || a.path?.split(/[\\/]/).pop() || '';
  return raw.replace(/\.[^.]+$/, '') || a.base_title || '';
}
