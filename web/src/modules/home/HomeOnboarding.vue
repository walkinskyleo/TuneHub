<script setup lang="ts">
import { computed } from 'vue';
import IconFolder from '~icons/ph/folder';
import IconFolderOpen from '~icons/ph/folder-open';
import IconArrowRight from '~icons/ph/arrow-right';
import IconWarn from '~icons/ph/warning-circle';
import type { ScanResult } from '../../api';
import UiButton from '../../components/ui/UiButton.vue';

const props = defineProps<{
  mode: 'first-run' | 'no-works';
  roots: string[];
  scanning: boolean;
  scanError?: string;
  lastScan?: ScanResult | null;
}>();

const emit = defineEmits<{
  pick: [];
  rescan: [];
  openFolders: [];
  openWorks: [];
}>();

const isFirstRun = computed(() => props.mode === 'first-run');
const emptyScan = computed(() => !!props.lastScan && props.lastScan.works === 0 && props.lastScan.files === 0);
const hasWorks = computed(() => (props.lastScan?.works ?? 0) > 0);

function baseName(p: string): string {
  const parts = (p || '').split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}
</script>

<template>
  <section class="onboarding">
    <div class="onb-card">
      <div class="onb-top">
        <span class="onb-icon"><IconFolder /></span>
        <div class="onb-copy">
          <div class="onb-eyebrow">{{ isFirstRun ? '首次设置' : '资料库已连接' }}</div>
          <h1>{{ isFirstRun ? '先选一个资料库文件夹' : '接下来，把目录标成作品或分类' }}</h1>
          <p v-if="isFirstRun">
            曲径会只读扫描这个目录，不会移动、改名或删除文件。一个资料库可以包含多部作品和多个分类，之后还能继续添加。
          </p>
          <p v-else>
            已连接 {{ roots.length }} 个资料库。现在可以打开文件夹页，把装着作品的子目录标成「作品」，或把整组素材标成「分类」。
          </p>
        </div>
      </div>

      <div v-if="!isFirstRun && roots.length" class="onb-root" :title="roots[0]">
        <IconFolder />
        <span class="onb-root-name">{{ baseName(roots[0]) }}</span>
        <span class="onb-root-path">{{ roots[0] }}</span>
      </div>

      <div class="onb-steps" aria-label="使用步骤">
        <div class="onb-step" :class="{ on: isFirstRun }"><b>1</b><span>选资料库</span></div>
        <i></i>
        <div class="onb-step" :class="{ on: !isFirstRun }"><b>2</b><span>标作品 / 分类</span></div>
        <i></i>
        <div class="onb-step"><b>3</b><span>扫描浏览</span></div>
      </div>

      <div v-if="scanError" class="onb-notice onb-notice--warn">
        <IconWarn />
        <span>{{ scanError }}；{{ roots.length ? '资料库已保留，可以重试扫描。' : '没有添加成功，可以重试。' }}</span>
      </div>
      <div v-else-if="emptyScan" class="onb-notice">
        <IconWarn />
        <span>扫描完成，但这个目录里没有可索引文件。可以换一个目录，或在文件夹页把子目录标成作品。</span>
      </div>
      <div v-else-if="lastScan" class="onb-notice onb-notice--ok">
        扫描完成：作品 <b>{{ lastScan.works }}</b> · 文件 <b>{{ lastScan.files }}</b>
      </div>

      <div class="onb-actions">
        <template v-if="isFirstRun">
          <UiButton variant="primary" size="lg" :disabled="scanning" @click="emit('pick')">
            <IconFolderOpen />
            {{ scanning ? '正在添加…' : '选择资料库文件夹…' }}
          </UiButton>
        </template>
        <template v-else>
          <UiButton v-if="hasWorks" variant="primary" size="lg" @click="emit('openWorks')">
            查看作品 <IconArrowRight />
          </UiButton>
          <UiButton v-else variant="primary" size="lg" :disabled="scanning" @click="emit('openFolders')">
            去文件夹标记作品 <IconArrowRight />
          </UiButton>
          <UiButton variant="ghost" size="sm" :disabled="scanning" @click="emit('rescan')">
            {{ scanning ? '扫描中…' : '重新扫描' }}
          </UiButton>
        </template>
      </div>

      <p class="onb-foot">
        {{ isFirstRun ? '只读索引；整理功能执行前会再确认。' : '之后可以在「文件夹 → 本地」继续添加资料库目录。' }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.onboarding {
  display: flex;
  justify-content: center;
  padding: 4px 0 28px;
}
.onb-card {
  width: min(760px, 100%);
  padding: 28px 30px 22px;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface);
}
.onb-top {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.onb-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: var(--r-md);
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  font-size: 24px;
}
.onb-copy {
  min-width: 0;
}
.onb-eyebrow {
  margin-bottom: 5px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  letter-spacing: 0.06em;
}
.onb-copy h1 {
  margin: 0;
  font-size: var(--fs-title);
  font-weight: var(--fw-semibold);
  line-height: 1.25;
}
.onb-copy p {
  max-width: 580px;
  margin: 9px 0 0;
  color: var(--text-2);
  font-size: var(--fs-md);
  line-height: 1.7;
}
.onb-root {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin-top: 18px;
  padding: 8px 10px;
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: var(--fs-sm);
}
.onb-root svg {
  flex: none;
  color: var(--accent);
}
.onb-root-name {
  flex: none;
  color: var(--text);
}
.onb-root-path {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: var(--fs-xs);
}
.onb-steps {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid var(--border);
}
.onb-step {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--text-3);
  font-size: var(--fs-sm);
  white-space: nowrap;
}
.onb-step b {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: var(--r-full);
  background: var(--surface-2);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
}
.onb-step.on {
  color: var(--text);
}
.onb-step.on b {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 13%, var(--surface));
}
.onb-steps i {
  flex: 1;
  min-width: 12px;
  height: 1px;
  background: var(--border);
}
.onb-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 16px;
  padding: 9px 11px;
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: var(--fs-sm);
  line-height: 1.6;
}
.onb-notice svg {
  flex: none;
  margin-top: 2px;
  color: var(--warn);
}
.onb-notice--ok {
  color: var(--text-3);
}
.onb-notice--ok b {
  color: var(--text);
}
.onb-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
}
.onb-foot {
  margin: 16px 0 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
}
@media (max-width: 620px) {
  .onb-card {
    padding: 22px 20px 18px;
  }
  .onb-copy h1 {
    font-size: var(--fs-lg);
  }
  .onb-steps {
    gap: 7px;
  }
  .onb-step {
    font-size: var(--fs-xs);
  }
  .onb-step span {
    display: none;
  }
}
</style>
