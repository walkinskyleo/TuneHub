<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue';
import IconArrowDown from '~icons/ph/arrow-down';
import IconArrowUp from '~icons/ph/arrow-up';
import IconPlus from '~icons/ph/plus';
import IconTrash from '~icons/ph/trash';
import { api, type Tag, type TagCategory, type TagTone, type TagsData } from '../../api';
import { pushToast } from '../../stores/toast';
import UiBadge from '../../components/ui/UiBadge.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiHint from '../../components/ui/UiHint.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiInput from '../../components/ui/UiInput.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import UiSelect from '../../components/ui/UiSelect.vue';

const data = ref<TagsData>({ categories: [], tags: [] });
const loading = ref(true);
const busy = ref(false);
const err = ref('');
const q = ref('');
const newCategoryName = ref('');
const newCategoryTone = ref<TagTone>('default');
const newTagName = ref('');
const newTagCategory = ref('0');

const toneOptions: { value: TagTone; label: string }[] = [
  { value: 'default', label: '中性' },
  { value: 'accent', label: '主色' },
  { value: 'info', label: '信息' },
  { value: 'success', label: '成功' },
  { value: 'warn', label: '警示' },
  { value: 'danger', label: '危险' },
];

const categoryOptions = computed(() => [
  { value: '0', label: '未分组' },
  ...data.value.categories.map((c) => ({ value: String(c.id), label: c.name })),
]);

const filteredCategories = computed(() => {
  const key = q.value.trim().toLowerCase();
  if (!key) return data.value.categories;
  return data.value.categories.filter(
    (c) =>
      c.name.toLowerCase().includes(key) ||
      data.value.tags.some((t) => t.categoryId === c.id && t.name.toLowerCase().includes(key)),
  );
});

const uncategorized = computed(() => {
  const key = q.value.trim().toLowerCase();
  return data.value.tags.filter((t) => t.categoryId === null && (!key || t.name.toLowerCase().includes(key)));
});

const totalUses = computed(() => data.value.tags.reduce((s, t) => s + t.count + t.assetCount, 0));

function tagsOf(c: TagCategory): Tag[] {
  const key = q.value.trim().toLowerCase();
  return data.value.tags.filter((t) => t.categoryId === c.id && (!key || t.name.toLowerCase().includes(key)));
}

