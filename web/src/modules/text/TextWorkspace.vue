<template>
  <section class="page text-page">
    <PageHeader :meta="`${total} 条`" />

    <div class="page-toolbar text-toolbar">
      <UiSearchInput v-model="q" placeholder="搜索歌词 / 笔记 / 提示词…" />
      <SavedViews scope="text" :config="viewConfig" @apply="applyView" />
      <UiButton size="sm" :disabled="selected.size < 2" @click="doCompare">
        <IconColumns /><span>并排对比 ({{ selected.size }})</span>
      </UiButton>
      <UiButton size="sm" :disabled="!selected.size" @click="clearSel">
        <IconXCircle /><span>清空</span>
      </UiButton>
    </div>

    <div class="text-body">
      <div class="text-list">
        <ScrollArea ref="itemsSa" class="items-sa" view-class="items">
          <div v-bind="wrapperProps">
            <div
              v-for="row in rows"
              :key="row.data.id"
              class="text-item"
              :class="{ on: current?.id === row.data.id }"
              @click="open(row.data.id)"
            >
              <UiCheckbox
                size="sm"
                :model-value="selected.has(row.data.id)"
                @click.stop
                @update:model-value="toggleSel(row.data.id)"
              />
              <div class="tmeta">
                <div class="tname">{{ row.data.base_title || fileName(row.data) }}</div>
                <div class="tsub">{{ row.data.work_title || '未关联作品' }} · {{ roleLabel(row.data.role) }} · {{ fmtSize(row.data.size) }}</div>
                <div v-if="row.data.inheritedTags?.length" class="ttags">
                  <span
                    v-for="t in row.data.inheritedTags.slice(0, 4)"
                    :key="`i-${t.id}`"
                    class="ttag ttag--inherited"
                    :title="`继承自作品/容器：${t.name}`"
                  >{{ t.name }}</span>
                  <span v-if="row.data.inheritedTags.length > 4" class="ttag ttag--more">
                    +{{ row.data.inheritedTags.length - 4 }}
                  </span>
                </div>
                <div v-if="row.data.tags?.length" class="ttags">
                  <span v-for="t in row.data.tags.slice(0, 4)" :key="t.id" class="ttag">{{ t.name }}</span>
                  <span v-if="row.data.tags.length > 4" class="ttag ttag--more">+{{ row.data.tags.length - 4 }}</span>
                </div>
              </div>
            </div>
          </div>
          <div class="empty" v-if="loaded && !list.length">没有文本资产，先扫描一次。</div>
        </ScrollArea>
      </div>

      <ScrollArea class="panes-sa" axis="x" view-class="text-panes">
        <template v-if="compareItems.length > 1">
          <div v-for="t in compareItems" :key="t.id" class="pane">
            <div class="pane-head">{{ t.base_title || fileName(t) }}</div>
            <ScrollArea class="pane-scroll"><pre class="pane-body">{{ t.text_content }}</pre></ScrollArea>
          </div>
        </template>
        <div v-else-if="current" class="single">
          <div class="pane-head">{{ current.base_title || fileName(current) }} <span class="dim">· {{ current.work_title }}</span></div>
          <ScrollArea class="pane-scroll"><pre class="pane-body">{{ current.text_content }}</pre></ScrollArea>
        </div>
        <div v-else class="empty">在左侧勾选 ≥2 个文本可并排对比；点击单个可查看。</div>
      </ScrollArea>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref, watch, watchEffect } from 'vue';
import { useEventListener, useVirtualList, watchDebounced } from '@vueuse/core';
import { useRoute } from 'vue-router';
import IconColumns from '~icons/ph/columns';
import IconXCircle from '~icons/ph/x-circle';
import { api, type TextAsset, type TextListItem } from '../../api';
import PageHeader from '../../components/layout/PageHeader.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import SavedViews from '../../components/SavedViews.vue';
import { fileName, fmtSize, roleLabel } from '../../utils';
import { useKeepScroll } from '../../composables/useKeepScroll';

/** 行高必须与 styles/pages.css 里 .text-item 的 height 一致，否则滚动会漂移。 */
const ROW_H = 68;

