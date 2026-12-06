<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';
import IconScan from '~icons/ph/arrows-clockwise';
import IconFull from '~icons/ph/database';
import IconCheck from '~icons/ph/check';
import UiButton from '../../components/ui/UiButton.vue';
import UiSwitch from '../../components/ui/UiSwitch.vue';
import type { Stats } from '../../api';
import { useLibraryMetaStore } from '../../stores/libraryMeta';

const props = defineProps<{ open: boolean; disabled?: boolean }>();

const emit = defineEmits<{
  'update:open': [boolean];
  scan: [mode: 'incremental' | 'full', reparse: boolean];
}>();

const mode = ref<'incremental' | 'full'>('incremental');
const reparse = ref(false);
const stats = ref<Stats | null>(null);
const meta = useLibraryMetaStore();

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    // 每次打开都刷新一次：上一次扫描之后库里可能又变过
    reparse.value = false;
    try {
      stats.value = await meta.refreshStats();
    } catch {
      stats.value = null;
    }
  },
  { immediate: true },
);

const lastScan = computed(() => {
  const at = stats.value?.lastScan;
  if (!at) return '还没扫描过';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  return d.toLocaleString('zh-CN', { hour12: false });
});

const summary = computed(() => {
  const s = stats.value;
  if (!s) return '正在读取库里现有的统计…';
  return `${s.works} 个作品 · ${s.assets} 个文件 · ${s.textAssets} 个文本`;
});

function close() {
  emit('update:open', false);
}

function start() {
  const m = mode.value;
  const r = reparse.value;
  close();
  emit('scan', m, r);
}
</script>

<template>
  <DialogRoot :open="props.open" @update:open="(v) => emit('update:open', v)">
    <DialogPortal>
      <DialogOverlay class="ui-dialog-overlay" />
      <DialogContent class="ui-dialog-content scan-dlg" @open-auto-focus.prevent>
        <header class="sd-head">
          <DialogTitle class="sd-ttl">扫描资料库</DialogTitle>
          <DialogDescription class="sd-sub">
            选一种方式，扫完立刻更新索引；扫描时其它操作会排队，页面会盖上全屏等待。
          </DialogDescription>
        </header>

        <div class="sd-modes" role="radiogroup" aria-label="扫描方式">
          <button
            type="button"
            class="sd-mode"
            :class="{ on: mode === 'incremental' }"
            role="radio"
            :aria-checked="mode === 'incremental'"
            @click="mode = 'incremental'"
          >
            <span class="sd-ico"><IconScan /></span>
            <span class="sd-mt">增量扫描</span>
            <span class="sd-md">只看有变动的作品，几十到几百毫秒。日常用它。</span>
            <span class="sd-meta">约 0.1–0.3 秒</span>
            <span class="sd-tick" v-if="mode === 'incremental'"><IconCheck /></span>
          </button>

          <button
            type="button"
            class="sd-mode"
            :class="{ on: mode === 'full' }"
            role="radio"
            :aria-checked="mode === 'full'"
            @click="mode = 'full'"
          >
            <span class="sd-ico"><IconFull /></span>
            <span class="sd-mt">全量重建</span>
            <span class="sd-md">清空后按目录标记重新建索引。未变的文件复用库里已存的元数据，所以也很快。</span>
            <span class="sd-meta">约 0.2 秒</span>
            <span class="sd-tick" v-if="mode === 'full'"><IconCheck /></span>
          </button>
        </div>

        <label class="sd-opt">
          <UiSwitch v-model="reparse" size="sm" aria-label="重读元数据" />
          <span class="sd-ot">重读元数据</span>
          <span class="sd-od">
            默认关闭：文件没变就复用库里已存的时长、采样率、码率。勾上会重新打开每个音频文件——13 GB
            母带加上安全软件实时扫描，可能要几十秒。
          </span>
        </label>

        <div class="sd-info">
          <div><span class="sd-k">当前</span>{{ summary }}</div>
          <div><span class="sd-k">上次扫描</span>{{ lastScan }}</div>
        </div>

        <footer class="sd-foot">
          <span class="sd-hint" v-if="reparse">已勾选「重读元数据」，这次会读文件。</span>
          <UiButton variant="ghost" @click="close">取消</UiButton>
          <UiButton variant="primary" :disabled="props.disabled" @click="start">
            <IconScan /><span>{{ mode === 'full' ? '开始全量重建' : '开始增量扫描' }}</span>
          </UiButton>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.scan-dlg {
  width: min(760px, 94vw);
  height: fit-content;
  max-height: 88vh;
  padding: 22px 24px 18px;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface-overlay);
  box-shadow: var(--elev-3);
  color: var(--text);
}
.sd-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sd-ttl {
  margin: 0;
  font-size: var(--fs-title);
  font-weight: var(--fw-semibold);
}
.sd-sub {
  margin: 0;
  color: var(--text-2);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

/* 两个方式卡片 */
.sd-modes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin: 16px 0 4px;
}
.sd-mode {
  position: relative;
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-areas:
    'ico mt'
    'md md'
    'meta meta';
  align-items: center;
  gap: 4px 10px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--text);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}
.sd-mode:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}
.sd-mode.on {
  border-color: var(--accent);
  background: var(--accent-weak);
}
.sd-ico {
  grid-area: ico;
  display: inline-flex;
  font-size: 17px;
  color: var(--text-3);
}
.sd-mode.on .sd-ico {
  color: var(--accent);
}
.sd-mt {
  grid-area: mt;
  font-size: var(--fs-md);
  font-weight: var(--fw-medium);
}
.sd-md {
  grid-area: md;
  margin-top: 6px;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.6;
}
.sd-meta {
  grid-area: meta;
  margin-top: 8px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}
.sd-tick {
  position: absolute;
  top: 10px;
  right: 10px;
  display: inline-flex;
  font-size: 13px;
  color: var(--accent);
}

/* 重读元数据 */
.sd-opt {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: start;
  gap: 4px 10px;
  margin: 12px 0;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-2);
  cursor: pointer;
}
.sd-ot {
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
}
.sd-od {
  grid-column: 2;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.65;
}

.sd-opt :deep(.ui-switch) {
  /* 卡片底色是 surface-2，开关默认的 surface-3 跟它几乎同色，看不出轨道 */
  background: var(--surface-3);
  border-color: color-mix(in srgb, var(--text-3) 45%, var(--border));
  margin-top: 2px;
}
.sd-opt :deep(.ui-switch[data-state='checked']) {
  background: var(--accent);
  border-color: var(--accent);
}

.sd-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 2px;
  color: var(--text-2);
  font-size: var(--fs-xs);
}
.sd-k {
  display: inline-block;
  width: 62px;
  color: var(--text-3);
}

.sd-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
.sd-hint {
  margin-right: auto;
  color: var(--warn);
  font-size: var(--fs-xs);
}
@media (max-width: 640px) {
  .sd-modes {
    grid-template-columns: 1fr;
  }
}
</style>
