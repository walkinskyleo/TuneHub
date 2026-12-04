<template>
  <TooltipProvider :delay-duration="300">
    <div class="app">
      <aside class="sidebar">
        <ScrollArea>
          <div class="side-inner">
            <router-link to="/" class="logo">
              <span class="logo-mark"><BrandMark /></span>
              <span class="logo-name">曲径</span>
              <span class="logo-en">TuneHub</span>
            </router-link>
            <nav class="side-nav">
              <div class="nav-group">
                <div class="nav-group-label">库</div>
                <router-link v-if="features.assetLibrary" to="/assets" class="nav-item" title="资产库"><span class="nav-ico"><IconStack /></span><span class="nav-label">资产库</span></router-link>
                <router-link to="/" class="nav-item" title="作品库"><span class="nav-ico"><IconMusic /></span><span class="nav-label">作品库</span></router-link>
                <router-link to="/audio" class="nav-item" title="音频库"><span class="nav-ico"><IconWaveform /></span><span class="nav-label">音频库</span></router-link>
                <router-link to="/text" class="nav-item" title="文本库"><span class="nav-ico"><IconNotebook /></span><span class="nav-label">文本库</span></router-link>
              </div>
              <div class="nav-group">
                <div class="nav-group-label">整理</div>
                <router-link to="/folders" class="nav-item" title="文件夹"><span class="nav-ico"><IconFolder /></span><span class="nav-label">文件夹</span></router-link>
              </div>
              <div class="nav-group">
                <div class="nav-group-label">系统</div>
                <UiDropdownMenu :items="toolItems" side="right" align="start" :side-offset="8">
                  <template #default="{ open }">
                    <button
                      type="button"
                      class="nav-item nav-item--tools"
                      :class="{ active: isPluginRoute, 'is-open': open }"
                      aria-label="工具插件"
                      title="工具插件"
                    >
                      <span class="nav-ico"><IconPuzzle /></span>
                      <span class="nav-label">工具插件</span>
                      <span class="nav-caret"><IconCaretRight /></span>
                    </button>
                  </template>
                </UiDropdownMenu>
                <router-link to="/tasks" class="nav-item" title="任务"><span class="nav-ico"><IconTasks /></span><span class="nav-label">任务</span></router-link>
                <router-link to="/settings" class="nav-item" title="设置"><span class="nav-ico"><IconGear /></span><span class="nav-label">设置</span></router-link>
              </div>
            </nav>
            <div class="side-bottom">
              <div class="side-foot">曲径通幽<br />好歌归家</div>
            </div>
          </div>
        </ScrollArea>
      </aside>

      <div class="main">
        <header class="topbar">
          <div class="tb-nav">
            <UiTooltip text="后退">
              <UiIconButton label="后退" size="sm" ghost @click="router.back()"><IconCaretLeft /></UiIconButton>
            </UiTooltip>
            <UiTooltip text="前进">
              <UiIconButton label="前进" size="sm" ghost @click="router.forward()"><IconCaretRight /></UiIconButton>
            </UiTooltip>
          </div>
          <h1 v-if="pageTitle" class="tb-title" :title="pageTitle">{{ pageTitle }}</h1>
          <div class="tb-search">
            <button type="button" class="tb-search-trigger" aria-label="搜索" @click="searchOpen = true">
              <IconSearch />
              <span>搜索…</span>
            </button>
          </div>
          <div class="tb-right">
            <UiTooltip :text="isDark ? '浅色模式' : '深色模式'">
              <UiIconButton
                :label="isDark ? '切换到浅色' : '切换到深色'"
                size="sm"
                ghost
                @click="toggleTheme"
              >
                <IconSun v-if="isDark" />
                <IconMoon v-else />
              </UiIconButton>
            </UiTooltip>
            <UiTooltip text="设置">
              <UiIconButton label="设置" size="sm" ghost @click="router.push('/settings')"><IconGear /></UiIconButton>
            </UiTooltip>
          </div>
          <WindowControls v-if="isDesktop" />
        </header>
        <div class="content">
          <div class="content-inner">
            <!-- 顶层页面缓存：回到访问过的页面直接复用 DOM，筛选/滚动/选中都保留；
                 插件页例外：iframe 必须随路由卸载，否则切走后插件声音还在播。 -->
            <RouterView v-slot="{ Component }">
              <component :is="Component" v-if="isPluginRoute" />
              <KeepAlive v-else :max="8">
                <component :is="Component" />
              </KeepAlive>
            </RouterView>
          </div>

          <!-- 详情层：盖在内容区上，首页列表留在下边不卸载，关掉就回到原位置 -->
          <div v-if="isOverlay" class="detail-layer">
            <div class="detail-bar">
              <span class="detail-bar-title">作品详情</span>
              <div class="detail-nav" role="group" aria-label="切换作品">
                <button
                  type="button"
                  class="detail-nav-btn"
                  :disabled="prevId == null"
                  title="上一个作品（Alt+←）"
                  @click="goWork(prevId)"
                >
                  <IconCaretLeft /> 上一个
                </button>
                <button
                  type="button"
                  class="detail-nav-btn"
                  :disabled="nextId == null"
                  title="下一个作品（Alt+→）"
                  @click="goWork(nextId)"
                >
                  下一个 <IconCaretRight />
                </button>
              </div>
              <button ref="closeBtn" class="detail-bar-close" aria-label="关闭详情" title="关闭（Esc）" @click="closeDetail">
                ✕
              </button>
            </div>
            <ScrollArea ref="detailSa">
              <div class="content-inner"><router-view name="overlay" /></div>
            </ScrollArea>
          </div>
        </div>
      </div>

      <PlayerBar />
      <UiToaster />
      <UiNetProgress />
      <UiBlocking />
      <SearchPalette v-model:open="searchOpen" />
    </div>
  </TooltipProvider>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useEventListener } from '@vueuse/core';
