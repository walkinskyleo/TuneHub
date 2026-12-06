<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import IconPlus from '~icons/ph/plus';
import IconTag from '~icons/ph/tag';
import IconX from '~icons/ph/x';
import { api, type TagRef, type TagsData } from '../../api';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import UiInput from '../ui/UiInput.vue';
import UiSelect from '../ui/UiSelect.vue';
import UiTagMenu from '../ui/UiTagMenu.vue';

const props = defineProps<{ workId: number; tags: TagRef[] }>();
const emit = defineEmits<{ updated: [tags: TagRef[]] }>();

const loading = ref(false);
const saving = ref(false);
const error = ref('');
const data = ref<TagsData>({ classifications: [], groups: [], tags: [] });
const meta = useLibraryMetaStore();
/** 已选标签按打标顺序保存，不用 Set，避免顺序丢失。 */
const selected = ref<number[]>([]);
const newName = ref('');
const newGroup = ref('0');

/** 作品页默认落在内置「作品」分类；没有就退回第一个分类。 */
const workClassificationId = computed(
  () => data.value.classifications.find((c) => c.kind === 'work')?.id ?? data.value.classifications[0]?.id ?? null,
);

const groupOptions = computed(() => [
  { value: '0', label: '未分组' },
  ...data.value.groups
    .filter((g) => g.classificationId === workClassificationId.value)
    .map((g) => ({ value: String(g.id), label: g.name })),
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

/** UiTagMenu 用 string[]；勾选/取消后立即写库。 */
const pickedTags = computed<string[]>({
  get: () => selected.value.map(String),
  set: (ids) => {
    selected.value = ids.map(Number);
    void save();
  },
});

function syncSelected(tags: TagRef[]) {
  selected.value = tags.map((t) => t.id);
}

watch(
  () => props.tags,
  (tags) => syncSelected(tags),
  { immediate: true },
);

async function loadTags() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await meta.refreshTags();
    if (newGroup.value !== '0' && !data.value.groups.some((g) => String(g.id) === newGroup.value)) {
      newGroup.value = '0';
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
    const classificationId = workClassificationId.value;
    if (!classificationId) throw new Error('还没有可用的标签分类');
    const groupId = newGroup.value === '0' ? null : Number(newGroup.value);
    await api.createTag({ classificationId, name, groupId });
    newName.value = '';
    await loadTags();
    const created = data.value.tags.find(
      (t) => t.name === name && t.classificationId === classificationId && t.groupId === groupId,
    );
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

onMounted(() => {
  void loadTags();
});
</script>

<template>
  <div class="tag-editor" title="标签作用于整部作品，作品内资产共享；标签分组只用于整理；平台用「发行渠道」标签记录">
    <div class="tag-editor-bar">
      <span class="tag-editor-label"><IconTag />作品标签</span>
      <span v-if="selectedTags.length" class="tag-chips">
        <span v-for="t in selectedTags" :key="t.id" class="tag-chip">
          {{ t.name }}
          <button
            type="button"
            class="tag-chip-x"
            :disabled="saving"
            :aria-label="`移除标签 ${t.name}`"
            @click="remove(t.id)"
          >
            <IconX />
          </button>
        </span>
      </span>
      <span v-else class="tag-editor-empty">暂无</span>

      <UiTagMenu
        v-model="pickedTags"
        :groups="data.groups"
        :classifications="data.classifications"
        :tags="data.tags"
        label="添加"
        open-label="收起"
        aria-label="添加标签"
        variant="ghost"
        searchable
        :clearable="false"
        :close-on-leave="false"
        compact
        :disabled="loading || saving"
        :error="error"
      >
        <template #footer>
          <form class="tag-create" @submit.prevent="createTag">
            <UiInput v-model="newName" size="sm" placeholder="新建标签名" />
            <UiSelect v-model="newGroup" :options="groupOptions" size="sm" aria-label="新标签分组" />
            <button class="ui-btn ui-btn--ghost" type="submit" :disabled="saving || !newName.trim()">
              <IconPlus />新建
            </button>
          </form>
        </template>
      </UiTagMenu>
    </div>
  </div>
</template>

<style scoped>
/* 内联在作品信息区里：不画外框，只留一条可换行的标签带 */
.tag-editor {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
}
.tag-editor-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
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
  max-width: 100%;
  padding: 2px 6px 2px 8px;
  border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent);
  border-radius: var(--r-full);
  background: var(--accent-weak);
  color: var(--accent);
  font-size: var(--fs-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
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
.tag-chip-x:hover { background: none; opacity: 1; }
.tag-chip-x:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  border-radius: var(--r-xs);
}
.tag-editor-empty { color: var(--text-3); font-size: var(--fs-xs); }
/* 面板底部的新建表单（面板本身由 UiTagMenu 提供） */
.tag-create { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.tag-create :deep(.ui-input) {
  flex: 1 1 140px;
  width: auto;
  min-width: 0;
  height: var(--h-sm);
}
.tag-create :deep(.ui-select-trigger) { height: var(--h-sm); }
.tag-create .ui-btn { height: var(--h-sm); padding: 0 10px; font-size: var(--fs-xs); }
</style>
