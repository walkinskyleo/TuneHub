<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import {
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuRoot,
  NavigationMenuTrigger,
} from 'reka-ui';
import IconCaretDown from '~icons/ph/caret-down';
import IconCheck from '~icons/ph/check';
import type { Tag, TagClassification, TagGroup } from '../../api';
import UiSearchInput from './UiSearchInput.vue';

const props = withDefaults(
  defineProps<{
    groups: TagGroup[];
    classifications?: TagClassification[];
    tags: Tag[];
    /** 已选标签 id；空数组表示未选。 */
    modelValue: string[];
    /** 固定触发文案；不传时显示已选标签名。 */
    label?: string;
    /** 面板打开时的触发文案；不传则沿用 label。 */
    openLabel?: string;
    ariaLabel?: string;
    /** ghost：详情页「添加」那种轻量触发按钮。 */
    variant?: 'default' | 'ghost';
    /** 面板里显示搜索框。 */
    searchable?: boolean;
    /** 显示「全部标签」清空按钮；添加标签时关闭，避免一键清空已选。 */
    clearable?: boolean;
    /** 鼠标移出后是否自动收起；需要填表单时关掉。 */
    closeOnLeave?: boolean;
    /** 窄面板（详情页添加标签用）。 */
    compact?: boolean;
    disabled?: boolean;
    error?: string;
  }>(),
  {
    label: '',
    openLabel: '',
    ariaLabel: '按作品标签筛选',
    variant: 'default',
    searchable: false,
    clearable: true,
    closeOnLeave: true,
    compact: false,
    disabled: false,
    error: '',
  },
);

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();

const open = ref('');
const query = ref('');
const selectedIds = computed(() => new Set(props.modelValue));

const groups = computed(() => {
  const q = query.value.trim().toLowerCase();
  const match = (name: string) => !q || name.toLowerCase().includes(q);
  const out: { key: string; name: string; tags: Tag[] }[] = [];
  const classes = props.classifications ?? [];
  if (classes.length) {
    for (const c of classes) {
      for (const g of props.groups.filter((x) => x.classificationId === c.id)) {
        const list = props.tags.filter((t) => t.groupId === g.id && match(t.name));
        if (list.length) out.push({ key: `g-${g.id}`, name: `${c.name} › ${g.name}`, tags: list });
      }
      const ungrouped = props.tags.filter(
        (t) => t.classificationId === c.id && t.groupId === null && match(t.name),
      );
      if (ungrouped.length) out.push({ key: `c-${c.id}`, name: `${c.name} › 未分组`, tags: ungrouped });
    }
    const known = new Set(classes.map((c) => c.id));
    for (const g of props.groups.filter((x) => !known.has(x.classificationId))) {
      const list = props.tags.filter((t) => t.groupId === g.id && match(t.name));
      if (list.length) out.push({ key: `g-${g.id}`, name: g.name, tags: list });
    }
  } else {
    for (const g of props.groups) {
      const list = props.tags.filter((t) => t.groupId === g.id && match(t.name));
      if (list.length) out.push({ key: `g-${g.id}`, name: g.name, tags: list });
    }
    const ungrouped = props.tags.filter((t) => t.groupId === null && match(t.name));
    if (ungrouped.length) out.push({ key: 'none', name: '未分组', tags: ungrouped });
  }
  return out;
});

const selectedNames = computed(() => {
  const map = new Map(props.tags.map((t) => [String(t.id), t.name]));
  return props.modelValue.map((id) => map.get(id)).filter((v): v is string => !!v);
});

const currentLabel = computed(() => {
  if (!selectedNames.value.length) return '全部标签';
  if (selectedNames.value.length === 1) return selectedNames.value[0];
  return `${selectedNames.value[0]} +${selectedNames.value.length - 1}`;
});

/** 详情页需要「添加 / 收起」，作品页筛选则显示当前选中的标签。 */
const triggerText = computed(() => {
  const fixed = open.value === 'tags' && props.openLabel ? props.openLabel : props.label;
  return fixed || currentLabel.value;
});

