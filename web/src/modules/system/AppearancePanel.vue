<template>
  <div class="asset-group">
    <h3>主题模式 <span class="count">浅色 / 深色，跟随你的选择记忆</span></h3>
    <div class="mode-row">
      <button class="mode-card" :class="{ on: theme === 'light' }" @click="theme = 'light'">
        <IconSun />
        <span>浅色</span>
      </button>
      <button class="mode-card" :class="{ on: theme === 'dark' }" @click="theme = 'dark'">
        <IconMoon />
        <span>深色</span>
      </button>
    </div>
  </div>

  <div class="asset-group">
    <h3>主题色 <span class="count">点色块立即生效；也可用取色器自定义</span></h3>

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
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import IconSun from '~icons/ph/sun';
import IconMoon from '~icons/ph/moon';
import { ACCENTS, accentHex, accentId, setAccent, setCustomAccent } from '../../accent';
import UiButton from '../../components/ui/UiButton.vue';
import UiInput from '../../components/ui/UiInput.vue';
import { theme } from '../../theme';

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
</script>

<style scoped>
.mode-row {
  display: flex;
  gap: 12px;
}
.mode-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 18px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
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
  border: 1px solid var(--border);
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
}
.color::-webkit-color-swatch-wrapper {
  padding: 2px;
}
.color::-webkit-color-swatch {
  border: none;
  border-radius: 8px;
}
.hex {
  width: 120px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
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
  color: #e5484d;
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
  border-radius: 999px;
}
.pv-btn {
  background: var(--accent);
  color: #fff;
}
.pv-weak {
  background: var(--accent-weak);
  color: var(--accent);
}
.pv-text {
  color: var(--accent);
  border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
}
</style>
