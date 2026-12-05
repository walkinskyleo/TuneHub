<script setup lang="ts">
import { computed, onActivated, onMounted, ref, watch } from 'vue';
import IconPlus from '~icons/ph/plus';
import IconTrash from '~icons/ph/trash';
import IconArrowUp from '~icons/ph/arrow-up';
import IconArrowDown from '~icons/ph/arrow-down';
import { api, type Tag, type TagClassification, type TagGroup, type TagTone, type TagsData } from '../../api';
import { pushToast } from '../../stores/toast';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import UiBadge from '../../components/ui/UiBadge.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiHint from '../../components/ui/UiHint.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiInput from '../../components/ui/UiInput.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import UiSelect from '../../components/ui/UiSelect.vue';

const data = ref<TagsData>({ classifications: [], groups: [], tags: [] });
const meta = useLibraryMetaStore();
const loading = ref(true);
const busy = ref(false);
const err = ref('');
const q = ref('');
const selectedClassificationId = ref<number | null>(null);
const selectedGroupId = ref<number | null>(null);
const newClassName = ref('');
const newClassTone = ref<TagTone>('default');
const newGroupName = ref('');
const newGroupTone = ref<TagTone>('default');
const newTagName = ref('');
const mergeFrom = ref('');
const mergeTo = ref('');

const toneOptions: { value: TagTone; label: string }[] = [
  { value: 'default', label: '中性' },
  { value: 'accent', label: '主色' },
  { value: 'info', label: '信息' },
  { value: 'success', label: '成功' },
  { value: 'warn', label: '警示' },
  { value: 'danger', label: '危险' },
];

const selectedClassification = computed(
  () => data.value.classifications.find((c) => c.id === selectedClassificationId.value) ?? null,
);
const selectedGroup = computed(() => data.value.groups.find((g) => g.id === selectedGroupId.value) ?? null);

const filteredClassifications = computed(() => {
  const key = q.value.trim().toLowerCase();
  if (!key) return data.value.classifications;
  return data.value.classifications.filter(
    (c) =>
      c.name.toLowerCase().includes(key) ||
      data.value.tags.some((t) => t.classificationId === c.id && t.name.toLowerCase().includes(key)),
  );
});

const groupsOfClass = computed(() => {
  if (!selectedClassificationId.value) return [];
  return data.value.groups.filter((g) => g.classificationId === selectedClassificationId.value);
});

const ungroupedOfClass = computed(() => {
  if (!selectedClassificationId.value) return [];
  return data.value.tags.filter(
    (t) => t.classificationId === selectedClassificationId.value && t.groupId === null,
  );
});

const tagsInGroup = computed(() => {
  if (!selectedClassificationId.value) return [];
  const key = q.value.trim().toLowerCase();
  const list = selectedGroupId.value
    ? data.value.tags.filter((t) => t.groupId === selectedGroupId.value)
    : ungroupedOfClass.value;
  return key ? list.filter((t) => t.name.toLowerCase().includes(key)) : list;
});

const groupOptions = computed(() => [
  { value: '0', label: '未分组' },
  ...groupsOfClass.value.map((g) => ({ value: String(g.id), label: g.name })),
]);

const tagOptions = computed(() => {
  if (!selectedClassificationId.value) return [];
  return data.value.tags
    .filter((t) => t.classificationId === selectedClassificationId.value)
    .map((t) => {
      const g = data.value.groups.find((x) => x.id === t.groupId);
      return { value: String(t.id), label: g ? `${t.name} · ${g.name}` : `${t.name} · 未分组` };
    });
});

const mergeOptions = computed(() => [{ value: '', label: '选择标签' }, ...tagOptions.value]);

const totalUses = computed(() => data.value.tags.reduce((s, t) => s + t.count + t.assetCount, 0));

function kindLabel(kind: TagClassification['kind']): string {
  if (kind === 'work') return '内置';
  if (kind === 'file') return '内置';
  return '自定义';
}

