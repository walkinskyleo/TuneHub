<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="ui-dialog-overlay" />
      <DialogContent class="ui-dialog-content tv" @open-auto-focus="focusBody">
        <header class="tv-head">
          <div class="tv-heading">
            <DialogTitle class="tv-title">{{ title || '文本' }}</DialogTitle>
            <DialogDescription class="tv-sub">{{ subtitle || '文本内容预览' }}</DialogDescription>
            <p v-if="path" class="tv-path" :title="path">{{ path }}</p>
          </div>
          <DialogClose as-child>
            <UiIconButton label="关闭（Esc）" ghost>
              <IconX />
            </UiIconButton>
          </DialogClose>
        </header>

        <ScrollArea ref="bodySa" class="tv-body">
          <pre v-if="hasText" class="tv-text">{{ text }}</pre>
          <p v-else class="tv-empty">没有可显示的文本内容（文件可能是空的，或正文没有被索引）</p>
        </ScrollArea>

        <footer class="tv-foot">
          <span class="tv-count">{{ counts }}</span>
          <div class="tv-actions"><slot name="actions" /></div>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import IconX from '~icons/ph/x';
import ScrollArea from './ScrollArea.vue';
import UiIconButton from './UiIconButton.vue';

const props = withDefaults(
  defineProps<{
    /** 查看器标题，通常是文件名 */
    title: string;
    /** 标题下方的说明，例如「作品名 · 歌词 · 2.1 MB」 */
    subtitle?: string;
    /** 可选的文件路径，单行省略显示 */
    path?: string | null;
    /** 正文；null / 空字符串／纯空白时显示占位 */
    content?: string | null;
  }>(),
  { subtitle: '', content: '' },
);

const open = defineModel<boolean>('open', { default: false });

const bodySa = ref<{ view: HTMLElement | null } | null>(null);

const text = computed(() => props.content ?? '');
const hasText = computed(() => text.value.trim().length > 0);
const counts = computed(() => {
  if (!hasText.value) return '无正文';
  const lines = text.value.split(/\r\n|\r|\n/).length;
  return `${lines.toLocaleString('zh-CN')} 行 · ${text.value.length.toLocaleString('zh-CN')} 字符`;
});

/**
 * 打开后把焦点交给正文滚动区：长文本可以直接用 PageUp/PageDown/空格滚动，
 * 不会像默认聚焦关闭按钮那样一按空格就关掉。默认聚焦保留为兜底。
 */
async function focusBody() {
  await nextTick();
  const el = bodySa.value?.view;
  if (!el) return;
  el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}
</script>

<style scoped>
/* DialogContent 由 reka 传送到 body，但节点仍属于本组件，scoped 样式有效 */
.tv {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(820px, 92vw);
  height: min(72vh, 680px);
  max-height: 92vh;
  padding: 18px 20px 14px;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface-overlay);
  box-shadow: var(--elev-3);
  overflow: hidden;
}

.tv-head {
  flex: none;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.tv-heading {
  flex: 1;
  min-width: 0;
}

.tv-title {
  margin: 0;
  color: var(--text);
  font-size: var(--fs-lg);
  font-weight: var(--fw-semibold);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.tv-sub {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.tv-path {
  margin: 2px 0 0;
  overflow: hidden;
  color: var(--text-3);
  font-size: 11.5px;
  line-height: 1.5;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* 阅读区：凹进去一块浅底，和弹窗外框区分开 */
.tv-body {
  flex: 1;
  min-height: 0;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-2);
}

.tv-body :deep(.sarea-view) {
  outline: none;
}

.tv-text {
  margin: 0;
  padding: 16px 18px;
  color: var(--text);
  font-family: 'Consolas', 'Menlo', monospace;
  font-size: 13px;
  line-height: 1.75;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  tab-size: 4;
}

.tv-empty {
  display: grid;
  place-items: center;
  height: 100%;
  min-height: 160px;
  margin: 0;
  padding: 24px;
  color: var(--text-3);
  font-size: var(--fs-sm);
  text-align: center;
}

.tv-foot {
  flex: none;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.tv-count {
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.tv-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

@media (max-width: 640px) {
  .tv {
    width: 94vw;
    height: 84vh;
    padding: 14px 14px 12px;
  }

  .tv-text {
    padding: 12px 14px;
  }
}
</style>
