<template>
  <aside class="navbar">
    <ScrollArea>
      <div class="nav-inner">
        <nav class="nav-list">
          <div class="nav-group">
            <NavItem to="/" label="主页" :icon="IconHouse" />
          </div>
          <div class="nav-group">
            <div class="nav-group-label">分类</div>
            <NavItem to="/works" label="作品" :icon="IconMusic" />
            <NavItem
              v-for="c in customClasses"
              :key="c.id"
              :to="`/category/${c.id}`"
              :label="c.name"
              :icon="IconTag"
            />
            <NavItem to="/loose" label="零散" :icon="IconStack" />
          </div>
          <div class="nav-group">
            <div class="nav-group-label">视图</div>
            <NavItem to="/assets" label="全部资产" :icon="IconStack" />
            <NavItem to="/audio" label="音频" :icon="IconWaveform" />
            <NavItem to="/text" label="文本" :icon="IconNotebook" />
          </div>
          <div class="nav-group">
            <div class="nav-group-label">整理</div>
            <NavItem to="/folders" label="文件夹" :icon="IconFolder" />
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
            <NavItem to="/tasks" label="任务" :icon="IconTasks" />
            <NavItem to="/settings" label="设置" :icon="IconGear" />
          </div>
        </nav>
        <div class="nav-bottom">
          <div class="nav-foot">曲径通幽<br />好歌归家</div>
        </div>
      </div>
    </ScrollArea>
  </aside>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import IconHouse from '~icons/ph/house';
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
import ScrollArea from '../ui/ScrollArea.vue';
import NavItem from './NavItem.vue';
import UiDropdownMenu from '../ui/UiDropdownMenu/UiDropdownMenu.vue';
import type { DropdownMenuItem } from '../../types/menu';
import { usePluginsStore } from '../../stores/plugins';
import { useLibraryMetaStore } from '../../stores/libraryMeta';

const route = useRoute();
const router = useRouter();
const plugins = usePluginsStore();
const meta = useLibraryMetaStore();

const customClasses = computed(
  () => meta.tags?.classifications.filter((c) => c.kind === 'custom') ?? [],
);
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
  void meta.ensureTags().catch(() => {
    /* 导航栏分类拿不到时保持为空，不阻塞页面 */
  });
});
</script>

<style scoped>
/* 导航栏是 LayoutMain 里 .lm-nav 的一个 flex 子项：要自己撑满那一条 */
.navbar {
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

.nav-item--tools.active .nav-ico,
.nav-item--tools.is-open .nav-ico {
  color: var(--accent);
}
</style>
