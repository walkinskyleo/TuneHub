<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import IconCaretDown from '~icons/ph/caret-down';
import IconCheck from '~icons/ph/check';
import IconPlus from '~icons/ph/plus';

const props = withDefaults(
  defineProps<{
    options: string[];
    placeholder?: string;
    size?: 'xs' | 'sm' | 'md';
    disabled?: boolean;
    ariaLabel?: string;
    maxlength?: number;
  }>(),
  { placeholder: '', size: 'md', disabled: false, ariaLabel: '', maxlength: 200 },
);

const model = defineModel<string>({ default: '' });
const root = ref<HTMLElement | null>(null);
const open = ref(false);
const highlight = ref(-1);
const searching = ref(false);

const filtered = computed(() => {
  const q = searching.value ? model.value.trim().toLowerCase() : '';
  const seen = new Set<string>();
  return props.options
    .filter((o) => {
      const key = o.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return !q || key.includes(q);
    })
    .slice(0, 100);
});

const canCreate = computed(() => {
  const value = model.value.trim();
  if (!value) return false;
  return !props.options.some((o) => o.trim().toLowerCase() === value.toLowerCase());
});

function openMenu() {
  if (props.disabled) return;
  open.value = true;
  searching.value = false;
  const exact = filtered.value.findIndex((o) => o === model.value);
  highlight.value = exact >= 0 ? exact : -1;
}

function closeMenu() {
  open.value = false;
  highlight.value = -1;
  searching.value = false;
}

function toggle() {
  if (props.disabled) return;
  if (open.value) closeMenu();
  else openMenu();
}

function onInput(e: Event) {
  model.value = (e.target as HTMLInputElement).value;
  open.value = true;
  searching.value = true;
  highlight.value = -1;
}

function select(value: string) {
  model.value = value;
  closeMenu();
}

function commitInput() {
  model.value = model.value.trim();
  closeMenu();
}

function onKeydown(e: KeyboardEvent) {
  if (props.disabled) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (!open.value) openMenu();
    else if (filtered.value.length) {
      highlight.value = highlight.value < 0 ? 0 : (highlight.value + 1) % filtered.value.length;
    }
    return;
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (!open.value) openMenu();
    else if (filtered.value.length) {
      highlight.value =
        highlight.value < 0 ? filtered.value.length - 1 : (highlight.value - 1 + filtered.value.length) % filtered.value.length;
    }
    return;
  }
  if (e.key === 'Enter' && open.value) {
    e.preventDefault();
    const pick = filtered.value[highlight.value];
    if (pick) select(pick);
    else commitInput();
    return;
  }
  if (e.key === 'Escape' && open.value) {
    e.preventDefault();
    e.stopPropagation();
    closeMenu();
    return;
  }
  if (e.key === 'Tab') closeMenu();
}

function onDocDown(e: PointerEvent) {
  if (open.value && root.value && !root.value.contains(e.target as Node)) closeMenu();
}

watch(
  () => props.disabled,
  (v) => {
    if (v) closeMenu();
  },
);
watch(filtered, () => {
  if (highlight.value >= filtered.value.length) {
    highlight.value = filtered.value.length ? 0 : -1;
  }
});

onMounted(() => document.addEventListener('pointerdown', onDocDown, true));
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocDown, true));
</script>

<template>
  <div ref="root" class="ui-input-menu">
    <div class="ui-input-menu-control">
      <input
        class="ui-input"
        :class="size !== 'md' && `ui-input--${size}`"
        :value="model"
        :placeholder="placeholder"
        :disabled="disabled"
        :aria-label="ariaLabel"
        :maxlength="maxlength"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="open"
        @input="onInput"
        @focus="openMenu"
        @keydown="onKeydown"
      />
      <button
        type="button"
        class="ui-input-menu-toggle"
        :disabled="disabled"
        aria-label="展开选项"
        @mousedown.prevent
        @click="toggle"
      >
        <IconCaretDown />
      </button>
    </div>

    <Transition name="uim-pop">
      <div v-if="open" class="ui-input-menu-panel" role="listbox" @mousedown.prevent>
        <button
          v-for="(option, i) in filtered"
          :key="option"
          type="button"
          class="ui-input-menu-option"
          :class="{ 'is-active': i === highlight, 'is-selected': option === model }"
          role="option"
          :aria-selected="option === model"
          @mouseenter="highlight = i"
          @click="select(option)"
        >
          <span class="ui-input-menu-label">{{ option }}</span>
          <IconCheck v-if="option === model" class="ui-input-menu-check" />
        </button>

        <p v-if="!filtered.length" class="ui-input-menu-empty">没有匹配项，可直接使用输入值</p>

        <button
          v-if="canCreate"
          type="button"
          class="ui-input-menu-create"
          @click="commitInput"
        >
          <IconPlus />
          使用「{{ model.trim() }}」
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.ui-input-menu {
  position: relative;
  min-width: 0;
}
.ui-input-menu-control {
  position: relative;
  display: flex;
  align-items: center;
}
.ui-input-menu-control .ui-input {
  width: 100%;
  padding-right: 30px;
}
.ui-input-menu-toggle {
  position: absolute;
  right: 4px;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--text-3);
  font-size: 13px;
  cursor: pointer;
}
.ui-input-menu-toggle:hover:not(:disabled) {
  color: var(--text);
  background: var(--surface-2);
}
.ui-input-menu-toggle:disabled {
  opacity: 0.45;
  cursor: default;
}
.ui-input-menu-panel {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  left: 0;
  z-index: var(--z-popover);
  max-height: 240px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-overlay);
  box-shadow: var(--elev-2);
}
.ui-input-menu-option {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 30px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--text);
  font-size: var(--fs-sm);
  text-align: left;
  cursor: pointer;
}
.ui-input-menu-option.is-active {
  background: var(--surface-2);
}
.ui-input-menu-option.is-selected {
  color: var(--accent);
}
.ui-input-menu-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ui-input-menu-check {
  flex: none;
  margin-left: auto;
  font-size: 13px;
}
.ui-input-menu-empty {
  margin: 0;
  padding: 8px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  line-height: 1.5;
}
.ui-input-menu-create {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  margin-top: 4px;
  padding: 7px 8px 4px;
  border: 0;
  border-top: 1px solid var(--border);
  border-radius: 0;
  background: transparent;
  color: var(--accent);
  font-size: var(--fs-xs);
  text-align: left;
  cursor: pointer;
}
.ui-input-menu-create:hover {
  color: var(--accent-strong);
}
.uim-pop-enter-active,
.uim-pop-leave-active {
  transition:
    opacity 0.12s ease,
    transform 0.12s ease;
}
.uim-pop-enter-from,
.uim-pop-leave-to {
  opacity: 0;
  transform: translateY(-2px);
}
</style>
