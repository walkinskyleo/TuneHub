<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import IconCheck from '~icons/ph/check';
import IconPlus from '~icons/ph/plus';
import IconTag from '~icons/ph/tag';
import IconX from '~icons/ph/x';
import { api, type TagCategory, type TagRef, type TagsData } from '../../api';
import UiInput from '../ui/UiInput.vue';
import UiSearchInput from '../ui/UiSearchInput.vue';
import UiSelect from '../ui/UiSelect.vue';

const props = defineProps<{ workId: number; tags: TagRef[] }>();
const emit = defineEmits<{ updated: [tags: TagRef[]] }>();

const open = ref(false);
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const query = ref('');
const data = ref<TagsData>({ categories: [], tags: [] });
/** 已选标签按打标顺序保存，不用 Set，避免顺序丢失。 */
const selected = ref<number[]>([]);
const newName = ref('');
const newCategory = ref('0');

const categoryOptions = computed(() => [
  { value: '0', label: '未分类' },
  ...data.value.categories.map((c) => ({ value: String(c.id), label: c.name })),
]);

const tagMap = computed(() => {
  const map = new Map<number, TagRef>();
  for (const t of props.tags) map.set(t.id, t);
  for (const t of data.value.tags) map.set(t.id, t);
  return map;
});

const selectedTags = computed(() =>
  selected.value.map((id) => tagMap.value.get(id)).filter((t): t is TagRef => !!t),
);

function syncSelected(tags: TagRef[]) {
  selected.value = tags.map((t) => t.id);
}

watch(
  () => props.tags,
  (tags) => syncSelected(tags),
  { immediate: true },
);

const groups = computed(() => {
  const q = query.value.trim().toLowerCase();
  const match = (name: string) => !q || name.toLowerCase().includes(q);
  const out: { category: TagCategory | null; tags: TagsData['tags'] }[] = [];
  for (const c of data.value.categories) {
    const list = data.value.tags.filter((t) => t.categoryId === c.id && match(t.name));
    out.push({ category: c, tags: list });
  }
  out.push({ category: null, tags: data.value.tags.filter((t) => t.categoryId === null && match(t.name)) });
  return out.filter((g) => g.tags.length || !q);
});

async function loadTags() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await api.tags();
    if (newCategory.value !== '0' && !data.value.categories.some((c) => String(c.id) === newCategory.value)) {
      newCategory.value = '0';
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    const res = await api.setWorkTags(props.workId, selected.value);
    syncSelected(res.tags);
    emit('updated', res.tags);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
    syncSelected(props.tags);
  } finally {
    saving.value = false;
  }
}

function toggle(id: number) {
  if (saving.value) return;
  if (selected.value.includes(id)) selected.value = selected.value.filter((x) => x !== id);
  else selected.value = [...selected.value, id];
  void save();
}

function remove(id: number) {
  if (saving.value) return;
  selected.value = selected.value.filter((x) => x !== id);
  void save();
}

async function createTag() {
  const name = newName.value.trim();
  if (!name || saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    const categoryId = newCategory.value === '0' ? null : Number(newCategory.value);
    await api.createTag({ name, categoryId });
    newName.value = '';
    await loadTags();
    const created = data.value.tags.find((t) => t.name === name && t.categoryId === categoryId);
    if (created) selected.value = [...selected.value, created.id];
    const res = await api.setWorkTags(props.workId, selected.value);
    syncSelected(res.tags);
    emit('updated', res.tags);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    saving.value = false;
  }
}

function togglePanel() {
  open.value = !open.value;
  if (open.value && !data.value.tags.length) void loadTags();
}

onMounted(() => {
  void loadTags();
});
</script>