import { TooltipProvider } from 'reka-ui';
import IconMusic from '~icons/ph/music-notes';
import IconWaveform from '~icons/ph/waveform';
import IconFolder from '~icons/ph/folders';
import IconStack from '~icons/ph/stack';
import IconTasks from '~icons/ph/list-checks';
import IconNotebook from '~icons/ph/notebook';
import IconGear from '~icons/ph/gear-six';
import IconSearch from '~icons/ph/magnifying-glass';
import IconCaretLeft from '~icons/ph/caret-left';
import IconCaretRight from '~icons/ph/caret-right';
import IconSun from '~icons/ph/sun';
import IconMoon from '~icons/ph/moon';
import IconPuzzle from '~icons/ph/puzzle-piece';
import BrandMark from './components/BrandMark.vue';
import PlayerBar from './components/PlayerBar.vue';
import UiToaster from './components/ui/UiToast/UiToaster.vue';
import WindowControls from './components/WindowControls.vue';
import ScrollArea from './components/ui/ScrollArea.vue';
import UiBlocking from './components/ui/UiBlocking.vue';
import SearchPalette from './components/search/SearchPalette.vue';
import UiNetProgress from './components/ui/UiNetProgress.vue';
import UiIconButton from './components/ui/UiIconButton.vue';
import UiTooltip from './components/ui/UiTooltip.vue';
import UiDropdownMenu from './components/ui/UiDropdownMenu/UiDropdownMenu.vue';
import type { DropdownMenuItem } from './components/ui/UiDropdownMenu/types';
import { isDesktop } from './desktop';
import { features } from './features';
import { theme, toggleTheme } from './theme';
import { usePluginsStore } from './stores/plugins';
import { libraryNav } from './modules/library/nav';

const router = useRouter();
const route = useRoute();
const plugins = usePluginsStore();
const searchOpen = ref(false);
const pageTitle = computed(() => String(route.meta.title ?? ''));
const isDark = computed(() => theme.value === 'dark');
const isPluginRoute = computed(() => route.path.startsWith('/plugin/'));
const pluginNav = computed(() => plugins.items.filter((item) => item.enabled && item.uiUrl));
/** 「工具插件」菜单内容：启用且有 UI 的插件；没有时给一条说明。 */
const toolItems = computed<DropdownMenuItem[]>(() => {
  const items: DropdownMenuItem[] = pluginNav.value.map((plugin) => ({
    label: plugin.navLabel || plugin.name,
    icon: IconPuzzle,
    onSelect: () => {
      void router.push(`/plugin/${plugin.id}`);
    },
  }));
  if (!items.length) {
    items.push({
      label: '暂无启用的插件',
      description: '到「设置 → 插件」里启用',
      disabled: true,
    });
  }
  return items;
});

onMounted(() => {
  void plugins.load();
});

// ---- 详情内容层 ----
const detailSa = ref<InstanceType<typeof ScrollArea> | null>(null);
const closeBtn = ref<HTMLButtonElement | null>(null);
const isOverlay = computed(() => route.meta.overlay === true);

/** 关闭详情：从首页点进来就回到原列表（浏览器后退），直接打开 /work/:id 则回首页 */
function closeDetail() {
  const back = (window.history.state as { back?: string | null } | null)?.back;
  if (back) router.back();
  else void router.push('/');
}

