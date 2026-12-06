<template>
  <DialogRoot :open="open" @update:open="(v: boolean) => emit('update:open', v)">
    <DialogPortal>
      <DialogOverlay class="ui-dialog-overlay" />
      <DialogContent class="ui-dialog-content pp" @open-auto-focus.prevent>
        <DialogTitle class="pp-ttl">选择文件夹</DialogTitle>

        <div class="pp-quick">
          <button
            v-for="d in drives"
            :key="d.path"
            type="button"
            class="pp-chip"
            :class="{ on: same(cur, d.path) }"
            :title="d.path"
            @click="load(d.path)"
          >
            {{ d.label }}
          </button>
          <button v-if="home" type="button" class="pp-chip" :class="{ on: same(cur, home) }" :title="home" @click="load(home)">
            主目录
          </button>
          <template v-if="roots.length">
            <span class="pp-sep"></span>
            <button
              v-for="r in roots"
              :key="r"
              type="button"
              class="pp-chip pp-chip--root"
              :title="r"
              @click="load(r)"
            >
              {{ baseName(r) }}
            </button>
          </template>
        </div>

        <div class="pp-bar">
          <UiIconButton label="上一级" size="sm" ghost :disabled="!parent" @click="parent && load(parent)">
            <IconUp />
          </UiIconButton>
          <nav class="pp-crumbs">
            <template v-for="(seg, i) in crumbs" :key="seg.path">
              <button type="button" class="pp-cr" :title="seg.path" @click="load(seg.path)">{{ seg.name }}</button>
              <span v-if="i < crumbs.length - 1" class="pp-sl">/</span>
            </template>
          </nav>
        </div>

        <ScrollArea class="pp-scroll" view-class="pp-list">
          <div v-if="loading" class="pp-state">读取中…</div>
          <div v-else-if="error" class="pp-state pp-state--err">{{ error }}</div>
          <template v-else>
            <button
              v-for="d in dirs"
              :key="d.path"
              type="button"
              class="pp-row"
              :title="d.path"
              @click="load(d.path)"
              @dblclick="chooseAt(d.path)"
            >
              <span class="pp-ico"><IconFolder /></span>
              <span class="pp-nm">{{ d.name }}</span>
            </button>
            <div v-if="!dirs.length" class="pp-state">这个目录下没有子文件夹</div>
          </template>
        </ScrollArea>

        <div class="pp-foot">
          <span class="pp-cur" :title="cur">{{ cur || '还没选' }}</span>
          <UiButton variant="ghost" size="sm" @click="emit('update:open', false)">取消</UiButton>
          <UiButton size="sm" :disabled="!cur || loading" @click="chooseAt(cur)">选择此目录</UiButton>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import IconFolder from '~icons/ph/folder';
import IconUp from '~icons/ph/arrow-up-left';
import { api, type FsEntry } from '../api';
import { PREF, readPref, writePref } from '../storage';
import ScrollArea from './ui/ScrollArea.vue';
import UiButton from './ui/UiButton.vue';
import UiIconButton from './ui/UiIconButton.vue';

const props = defineProps<{
  open: boolean;
  /** 打开时先落到这个目录（一般传当前所在目录） */
  start?: string;
  /** 允许浏览资料库之外的目录（「添加资料库」时用） */
  anywhere?: boolean;
}>();
const emit = defineEmits<{
  'update:open': [value: boolean];
  pick: [path: string];
}>();

const drives = ref<{ path: string; label: string }[]>([]);
const home = ref<string | null>(null);
const roots = ref<string[]>([]);

const cur = ref('');
const parent = ref<string | null>(null);
const entries = ref<FsEntry[]>([]);
const loading = ref(false);
const error = ref('');

const dirs = computed(() => entries.value.filter((e) => e.isDir));