const route = useRoute();
const q = ref('');
const viewConfig = computed<Record<string, unknown>>(() => ({ q: q.value }));

function applyView(config: Record<string, unknown>) {
  if (typeof config.q === 'string') q.value = config.q;
}
const list = ref<TextListItem[]>([]);
const total = ref(0);
const offset = ref(0);
const loading = ref(false);
const loadingMore = ref(false);
/** 首次列表是否已返回：未返回前不显示「没有文本素材」 */
const loaded = ref(false);
const selected = ref<Set<number>>(new Set());
const current = ref<TextAsset | null>(null);
const compareItems = ref<TextAsset[]>([]);

const itemsSa = ref<{ view: HTMLElement | null } | null>(null);
const { list: rows, containerProps, wrapperProps, scrollTo } = useVirtualList(list, {
  itemHeight: ROW_H,
  overscan: 8,
});

/**
 * useVirtualList 只认「滚动视口」本身：ScrollArea 的滚动发生在内部
 * .sarea-view 上，所以这里把它的 view 交给 containerProps.ref，
 * 并补一个 scroll 监听（组件自己那份监听不影响这里）。
 */
watchEffect(() => {
  const el = itemsSa.value?.view;
  if (el && containerProps.ref.value !== el) containerProps.ref.value = el;
});
useEventListener(
  () => itemsSa.value?.view ?? null,
  'scroll',
  () => {
    containerProps.onScroll();
    const el = itemsSa.value?.view;
    if (!el || loading.value || loadingMore.value || list.value.length >= total.value) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) void load({ append: true });
  },
  { passive: true },
);

/** 请求序号：快速改关键词时，只让最后一次请求的结果落地 */
let loadSeq = 0;
async function load(opts: { preserve?: boolean; append?: boolean } = {}) {
  const seq = ++loadSeq;
  if (opts.append) loadingMore.value = true;
  else loading.value = true;
  try {
    const res = await api.textList(q.value || undefined, 100, opts.append ? offset.value : 0);
    if (seq !== loadSeq) return;
    if (opts.append) {
      list.value = [...list.value, ...res.items];
    } else {
      list.value = res.items;
      scrollTo(0);
    }
    offset.value = (opts.append ? offset.value : 0) + res.items.length;
    total.value = res.total;
    loaded.value = true;
    if (opts.preserve) {
      // 后台刷新：保留仍然存在的勾选，不打断正在看的文本
      const ids = new Set(res.items.map((r) => r.id));
      selected.value = new Set([...selected.value].filter((id) => ids.has(id)));
      return;
    }
    if (opts.append) return;
    // 换了一批结果，之前勾选的条目多半已不在列表里：勾选和对比一起清掉，避免拿旧 id 对比
    selected.value = new Set();
    compareItems.value = [];
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

/** 逐字输入 250ms 防抖，避免每个按键都查一次文本表 */
watchDebounced(q, () => void load(), { debounce: 250 });

function toggleSel(id: number) {
  const next = new Set(selected.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selected.value = next;
}

function clearSel() {
  selected.value = new Set();
  compareItems.value = [];
}

async function doCompare() {
  compareItems.value = await api.compare([...selected.value]);
  current.value = null;
}

async function open(id: number) {
  current.value = await api.text(id);
  compareItems.value = [];
}

/** 从详情等入口带 ?open= 进来：打开对应文本并滚到它 */
async function openFromQuery() {
  const openId = Number(route.query.open);
  if (!openId) return;
  try {
    await open(openId);
    const i = list.value.findIndex((t) => t.id === openId);
    if (i >= 0) scrollTo(i, { block: 'center', behavior: 'auto' });
  } catch {
    /* ignore */
  }
}

watch(
  () => route.query.open,
  (v) => {
    if (v) void openFromQuery();
  }
);

onMounted(async () => {
  await load();
  await openFromQuery();
});

/** 从缓存里回来：静默刷新列表，保留勾选、对比和当前文本 */
onActivated(() => {
  if (!loaded.value) return;
  void load({ preserve: true });
});

useKeepScroll(() => itemsSa.value?.view ?? null);
</script>