/* ---------- 详情顶栏的「上一个 / 下一个」：按首页当前筛选顺序，用 replace 不堆历史 ---------- */
const detailId = computed(() => {
  const raw = route.params.id;
  const id = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(id) ? id : null;
});
const navIndex = computed(() => (detailId.value == null ? -1 : libraryNav.ids.indexOf(detailId.value)));
const prevId = computed(() => (navIndex.value > 0 ? libraryNav.ids[navIndex.value - 1] : null));
const nextId = computed(() => {
  const i = navIndex.value;
  return i >= 0 && i < libraryNav.ids.length - 1 ? libraryNav.ids[i + 1] : null;
});
function goWork(id: number | null) {
  if (id == null) return;
  void router.replace(`/work/${id}`);
}

useEventListener(window, 'keydown', (e: KeyboardEvent) => {
  if (!isOverlay.value || !e.altKey) return;
  if (e.key === 'ArrowLeft' && prevId.value != null) {
    e.preventDefault();
    goWork(prevId.value);
  } else if (e.key === 'ArrowRight' && nextId.value != null) {
    e.preventDefault();
    goWork(nextId.value);
  }
});

watch(isOverlay, (open) => {
  if (!open) return;
  // 详情入口打开后可立刻用 Esc / 回车关闭
  void nextTick(() => closeBtn.value?.focus());
});

// 「上一个 / 下一个」换作品时，详情层滚回顶部
watch(
  () => route.params.id,
  () => {
    const el = detailSa.value?.view;
    if (el) el.scrollTop = 0;
  },
);

useEventListener(
  window,
  'keydown',
  (e: KeyboardEvent) => {
    if (!isOverlay.value || e.key !== 'Escape') return;
    // 灯箱（Dialog）自己处理 Esc：焦点在弹层里、或页面上还有 dialog，就别关详情
    const t = e.target;
    if (t instanceof Element && t.closest('[role="dialog"]')) return;
    if (document.querySelector('[role="dialog"]')) return;
    e.preventDefault();
    closeDetail();
  },
  { capture: true },
);
</script>

<style scoped>
/* 侧栏「工具插件」：插件入口都收进这个下拉菜单 */
.nav-item--tools {
  width: 100%;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 14px;
  text-align: left;
}

.nav-item--tools:hover {
  background: var(--surface-2);
  color: var(--text);
}

.nav-item--tools.active,
.nav-item--tools.is-open,
.nav-item--tools.active:hover,
.nav-item--tools.is-open:hover {
  background: var(--surface-2);
  color: var(--text);
  font-weight: 600;
}

.nav-item--tools.active::before,
.nav-item--tools.is-open::before {
  content: '';
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 2px;
  border-radius: 2px;
  background: var(--accent);
}

.nav-item--tools.active .nav-ico,
.nav-item--tools.is-open .nav-ico {
  color: var(--accent);
}

.nav-caret {
  display: grid;
  place-items: center;
  margin-left: auto;
  font-size: 12px;
  opacity: 0.5;
}

.content {
  position: relative;
}

/* 详情层：盖住内容区，顶部一条窄栏放关闭按钮；列表在其下方不卸载 */
.detail-layer {
  position: absolute;
  inset: 0;
  z-index: var(--z-content-layer);
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--bg);
  animation: detail-in 0.14s ease-out;
}

.detail-bar {
  flex: none;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
  height: 44px;
  padding: 0 10px 0 18px;
}

.detail-bar-title {
  justify-self: start;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

/* 上一个 / 下一个：顶栏正中 */
.detail-nav {
  display: flex;
  gap: 6px;
  justify-self: center;
}

.detail-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--r-full);
  background: var(--surface);
  color: var(--text-2);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: border-color 0.12s, color 0.12s, background 0.12s;
}

.detail-nav-btn > svg {
  width: 12px;
  height: 12px;
  opacity: 0.7;
}

.detail-nav-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.detail-nav-btn:disabled {
  opacity: 0.38;
  cursor: default;
}

.detail-bar-close {
  justify-self: end;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-3);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}

.detail-bar-close:hover {
  background: var(--surface-3);
  color: var(--text);
}

.detail-layer :deep(.sarea) {
  flex: 1;
  min-height: 0;
}

/* 只做位移，不做透明度：内容层必须自始至终盖住列表，半透明会透出底下的卡片 */
@keyframes detail-in {
  from {
    transform: translateY(4px);
  }
  to {
    transform: none;
  }
}
</style>
