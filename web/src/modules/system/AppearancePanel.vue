<template>
  <div class="asset-group">
    <h3>明暗 <span class="count">跟随系统会自动跟随操作系统的浅色 / 深色设置</span></h3>
    <div class="mode-row">
      <button class="mode-card" :class="{ on: modeSetting === 'light' }" @click="setMode('light')">
        <IconSun />
        <span>浅色</span>
      </button>
      <button class="mode-card" :class="{ on: modeSetting === 'dark' }" @click="setMode('dark')">
        <IconMoon />
        <span>深色</span>
      </button>
      <button class="mode-card" :class="{ on: modeSetting === 'system' }" @click="setMode('system')">
        <IconMonitor />
        <span>跟随系统</span>
      </button>
    </div>
  </div>

  <div class="asset-group">
    <h3>皮肤 <span class="count">圆角、描边、密度与配色；与明暗、主色自由组合</span></h3>
    <div class="skin-grid">
      <button
        v-for="s in SKINS"
        :key="s.id"
        class="skin-card"
        :class="{ on: skin === s.id }"
        @click="setSkin(s.id)"
      >
        <!-- 缩略图里带 data-skin / data-theme，皮肤自己的变量会作用到这一小块，所以预览就是真效果 -->
        <span class="skin-mini" :data-skin="s.id" :data-theme="theme">
          <span class="sm-rail" />
          <span class="sm-body">
            <span class="sm-bar" />
            <span class="sm-card">
              <span class="sm-line" />
              <span class="sm-line sm-line--short" />
            </span>
          </span>
        </span>
        <span class="preset-name">{{ s.name }}</span>
        <span class="preset-desc">{{ s.desc }}</span>
      </button>
    </div>
  </div>

  <div class="asset-group">
    <h3>布局 <span class="count">分区显隐与栏宽的预设；切换后仍可自己拖</span></h3>
    <div class="layout-grid">
      <button
        v-for="l in LAYOUTS"
        :key="l.id"
        class="layout-card"
        :class="{ on: layoutId === l.id }"
        @click="layoutStore.applyPreset(l.id)"
      >
        <span class="layout-mini" :class="`layout-mini--${l.id}`">
          <span class="lmk-nav" />
          <span class="lmk-main" />
          <span class="lmk-right" />
        </span>
        <span class="preset-name">{{ l.name }}</span>
        <span class="preset-desc">{{ l.desc }}</span>
      </button>
    </div>
  </div>

  <div class="asset-group">
    <h3>主色 <span class="count">点色块立即生效；也可用取色器自定义</span></h3>

    <div class="swatches">
      <button
        v-for="a in ACCENTS"
        :key="a.id"
        class="sw"
        :class="{ on: accentId === a.id }"
        :style="{ background: a.accent }"
        :title="a.name"
        :aria-label="a.name"
        @click="setAccent(a.id)"
      ></button>
    </div>

    <div class="custom-row">
      <input
        class="color"
        type="color"
        :value="accentHex"
        aria-label="自定义主题色"
        @input="onColorInput"
      />
      <UiInput v-model="hexInput" size="sm" placeholder="#ec4141" @keyup.enter="applyHex" />
      <UiButton size="sm" @click="applyHex">应用</UiButton>
      <span class="cur">当前 <b :style="{ color: accentHex }">{{ accentHex }}</b></span>
      <span v-if="err" class="err">色值格式不对，示例 #3b82f6</span>
    </div>

    <div class="preview">
      <span class="pv pv-btn">按钮</span>
      <span class="pv pv-weak">淡色底</span>
      <span class="pv pv-text">强调文字</span>
    </div>
  </div>

  <div class="asset-group">
    <h3>背景 <span class="count">自动派生卡片、边框、缝隙与滑轨；文字与状态色仍用皮肤</span></h3>

    <div class="swatches">
      <button
        class="sw sw--follow"
        :class="{ on: bgId === FOLLOW_SKIN }"
        title="跟随皮肤"
        aria-label="跟随皮肤"
        @click="setBackground(FOLLOW_SKIN)"
      >
        跟随皮肤
      </button>
      <button
        v-for="b in BACKGROUNDS"
        :key="b.id"
        class="sw"
        :class="{ on: bgId === b.id }"
        :style="{ background: previewOf(b.hex) }"
        :title="b.name"
        :aria-label="b.name"
        @click="setBackground(b.id)"
      ></button>
    </div>

    <div class="custom-row">
      <input
        class="color"
        type="color"
        :value="bgShown"
        aria-label="自定义背景色"
        @input="onBgColorInput"
      />
      <UiInput v-model="bgInput" size="sm" placeholder="#eef2f7" @keyup.enter="applyBgHex" />
      <UiButton size="sm" @click="applyBgHex">应用</UiButton>
      <span class="cur">实际应用 <b>{{ appliedLabel }}</b></span>
      <span v-if="bgErr" class="err">色值格式不对，示例 #eef2f7</span>
    </div>

    <p class="bg-note">
      明暗由上面的「明暗」决定：浅色模式收敛到浅色底、深色模式收敛到深色底，饱和度自动夹住，保证文字对比度。预设就是推荐的强度。
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import IconSun from '~icons/ph/sun';
import IconMoon from '~icons/ph/moon';
import IconMonitor from '~icons/ph/monitor';
import {
  ACCENTS,
  BACKGROUNDS,
  FOLLOW_SKIN,
  LAYOUTS,
  SKINS,
  accentHex,
  accentId,
  bgHex,
  bgId,
  layout as layoutId,
  modeSetting,
  normalizeHex,
  resolveBackground,
  setAccent,
  setBackground,
  setCustomAccent,
  setCustomBackground,
  setMode,
  setSkin,
  skin,
  theme,
} from '../../theme';
import UiButton from '../../components/ui/UiButton.vue';
import UiInput from '../../components/ui/UiInput.vue';
import { useLayoutStore } from '../../stores/layout';