function norm(p: string): string {
  return (p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}
function same(a: string, b: string): boolean {
  return !!a && !!b && norm(a) === norm(b);
}
function baseName(p: string): string {
  const parts = (p || '').split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

/** 面包屑：把 E:\抖音创作\1.音乐 拆成可点的段 */
const crumbs = computed(() => {
  const out: { name: string; path: string }[] = [];
  if (!cur.value) return out;
  const segs = cur.value.split(/[\\/]/).filter(Boolean);
  let acc = '';
  for (const s of segs) {
    acc = acc ? `${acc}\\${s}` : s;
    out.push({ name: s, path: acc });
  }
  // 盘符要补回结尾的反斜杠，否则 E: 会被解析成「该盘的当前目录」
  if (out.length && /^[a-z]:$/i.test(out[0].path)) out[0].path += '\\';
  return out;
});

async function load(path: string) {
  if (!path) return;
  loading.value = true;
  error.value = '';
  try {
    const res = await api.fsList(path, { anywhere: props.anywhere });
    cur.value = res.path || path;
    parent.value = res.parent;
    entries.value = res.entries;
  } catch (e) {
    error.value = (e as Error).message || '打不开这个目录';
    entries.value = [];
    parent.value = null;
  } finally {
    loading.value = false;
  }
}

async function init() {
  error.value = '';
  if (!drives.value.length) {
    try {
      const d = await api.fsDrives();
      drives.value = d.drives;
      home.value = d.home;
      roots.value = d.roots;
    } catch {
      /* 取不到盘符就只能靠 start */
    }
  }
  // 上次选过的目录优先，其次当前目录 / 已标记的资料库 / 主目录 / 第一个盘
  const last = readLast();
  const first =
    props.start || last || roots.value[0] || home.value || drives.value[0]?.path || '';
  if (first) await load(first);
}

const LAST_KEY = PREF.pickerLast;

function readLast(): string {
  return readPref(LAST_KEY) ?? '';
}

function chooseAt(path: string) {
  if (!path) return;
  writePref(LAST_KEY, path);
  emit('pick', path);
  emit('update:open', false);
}

watch(
  () => props.open,
  (v) => {
    if (v) void init();
  }
);
</script>

<style scoped>
.pp {
  width: 560px;
  max-width: 94vw;
  /* .ui-dialog-content 是 inset:0 + margin:auto，不钉高度会被拉满整屏 */
  height: fit-content;
  gap: 10px;
  padding: 14px 16px 12px;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface-overlay);
  box-shadow: var(--elev-3);
}
.pp-ttl {
  margin: 0;
  font-size: var(--fs-title);
  font-weight: var(--fw-semibold);
}

/* ---------- 快捷入口 ---------- */
.pp-quick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.pp-chip {
  height: 24px;
  padding: 0 9px;
  border: 1px solid var(--border);
  border-radius: var(--r-full);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: var(--fs-xs);
  cursor: pointer;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pp-chip:hover {
  color: var(--text);
  /* 悬停时描边稍微提亮一档（原先引用的 --border-2 从未定义） */
  border-color: color-mix(in srgb, var(--text-3) 40%, var(--border));
}
.pp-chip.on {
  color: var(--text);
  border-color: var(--accent);
}
.pp-chip--root {
  color: var(--accent);
}
.pp-sep {
  width: 1px;
  height: 14px;
  margin: 0 2px;
  background: var(--border);
}

/* ---------- 路径条 ---------- */
.pp-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.pp-crumbs {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
  flex-wrap: wrap;
}
.pp-cr {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 2px 4px;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  color: var(--text-2);
  font-size: var(--fs-xs);
  cursor: pointer;
}
.pp-cr:hover {
  color: var(--text);
  background: var(--surface-2);
}
.pp-sl {
  color: var(--text-3);
  font-size: var(--fs-xs);
}

/* ---------- 目录列表 ---------- */
.pp-scroll {
  height: 300px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  /* 列表是弹窗内的下沉区域（原先引用的 --bg-2 从未定义） */
  background: var(--surface-2);
}
.pp-scroll :deep(.pp-list) {
  display: flex;
  flex-direction: column;
  padding: 4px;
  gap: 1px;
}
.pp-row {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--r-sm);
  background: none;
  color: var(--text);
  font-size: var(--fs-sm);
  text-align: left;
  cursor: pointer;
}
.pp-row:hover {
  background: var(--surface-2);
}
.pp-ico {
  display: inline-flex;
  color: var(--accent);
  font-size: 15px;
}
.pp-nm {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pp-state {
  padding: 14px 10px;
  color: var(--text-3);
  font-size: var(--fs-sm);
}
.pp-state--err {
  color: var(--danger);
}

/* ---------- 底部 ---------- */
.pp-foot {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pp-cur {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
</style>