async function load(showLoading = true) {
  if (showLoading) loading.value = true;
  err.value = '';
  try {
    data.value = await meta.refreshTags();
    if (!data.value.classifications.some((c) => c.id === selectedClassificationId.value)) {
      selectedClassificationId.value = data.value.classifications[0]?.id ?? null;
    }
    if (selectedGroupId.value != null && !data.value.groups.some((g) => g.id === selectedGroupId.value)) {
      selectedGroupId.value = null;
    }
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}

async function run(fn: () => Promise<unknown>, ok?: string) {
  if (busy.value) return;
  busy.value = true;
  err.value = '';
  try {
    await fn();
    await load(false);
    window.dispatchEvent(new Event('tunehub:tags-changed'));
    if (ok) pushToast(ok, 'success');
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
    pushToast(err.value, 'error');
  } finally {
    busy.value = false;
  }
}

function selectClassification(c: TagClassification) {
  selectedClassificationId.value = c.id;
  selectedGroupId.value = data.value.groups.find((g) => g.classificationId === c.id)?.id ?? null;
}

function addClassification() {
  const name = newClassName.value.trim();
  if (!name) return;
  void run(async () => {
    const res = await api.createClassification({ name, tone: newClassTone.value });
    newClassName.value = '';
    selectedClassificationId.value = res.item.id;
  }, '分类已创建');
}

function renameClassification(c: TagClassification, event: Event) {
  const name = (event.target as HTMLInputElement).value.trim();
  if (!name || name === c.name) {
    (event.target as HTMLInputElement).value = c.name;
    return;
  }
  void run(() => api.updateClassification(c.id, { name }), '分类已改名');
}

function recolorClassification(c: TagClassification, tone: string) {
  if (tone === c.tone) return;
  void run(() => api.updateClassification(c.id, { tone: tone as TagTone }), '分类颜色已更新');
}

function removeClassification(c: TagClassification) {
  if (c.kind !== 'custom') return;
  if (!window.confirm(`删除分类「${c.name}」？它的分组和标签会一起删除；有容器使用时会拒绝。`)) return;
  void run(() => api.deleteClassification(c.id), '分类已删除');
}

function addGroup() {
  const name = newGroupName.value.trim();
  if (!name || !selectedClassificationId.value) return;
  void run(async () => {
    const res = await api.createTagGroup({
      classificationId: selectedClassificationId.value!,
      name,
      tone: newGroupTone.value,
    });
    newGroupName.value = '';
    selectedGroupId.value = res.item.id;
  }, '分组已创建');
}

function renameGroup(g: TagGroup, event: Event) {
  const name = (event.target as HTMLInputElement).value.trim();
  if (!name || name === g.name) {
    (event.target as HTMLInputElement).value = g.name;
    return;
  }
  void run(() => api.updateTagGroup(g.id, { name }), '分组已改名');
}

function recolorGroup(g: TagGroup, tone: string) {
  if (tone === g.tone) return;
  void run(() => api.updateTagGroup(g.id, { tone: tone as TagTone }), '分组颜色已更新');
}

function removeGroup(g: TagGroup) {
  if (!window.confirm(`删除分组「${g.name}」？其中标签会移到「未分组」。`)) return;
  void run(async () => {
    await api.deleteTagGroup(g.id);
    selectedGroupId.value = null;
  }, '分组已删除');
}

function moveClassification(dir: -1 | 1) {
  const c = selectedClassification.value;
  if (!c) return;
  const list = data.value.classifications;
  const i = list.findIndex((x) => x.id === c.id);
  const other = list[i + dir];
  if (!other) return;
  void run(async () => {
    await api.updateClassification(c.id, { sort: other.sort });
    await api.updateClassification(other.id, { sort: c.sort });
  }, '排序已更新');
}

function moveGroup(dir: -1 | 1) {
  const g = selectedGroup.value;
  if (!g) return;
  const list = groupsOfClass.value;
  const i = list.findIndex((x) => x.id === g.id);
  const other = list[i + dir];
  if (!other) return;
  void run(async () => {
    await api.updateTagGroup(g.id, { sort: other.sort });
    await api.updateTagGroup(other.id, { sort: g.sort });
  }, '排序已更新');
}

function moveTagItem(t: Tag, dir: -1 | 1) {
  void run(() => api.moveTag(t.id, dir), '排序已更新');
}

function mergeTags() {
  const from = Number(mergeFrom.value);
  const to = Number(mergeTo.value);
  if (!from || !to || from === to) return;
  const src = data.value.tags.find((t) => t.id === from);
  const dst = data.value.tags.find((t) => t.id === to);
  if (!src || !dst) return;
  if (!window.confirm(`把「${src.name}」合并到「${dst.name}」？引用会迁移，源标签删除。`)) return;
  void run(async () => {
    await api.mergeTags(from, to);
    mergeFrom.value = '';
    mergeTo.value = '';
  }, '标签已合并');
}

function addTag() {
  const name = newTagName.value.trim();
  if (!name || !selectedClassificationId.value) return;
  void run(async () => {
    await api.createTag({
      classificationId: selectedClassificationId.value!,
      name,
      groupId: selectedGroupId.value,
    });
    newTagName.value = '';
  }, '标签已创建');
}

function renameTag(t: Tag, event: Event) {
  const name = (event.target as HTMLInputElement).value.trim();
  if (!name || name === t.name) {
    (event.target as HTMLInputElement).value = t.name;
    return;
  }
  void run(() => api.updateTag(t.id, { name }), '标签已改名');
}

function moveTag(t: Tag, value: string) {
  const groupId = value === '0' ? null : Number(value);
  if (groupId === t.groupId) return;
  void run(() => api.updateTag(t.id, { groupId }), '标签已移动');
}

function removeTag(t: Tag) {
  if (!window.confirm(`删除标签「${t.name}」？它会从 ${t.count} 个作品、${t.assetCount} 个资产上移除。`)) return;
  void run(() => api.deleteTag(t.id), '标签已删除');
}

function restoreDefaults() {
  if (!window.confirm('恢复默认作品/文件分类的分组与标签？只补齐缺失项，不覆盖你改过的名字。')) return;
  void run(async () => {
    const res = await api.restoreDefaultTags();
    data.value = res;
    pushToast(
      `恢复完成：分类 +${res.classificationsAdded}，分组 +${res.groupsAdded}，标签 +${res.tagsAdded}`,
      'success',
    );
  });
}

onMounted(() => {
  void load();
});

onActivated(() => {
  if (loading.value) return;
  void load(false);
});

watch(selectedClassificationId, () => {
  mergeFrom.value = '';
  mergeTo.value = '';
  if (selectedGroupId.value != null && !groupsOfClass.value.some((g) => g.id === selectedGroupId.value)) {
    selectedGroupId.value = groupsOfClass.value[0]?.id ?? null;
  }
});
</script>

<template>
  <div class="tags-panel" :aria-busy="loading">
    <div class="tp-bar">
      <div class="stats">
        <UiBadge pill>{{ data.classifications.length }} 个分类</UiBadge>
        <UiBadge pill>{{ data.groups.length }} 个分组</UiBadge>
        <UiBadge pill>{{ data.tags.length }} 个标签</UiBadge>
        <UiBadge pill>{{ totalUses }} 次使用</UiBadge>
      </div>
      <UiSearchInput v-model="q" size="sm" placeholder="筛选分类 / 分组 / 标签" />
      <UiButton size="sm" variant="ghost" :disabled="busy" @click="restoreDefaults">恢复默认标签</UiButton>
    </div>

    <p v-if="err" class="ui-err">{{ err }}</p>

    <div class="tp-grid">
      <section class="tp-col tp-classes">
        <header class="tp-col-head">分类</header>
        <button
          v-for="c in filteredClassifications"
          :key="c.id"
          type="button"
          class="tp-item"
          :class="{ active: c.id === selectedClassificationId }"
          @click="selectClassification(c)"
        >
          <span class="tone-dot" :class="`tone-${c.tone}`" aria-hidden="true" />
          <span class="tp-name">{{ c.name }}</span>
          <span class="tp-kind">{{ kindLabel(c.kind) }}</span>
          <span class="tp-count">{{ c.count }}</span>
        </button>
        <div v-if="selectedClassification" class="tp-detail">
          <UiInput
            :model-value="selectedClassification.name"
            size="xs"
            :disabled="selectedClassification.kind !== 'custom'"
            aria-label="分类名"
            @change="renameClassification(selectedClassification, $event)"
          />
          <UiSelect
            :model-value="selectedClassification.tone"
            :options="toneOptions"
            size="xs"
            aria-label="分类颜色"
            @update:model-value="(v) => recolorClassification(selectedClassification!, v)"
          />
          <UiIconButton
            label="上移分类"
            size="sm"
            ghost
            :disabled="busy || data.classifications[0]?.id === selectedClassification.id"
            @click="moveClassification(-1)"
          >
            <IconArrowUp />
          </UiIconButton>
          <UiIconButton
            label="下移分类"
            size="sm"
            ghost
            :disabled="busy || data.classifications[data.classifications.length - 1]?.id === selectedClassification.id"
            @click="moveClassification(1)"
          >
            <IconArrowDown />
          </UiIconButton>
          <UiIconButton
            v-if="selectedClassification.kind === 'custom'"
            label="删除分类"
            size="sm"
            ghost
            :disabled="busy"
            @click="removeClassification(selectedClassification)"
          >
            <IconTrash />
          </UiIconButton>
        </div>
        <form class="tp-form" @submit.prevent="addClassification">
          <UiInput v-model="newClassName" size="xs" placeholder="新建分类" />
          <UiSelect v-model="newClassTone" :options="toneOptions" size="xs" aria-label="新分类颜色" />
          <UiButton size="xs" variant="ghost" type="submit" :disabled="busy || !newClassName.trim()">
            <IconPlus />
          </UiButton>
        </form>
      </section>

      <section class="tp-col tp-groups">
        <header class="tp-col-head">{{ selectedClassification?.name ?? '分类' }} · 分组</header>
        <button
          v-for="g in groupsOfClass"
          :key="g.id"
          type="button"
          class="tp-item"
          :class="{ active: g.id === selectedGroupId }"
          @click="selectedGroupId = g.id"
        >
          <span class="tone-dot" :class="`tone-${g.tone}`" aria-hidden="true" />
          <span class="tp-name">{{ g.name }}</span>
          <span class="tp-count">{{ g.count }}</span>
        </button>
        <button
          type="button"
          class="tp-item"
          :class="{ active: selectedGroupId === null }"
          @click="selectedGroupId = null"
        >
          <span class="tone-dot" aria-hidden="true" />
          <span class="tp-name">未分组</span>
          <span class="tp-count">{{ ungroupedOfClass.length }}</span>
        </button>
        <div v-if="selectedGroup" class="tp-detail">
          <UiInput
            :model-value="selectedGroup.name"
            size="xs"
            aria-label="分组名"
            @change="renameGroup(selectedGroup, $event)"
          />
          <UiSelect
            :model-value="selectedGroup.tone"
            :options="toneOptions"
            size="xs"
            aria-label="分组颜色"
            @update:model-value="(v) => recolorGroup(selectedGroup!, v)"
          />
          <UiIconButton
            label="上移分组"
            size="sm"
            ghost
            :disabled="busy || groupsOfClass[0]?.id === selectedGroup.id"
            @click="moveGroup(-1)"
          >
            <IconArrowUp />
          </UiIconButton>
          <UiIconButton
            label="下移分组"
            size="sm"
            ghost
            :disabled="busy || groupsOfClass[groupsOfClass.length - 1]?.id === selectedGroup.id"
            @click="moveGroup(1)"
          >
            <IconArrowDown />
          </UiIconButton>
          <UiIconButton label="删除分组" size="sm" ghost :disabled="busy" @click="removeGroup(selectedGroup)">
            <IconTrash />
          </UiIconButton>
        </div>
        <form class="tp-form" @submit.prevent="addGroup">
          <UiInput v-model="newGroupName" size="xs" placeholder="新建分组" />
          <UiSelect v-model="newGroupTone" :options="toneOptions" size="xs" aria-label="新分组颜色" />
          <UiButton size="xs" variant="ghost" type="submit" :disabled="busy || !newGroupName.trim()">
            <IconPlus />
          </UiButton>
        </form>
      </section>

      <section class="tp-col tp-tag-list">
        <header class="tp-col-head">{{ selectedGroup?.name ?? '未分组' }} · 标签</header>
        <div v-for="t in tagsInGroup" :key="t.id" class="tp-tag">
          <UiInput :model-value="t.name" size="xs" aria-label="标签名" @change="renameTag(t, $event)" />
          <UiSelect
            :model-value="t.groupId === null ? '0' : String(t.groupId)"
            :options="groupOptions"
            size="xs"
            aria-label="标签分组"
            @update:model-value="(v) => moveTag(t, v)"
          />
          <span class="tp-count" :title="`${t.count} 个作品 · ${t.assetCount} 个资产使用`">
            {{ t.count }}<template v-if="t.assetCount"> +{{ t.assetCount }}</template>
          </span>
          <UiIconButton
            label="上移标签"
            size="sm"
            ghost
            :disabled="busy || tagsInGroup[0]?.id === t.id"
            @click="moveTagItem(t, -1)"
          >
            <IconArrowUp />
          </UiIconButton>
          <UiIconButton
            label="下移标签"
            size="sm"
            ghost
            :disabled="busy || tagsInGroup[tagsInGroup.length - 1]?.id === t.id"
            @click="moveTagItem(t, 1)"
          >
            <IconArrowDown />
          </UiIconButton>
          <UiIconButton label="删除标签" size="sm" ghost :disabled="busy" @click="removeTag(t)">
            <IconTrash />
          </UiIconButton>
        </div>
        <p v-if="!tagsInGroup.length" class="ui-dim">还没标签</p>
        <form class="tp-form" @submit.prevent="addTag">
          <UiInput v-model="newTagName" size="xs" placeholder="新建标签" />
          <UiButton size="xs" variant="ghost" type="submit" :disabled="busy || !newTagName.trim()">
            <IconPlus />
          </UiButton>
        </form>
        <div class="tp-merge">
          <span class="tp-merge-label">合并</span>
          <UiSelect v-model="mergeFrom" :options="mergeOptions" size="xs" aria-label="源标签" />
          <span class="tp-merge-arrow">→</span>
          <UiSelect v-model="mergeTo" :options="mergeOptions" size="xs" aria-label="目标标签" />
          <UiButton
            size="xs"
            :disabled="busy || !mergeFrom || !mergeTo || mergeFrom === mergeTo"
            @click="mergeTags"
          >合并</UiButton>
        </div>
      </section>
    </div>

    <UiHint>
      标签字典是独立的：分类 → 分组 → 标签。作品/资产只引用标签，页面按自己的默认分类展示。
      内置「作品」「文件」分类不可删除/改名；自定义分类可增删。分组只用来整理标签，不承载内容。
      删除分组会把标签移到「未分组」；删除标签会从所有作品和资产上移除。
    </UiHint>
  </div>
</template>

<style scoped>
.tags-panel { position: relative; display: flex; flex-direction: column; gap: 12px; min-height: 320px; }
.tp-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.tp-bar .stats { display: flex; flex-wrap: wrap; gap: 6px; }
.tp-bar :deep(.ui-search) { margin-left: auto; width: 220px; }
.tp-grid { display: grid; grid-template-columns: minmax(180px, 1fr) minmax(180px, 1fr) minmax(260px, 1.4fr); gap: 10px; align-items: start; }
.tp-col { display: flex; flex-direction: column; gap: 4px; border-radius: var(--r-md); background: var(--surface); padding: 8px; min-height: 260px; }
.tp-col-head { color: var(--text-3); font-size: var(--fs-xs); padding: 2px 6px 6px; }
.tone-dot { width: 8px; height: 8px; border-radius: var(--r-full); background: var(--text-3); flex: none; }
.tone-accent { background: var(--accent); }
.tone-info { background: var(--info); }
.tone-success { background: var(--success); }
.tone-warn { background: var(--warn); }
.tone-danger { background: var(--danger); }
.tp-item {
  display: flex; align-items: center; gap: 6px; min-height: 30px; padding: 4px 6px;
  border: 0; border-radius: var(--r-sm); background: none; color: var(--text); text-align: left; cursor: pointer;
}
.tp-item:hover { background: var(--surface-2); }
.tp-item.active { background: var(--accent-weak); color: var(--accent); }
.tp-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tp-kind { margin-left: auto; color: var(--text-3); font-size: 11px; }
.tp-count { margin-left: auto; color: var(--text-3); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
.tp-detail { display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: var(--r-sm); background: var(--surface-2); }
.tp-detail :deep(.ui-input) { width: 100px; }
.tp-form { display: flex; align-items: center; gap: 4px; margin-top: 6px; }
.tp-form :deep(.ui-input) { flex: 1 1 auto; min-width: 0; }
.tp-merge {
  display: flex; align-items: center; gap: 4px; margin-top: auto; padding-top: 10px;
  border-top: 1px solid var(--border);
}
.tp-merge-label { color: var(--text-3); font-size: var(--fs-xs); flex: none; }
.tp-merge-arrow { color: var(--text-3); flex: none; }
.tp-merge :deep(.ui-select-trigger) { min-width: 0; }
.tp-tag { display: flex; align-items: center; gap: 4px; padding: 2px 4px; }
.tp-tag :deep(.ui-input) { flex: 1 1 auto; min-width: 0; }
.tp-tag :deep(.ui-select-trigger) { height: var(--h-xs); }
@media (max-width: 900px) { .tp-grid { grid-template-columns: 1fr; } }
</style>
