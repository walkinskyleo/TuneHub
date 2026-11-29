<template>
  <Teleport to="body">
    <Transition name="blk">
      <div v-if="blocking.active" class="ui-blocking" role="status" aria-live="polite" aria-busy="true">
        <div class="ui-blocking-card">
          <span class="ui-blocking-spin" aria-hidden="true" />
          <p class="ui-blocking-t">{{ blocking.label }}</p>
          <p v-if="blocking.detail" class="ui-blocking-d">{{ blocking.detail }}</p>
          <div
            v-if="blocking.progress"
            class="ui-blocking-bar"
            role="progressbar"
            :aria-valuenow="blocking.progress.done"
            :aria-valuemax="blocking.progress.total"
            aria-valuemin="0"
          >
            <span class="ui-blocking-bar-fill" :style="{ width: pct }" />
          </div>
          <p class="ui-blocking-m">
            <span v-if="elapsed">已用 {{ elapsed }}s</span>
            <span v-else>请稍候，不要关闭窗口</span>
          </p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useBlockingStore } from '../../stores/blocking';

const blocking = useBlockingStore();

/** 进度条宽度：只在有总数时出现，避免假装知道进度 */
const pct = computed(() => {
  const p = blocking.progress;
  if (!p || p.total <= 0) return '0%';
  return `${Math.min(100, Math.round((p.done / p.total) * 100))}%`;
});

/** 每 100ms 刷新一次耗时；不足 1 秒显示提示语，避免「0.0s」闪动 */
const now = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;

const elapsed = computed(() => {
  if (!blocking.active || !blocking.startedAt) return '';
  const ms = now.value - blocking.startedAt;
  return ms >= 1000 ? (ms / 1000).toFixed(1) : '';
});

watch(
  () => blocking.active,
  (on) => {
    if (timer) {
      clearInterval(timer);
      timer = undefined;
    }
    if (!on) return;
    now.value = Date.now();
    timer = setInterval(() => {
      now.value = Date.now();
    }, 100);
  }
);

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>
