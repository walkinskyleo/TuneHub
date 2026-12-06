<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { SplitterGroup, SplitterPanel, SplitterResizeHandle } from 'reka-ui';
import { HOSTS } from '../../layout/hosts';
import { REGION_MAP } from '../../layout/regions';
import { useLayoutStore } from '../../stores/layout';
import { layout as layoutId } from '../../theme';
import type { LayoutRegion } from '../../types/layout';

/** 缝隙太窄不好抓，命中区往外扩 */
const HIT_MARGINS = { coarse: 20, fine: 8 };

/**
 * 应用外壳：骨架 / 拖拽 / 显隐 / 缝隙。
 *
 * 各分区的内容来自 layout/hosts.ts，显隐状态来自 layout store（默认值与禅模式范围
 * 由 layout/regions.ts 决定）。这里只按 key 显式摆放，不写通用循环——拓扑只有一份，
 * 换内容改 hosts 表即可。
 */
const layout = useLayoutStore();
const isRegionOn = (key: LayoutRegion) => layout.isRegionOn(key);

const ASIDE = REGION_MAP.aside;
const INSPECTOR = REGION_MAP.inspector;
const PANEL = REGION_MAP.panel;

/* 面板用 Reka 的折叠而不是 v-if：卸载会连带重挂面板里的页面，筛选和滚动位置全丢。
   初始收起靠 default-size=0（此时它本来就是 collapsed），运行期开合才调 API，
   避免在分组还没量到尺寸时 collapse/resize 抛错。 */
const panelOpen = ref(isRegionOn('panel'));
const panelRef = ref<InstanceType<typeof SplitterPanel> | null>(null);

/* 左右栏是 v-if 挂载的：Reka 在面板注册时把 default-size 记进布局约束，
   而约束变更监听不包含 defaultSize。用户拖动后 store 里已是新宽度，
   但已挂载的一侧在 Reka 内部仍是注册时的旧默认值；任一侧显隐导致
   面板集合重新计算默认布局时，它会被拉回旧值。所以切换后按 store 尺寸再 resize 一次。 */
const asideRef = ref<InstanceType<typeof SplitterPanel> | null>(null);
const inspectorRef = ref<InstanceType<typeof SplitterPanel> | null>(null);
const syncingPanes = ref(false);
let syncSeq = 0;

/** 按 store 里的比例重设一次栏宽：显隐变化、切换布局都要走这里 */
async function resyncPanes() {
  syncingPanes.value = true;
  const seq = ++syncSeq;
  await nextTick();
  if (seq !== syncSeq) return;
  asideRef.value?.resize(layout.sizes.aside);
  inspectorRef.value?.resize(layout.sizes.inspector);
  await nextTick();
  if (seq === syncSeq) syncingPanes.value = false;
}

watch([() => isRegionOn('aside'), () => isRegionOn('inspector')], resyncPanes);

/* 切换布局：比例可能整批换掉（14% → 5%），单靠 resize 显隐那条不会触发，这里补一次 */
watch(layoutId, resyncPanes);

/* 面板显隐与 store 双向同步：命令层 / 菜单 / 预设都只改 store */
watch(
  () => isRegionOn('panel'),
  (open) => {
    if (open === panelOpen.value) return;
    panelOpen.value = open;
    if (open) panelRef.value?.resize(layout.sizes.panel);
    else panelRef.value?.collapse();
  },
);

/** 拖拽尺寸回写 store；折叠产生的 0 值不写，避免覆盖展开时的宽度 */
function updateSize(key: 'aside' | 'inspector' | 'panel', value: number) {
  if (!Number.isFinite(value) || value <= 0) return;
  if (Math.abs(value - layout.sizes[key]) < 0.01) return;
  layout.setSizes({ [key]: value });
}

/** 从水平分组拿到面板尺寸；按当前显隐映射到左栏/右侧栏（面板在 onVerticalLayout 里处理） */
function onHorizontalLayout(sizes: number[]) {
  if (syncingPanes.value) return;
  const asideOn = isRegionOn('aside');
  if (asideOn) updateSize('aside', sizes[0] ?? 0);
  if (isRegionOn('inspector')) {
    // 面板顺序固定为 左栏 → 中列 → 右侧栏；少了左栏时右侧栏落在 index 1
    updateSize('inspector', sizes[asideOn ? 2 : 1] ?? 0);
  }
}

function onVerticalLayout(sizes: number[]) {
  if (panelOpen.value) updateSize('panel', sizes[1] ?? 0);
}

function onPanelCollapse() {
  panelOpen.value = false;
  layout.setRegion('panel', false);
}

function onPanelExpand() {
  panelOpen.value = true;
  layout.setRegion('panel', true);
}
</script>

