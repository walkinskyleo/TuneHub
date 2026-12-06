<template>
  <DialogRoot :open="open" @update:open="onOpenChange">
    <DialogPortal>
      <DialogOverlay class="ui-dialog-overlay" />
      <DialogContent class="ui-dialog-content btag">
        <header class="btag-head">
          <DialogTitle class="btag-title">批量编辑标签</DialogTitle>
          <p class="btag-sub">
            已选 {{ targetCount }} 个{{ isAssets ? '资产' : '作品' }} · 保留原有标签，只增减勾选的标签
          </p>
        </header>

        <UiSearchInput v-model="search" class="btag-search" placeholder="搜索标签…" />

        <p class="btag-hint">未选/部分选中 → 全部添加；全部选中 → 全部移除。</p>
        <p v-if="error" class="btag-error" role="alert">{{ error }}</p>

        <ScrollArea class="btag-list" view-class="btag-groups">
          <div v-if="loading" class="btag-state">正在加载标签…</div>
          <div v-else-if="!groups.length" class="btag-state">
            {{ search ? '没有匹配的标签' : '还没有标签' }}
          </div>
          <template v-else>
            <section v-for="g in groups" :key="g.id" class="btag-group">
              <h4 class="btag-group-name">{{ g.name }}</h4>
              <div class="btag-opts">
                <div
                  v-for="t in g.tags"
                  :key="t.id"
                  class="btag-opt"
                  :class="{ 'is-on': stateOf(t.id) === true, 'is-partial': stateOf(t.id) === 'indeterminate' }"
                  @click="toggle(t.id)"
                >
                  <UiCheckbox
                    size="sm"
                    :model-value="stateOf(t.id)"
                    :aria-label="`${t.name}，${countFor(t.id)}/${targetCount} 个${isAssets ? '资产' : '作品'}`"
                    @click.stop
                    @update:model-value="toggle(t.id)"
                  />
                  <span class="btag-name">{{ t.name }}</span>
                  <span class="btag-count">{{ countFor(t.id) }}/{{ targetCount }}</span>
                </div>
              </div>
            </section>
          </template>
        </ScrollArea>

        <footer class="btag-foot">
          <p class="btag-summary">{{ summary }}</p>
          <div class="btag-actions">
            <UiButton variant="ghost" size="sm" :disabled="saving" @click="close">取消</UiButton>
            <UiButton
              variant="primary"
              size="sm"
              :disabled="!dirty || saving || loading"
              @click="apply"
            >
              {{ saving ? '保存中…' : '应用更改' }}
            </UiButton>
          </div>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { api, type AssetListItem, type Tag, type TagsData, type WorkRow } from '../../api';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';

const props = defineProps<{ open: boolean; works?: WorkRow[]; assets?: AssetListItem[] }>();
const emit = defineEmits<{
  'update:open': [open: boolean];
  saved: [res: { updated: number; added: number; removed: number }];
}>();

const isAssets = computed(() => !!props.assets);
const targets = computed(() => props.assets ?? props.works ?? []);
const targetCount = computed(() => targets.value.length);

const data = ref<TagsData | null>(null);
const meta = useLibraryMetaStore();
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const search = ref('');
const add = reactive(new Set<number>());
const remove = reactive(new Set<number>());

const baseCounts = computed(() => {
  const counts = new Map<number, number>();
  for (const target of targets.value) {
    for (const tag of target.tags ?? []) counts.set(tag.id, (counts.get(tag.id) ?? 0) + 1);
  }
  return counts;
});

const groups = computed(() => {
  if (!data.value) return [];
  const q = search.value.trim().toLowerCase();
  const byGroup = new Map<number, Tag[]>();
  for (const tag of data.value.tags) {
    if (q && !tag.name.toLowerCase().includes(q)) continue;
    const id = tag.groupId ?? 0;
    const list = byGroup.get(id);
    if (list) list.push(tag);
    else byGroup.set(id, [tag]);
  }
  const classMap = new Map(data.value.classifications.map((c) => [c.id, c.name]));
  const list = data.value.groups.map((g) => ({
    id: g.id,
    name: classMap.has(g.classificationId) ? `${classMap.get(g.classificationId)} › ${g.name}` : g.name,
    tags: byGroup.get(g.id) ?? [],
  }));
  const ungrouped = byGroup.get(0) ?? [];
  if (ungrouped.length) list.push({ id: 0, name: '未分组', tags: ungrouped });
  return list.filter((g) => g.tags.length);
});

