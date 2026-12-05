<script setup lang="ts">
import { computed, nextTick, ref, useSlots, watch } from 'vue';
import { SplitterGroup, SplitterPanel, SplitterResizeHandle } from 'reka-ui';
import type { LayoutRegion, LayoutSizes, LayoutVisible } from '../../types/layout';

/** 缝隙太窄不好抓，命中区往外扩 */
const HIT_MARGINS = { coarse: 20, fine: 8 };

/** 分区显隐：键缺省 = 显示；`{ panel: false }` 就是默认收起面板 */
const visible = defineModel<LayoutVisible>('visible', { default: () => ({}) });
/** 各栏比例由外部（Pinia）传入并回写；中栏不在这里占尺寸 */
const sizes = defineModel<LayoutSizes>('sizes', {
  default: () => ({ left: 14, right: 20, panel: 30 }),
});

const slots = useSlots();
const has = (region: LayoutRegion) => Boolean(slots[region]);

/* 面板用 Reka 的折叠而不是 v-if：卸载会连带重挂面板插槽里的页面，筛选和滚动位置全丢。
   初始收起靠 default-size=0（此时它本来就是 collapsed），运行期开合才调 API，
   避免在分组还没量到尺寸时 collapse/resize 抛错。 */
const hasPanel = computed(() => has('panel'));
const panelOpen = ref(visible.value.panel !== false);
const panelRef = ref<InstanceType<typeof SplitterPanel> | null>(null);

/* 左右栏是 v-if 挂载的：Reka 在面板注册时把 default-size 记进布局约束，
   而约束变更监听不包含 defaultSize。用户拖动后 Pinia 里已是新宽度，
   但已挂载的一侧在 Reka 内部仍是注册时的旧默认值；任一侧显隐导致
   面板集合重新计算默认布局时，它会被拉回旧值。所以切换后按 Pinia 尺寸再 resize 一次。 */
const leftRef = ref<InstanceType<typeof SplitterPanel> | null>(null);
const rightRef = ref<InstanceType<typeof SplitterPanel> | null>(null);
const syncingSides = ref(false);
let syncSeq = 0;

watch(
  [() => visible.value.left !== false, () => visible.value.right !== false],
  async () => {
    syncingSides.value = true;
    const seq = ++syncSeq;
    await nextTick();
    if (seq !== syncSeq) return;
    leftRef.value?.resize(sizes.value.left);
    rightRef.value?.resize(sizes.value.right);
    await nextTick();
    if (seq === syncSeq) syncingSides.value = false;
  },
);

watch(
  () => visible.value.panel !== false,
  (open) => {
    if (open === panelOpen.value) return;
    panelOpen.value = open;
    if (open) panelRef.value?.resize(sizes.value.panel);
    else panelRef.value?.collapse();
  },
);

/** 拖拽尺寸回写 Pinia；折叠产生的 0 值不写，避免覆盖展开时的宽度 */
function updateSize(key: keyof LayoutSizes, value: number) {
  if (!Number.isFinite(value) || value <= 0) return;
  if (Math.abs(value - sizes.value[key]) < 0.01) return;
  sizes.value = { ...sizes.value, [key]: value };
}
/** 从水平分组拿到面板尺寸；按当前显隐映射到左/右栏（底栏在 onVerticalLayout 里处理） */
function onHorizontalLayout(layout: number[]) {
  if (syncingSides.value) return;
  const leftOn = isVisible('left');
  if (leftOn) updateSize('left', layout[0] ?? 0);
  if (isVisible('right')) {
    // 面板顺序固定为 左 → 中 → 右；少了左栏时右栏落在 index 1
    updateSize('right', layout[leftOn ? 2 : 1] ?? 0);
  }
}
function onVerticalLayout(layout: number[]) {
  if (panelOpen.value) updateSize('panel', layout[1] ?? 0);
}

function setVisible(region: LayoutRegion, value: boolean) {
  visible.value = { ...visible.value, [region]: value };
}
/** 当前实际可见：算上插槽是否存在、面板是否被折叠 */
function isVisible(region: LayoutRegion) {
  if (region === 'panel') return hasPanel.value && panelOpen.value;
  return has(region) && visible.value[region] !== false;
}
const show = (region: LayoutRegion) => setVisible(region, true);
const hide = (region: LayoutRegion) => setVisible(region, false);
const toggle = (region: LayoutRegion) => setVisible(region, !isVisible(region));

function onPanelCollapse() {
  panelOpen.value = false;
  setVisible('panel', false);
}
function onPanelExpand() {
  panelOpen.value = true;
  setVisible('panel', true);
}

defineExpose({ show, hide, toggle, isVisible });
</script>

