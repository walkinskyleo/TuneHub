<template>
  <section class="region" :class="`region--${region}`" :aria-label="spec.label">
    <header class="region-head">
      <span class="region-title">{{ view?.title || spec.label }}</span>
      <UiIconButton :label="`收起${spec.label}`" size="sm" ghost @click="closeRegion(region)">
        <IconX />
      </UiIconButton>
    </header>

    <!-- scroll 区域（右侧栏 / 左栏）由外壳套滚动；底部面板的内容自己管滚动 -->
    <ScrollArea v-if="view && spec.scroll" class="region-sa">
      <div class="region-body">
        <component :is="view.component" :key="view.id" v-bind="view.props" />
      </div>
    </ScrollArea>
    <div v-else-if="view" class="region-plain">
      <component :is="view.component" :key="view.id" v-bind="view.props" />
    </div>
    <p v-else class="region-empty">{{ spec.empty }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import IconX from '~icons/ph/x';
import ScrollArea from '../ui/ScrollArea.vue';
import UiIconButton from '../ui/UiIconButton.vue';
import { closeRegion, regionView, type ViewRegion } from '../../stores/regionViews';
import { REGION_MAP } from '../../layout/regions';

/** 动态区域共用这一套外壳：标题 + 关闭 + 空态，差异都写在注册表的 scroll/empty 里 */
const props = defineProps<{ region: ViewRegion }>();

const spec = computed(() => REGION_MAP[props.region]);
const view = computed(() => regionView(props.region));
</script>

<style scoped>
.region {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  min-height: 0;
}
.region-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 6px 0 var(--sp-3);
}
.region-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.04em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.region-sa {
  flex: 1 1 0;
  min-height: 0;
}
.region-body {
  padding: var(--sp-3) var(--sp-3) var(--pad-b);
}
/* 底部面板：内容自己管滚动，外壳只负责撑满 */
.region-plain {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.region-empty {
  margin: auto;
  padding: 24px 18px;
  color: var(--text-3);
  font-size: var(--fs-sm);
  text-align: center;
}
</style>