async function load(showLoading = true) {
  if (showLoading) loading.value = true;
  err.value = '';
  try {
    data.value = await api.tags();
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}

/** 变更后的静默刷新：不碰 loading，避免整个标签网格被“载入中…”遮罩打断 */
async function refresh() {
  data.value = await api.tags();
}

async function run(fn: () => Promise<unknown>, ok?: string) {
  if (busy.value) return;
  busy.value = true;
  err.value = '';
  try {
    await fn();
    await refresh();
    if (ok) pushToast(ok, 'success');
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
    pushToast(err.value, 'error');
  } finally {
    busy.value = false;
  }
}

function addCategory() {
  const name = newCategoryName.value.trim();
  if (!name) return;
  void run(async () => {
    await api.createTagCategory({ name, tone: newCategoryTone.value });
    newCategoryName.value = '';
  }, '标签分组已创建');
}

function renameCategory(c: TagCategory, event: Event) {
  const name = (event.target as HTMLInputElement).value.trim();
  if (!name || name === c.name) {
    (event.target as HTMLInputElement).value = c.name;
    return;
  }
  void run(() => api.updateTagCategory(c.id, { name }), '标签分组已改名');
}

function recolorCategory(c: TagCategory, tone: string) {
  if (tone === c.tone) return;
  void run(() => api.updateTagCategory(c.id, { tone: tone as TagTone }), '标签分组颜色已更新');
}

function removeCategory(c: TagCategory) {
  const count = tagsOf(c).length;
  const tip = count
    ? `删除标签分组「${c.name}」后，其中 ${count} 个标签会移到「未分组」。继续？`
    : `删除空标签分组「${c.name}」？`;
  if (!window.confirm(tip)) return;
  void run(() => api.deleteTagCategory(c.id), '标签分组已删除');
}

function moveCategory(c: TagCategory, delta: number) {
  const list = data.value.categories;
  const i = list.findIndex((x) => x.id === c.id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return;
  void run(async () => {
    const a = list[i];
    const b = list[j];
    await api.updateTagCategory(a.id, { sort: b.sort });
    await api.updateTagCategory(b.id, { sort: a.sort });
  });
}

function addTag() {
  const name = newTagName.value.trim();
  if (!name) return;
  const categoryId = newTagCategory.value === '0' ? null : Number(newTagCategory.value);
  void run(async () => {
    await api.createTag({ name, categoryId });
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
  const categoryId = value === '0' ? null : Number(value);
  if (categoryId === t.categoryId) return;
  void run(() => api.updateTag(t.id, { categoryId }), '标签已移动');
}

function removeTag(t: Tag) {
  if (!window.confirm(`删除标签「${t.name}」？它会从 ${t.count} 个作品、${t.assetCount} 个资产上移除。`)) return;
  void run(() => api.deleteTag(t.id), '标签已删除');
}

function restoreDefaults() {
  if (!window.confirm('恢复默认标签分组与种子标签？只会补齐缺失项，不会覆盖你的改名或删除自定义内容。')) return;
  void run(async () => {
    const res = await api.restoreDefaultTags();
    data.value = res;
    pushToast(
      `恢复完成：标签分组 +${res.categoriesAdded}/接管 ${res.categoriesAdopted}，标签 +${res.tagsAdded}/接管 ${res.tagsAdopted}/移回 ${res.tagsMoved}`,
      'success',
    );
  });
}

onMounted(() => {
  void load();
});

/** 从缓存里回来：静默刷新，不打断已经渲染的标签网格 */
onActivated(() => {
  if (loading.value) return; // 首次加载还没结束，交给 onMounted
  void load(false);
});
</script>

<template>
  <div class="tags-panel" :aria-busy="loading">
    <div class="tp-bar">
      <div class="stats">
        <UiBadge pill>{{ data.categories.length }} 个标签分组</UiBadge>
        <UiBadge pill>{{ data.tags.length }} 个标签</UiBadge>
        <UiBadge pill>{{ totalUses }} 次使用</UiBadge>
        <UiBadge v-if="uncategorized.length" pill tone="warn">{{ uncategorized.length }} 个未分组</UiBadge>
      </div>
      <UiSearchInput v-model="q" size="sm" placeholder="筛选标签分组 / 标签" />
      <UiButton size="sm" variant="ghost" :disabled="busy" @click="restoreDefaults">恢复默认标签</UiButton>
    </div>

    <p v-if="err" class="ui-err">{{ err }}</p>

    <div class="tp-grid">
      <section v-for="(c, i) in filteredCategories" :key="c.id" class="tp-card">
        <div class="tp-card-head">
          <span class="tone-dot" :class="`tone-${c.tone}`" aria-hidden="true" />
          <input
            class="ui-input ui-input--xs cat-name"
            :value="c.name"
            aria-label="标签分组名"
            @change="renameCategory(c, $event)"
          />
          <UiSelect
            :model-value="c.tone"
            :options="toneOptions"
            size="xs"
            aria-label="标签分组颜色"
            @update:model-value="(v) => recolorCategory(c, v)"
          />
          <span class="tp-count">{{ tagsOf(c).length }}</span>
          <span class="tp-order">
            <UiIconButton label="上移标签分组" size="sm" ghost :disabled="busy || i === 0" @click="moveCategory(c, -1)">
              <IconArrowUp />
            </UiIconButton>
            <UiIconButton
              label="下移标签分组"
              size="sm"
              ghost
              :disabled="busy || i === filteredCategories.length - 1"
              @click="moveCategory(c, 1)"
            >
              <IconArrowDown />
            </UiIconButton>
          </span>
          <UiIconButton label="删除标签分组" size="sm" ghost :disabled="busy" @click="removeCategory(c)">
            <IconTrash />
          </UiIconButton>
        </div>

        <div class="tp-tags">
          <div v-for="t in tagsOf(c)" :key="t.id" class="tp-tag">
            <input class="ui-input ui-input--xs tag-name" :value="t.name" aria-label="标签名" @change="renameTag(t, $event)" />
            <UiSelect
              :model-value="t.categoryId === null ? '0' : String(t.categoryId)"
              :options="categoryOptions"
              size="xs"
              aria-label="标签分组"
              @update:model-value="(v) => moveTag(t, v)"
            />
            <span class="tp-count" :title="`${t.count} 个作品 · ${t.assetCount} 个资产使用`">
              {{ t.count }}<template v-if="t.assetCount"> +{{ t.assetCount }}</template>
            </span>
            <UiIconButton label="删除标签" size="sm" ghost :disabled="busy" @click="removeTag(t)">
              <IconTrash />
            </UiIconButton>
          </div>
          <p v-if="!tagsOf(c).length" class="ui-dim">暂无标签</p>
        </div>
      </section>

      <section v-if="!q.trim() || uncategorized.length" class="tp-card tp-uncat">
        <div class="tp-card-head">
          <span class="tone-dot" aria-hidden="true" />
          <span class="cat-name static">未分组</span>
          <span class="tp-count">{{ uncategorized.length }}</span>
        </div>
        <div class="tp-tags">
          <div v-for="t in uncategorized" :key="t.id" class="tp-tag">
            <input class="ui-input ui-input--xs tag-name" :value="t.name" aria-label="标签名" @change="renameTag(t, $event)" />
            <UiSelect
              :model-value="'0'"
              :options="categoryOptions"
              size="xs"
              aria-label="标签分组"
              @update:model-value="(v) => moveTag(t, v)"
            />
            <span class="tp-count" :title="`${t.count} 个作品 · ${t.assetCount} 个资产使用`">
              {{ t.count }}<template v-if="t.assetCount"> +{{ t.assetCount }}</template>
            </span>
            <UiIconButton label="删除标签" size="sm" ghost :disabled="busy" @click="removeTag(t)">
              <IconTrash />
            </UiIconButton>
          </div>
          <p v-if="!uncategorized.length" class="ui-dim">没有未分组标签</p>
        </div>
      </section>
    </div>

    <div class="tp-create">
      <form class="tp-form" @submit.prevent="addCategory">
        <span class="tp-form-title">新建标签分组</span>
        <UiInput v-model="newCategoryName" size="sm" placeholder="标签分组名" />
        <UiSelect v-model="newCategoryTone" :options="toneOptions" size="sm" aria-label="新标签分组颜色" />
        <UiButton size="sm" variant="primary" type="submit" :disabled="busy || !newCategoryName.trim()">
          <IconPlus />新建
        </UiButton>
      </form>
      <form class="tp-form" @submit.prevent="addTag">
        <span class="tp-form-title">新建标签</span>
        <UiInput v-model="newTagName" size="sm" placeholder="标签名（同标签分组内不可重名）" />
        <UiSelect v-model="newTagCategory" :options="categoryOptions" size="sm" aria-label="新标签分组" />
        <UiButton size="sm" variant="primary" type="submit" :disabled="busy || !newTagName.trim()">
          <IconPlus />新建
        </UiButton>
      </form>
    </div>

    <UiHint>
      标签分组只用来整理标签，不是作品分类；作品分类请在作品详情里填写。平台用「发行渠道」标签记录。
      标签属于作品，作品内资产共享。改标签分组名会同步到作品详情；删除分组会把其中标签移到「未分组」；删除标签会从所有作品和资产上移除。
      「恢复默认标签」只补齐缺失的默认标签分组/标签，不覆盖你改过的名字，也不删除你自建的内容。默认的「制作状态」是补充标签，主值仍用分类。
    </UiHint>
  </div>
</template>

<style scoped>
.tags-panel { position: relative; display: flex; flex-direction: column; gap: 12px; min-height: 320px; }
.tp-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.tp-bar .stats { display: flex; flex-wrap: wrap; gap: 6px; }
.tp-bar :deep(.ui-search) { margin-left: auto; width: 220px; }
.tp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 10px; }
.tp-card { border: 1px solid var(--border); border-radius: var(--r-md); background: var(--surface); overflow: hidden; }
.tp-card-head { display: flex; align-items: center; gap: 6px; padding: 8px 10px; border-bottom: 1px solid var(--border); background: var(--surface-2); }
.tone-dot { width: 8px; height: 8px; border-radius: var(--r-full); background: var(--text-3); flex: none; }
.tone-accent { background: var(--accent); }
.tone-info { background: var(--info); }
.tone-success { background: var(--success); }
.tone-warn { background: var(--warn); }
.tone-danger { background: var(--danger); }
.cat-name { width: 120px; font-weight: var(--fw-semibold); }
.cat-name.static { padding: 3px 8px; }
.tag-name { width: 128px; }
.tp-count { min-width: 20px; color: var(--text-3); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
.tp-order { display: inline-flex; margin-left: auto; }
.tp-tags { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; }
.tp-tag { display: flex; align-items: center; gap: 6px; }
.tp-tag :deep(.ui-select-trigger) { height: var(--h-xs); }
.tp-tag > .tp-count { margin-left: auto; }
.tp-uncat { border-style: dashed; }
.tp-create { display: flex; flex-wrap: wrap; gap: 16px; border-top: 1px solid var(--border); padding-top: 12px; }
.tp-form { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.tp-form-title { color: var(--text-3); font-size: var(--fs-xs); }
</style>