function toggle(id: string) {
  const next = [...props.modelValue];
  const i = next.indexOf(id);
  if (i >= 0) next.splice(i, 1);
  else next.push(id);
  emit('update:modelValue', next);
}

function clear() {
  emit('update:modelValue', []);
}

/* 鼠标移出面板（含从触发器移到面板的过渡）后收起；需要填表单时不自动收。 */
let closeTimer: ReturnType<typeof setTimeout> | null = null;
function cancelClose() {
  if (closeTimer) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
}
function scheduleClose() {
  if (!props.closeOnLeave) return;
  cancelClose();
  closeTimer = setTimeout(() => {
    closeTimer = null;
    open.value = '';
  }, 220);
}
onBeforeUnmount(cancelClose);
</script>

<template>
  <NavigationMenuRoot
    v-model="open"
    :disable-hover-trigger="true"
    :disable-pointer-leave-close="!closeOnLeave"
    class="ui-tag-menu"
    :aria-label="ariaLabel"
    @pointerenter="cancelClose"
    @pointerleave="scheduleClose"
  >
    <NavigationMenuList class="ui-tag-menu-list">
      <NavigationMenuItem value="tags" class="ui-tag-menu-item">
        <NavigationMenuTrigger
          class="ui-select-trigger ui-tag-trigger"
          :class="{ 'ui-tag-trigger--ghost': variant === 'ghost' }"
          :aria-label="ariaLabel"
          :disabled="disabled"
          @pointerenter="cancelClose"
        >
          <span class="ui-tag-trigger-label">{{ triggerText }}</span>
          <IconCaretDown class="ui-tag-caret" aria-hidden="true" />
        </NavigationMenuTrigger>

        <NavigationMenuContent
          class="ui-tag-menu-content"
          :class="{ 'ui-tag-menu-content--compact': compact }"
          @pointerenter="cancelClose"
          @pointerleave="scheduleClose"
        >
          <div class="ui-tag-menu-head">
            <button
              v-if="clearable"
              type="button"
              class="ui-tag-menu-all"
              :class="{ 'is-on': selectedIds.size === 0 }"
              @click="clear"
            >
              全部标签
            </button>
            <UiSearchInput
              v-if="searchable"
              v-model="query"
              size="sm"
              placeholder="搜索标签…"
              class="ui-tag-menu-search"
            />
            <span v-if="selectedIds.size" class="ui-tag-menu-selected">已选 {{ selectedIds.size }}</span>
            <span class="ui-tag-menu-count">{{ tags.length }} 个标签</span>
          </div>

          <p v-if="error" class="ui-tag-menu-error">{{ error }}</p>
          <div v-if="groups.length" class="ui-tag-menu-groups">
            <section v-for="g in groups" :key="g.key" class="ui-tag-menu-group">
              <div class="ui-tag-menu-group-name">{{ g.name }}</div>
              <div class="ui-tag-menu-options">
                <button
                  v-for="t in g.tags"
                  :key="t.id"
                  type="button"
                  class="ui-tag-menu-option"
                  :class="{ 'is-on': selectedIds.has(String(t.id)) }"
                  :disabled="disabled"
                  :title="`${t.count} 个作品 · ${t.assetCount} 个资产使用`"
                  @click="toggle(String(t.id))"
                >
                  <IconCheck v-if="selectedIds.has(String(t.id))" class="ui-tag-menu-check" />
                  {{ t.name }}
                </button>
              </div>
            </section>
          </div>
          <p v-else class="ui-tag-menu-empty">
            {{ searchable && query ? '没有匹配的标签' : '还没有标签' }}
          </p>

          <div v-if="$slots.footer" class="ui-tag-menu-footer">
            <slot name="footer" />
          </div>
        </NavigationMenuContent>
      </NavigationMenuItem>
    </NavigationMenuList>
  </NavigationMenuRoot>
</template>