<template>
  <section class="lm">
    <div v-if="isVisible('top')" class="lm-top"><slot name="top" /></div>

    <!-- 顶栏与主体之间的整宽工具条：和 top 一样受 visible 控制 -->
    <div v-if="isVisible('toolbar')" class="lm-toolbar"><slot name="toolbar" /></div>

    <div class="lm-body">
      <!-- 左右两栏随时可以没有；只剩中列时分组里就一个 panel，Reka 自己会退化成整宽 -->
      <SplitterGroup class="lm-split" direction="horizontal" @layout="onHorizontalLayout">
        <SplitterPanel
          v-if="isVisible('left')"
          id="lm-left"
          ref="leftRef"
          class="lm-pane lm-pane--card"
          :order="1"
          :default-size="sizes.left"
          :min-size="12"
          :max-size="40"
        >
          <slot name="left" />
        </SplitterPanel>
        <SplitterResizeHandle
          v-if="isVisible('left')"
          class="lm-handle lm-handle--x"
          :hit-area-margins="HIT_MARGINS"
          aria-label="调整左栏宽度"
        />

        <!-- 中列不再是卡片，而是「主内容卡 + 间隙 + 面板卡」的一列 -->
        <SplitterPanel id="lm-center" class="lm-pane lm-pane--center" :order="2">
          <SplitterGroup
            v-if="hasPanel"
            class="lm-split"
            direction="vertical"
            @layout="onVerticalLayout"
          >
            <SplitterPanel id="lm-main" class="lm-pane lm-pane--card lm-pane--main" :order="1">
              <slot />
            </SplitterPanel>
            <SplitterResizeHandle
              v-if="panelOpen"
              class="lm-handle lm-handle--y"
              :hit-area-margins="HIT_MARGINS"
              aria-label="调整面板高度"
            />
            <SplitterPanel
              id="lm-panel"
              ref="panelRef"
              class="lm-pane lm-pane--card"
              :order="2"
              collapsible
              :collapsed-size="0"
              :default-size="panelOpen ? sizes.panel : 0"
              :min-size="12"
              :max-size="55"
              @collapse="onPanelCollapse"
              @expand="onPanelExpand"
            >
              <slot name="panel" />
            </SplitterPanel>
          </SplitterGroup>
          <div v-else class="lm-pane lm-pane--card lm-pane--main lm-pane--solo">
            <slot />
          </div>
        </SplitterPanel>

        <SplitterResizeHandle
          v-if="isVisible('right')"
          class="lm-handle lm-handle--x"
          :hit-area-margins="HIT_MARGINS"
          aria-label="调整右栏宽度"
        />
        <SplitterPanel
          v-if="isVisible('right')"
          id="lm-right"
          ref="rightRef"
          class="lm-pane lm-pane--card"
          :order="3"
          :default-size="sizes.right"
          :min-size="14"
          :max-size="44"
        >
          <slot name="right" />
        </SplitterPanel>
      </SplitterGroup>
    </div>

    <div v-if="isVisible('bottom')" class="lm-bottom"><slot name="bottom" /></div>
  </section>
</template>

<style scoped>
/* 骨架：结构 / 拖拽 / 显隐之外，只负责给分区留出「卡片」外形（圆角 + 缝隙底色），
   具体配色仍由插槽内容决定 */
.lm {
  /* 分区之间的缝隙宽度：四周留白和分割条共用这一个值，改这里就全改；
     外面也可以直接覆盖（<LayoutMain style="--lm-gap: 10px">） */
  --lm-gap: 4px;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  /* 缝隙露出的底色，卡片圆角靠它显出来 */
  background: var(--surface-2);
}
.lm-top,
.lm-toolbar,
.lm-bottom {
  flex: none;
  min-width: 0;
}
.lm-body {
  flex: 1 1 0;
  display: flex;
  min-width: 0;
  min-height: 0;
  padding: var(--lm-gap);
}
/* SplitterGroup 自带 display / direction / 100%，这里只补能不能收缩 */
.lm-split {
  min-width: 0;
  min-height: 0;
}
.lm-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
/* 卡片外形：只留圆角，不要描边 */
.lm-pane--card {
  border-radius: var(--r-lg);
  overflow: hidden;
}
/* 主内容区自带页面底色，圆角才看得出来；左右两栏由各自内容（侧栏 / 面板）上色 */
.lm-pane--main {
  background: var(--bg);
}
/* 没有面板时主内容卡直接铺满中列 */
.lm-pane--solo {
  flex: 1 1 0;
  min-height: 0;
}
.lm-pane > .lm-split {
  flex: 1 1 auto;
}
/* 手柄：占一条 --lm-gap 宽的缝；命中区用 hit-area-margins 往外扩，好抓 */
.lm-handle {
  position: relative;
  flex: none;
  outline: none;
  background: transparent;
}
.lm-handle--x {
  width: var(--lm-gap);
  cursor: col-resize;
}
.lm-handle--y {
  height: var(--lm-gap);
  cursor: row-resize;
}
.lm-handle::before {
  content: '';
  position: absolute;
  background: transparent;
  transition: background 0.15s ease;
}
.lm-handle--x::before {
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  transform: translateX(-50%);
}
.lm-handle--y::before {
  left: 0;
  right: 0;
  top: 50%;
  height: 1px;
  transform: translateY(-50%);
}
.lm-handle:hover::before,
.lm-handle:focus-visible::before {
  background: var(--accent);
}
@media (prefers-reduced-motion: reduce) {
  .lm-handle::before {
    transition: none;
  }
}
</style>
