<script setup lang="ts">
import { computed, ref } from 'vue';
import IconX from '~icons/ph/x';
import { api, type Tag, type TagClassification, type TagGroup, type TagRef } from '../../api';
import UiTagMenu from '../ui/UiTagMenu.vue';

const props = defineProps<{
  path: string;
  tags: TagRef[];
  /** 从容器继承的标签，只读展示 */
  inherited?: TagRef[];
  groups: TagGroup[];
  classifications?: TagClassification[];
  options: Tag[];
  /** 只显示前 N 个标签；不传则全部显示。 */
  max?: number;
}>();
const emit = defineEmits<{ updated: [tags: TagRef[]] }>();

const saving = ref(false);
const error = ref('');
const selected = computed(() => props.tags.map((t) => t.id));
const visibleTags = computed(() => (props.max == null ? props.tags : props.tags.slice(0, props.max)));
const hiddenCount = computed(() => props.tags.length - visibleTags.value.length);

const picked = computed<string[]>({
  get: () => selected.value.map(String),
  set: (ids) => {
    void save(ids.map(Number));
  },
});

async function save(ids: number[]) {
  if (saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    const res = await api.setAssetTags(props.path, ids);
    emit('updated', res.tags);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    saving.value = false;
  }
}

function remove(id: number) {
  if (saving.value) return;
  void save(selected.value.filter((x) => x !== id));
}
</script>

<template>
  <div class="asset-tag-editor" :class="{ 'is-clamped': max != null }">
    <span
      v-for="t in inherited ?? []"
      :key="`i-${t.id}`"
      class="asset-tag is-inherited"
      :title="`继承自作品：${t.name}`"
    >{{ t.name }}</span>
    <span v-for="t in visibleTags" :key="t.id" class="asset-tag" :title="t.name">
      {{ t.name }}
      <button
        type="button"
        class="asset-tag-x"
        :disabled="saving"
        :aria-label="`移除资产标签 ${t.name}`"
        @click="remove(t.id)"
      >
        <IconX />
      </button>
    </span>
    <span v-if="hiddenCount" class="asset-tag-more">+{{ hiddenCount }}</span>
    <UiTagMenu
      v-model="picked"
      :groups="groups"
      :classifications="classifications"
      :tags="options"
      label="标签"
      aria-label="添加资产标签"
      variant="ghost"
      compact
      searchable
      :clearable="false"
      :close-on-leave="false"
      :disabled="saving"
      :error="error"
    />
  </div>
</template>

<style scoped>
.asset-tag-editor {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}
.asset-tag-editor.is-clamped {
  flex-wrap: nowrap;
  overflow: hidden;
}
.is-clamped .asset-tag {
  flex: 0 1 auto;
  max-width: 110px;
}
.asset-tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  max-width: 100%;
  padding: 1px 5px 1px 7px;
  border: 1px solid color-mix(in srgb, var(--accent) 24%, transparent);
  border-radius: var(--r-full);
  background: var(--accent-weak);
  color: var(--accent);
  font-size: 11px;
  line-height: 1.5;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.asset-tag.is-inherited {
  border-color: var(--border);
  background: var(--surface-2);
  color: var(--text-3);
  opacity: 0.85;
}
.asset-tag-more {
  flex: none;
  color: var(--text-3);
  font-size: 11px;
  line-height: 1.5;
}
.asset-tag-editor.is-clamped :deep(.ui-tag-menu) {
  flex: none;
}
.asset-tag-x {
  display: inline-flex;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
}
.asset-tag-x:hover {
  background: none;
  opacity: 1;
}
.asset-tag-x > svg {
  width: 10px;
  height: 10px;
}
</style>