<template>
  <div class="tag-editor">
    <div class="tag-editor-bar">
      <span class="tag-editor-label"><IconTag />标签</span>
      <span v-if="selectedTags.length" class="tag-chips">
        <span v-for="t in selectedTags" :key="t.id" class="tag-chip">
          {{ t.name }}
          <button class="tag-chip-x" :disabled="saving" :aria-label="`移除标签 ${t.name}`" @click="remove(t.id)">
            <IconX />
          </button>
        </span>
      </span>
      <span v-else class="tag-editor-empty">未添加标签</span>
      <button class="tag-editor-toggle" :disabled="loading" @click="togglePanel">
        {{ open ? '收起' : '编辑标签' }}
      </button>
    </div>

    <div v-if="open" class="tag-panel">
      <div class="tag-panel-head">
        <UiSearchInput v-model="query" size="sm" placeholder="搜索标签…" />
        <span class="tag-panel-tip">勾选后立即保存</span>
      </div>

      <div v-if="error" class="tag-err">{{ error }}</div>
      <p v-else-if="loading" class="tag-dim">加载中…</p>

      <div v-else class="tag-groups">
        <div v-for="g in groups" :key="g.category?.id ?? 'none'" class="tag-group">
          <div class="tag-group-name">{{ g.category?.name ?? '未分类' }}</div>
          <div class="tag-options">
            <button
              v-for="t in g.tags"
              :key="t.id"
              class="tag-option"
              :class="{ 'is-on': selected.includes(t.id) }"
              :disabled="saving"
              :title="`${t.count} 个作品使用`"
              @click="toggle(t.id)"
            >
              <IconCheck v-if="selected.includes(t.id)" class="tag-option-check" />
              {{ t.name }}
            </button>
            <span v-if="!g.tags.length" class="tag-dim">暂无标签</span>
          </div>
        </div>
      </div>

      <form class="tag-create" @submit.prevent="createTag">
        <UiInput v-model="newName" size="sm" placeholder="新建标签名" />
        <UiSelect v-model="newCategory" :options="categoryOptions" size="sm" aria-label="新标签分类" />
        <button class="ui-btn ui-btn--ghost" type="submit" :disabled="saving || !newName.trim()">
          <IconPlus />新建
        </button>
      </form>
    </div>
  </div>
</template>

<style scoped>
.tag-editor {
  margin: 10px 0 4px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-2);
}
.tag-editor-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-height: 24px;
}
.tag-editor-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.tag-editor-label > svg { width: 13px; height: 13px; }
.tag-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px 2px 8px;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent);
  border-radius: var(--r-full);
  background: var(--accent-weak);
  color: var(--accent);
  font-size: var(--fs-xs);
  line-height: 1.5;
}
.tag-chip-x {
  display: inline-flex;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
}
.tag-chip-x > svg { width: 11px; height: 11px; }
.tag-chip-x:hover { opacity: 1; }
.tag-editor-empty { color: var(--text-3); font-size: var(--fs-xs); }
.tag-editor-toggle {
  margin-left: auto;
  padding: 2px 0;
  border: 0;
  background: none;
  color: var(--accent);
  font-size: var(--fs-xs);
  cursor: pointer;
}
.tag-editor-toggle:hover { text-decoration: underline; }
.tag-panel { margin-top: 10px; border-top: 1px solid var(--border); padding-top: 10px; }
.tag-panel-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.tag-panel-tip, .tag-dim { color: var(--text-3); font-size: var(--fs-xs); }
.tag-groups { display: flex; flex-direction: column; gap: 8px; margin: 10px 0; }
.tag-group { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 8px; align-items: start; }
.tag-group-name { padding-top: 4px; color: var(--text-3); font-size: var(--fs-xs); }
.tag-options { display: flex; flex-wrap: wrap; gap: 5px; }
.tag-option {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 8px;
  border: 1px solid var(--border);
  border-radius: var(--r-full);
  background: var(--surface);
  color: var(--text-2);
  font-size: var(--fs-xs);
  cursor: pointer;
}
.tag-option:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.tag-option.is-on {
  border-color: color-mix(in srgb, var(--accent) 40%, transparent);
  background: var(--accent-weak);
  color: var(--accent);
}
.tag-option:disabled { cursor: wait; opacity: 0.65; }
.tag-option-check { width: 11px; height: 11px; }
.tag-create { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.tag-create :deep(.ui-input), .tag-create :deep(.ui-select-trigger) { height: var(--h-sm); }
.tag-err { margin: 8px 0; color: var(--danger); font-size: var(--fs-xs); }
@media (max-width: 640px) {
  .tag-group { grid-template-columns: 1fr; gap: 3px; }
}
</style>
