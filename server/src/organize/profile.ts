import { badRequest } from '../platform/errors.js';
import { ALL_ROLES } from './types.js';
import type { Store } from '../db/index.js';
import type { NamingRules, OrganizeProfile, ProfileSlot } from './types.js';

/**
 * 作品目录规范：由用户自己定义，存在 meta 表里（不建新表）。
 * 读的时候尽量宽容（坏值回落到默认），写的时候严格（配置错了要当场告诉用户）。
 */
const PROFILE_KEY = 'organize_profile';

export function defaultProfile(): OrganizeProfile {
  return {
    subdirs: [
      { name: '分轨', roles: ['audio'], required: false },
      { name: '工程', roles: ['project'], required: false },
      { name: '歌词', roles: ['lyric'], required: false },
      { name: '封面', roles: ['cover'], required: false },
      { name: '授权', roles: ['auth'], required: false },
    ],
    rootRoles: ['audio'],
    maxDepth: 5,
    naming: {
      maxLength: 120,
      collapseSpaces: true,
      trimEdges: true,
      junkNames: ['新建文件夹', '新建文件', '未命名', '无标题', 'untitled', 'new folder', '副本', 'copy'],
    },
  };
}

/** 子目录名必须是单段、不含 Windows 非法字符 */
function safeSegment(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const s = name.trim();
  if (!s || s.length > 64 || s === '.' || s === '..' || /[\\/:*?"<>|]/.test(s)) return null;
  return s;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function roleList(v: unknown): OrganizeProfile['rootRoles'] {
  if (!Array.isArray(v)) return [];
  const out = v.filter((r): r is (typeof ALL_ROLES)[number] =>
    typeof r === 'string' && (ALL_ROLES as readonly string[]).includes(r),
  );
  return [...new Set(out)];
}

function normalizeSubdirs(v: unknown, strict: boolean): ProfileSlot[] {
  if (!Array.isArray(v)) {
    if (strict) throw badRequest('subdirs 必须是数组');
    return defaultProfile().subdirs;
  }
  const out: ProfileSlot[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    if (!isRecord(item)) {
      if (strict) throw badRequest('每个子目录必须是对象');
      continue;
    }
    const name = safeSegment(item.name);
    if (!name) {
      if (strict) throw badRequest(`子目录名不合法：${String(item.name)}`);
      continue;
    }
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ name, roles: roleList(item.roles), required: item.required === true });
  }
  return out;
}

function normalizeNaming(v: unknown): NamingRules {
  const base = defaultProfile().naming;
  if (!isRecord(v)) return base;
  const maxLength = Number(v.maxLength);
  const junk = Array.isArray(v.junkNames)
    ? [...new Set(v.junkNames.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean))].slice(0, 30)
    : base.junkNames;
  return {
    maxLength: Number.isInteger(maxLength) ? Math.min(Math.max(maxLength, 40), 200) : base.maxLength,
    collapseSpaces: v.collapseSpaces !== false,
    trimEdges: v.trimEdges !== false,
    junkNames: junk,
  };
}

function normalize(raw: unknown, strict: boolean): OrganizeProfile {
  const d = defaultProfile();
  if (!isRecord(raw)) {
    if (strict) throw badRequest('配置必须是对象');
    return d;
  }
  const depth = Number(raw.maxDepth);
  return {
    // 没传 subdirs 就沿用默认值，只有「传了但不合法」才报错
    subdirs: normalizeSubdirs(raw.subdirs === undefined ? d.subdirs : raw.subdirs, strict),
    rootRoles: Array.isArray(raw.rootRoles) ? roleList(raw.rootRoles) : d.rootRoles,
    maxDepth: Number.isInteger(depth) ? Math.min(Math.max(depth, 2), 12) : d.maxDepth,
    naming: normalizeNaming(raw.naming),
  };
}

export function readProfile(store: Store): OrganizeProfile {
  const raw = store.getMeta(PROFILE_KEY);
  if (!raw) return defaultProfile();
  try {
    return normalize(JSON.parse(raw), false);
  } catch {
    return defaultProfile();
  }
}

export function writeProfile(store: Store, raw: unknown): OrganizeProfile {
  const profile = normalize(raw, true);
  store.setMeta(PROFILE_KEY, JSON.stringify(profile));
  return profile;
}
