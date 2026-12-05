<template>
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
            <div class="nav-group-label">分类</div>
            <router-link to="/" class="nav-item" title="作品"><span class="nav-ico"><IconMusic /></span><span class="nav-label">作品</span></router-link>
            <router-link
              v-for="c in customClasses"
              :key="c.id"
              :to="`/category/${c.id}`"
              class="nav-item"
              :title="c.name"
            >
              <span class="nav-ico"><IconTag /></span><span class="nav-label">{{ c.name }}</span>
            </router-link>
            <router-link to="/loose" class="nav-item" title="零散"><span class="nav-ico"><IconStack /></span><span class="nav-label">零散</span></router-link>
          </div>
          <div class="nav-group">
            <div class="nav-group-label">视图</div>
            <router-link to="/assets" class="nav-item" title="全部资产"><span class="nav-ico"><IconStack /></span><span class="nav-label">全部资产</span></router-link>
            <router-link to="/audio" class="nav-item" title="音频"><span class="nav-ico"><IconWaveform /></span><span class="nav-label">音频</span></router-link>
            <router-link to="/text" class="nav-item" title="文本"><span class="nav-ico"><IconNotebook /></span><span class="nav-label">文本</span></router-link>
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
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import IconMusic from '~icons/ph/music-notes';
import IconWaveform from '~icons/ph/waveform';
import IconFolder from '~icons/ph/folders';
import IconStack from '~icons/ph/stack';
import IconTasks from '~icons/ph/list-checks';
import IconNotebook from '~icons/ph/notebook';
import IconTag from '~icons/ph/tag';
import IconGear from '~icons/ph/gear-six';
import IconCaretRight from '~icons/ph/caret-right';
import IconPuzzle from '~icons/ph/puzzle-piece';
import BrandMark from '../BrandMark.vue';
import ScrollArea from '../ui/ScrollArea.vue';
import UiDropdownMenu from '../ui/UiDropdownMenu/UiDropdownMenu.vue';
import type { DropdownMenuItem } from '../ui/UiDropdownMenu/types';
import { api, type TagClassification } from '../../api';
import { usePluginsStore } from '../../stores/plugins';

const route = useRoute();
const router = useRouter();
const plugins = usePluginsStore();

const customClasses = ref<TagClassification[]>([]);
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

async function loadNav() {
  try {
    const data = await api.tags();
    customClasses.value = data.classifications.filter((c) => c.kind === 'custom');
  } catch {
    customClasses.value = [];
  }
}

onMounted(() => {
  void plugins.load();
  void loadNav();
  window.addEventListener('tunehub:tags-changed', loadNav);
});

onUnmounted(() => {
  window.removeEventListener('tunehub:tags-changed', loadNav);
});

// 分类在设置里增删后，切回任意页面都刷新导航
watch(() => route.path, () => void loadNav());
</script>

<style scoped>
/* 侧栏现在是 LayoutMain 左栏里的一个 flex 子项：要自己撑满那一条 */
.sidebar {
  flex: 1 1 0;
  min-height: 0;
}

/* 「工具插件」：插件入口都收进这个下拉菜单 */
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
</style>
