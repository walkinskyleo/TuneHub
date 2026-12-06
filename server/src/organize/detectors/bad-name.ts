import { basename, dirname, join } from 'node:path';
import type { Detector, NamingRules, OrganizeIssue } from '../types.js';

/**
 * 名字不规范：只认「机器能确定」的毛病。
 * 需要人判断的（太长、非法字符、无意义名字）留着不动，只标 check。
 */

interface Inspection {
  reasons: string[];
  cleaned: string;
  /** 需要人判断，不能算「可以直接修」 */
  judge: boolean;
}

function isJunk(base: string, rules: NamingRules): boolean {
  const lower = base.toLowerCase();
  if (rules.junkNames.some((j) => j.toLowerCase() === lower)) return true;
  return /^新建文件夹\s*(\(\d+\))?$/i.test(base);
}

function inspect(name: string, isDir: boolean, rules: NamingRules): Inspection {
  const reasons: string[] = [];
  let cleaned = name;
  let judge = false;

  if (rules.trimEdges && cleaned !== cleaned.trim()) {
    reasons.push('首尾有空格');
    cleaned = cleaned.trim();
  }
  if (rules.collapseSpaces) {
    const collapsed = cleaned.replace(/[ \t]{2,}/g, ' ');
    if (collapsed !== cleaned) {
      reasons.push('有连续空格');
      cleaned = collapsed;
    }
  }
  if (/[. ]$/.test(cleaned)) {
    reasons.push('结尾是点或空格');
    cleaned = cleaned.replace(/[. ]+$/, '');
  }
  if (cleaned.length > rules.maxLength) {
    reasons.push(`名字太长（${cleaned.length} 字符）`);
    judge = true;
  }
  if (/[<>:"/\\|?*]/.test(cleaned)) {
    reasons.push('含 Windows 不允许的字符');
    judge = true;
  }
  const base = isDir ? cleaned : cleaned.replace(/\.[^.]+$/, '');
  if (isJunk(base, rules)) {
    reasons.push('名字没有意义');
    judge = true;
  }

  return { reasons, cleaned, judge };
}

function issueFor(path: string, name: string, isDir: boolean, rules: NamingRules): OrganizeIssue | null {
  if (name.startsWith('.')) return null; // 隐藏文件不参与
  const r = inspect(name, isDir, rules);
  if (!r.reasons.length) return null;

  // 清理后确实变了、且不是空名字，才给改名步骤
  const shouldRename = r.cleaned !== '' && r.cleaned !== name;
  const steps = shouldRename
    ? [{ kind: 'rename' as const, from: path, to: join(dirname(path), r.cleaned), reason: r.reasons.join('、') }]
    : [];

  return {
    detector: 'bad-name',
    path,
    level: r.judge ? 'check' : steps.length ? 'auto' : 'info',
    reason: r.reasons.join('、'),
    steps,
  };
}

export const badNameDetector: Detector = {
  id: 'bad-name',
  name: '名字不规范',
  layer: 1,
  detect({ sweep, profile }) {
    const rules = profile.naming;
    const out: OrganizeIssue[] = [];
    for (const d of sweep.dirs) {
      if (d.depth === 0) continue;
      const issue = issueFor(d.path, basename(d.path), true, rules);
      if (issue) out.push(issue);
    }
    for (const f of sweep.files) {
      const issue = issueFor(f.path, basename(f.path), false, rules);
      if (issue) out.push(issue);
    }
    return out;
  },
};
