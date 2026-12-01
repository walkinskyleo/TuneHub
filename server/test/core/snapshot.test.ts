import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FileSnapshot, IndexSnapshot, WorkSnapshot } from '../../src/core/snapshot.js';
import { diffIndexes, formatDiff } from '../../src/core/snapshot.js';

function file(overrides: Partial<FileSnapshot> & { path: string }): FileSnapshot {
  return {
    rel: overrides.path.split('/').pop() ?? overrides.path,
    ext: '.wav',
    role: 'audio',
    stem: false,
    master: false,
    versionTag: null,
    baseTitle: 'song',
    size: 10,
    mtime: 1000,
    meta: null,
    textContent: null,
    ...overrides,
  };
}

function work(folderPath: string, files: FileSnapshot[], overrides: Partial<WorkSnapshot> = {}): WorkSnapshot {
  return {
    folderPath,
    workKey: folderPath,
    title: folderPath.split('/').pop() ?? folderPath,
    status: null,
    files,
    ...overrides,
  };
}

function index(works: WorkSnapshot[]): IndexSnapshot {
  return { works };
}

test('相同索引判定为一致', () => {
  const a = index([work('/r/1', [file({ path: '/r/1/a.wav' })])]);
  const b = index([work('/r/1', [file({ path: '/r/1/a.wav' })])]);
  assert.equal(diffIndexes(a, b).equality, true);
});

test('作品新增/删除按目录报告', () => {
  const expected = index([work('/r/1', []), work('/r/2', [])]);
  const actual = index([work('/r/1', []), work('/r/3', [])]);
  const diff = diffIndexes(expected, actual);
  assert.deepEqual(diff.worksRemoved, ['/r/2']);
  assert.deepEqual(diff.worksAdded, ['/r/3']);
  assert.equal(diff.equality, false);
});

test('标题/分类变化在作品字段里报告', () => {
  const expected = index([work('/r/1', [], { title: '旧名', status: '已发布' })]);
  const actual = index([work('/r/1', [], { title: '新名', status: 'demo' })]);
  const diff = diffIndexes(expected, actual);
  assert.deepEqual(diff.worksChanged[0].fields, ['title', 'status']);
});

test('文件新增/删除/字段变化逐项报告', () => {
  const expected = index([
    work('/r/1', [file({ path: '/r/1/a.wav', size: 10 }), file({ path: '/r/1/gone.wav' })]),
  ]);
  const actual = index([
    work('/r/1', [file({ path: '/r/1/a.wav', size: 20 }), file({ path: '/r/1/new.txt', role: 'note', ext: '.txt' })]),
  ]);
  const diff = diffIndexes(expected, actual);
  assert.equal(diff.equality, false);
  const changed = diff.worksChanged[0];
  assert.deepEqual(changed.filesRemoved, ['/r/1/gone.wav']);
  assert.deepEqual(changed.filesAdded, ['/r/1/new.txt']);
  assert.deepEqual(changed.filesChanged.map((f) => f.fields), [['size']]);
});

test('元数据与正文差异参与比较', () => {
  const expected = index([
    work('/r/1', [
      file({ path: '/r/1/a.wav', meta: { duration: 1, sampleRate: 44100 } }),
      file({ path: '/r/1/歌词.lrc', role: 'lyric', ext: '.lrc', textContent: '旧歌词' }),
    ]),
  ]);
  const actual = index([
    work('/r/1', [
      file({ path: '/r/1/a.wav', meta: { duration: 1.5, sampleRate: 44100 } }),
      file({ path: '/r/1/歌词.lrc', role: 'lyric', ext: '.lrc', textContent: '新歌词' }),
    ]),
  ]);
  const diff = diffIndexes(expected, actual);
  assert.equal(diff.worksChanged[0].filesChanged.length, 2);
  assert.equal(formatDiff(diff).includes('meta'), true);
  assert.equal(formatDiff(diff).includes('textContent'), true);
});

test('空元数据等价于 null，不产生假差异', () => {
  const expected = index([work('/r/1', [file({ path: '/r/1/a.wav', meta: null })])]);
  const actual = index([work('/r/1', [file({ path: '/r/1/a.wav', meta: {} })])]);
  assert.equal(diffIndexes(expected, actual).equality, true);
});