const layoutStore = useLayoutStore();
const hexInput = ref(accentHex.value);
const err = ref(false);

watch(accentHex, (h) => {
  hexInput.value = h;
  err.value = false;
});

function onColorInput(e: Event) {
  const v = (e.target as HTMLInputElement).value;
  hexInput.value = v;
  setCustomAccent(v);
}

function applyHex() {
  err.value = !setCustomAccent(hexInput.value);
}

/* 背景：输入的是参考色，实际应用值按当前明暗收敛；面板展示收敛后的值，避免「选的色和看到的不一样」 */
const bgErr = ref(false);

/* 跟随皮肤时显示当前皮肤的画布色：读 --bg 的计算值，不另外维护一份皮肤色表 */
const skinBg = ref('');
function readSkinBg() {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (raw) skinBg.value = normalizeHex(raw) ?? raw;
}
if (bgId.value === FOLLOW_SKIN) readSkinBg();

const bgShown = computed(() => (bgId.value === FOLLOW_SKIN ? skinBg.value : bgHex.value));
const bgInput = ref(bgShown.value);

/* 皮肤 / 明暗 / 跟随状态变化后重读画布色：属性先落地，再读计算值 */
watch(
  [skin, theme, bgId],
  async () => {
    if (bgId.value !== FOLLOW_SKIN) return;
    await nextTick();
    readSkinBg();
  },
  { immediate: true },
);

const appliedBg = computed(() => resolveBackground(bgHex.value, theme.value)?.bg ?? '');
const appliedLabel = computed(() => (bgId.value === FOLLOW_SKIN ? '跟随皮肤' : appliedBg.value));

watch(bgShown, (v) => {
  bgInput.value = v;
  bgErr.value = false;
});

function previewOf(hex: string): string {
  return resolveBackground(hex, theme.value)?.bg ?? hex;
}

function onBgColorInput(e: Event) {
  const v = (e.target as HTMLInputElement).value;
  bgInput.value = v;
  setCustomBackground(v);
}

function applyBgHex() {
  bgErr.value = !setCustomBackground(bgInput.value);
}
</script>

<style scoped>
.mode-row {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.mode-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 18px;
  border-radius: var(--r-md);
  border: var(--border-w) solid transparent;
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
}
.mode-card:hover {
  background: var(--surface-2);
}
.mode-card.on {
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  background: var(--accent-weak);
  color: var(--accent);
  font-weight: 600;
}

/* 皮肤卡：auto-fit 让现有几张卡均分整行（auto-fill 会留空轨道，宽面板里看着挤在左边） */
.skin-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}
.skin-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border: var(--border-w) solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface);
  text-align: left;
  cursor: pointer;
}
.skin-card:hover {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
}
.skin-card.on {
  border-color: var(--accent);
  box-shadow: var(--ring);
}
/* 缩略图：只有这一小块带皮肤属性，所以显示的是该皮肤的真实配色与圆角。
   高度随卡片宽度按比例走，宽面板里不会变成一条扁扁的窄条 */
