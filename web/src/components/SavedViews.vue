<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import IconBookmarkSimple from '~icons/ph/bookmark-simple';
import IconPencilSimple from '~icons/ph/pencil-simple';
import IconStar from '~icons/ph/star';
import IconTrash from '~icons/ph/trash';
import { api, type SavedView, type SavedViewScope } from '../api';
import UiIconButton from './ui/UiIconButton.vue';
import UiSelect from './ui/UiSelect.vue';

const props = defineProps<{
  scope: SavedViewScope;
  config: Record<string, unknown>;
  label?: string;
}>();

const emit = defineEmits<{ apply: [config: Record<string, unknown>] }>();

const views = ref<SavedView[]>([]);
const activeId = ref('');
const error = ref('');

const configKey = computed(() => JSON.stringify(props.config));
const active = computed(() => views.value.find((v) => String(v.id) === activeId.value) ?? null);
const viewOptions = computed(() => [
  { value: '', label: '临时筛选' },
  ...views.value.map((v) => ({
    value: String(v.id),
    label: `${v.isDefault ? '★ ' : ''}${v.name}`,
  })),
]);

function storageKey(): string {
  return `tunehub:view:${props.scope}`;
}

function parseConfig(v: SavedView): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(v.config);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function applyView(id: string, persist = true) {
  const view = views.value.find((v) => String(v.id) === id);
  if (!view) return;
  const config = parseConfig(view);
  if (!config) return;
  activeId.value = id;
  if (persist) localStorage.setItem(storageKey(), id);
  emit('apply', config);
}

async function load() {
  try {
    views.value = (await api.savedViews(props.scope)).items;
    activeId.value = '';
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}

async function save() {
  const fallback = `视图 ${views.value.length + 1}`;
  const name = window.prompt('视图名称', fallback)?.trim();
  if (!name) return;
  try {
    const res = await api.createSavedView({
      scope: props.scope,
      name,
      config: configKey.value,
    });
    await load();
    activeId.value = String(res.item.id);
    localStorage.setItem(storageKey(), activeId.value);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}

async function rename() {
  if (!active.value) return;
  const id = active.value.id;
  const oldName = active.value.name;
  const name = window.prompt('重命名视图', oldName)?.trim();
  if (!name || name === oldName) return;
  try {
    await api.updateSavedView(id, { name });
    await load();
    activeId.value = String(id);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}

async function makeDefault() {
  if (!active.value) return;
  const id = active.value.id;
  try {
    await api.updateSavedView(id, { isDefault: true });
    await load();
    activeId.value = String(id);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}

async function remove() {
  if (!active.value) return;
  if (!window.confirm(`删除视图「${active.value.name}」？只删查询入口，不删标签/文件。`)) return;
  try {
    await api.deleteSavedView(active.value.id);
    localStorage.removeItem(storageKey());
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}

function onSelect(id: string) {
  if (!id) {
    activeId.value = '';
    localStorage.removeItem(storageKey());
    return;
  }
  applyView(id);
}

watch(
  () => configKey.value,
  () => {
    if (!active.value) return;
    const saved = parseConfig(active.value);
    if (saved && JSON.stringify(saved) !== configKey.value) {
      activeId.value = '';
      localStorage.removeItem(storageKey());
    }
  },
);

onMounted(async () => {
  await load();
  const last = localStorage.getItem(storageKey());
  if (last && views.value.some((v) => String(v.id) === last)) {
    applyView(last, false);
    return;
  }
  const fallback = views.value.find((v) => v.isDefault);
  if (fallback) applyView(String(fallback.id), false);
});
</script>

<template>
  <div class="saved-views" :title="error || label || '保存当前筛选为视图'">
    <UiSelect
      :model-value="activeId"
      :options="viewOptions"
      size="sm"
      aria-label="保存的视图"
      class="saved-view-select"
      @update:model-value="onSelect"
    />
    <UiIconButton label="保存当前视图" size="sm" ghost @click="save">
      <IconBookmarkSimple />
    </UiIconButton>
    <template v-if="active">
      <UiIconButton label="重命名视图" size="sm" ghost @click="rename">
        <IconPencilSimple />
      </UiIconButton>
      <UiIconButton label="设为默认视图" size="sm" ghost @click="makeDefault">
        <IconStar />
      </UiIconButton>
      <UiIconButton label="删除视图" size="sm" ghost @click="remove">
        <IconTrash />
      </UiIconButton>
    </template>
  </div>
</template>

<style scoped>
.saved-views {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
}
.saved-view-select {
  width: 150px;
}
</style>
