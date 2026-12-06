<template>
  <DialogRoot :open="props.open" @update:open="(v) => emit('update:open', v)">
    <DialogPortal>
      <DialogOverlay class="ui-dialog-overlay" />
      <DialogContent class="ui-dialog-content plan-dlg" @open-auto-focus.prevent>
        <header class="pd-head">
          <DialogTitle class="pd-ttl">预览修改</DialogTitle>
          <DialogDescription class="pd-sub">
            将执行 <b>{{ steps.length }}</b> 步。删除的文件先放进资料库里的回收站，之后可以整批撤销。
          </DialogDescription>
        </header>

        <div class="pd-body">
          <ul v-if="steps.length" class="pd-list">
            <li v-for="s in steps" :key="s.id" class="pd-item">
              <span class="pd-kind">{{ KIND_TEXT[s.kind] ?? s.kind }}</span>
              <span class="pd-text">
                <span class="pd-name">{{ baseName(s.from) }}</span>
                <span v-if="s.kind === 'rename' && s.to" class="pd-arrow">→ {{ baseName(s.to) }}</span>
                <span class="pd-why">{{ s.reason }}</span>
              </span>
            </li>
          </ul>
          <p v-else class="pd-empty">没有可以执行的步骤。</p>

          <template v-if="conflicts.length">
            <h3 class="pd-sub2">这些改不了（{{ conflicts.length }}）</h3>
            <ul class="pd-list">
              <li v-for="s in conflicts" :key="s.id" class="pd-item is-conflict">
                <span class="pd-kind">{{ KIND_TEXT[s.kind] ?? s.kind }}</span>
                <span class="pd-text">
                  <span class="pd-name">{{ baseName(s.from) }}</span>
                  <span class="pd-why">{{ s.conflict }}</span>
                </span>
              </li>
            </ul>
          </template>
        </div>

        <footer class="pd-foot">
          <UiButton variant="ghost" @click="close">取消</UiButton>
          <UiButton variant="primary" :disabled="props.busy || !steps.length" @click="emit('apply')">
            {{ props.busy ? '正在整理…' : `执行 ${steps.length} 步` }}
          </UiButton>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import UiButton from '../../components/ui/UiButton.vue';
import type { OrganizePlanResult } from '../../api/types';

const props = defineProps<{ open: boolean; plan: OrganizePlanResult | null; busy: boolean }>();

const emit = defineEmits<{ 'update:open': [boolean]; apply: [] }>();

const steps = computed(() => props.plan?.steps ?? []);
const conflicts = computed(() => props.plan?.conflicts ?? []);

const KIND_TEXT: Record<string, string> = {
  trash: '回收站',
  rename: '改名',
  move: '移动',
  mkdir: '新建目录',
  tag: '打标签',
};

function close() {
  emit('update:open', false);
}

/** 只显示文件名，完整路径对「这一步做什么」没有帮助 */
function baseName(path?: string): string {
  if (!path) return '';
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}
</script>

<style scoped>
.plan-dlg {
  width: min(620px, 94vw);
  height: fit-content;
  max-height: 84vh;
  display: flex;
  flex-direction: column;
  padding: 22px 24px 18px;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface-overlay);
  box-shadow: var(--elev-3);
  color: var(--text);
}
.pd-head {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pd-ttl {
  margin: 0;
  font-size: var(--fs-lg);
  font-weight: var(--fw-semibold);
}
.pd-sub {
  margin: 0;
  color: var(--text-2);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.pd-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 12px 0;
}
.pd-sub2 {
  margin: 14px 0 6px;
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  color: var(--warn);
}
.pd-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pd-item {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 6px 8px;
  border-radius: var(--r-sm);
  background: var(--surface-2);
}
.pd-item.is-conflict {
  background: var(--warn-weak);
}
.pd-kind {
  flex: none;
  width: 52px;
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.pd-item.is-conflict .pd-kind {
  color: var(--warn);
}
.pd-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
}
.pd-name {
  font-size: var(--fs-sm);
  color: var(--text);
  overflow-wrap: anywhere;
}
.pd-arrow {
  font-size: var(--fs-sm);
  color: var(--accent);
  overflow-wrap: anywhere;
}
.pd-why {
  font-size: var(--fs-xs);
  color: var(--text-3);
}
.pd-empty {
  margin: 8px 0;
  color: var(--text-2);
  font-size: var(--fs-sm);
}

.pd-foot {
  flex: none;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
</style>
