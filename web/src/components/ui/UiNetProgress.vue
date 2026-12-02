<template>
  <div
    class="ui-net-progress"
    :class="{ 'is-active': active }"
    role="progressbar"
    aria-label="页面载入"
    :aria-hidden="!active"
  >
    <div class="ui-net-progress-bar" :style="{ width: `${pct}%` }" />
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import { netBusy } from '../../composables/netActivity';

/** 请求超过这个时长才出现，避免本地快请求闪一下 */
const SHOW_DELAY = 150;
/** 最短可见时长，避免刚出现就消失 */
const MIN_VISIBLE = 300;
/** 到 100% 后停留多久再淡出 */
const HOLD = 200;

const active = ref(false);
const pct = ref(0);
let delayTimer: number | null = null;
let minTimer: number | null = null;
let holdTimer: number | null = null;
let resetTimer: number | null = null;
let shownAt = 0;

function clearTimers() {
  if (delayTimer != null) window.clearTimeout(delayTimer);
  if (minTimer != null) window.clearTimeout(minTimer);
  if (holdTimer != null) window.clearTimeout(holdTimer);
  if (resetTimer != null) window.clearTimeout(resetTimer);
  delayTimer = minTimer = holdTimer = resetTimer = null;
}

function show() {
  active.value = true;
  pct.value = 8;
  shownAt = performance.now();
  // 先落 8%，再在下一帧长到 70%，形成“还有很长”的推进感
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (active.value && pct.value < 70) pct.value = 70;
    });
  });
}

function finish() {
  if (!active.value) return;
  pct.value = 100;
  holdTimer = window.setTimeout(() => {
    // 先淡出整条线（宽度保持 100%），淡出结束后再复位，避免看到线瞬间缩回左边
    active.value = false;
    holdTimer = null;
    resetTimer = window.setTimeout(() => {
      pct.value = 0;
      resetTimer = null;
    }, 220);
  }, HOLD);
}

watch(netBusy, (busy) => {
  clearTimers();
  if (busy) {
    if (active.value) {
      // 正在收尾时又来请求：重新进入推进状态
      if (pct.value >= 100) {
        pct.value = 8;
        requestAnimationFrame(() => {
          if (active.value) pct.value = 70;
        });
      }
      return;
    }
    if (pct.value) pct.value = 0; // 上一轮淡出的残留，未激活时无过渡
    delayTimer = window.setTimeout(show, SHOW_DELAY);
    return;
  }
  if (!active.value) return;
  const remaining = MIN_VISIBLE - (performance.now() - shownAt);
  if (remaining > 0) minTimer = window.setTimeout(finish, remaining);
  else finish();
});

onBeforeUnmount(clearTimers);
</script>
