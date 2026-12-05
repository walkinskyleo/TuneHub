
// 把文件名/目录名归一化为「基础歌名 + 版本标签」，用于版本聚合与分组。
const VERSION_RULES: RegExp[] = [
  /[\s\-_—]*(?:96\s?khz|48\s?khz|44\.1\s?khz|24\s?bit|32\s?bit|16\s?bit|hi-?res|hires)[\s\-_—]*$/i,
  /[\s\-_—]*(?:mastered|master|母带|ai\s*母带)[\s\-_—]*$/i,
  /[\s\-_—]*(?:正式版|最终版|发行版|上线版|发行|final|release)[\s\-_—]*$/i,
  /[\s\-_—]*(?:demo|小样|试听|preview|粗混)[\s\-_—]*$/i,
  /[\s\-_—]*(?:旧版|旧文件|旧版本|弃用|废弃|不要|删除|old)[\s\-_—]*$/i,
  /[\s\-_—]*(?:副本|copy)[\s\-_—]*$/i,
  /[\s\-_—]*(?:粤语版|国语版|拼音版|对仗版|女生版|男生版|英文版|伴奏版|纯音乐版|完整版|精简版|片段|hook|副歌|verse|chorus)[\s\-_—]*$/i,
  /[（(]\s*\d+\s*[)）][\s\-_—]*$/,
  /[\s\-_—]*[-_]\d+[\s\-_—]*$/,
];

export interface NormalizedTitle {
  base: string;
  version: string | null;
}

/**
 * 去掉目录名前面的排序序号：`1.已发布` → `已发布`、`03_储藏室` → `储藏室`。
 * 分类名要拿去做作品的「分类」，带着序号在界面上很难看；剥不出东西就原样返回。
 */
export function stripOrderPrefix(raw: string): string {
  const s = raw.replace(/^\s*\d+\s*[.、_\-]\s*/, '').trim();
  return s || raw.trim();
}

export function normalizeTitle(raw: string): NormalizedTitle {
  let s = raw.trim().replace(/\.[^.]+$/, '');
  const tags: string[] = [];
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 24) {
    changed = false;
    for (const re of VERSION_RULES) {
      const m = s.match(re);
      if (m && m[0].trim()) {
        tags.push(m[0].trim());
        s = s.slice(0, s.length - m[0].length);
        changed = true;
        break;
      }
    }
  }
  s = s.replace(/[\s\-_—.]+$/g, '').trim();
  return { base: s || raw.trim(), version: tags.length ? tags.reverse().join(' / ') : null };
}
