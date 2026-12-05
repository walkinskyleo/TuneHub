<script lang="ts">
/** 五个分区；没给插槽的分区不会渲染。 */
export type LayoutRegion = 'top' | 'left' | 'panel' | 'right' | 'bottom';
export type LayoutVisible = Partial<Record<LayoutRegion, boolean>>;
</script>

<script setup lang="ts">
import { computed, ref, useSlots, watch } from 'vue';
import { SplitterGroup, SplitterPanel, SplitterResizeHandle } from 'reka-ui';

const DEFAULT_SIZE = { left: 18, right: 20, panel: 30 };
/** 6px 缝隙太窄不好抓，命中区往外扩 */
const HIT_MARGINS = { coarse: 20, fine: 8 };

const props = withDefaults(
  defineProps<{
    /** 各分区初始比例（%）；本机已有持久化记录时以记录为准 */
    defaultSize?: { left?: number; right?: number; panel?: number };
    /** Reka 的 autoSaveId：默认把尺寸记到 localStorage，传 null 关闭 */
    autoSaveId?: string | null;
  }>(),
  {
    defaultSize: () => ({}),
    autoSaveId: 'tunehub.layout',
  },
);

/** 分区显隐：键缺省 = 显示；`{ panel: false }` 就是默认收起面板 */
const visible = defineModel<LayoutVisible>('visible', { default: () => ({}) });

const slots = useSlots();
const has = (region: LayoutRegion) => Boolean(slots[region]);
const sizes = computed(() => ({ ...DEFAULT_SIZE, ...props.defaultSize }));
const hSaveId = computed(() => (props.autoSaveId ? `${props.autoSaveId}:h` : null));

/* 面板的尺寸不参与持久化：刷新后如果 Reka 把上次的 30% 复原出来，
   而 visible.panel 是 false，就会出现「菜单没勾、面板却开着」。 */

/* 面板用 Reka 的折叠而不是 v-if：卸载会连带重挂默认插槽里的页面，筛选和滚动位置全丢。
   初始收起靠 default-size=0（此时它本来就是 collapsed），运行期开合才调 API，
   避免在分组还没量到尺寸时 collapse/resize 抛错。 */
const hasPanel = computed(() => has('panel'));
const panelOpen = ref(visible.value.panel !== false);
const panelRef = ref<InstanceType<typeof SplitterPanel> | null>(null);

watch(
  () => visible.value.panel !== false,
  (open) => {
    if (open === panelOpen.value) return;
    panelOpen.value = open;
    if (open) panelRef.value?.resize(sizes.value.panel);
    else panelRef.value?.collapse();
  },
);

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

    <div class="lm-body">
      <!-- 左右两栏随时可以没有；只剩中列时分组里就一个 panel，Reka 自己会退化成整宽 -->
      <SplitterGroup class="lm-split" direction="horizontal" :auto-save-id="hSaveId">
        <SplitterPanel
          v-if="isVisible('left')"
          id="lm-left"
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