const dirty = computed(() => add.size > 0 || remove.size > 0);

const summary = computed(() => {
  if (!dirty.value) return '勾选标签后可应用更改';
  const parts: string[] = [];
  if (add.size) parts.push(`添加 ${add.size} 个标签`);
  if (remove.size) parts.push(`移除 ${remove.size} 个标签`);
  return `将${parts.join('、')}，影响 ${targetCount.value} 个${isAssets.value ? '资产' : '作品'}`;
});

function baseCount(id: number) {
  return baseCounts.value.get(id) ?? 0;
}

function countFor(id: number) {
  if (add.has(id)) return targetCount.value;
  if (remove.has(id)) return 0;
  return baseCount(id);
}

function stateOf(id: number): boolean | 'indeterminate' {
  if (add.has(id)) return true;
  if (remove.has(id)) return false;
  const n = baseCount(id);
  if (n === 0) return false;
  if (n === targetCount.value) return true;
  return 'indeterminate';
}

function toggle(id: number) {
  if (add.has(id)) {
    add.delete(id);
    remove.add(id);
    return;
  }
  if (remove.has(id)) {
    remove.delete(id);
    return;
  }
  const n = baseCount(id);
  if (n === 0) add.add(id);
  else if (n === targetCount.value) remove.add(id);
  else add.add(id);
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await meta.ensureTags();
  } catch (e) {
    error.value = e instanceof Error ? e.message : '标签加载失败';
  } finally {
    loading.value = false;
  }
}

function onOpenChange(v: boolean) {
  emit('update:open', v);
}

function close() {
  emit('update:open', false);
}

async function apply() {
  if (!dirty.value || saving.value || loading.value) return;
  saving.value = true;
  error.value = '';
  try {
    const res = isAssets.value
      ? await api.batchAssetTags(
          (props.assets ?? []).map((a) => a.path),
          [...add],
          [...remove],
        )
      : await api.setWorksTags(
          (props.works ?? []).map((w) => w.id),
          [...add],
          [...remove],
        );
    emit('saved', res);
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

function reset() {
  add.clear();
  remove.clear();
  search.value = '';
  error.value = '';
  void load();
}

watch(
  () => props.open,
  (open) => {
    if (open) reset();
  },
);

onMounted(() => {
  if (props.open) reset();
});
</script>

<style scoped>
.btag {
  width: min(560px, 92vw);
  height: min(640px, 82vh);
  padding: 20px;
  background: var(--surface-overlay);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--elev-3);
  overflow: hidden;
}

.btag-head {
  flex: none;
}

.btag-title {
  margin: 0;
  font-size: var(--fs-lg);
  font-weight: var(--fw-semibold);
}

.btag-sub {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.btag-search {
  flex: none;
}

.btag-hint {
  flex: none;
  margin: 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
}

.btag-error {
  flex: none;
  margin: 0;
  padding: 7px 10px;
  border-radius: var(--r-sm);
  background: var(--accent-weak);
  color: var(--accent-strong);
  font-size: var(--fs-xs);
}

.btag-list {
  flex: 1;
  min-height: 0;
  margin-top: 2px;
}

.btag-groups {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 2px 4px 2px 1px;
}

.btag-state {
  padding: 36px 12px;
  text-align: center;
  color: var(--text-3);
  font-size: var(--fs-sm);
}

.btag-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.btag-group-name {
  margin: 0;
  padding: 0 8px;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
}

.btag-opts {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.btag-opt {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 32px;
  padding: 4px 8px;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  cursor: pointer;
}

.btag-opt:hover {
  background: var(--surface-2);
}

.btag-opt.is-on {
  background: var(--accent-weak);
  border-color: color-mix(in srgb, var(--accent) 24%, transparent);
}

.btag-opt.is-partial {
  background: var(--surface-2);
}

.btag-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text);
  font-size: var(--fs-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.btag-count {
  flex: none;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.btag-foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.btag-summary {
  flex: 1;
  min-width: 150px;
  margin: 0;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.btag-actions {
  display: flex;
  gap: 8px;
  margin-left: auto;
}

@media (max-width: 520px) {
  .btag {
    height: min(660px, 86vh);
    padding: 16px;
  }
}
</style>
