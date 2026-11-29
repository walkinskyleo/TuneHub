<template>
  <TooltipProvider :delay-duration="300">
    <div class="app">
      <aside class="sidebar">
        <ScrollArea>
          <div class="side-inner">
            <router-link to="/" class="logo">
              <span class="logo-mark"><BrandMark /></span>
              <span class="logo-name">曲匣</span>
              <span class="logo-en">TuneBox</span>
            </router-link>
            <nav class="side-nav">
              <router-link to="/" class="nav-item"><span class="nav-ico"><IconMusic /></span>音乐库</router-link>
              <router-link to="/folders" class="nav-item"><span class="nav-ico"><IconFolder /></span>文件夹</router-link>
              <router-link to="/tasks" class="nav-item"><span class="nav-ico"><IconTasks /></span>任务</router-link>
              <router-link to="/search" class="nav-item"><span class="nav-ico"><IconSearch /></span>搜索</router-link>
              <router-link to="/text" class="nav-item"><span class="nav-ico"><IconNotebook /></span>文本工作台</router-link>
              <router-link to="/settings" class="nav-item"><span class="nav-ico"><IconGear /></span>设置</router-link>
            </nav>
            <div class="side-foot">一首歌，一只匣<br />母带歌词封面都回家</div>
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
          <div class="tb-search">
            <UiSearchInput v-model="q" placeholder="搜索作品 / 音乐人 / 歌词 / 提示词…" @enter="goSearch" />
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
            <div class="tb-user"><span class="avatar"><IconUser /></span><span class="uname">本地库</span></div>
          </div>
          <WindowControls v-if="isDesktop" />
        </header>
        <div class="content">
          <ScrollArea>
            <div class="content-inner"><router-view /></div>
          </ScrollArea>
        </div>
      </div>

      <PlayerBar />
      <ToastHost />
      <UiBlocking />
    </div>
  </TooltipProvider>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { TooltipProvider } from 'reka-ui';
import IconMusic from '~icons/ph/music-notes';
import IconFolder from '~icons/ph/folders';
import IconTasks from '~icons/ph/list-checks';
import IconSearch from '~icons/ph/magnifying-glass';
import IconNotebook from '~icons/ph/notebook';
import IconGear from '~icons/ph/gear-six';
import IconCaretLeft from '~icons/ph/caret-left';
import IconCaretRight from '~icons/ph/caret-right';
import IconSun from '~icons/ph/sun';
import IconMoon from '~icons/ph/moon';
import IconUser from '~icons/ph/user';
import BrandMark from './components/BrandMark.vue';
import PlayerBar from './components/PlayerBar.vue';
import ToastHost from './components/ToastHost.vue';
import WindowControls from './components/WindowControls.vue';
import ScrollArea from './components/ui/ScrollArea.vue';
import UiBlocking from './components/ui/UiBlocking.vue';
import UiIconButton from './components/ui/UiIconButton.vue';
import UiSearchInput from './components/ui/UiSearchInput.vue';
import UiTooltip from './components/ui/UiTooltip.vue';
import { isDesktop } from './desktop';
import { theme, toggleTheme } from './theme';

const router = useRouter();
const q = ref('');
const isDark = computed(() => theme.value === 'dark');

function goSearch() {
  const v = q.value.trim();
  if (!v) return;
  router.push({ path: '/search', query: { q: v } });
}
</script>
