<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { api, type TextHit, type WorkRow } from '../../api';
import UiSearchInput from '../ui/UiSearchInput.vue';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ 'update:open': [open: boolean] }>();

const router = useRouter();
const route = useRoute();
const q = ref('');
const loading = ref(false);
const error = ref('');
const works = ref<WorkRow[]>([]);
const textHits = ref<TextHit[]>([]);
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

function close() {
  emit('update:open', false);
}

function reset() {
  clearTimeout(timer);
  seq++;
  loading.value = false;
  error.value = '';
  works.value = [];
  textHits.value = [];
}

function runSearch(value: string) {
  clearTimeout(timer);
  const text = value.trim();
  const my = ++seq;
  if (!text) {
    loading.value = false;
    error.value = '';
    works.value = [];
    textHits.value = [];
    return;
  }
  loading.value = true;
  error.value = '';
  timer = setTimeout(async () => {
    try {
      const res = await api.search(text);
      if (my !== seq) return;
      works.value = res.works.slice(0, 5);
      textHits.value = res.textHits.slice(0, 5);
    } catch (e) {
      if (my !== seq) return;
      error.value = e instanceof Error ? e.message : String(e);
      works.value = [];
      textHits.value = [];
    } finally {
      if (my === seq) loading.value = false;
    }
  }, 220);
}

watch(q, (value) => runSearch(value));

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      reset();
      return;
    }
    reset();
    q.value = typeof route.query.q === 'string' ? route.query.q : '';
    await nextTick();
    const input = document.querySelector<HTMLInputElement>('.search-palette input');
    input?.focus();
    input?.select();
    runSearch(q.value);
  },
);

function openFull() {
  const text = q.value.trim();
  if (!text) return;
  close();
  void router.push({ path: '/search', query: { q: text } });
}

function pickWork(work: WorkRow) {
  close();
  void router.push(`/work/${work.id}`);
}

function pickText(text: TextHit) {
  close();
  void router.push(`/text?open=${text.id}`);
}
</script>

<template>
  <DialogRoot :open="open" @update:open="(value) => emit('update:open', value)">
    <DialogPortal>
      <DialogOverlay class="ui-dialog-overlay" />
      <DialogContent class="ui-dialog-content search-palette">
        <DialogTitle class="sp-title">搜索</DialogTitle>
        <div class="sp-input">
          <UiSearchInput v-model="q" placeholder="搜索作品 / 艺人 / 歌词 / 提示词…" @enter="openFull" />
        </div>

        <div class="sp-body">
          <div v-if="!q.trim()" class="sp-hint">输入关键词，回车查看完整结果</div>
          <div v-else-if="loading" class="sp-hint">搜索中…</div>
          <div v-else-if="error" class="sp-hint sp-err">{{ error }}</div>
          <template v-else>
            <section v-if="works.length" class="sp-group">
              <h4 class="sp-group-title">作品</h4>
              <button v-for="work in works" :key="work.id" type="button" class="sp-row" @click="pickWork(work)">
                <span class="sp-cover">
                  <img v-if="work.cover_asset_id" :src="api.thumbUrl(work.cover_asset_id, 96)" alt="" loading="lazy" />
                  <span v-else>♪</span>
                </span>
                <span class="sp-main">
                  <b class="sp-name">{{ work.title }}</b>
                  <small class="sp-sub">{{ work.artist || '未署艺人' }}</small>
                </span>
              </button>
            </section>

            <section v-if="textHits.length" class="sp-group">
              <h4 class="sp-group-title">文本命中</h4>
              <button v-for="text in textHits" :key="text.id" type="button" class="sp-row sp-row--text" @click="pickText(text)">
                <span class="sp-main">
                  <b class="sp-name">{{ text.work_title || text.path }}</b>
                  <small class="sp-sub sp-snippet">{{ text.snippet }}</small>
                </span>
              </button>
            </section>

            <div v-if="!works.length && !textHits.length" class="sp-hint">没有匹配结果</div>
          </template>
        </div>

        <footer class="sp-foot">
          <button type="button" class="sp-more" :disabled="!q.trim()" @click="openFull">查看全部</button>
          <span>Esc 关闭</span>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.search-palette {
  position: fixed;
  inset: 10vh auto auto 50%;
  transform: translateX(-50%);
  margin: 0;
  width: min(640px, calc(100vw - 32px));
  max-height: min(72vh, 640px);
  padding: 0;
  gap: 0;
  overflow: hidden;
  border-radius: var(--r-xl);
  background: var(--surface-overlay);
  box-shadow: var(--elev-3);
}
.sp-title {
  padding: 14px 16px 6px;
  color: var(--text-3);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
}
.sp-input {
  padding: 0 16px 12px;
}
.sp-input :deep(.ui-search) {
  height: 44px;
  border: 0;
  border-radius: var(--r-lg);
  background: var(--surface-2);
}
.sp-input :deep(.ui-search:focus-within) {
  border-color: transparent;
  background: var(--surface-2);
  box-shadow: none;
}
.sp-body {
  flex: 1;
  min-height: 96px;
  overflow: auto;
  padding: 2px 8px 8px;
}
.sp-group-title {
  margin: 10px 8px 4px;
  color: var(--text-3);
  font-size: 11px;
  font-weight: 600;
}
.sp-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px;
  border: 0;
  border-radius: var(--r-md);
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.sp-row:hover,
.sp-row:focus-visible {
  background: var(--surface-2);
}
.sp-row:focus-visible {
  outline: none;
}
.sp-cover {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  overflow: hidden;
  border-radius: var(--r-sm);
  background: var(--surface-2);
  color: var(--text-3);
}
.sp-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.sp-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.sp-name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-sub {
  margin-top: 2px;
  overflow: hidden;
  color: var(--text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sp-snippet {
  max-width: 100%;
}
.sp-hint {
  padding: 28px 8px;
  color: var(--text-3);
  font-size: 13px;
  text-align: center;
}
.sp-err {
  color: var(--danger);
}
.sp-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 16px;
  background: var(--surface-2);
  color: var(--text-3);
  font-size: 11px;
}
.sp-more {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-2);
  font-size: 11px;
  cursor: pointer;
}
.sp-more:disabled {
  color: var(--text-3);
  cursor: default;
}
.sp-more:not(:disabled):hover {
  color: var(--accent);
}
</style>