<template>
  <section class="lm" :data-nav="isRegionOn('nav') ? 'on' : 'off'">
    <div class="lm-topbar" data-region="topbar"><component :is="HOSTS.topbar" /></div>

    <!-- 顶栏与主体之间的整宽工具条：可显隐 -->
    <div v-if="isRegionOn('toolbar')" class="lm-toolbar" data-region="toolbar"><component :is="HOSTS.toolbar" /></div>

    <div class="lm-body">
      <!-- 固定宽度导航栏：不参与 Splitter，宽窄由 --nav-w 决定 -->
      <div v-if="isRegionOn('nav')" class="lm-nav" data-region="nav"><component :is="HOSTS.nav" /></div>

      <SplitterGroup class="lm-split" direction="horizontal" @layout="onHorizontalLayout">
        <SplitterPanel
          v-if="isRegionOn('aside')"
          id="lm-aside"
          ref="asideRef"
          class="lm-pane lm-pane--card"
          data-region="aside"
          :order="1"
          :default-size="layout.sizes.aside"
          :min-size="ASIDE.size?.min"
          :max-size="ASIDE.size?.max"
        >
          <component :is="HOSTS.aside" region="aside" />
        </SplitterPanel>
        <SplitterResizeHandle
          v-if="isRegionOn('aside')"
          class="lm-handle lm-handle--x"
          :hit-area-margins="HIT_MARGINS"
          aria-label="调整左栏宽度"
        />

        <!-- 中列是「主内容卡 + 间隙 + 面板卡」的一列 -->
        <SplitterPanel id="lm-center" class="lm-pane lm-pane--center" :order="2">
          <SplitterGroup class="lm-split" direction="vertical" @layout="onVerticalLayout">
            <SplitterPanel id="lm-main" class="lm-pane lm-pane--card" data-region="main" :order="1">
              <component :is="HOSTS.main" />
            </SplitterPanel>
            <SplitterResizeHandle
              v-if="panelOpen"
              class="lm-handle lm-handle--y"
              :hit-area-margins="HIT_MARGINS"
              aria-label="调整底部面板高度"
            />
            <SplitterPanel
              id="lm-panel"
              ref="panelRef"
              class="lm-pane lm-pane--card"
              data-region="panel"
              :order="2"
              collapsible
              :collapsed-size="0"
              :default-size="panelOpen ? layout.sizes.panel : 0"
              :min-size="PANEL.size?.min"
              :max-size="PANEL.size?.max"
              @collapse="onPanelCollapse"
              @expand="onPanelExpand"
            >
              <component :is="HOSTS.panel" region="panel" />
            </SplitterPanel>
          </SplitterGroup>
        </SplitterPanel>

        <SplitterResizeHandle
          v-if="isRegionOn('inspector')"
          class="lm-handle lm-handle--x"
          :hit-area-margins="HIT_MARGINS"
          aria-label="调整右侧栏宽度"
        />
        <SplitterPanel
          v-if="isRegionOn('inspector')"
          id="lm-inspector"
          ref="inspectorRef"
          class="lm-pane lm-pane--card"
          data-region="inspector"
          :order="3"
          :default-size="layout.sizes.inspector"
          :min-size="INSPECTOR.size?.min"
          :max-size="INSPECTOR.size?.max"
        >
          <component :is="HOSTS.inspector" region="inspector" />
        </SplitterPanel>
      </SplitterGroup>
    </div>

    <div class="lm-player" data-region="player"><component :is="HOSTS.player" /></div>
  </section>
</template>

<style scoped>
/* 骨架：结构 / 拖拽 / 显隐之外，只负责给分区留出「卡片」外形（圆角 + 缝隙底色），
   具体配色仍由插槽内容决定 */
.lm {
  /* 分区之间的缝隙宽度：四周留白和分割条共用这一个值，走全站 token，
     皮肤 / 布局只改变量就能整体收放（浮岛皮肤把它拉到 10px） */
  --lm-gap: var(--layout-gap);
  /* 导航栏右边缘到窗口左边的距离：底部批量操作条靠它居中。
     导航栏是固定宽度，这里纯 CSS 推导——宽度只有 --nav-w 一个来源。 */
  --nav-edge: 0px;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  /* 缝隙露出的底色（画布）：区域 token 由主题定义 */
  background: var(--region-canvas-bg);
}
.lm[data-nav='on'] {
  --nav-edge: calc(var(--lm-gap) + var(--nav-w));
}
.lm-topbar,
.lm-toolbar,
.lm-player {
  flex: none;
  min-width: 0;
}
.lm-body {
  flex: 1 1 0;
  display: flex;
  gap: var(--lm-gap);
  min-width: 0;
  min-height: 0;
  padding: var(--lm-gap);
}
/* 固定宽度导航栏：不参与 Splitter，宽窄由 --nav-w 决定 */
.lm-nav {
  flex: none;
  display: flex;
  flex-direction: column;
  width: var(--nav-w);
  min-height: 0;
  border-radius: var(--pane-radius);
  overflow: hidden;
}
/* SplitterGroup 自带 display / direction / 100%，这里补能不能收缩 */
.lm-split {
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
}
.lm-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
/* 卡片外形：圆角走 --pane-radius（专注布局把它归零，贴边铺满） */
.lm-pane--card {
  border-radius: var(--pane-radius);
  overflow: hidden;
}
/* 各区域底色由 [data-region]（styles/theme/layouts.css）统一上，组件不再自己画 */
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