.skin-mini {
  display: flex;
  gap: 4px;
  width: 100%;
  height: auto;
  aspect-ratio: 2.2 / 1;
  min-height: 48px;
  max-height: 104px;
  padding: 4px;
  border-radius: calc(var(--r-sm) + 2px);
  background: var(--bg);
  border: 1px solid var(--border);
  overflow: hidden;
}
.sm-rail {
  flex: none;
  width: 12px;
  border-radius: calc(var(--r-sm) / 2);
  background: var(--surface);
}
.sm-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.sm-bar {
  flex: none;
  height: 6px;
  border-radius: 2px;
  background: var(--surface-2);
}
.sm-card {
  flex: 1;
  padding: 4px;
  border-radius: calc(var(--r-lg) / 2);
  background: var(--surface);
  border: 1px solid var(--border);
}
.sm-line {
  display: block;
  height: 3px;
  width: 68%;
  border-radius: 2px;
  background: color-mix(in srgb, var(--text-3) 60%, transparent);
}
.sm-line--short {
  width: 40%;
  margin-top: 4px;
}
.preset-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}
.preset-desc {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--text-3);
}

/* 布局卡：同样的卡片样式，缩略图是分区示意图 */
/* 布局卡：同样 auto-fit，三张卡均分整行 */
.layout-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}
.layout-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border: var(--border-w) solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface);
  text-align: left;
  cursor: pointer;
}
.layout-card:hover {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
}
.layout-card.on {
  border-color: var(--accent);
  box-shadow: var(--ring);
}
.layout-mini {
  display: flex;
  gap: 4px;
  width: 100%;
  height: auto;
  aspect-ratio: 2.6 / 1;
  min-height: 48px;
  max-height: 104px;
  padding: 4px;
  border-radius: calc(var(--r-sm) + 2px);
  background: var(--bg);
  border: 1px solid var(--border);
  overflow: hidden;
}
.layout-mini > span {
  border-radius: calc(var(--r-sm) / 2);
  background: var(--surface);
}
.lmk-nav {
  flex: none;
  width: 26%;
}
.lmk-main {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--border);
}
/* 右栏：只有「三栏卡片」画出来，另外两个布局默认收起右栏 */
.lmk-right {
  display: none;
  flex: none;
  width: 22%;
}
.layout-mini--classic .lmk-nav {
  width: 18%;
}
.layout-mini--classic .lmk-right {
  display: block;
}
/* 图标栏：导航栏收窄；专注：导航栏收起 */
.layout-mini--rail .lmk-nav {
  width: 12px;
}
.layout-mini--focus .lmk-nav {
  display: none;
}

.swatches {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.sw {
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.sw:hover {
  transform: scale(1.1);
}
.sw.on {
  box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--text);
}
/* 「跟随皮肤」不是一个色块，用文字小胶囊表示 */
.sw--follow {
  width: auto;
  height: 32px;
  padding: 0 12px;
  border: var(--border-w) solid var(--border);
  border-radius: var(--r-full);
  background: var(--surface);
  color: var(--text-2);
  font-size: 11.5px;
  white-space: nowrap;
}
.sw--follow.on {
  border-color: var(--accent);
  color: var(--accent);
  box-shadow: var(--ring);
}
.bg-note {
  margin: 12px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text-3);
}

.custom-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.color {
  width: 34px;
  height: 34px;
  padding: 0;
  border: var(--border-w) solid var(--border);
  border-radius: var(--r-md);
  background: transparent;
  cursor: pointer;
}
.color::-webkit-color-swatch-wrapper {
  padding: 2px;
}
.color::-webkit-color-swatch {
  border: none;
  border-radius: calc(var(--r-md) - 2px);
}
.cur {
  font-size: 12px;
  color: var(--text-3);
}
.cur b {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.err {
  font-size: 12px;
  color: var(--danger);
}

.preview {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
}
.pv {
  font-size: 12px;
  padding: 6px 14px;
  border-radius: var(--r-control);
}
.pv-btn {
  background: var(--accent);
  color: var(--scrim-ink);
}
.pv-weak {
  background: var(--accent-weak);
  color: var(--accent);
}
.pv-text {
  color: var(--accent);
  border: var(--border-w) solid color-mix(in srgb, var(--accent) 40%, transparent);
}
</style>
