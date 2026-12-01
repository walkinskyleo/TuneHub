<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import {
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuRoot,
  NavigationMenuTrigger
} from 'reka-ui';
import IconCaretDown from '~icons/ph/caret-down';
import type { Tag, TagCategory } from '../../api';

const props = defineProps<{
  categories: TagCategory[];
  tags: Tag[];
  /** 已选标签 id；空数组表示不筛选。 */
  modelValue: string[];
}>();

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>();

const open = ref('');
const selectedIds = computed(() => new Set(props.modelValue));

const groups = computed(() => {
  const out: { id: number | null; name: string; tags: Tag[] }[] = [];
  for (const c of props.categories) {
    out.push({ id: c.id, name: c.name, tags: props.tags.filter((t) => t.categoryId === c.id) });
  }
  out.push({ id: null, name: '未分类', tags: props.tags.filter((t) => t.categoryId === null) });
  return out.filter((g) => g.tags.length);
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

/* 鼠标移出面板（含从触发器移到面板的过渡）后收起；多选时不因点击而关闭。 */
let closeTimer: ReturnType<typeof setTimeout> | null = null;
function cancelClose() {
  if (closeTimer) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
}
function scheduleClose() {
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
    class="ui-tag-menu"
    aria-label="标签筛选"
    @pointerenter="cancelClose"
    @pointerleave="scheduleClose"
  >
    <NavigationMenuList class="ui-tag-menu-list">
      <NavigationMenuItem value="tags" class="ui-tag-menu-item">
        <NavigationMenuTrigger
          class="ui-select-trigger ui-tag-trigger"
          aria-label="按标签筛选"
          @pointerenter="cancelClose"
        >
          <span class="ui-tag-trigger-label">{{ currentLabel }}</span>
          <IconCaretDown class="ui-tag-caret" aria-hidden="true" />
        </NavigationMenuTrigger>

        <NavigationMenuContent
          class="ui-tag-menu-content"
          @pointerenter="cancelClose"
          @pointerleave="scheduleClose"
        >
          <div class="ui-tag-menu-head">
            <button
              type="button"
              class="ui-tag-menu-all"
              :class="{ 'is-on': selectedIds.size === 0 }"
              @click="clear"
            >
              全部标签
            </button>
            <span v-if="selectedIds.size" class="ui-tag-menu-selected">已选 {{ selectedIds.size }}</span>
            <span class="ui-tag-menu-count">{{ tags.length }} 个标签</span>
          </div>

          <div v-if="groups.length" class="ui-tag-menu-groups">
            <section v-for="g in groups" :key="g.id ?? 'none'" class="ui-tag-menu-group">
              <div class="ui-tag-menu-group-name">{{ g.name }}</div>
              <div class="ui-tag-menu-options">
                <button
                  v-for="t in g.tags"
                  :key="t.id"
                  type="button"
                  class="ui-tag-menu-option"
                  :class="{ 'is-on': selectedIds.has(String(t.id)) }"
                  :title="`${t.count} 个作品使用`"
                  @click="toggle(String(t.id))"
                >
                  {{ t.name }}
                </button>
              </div>
            </section>
          </div>
          <p v-else class="ui-tag-menu-empty">还没有标签</p>
        </NavigationMenuContent>
      </NavigationMenuItem>
    </NavigationMenuList>
  </NavigationMenuRoot>
</template>
