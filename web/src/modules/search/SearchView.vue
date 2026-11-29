<template>
  <section class="page">
    <div class="big-search">
      <UiSearchInput v-model="q" placeholder="全局搜索：作品名 / 歌词 / 笔记 / 提示词…" />
    </div>
    <template v-if="result">
      <h3>作品 ({{ result.works.length }})</h3>
      <div class="cards">
        <router-link v-for="w in result.works" :key="w.id" :to="`/work/${w.id}`" class="card">
          <div class="cover" v-if="w.cover_asset_id"><img :src="api.thumbUrl(w.cover_asset_id, 384)" alt="" loading="lazy" decoding="async" /></div>
          <div class="cover" v-else>♪</div>
          <div class="meta">
            <div class="title">{{ w.title }}</div>
            <div class="sub">{{ w.artist || '未署艺人' }} · {{ w.status || '未填状态' }}</div>
          </div>
        </router-link>
      </div>

      <h3>文本命中 ({{ result.textHits.length }})</h3>
      <div class="hit" v-for="t in result.textHits" :key="t.id" @click="openText(t.id)">
        <div class="tname">{{ t.work_title || t.path }}</div>
        <div class="snippet">{{ t.snippet }}</div>
      </div>
      <div class="empty" v-if="!result.works.length && !result.textHits.length && q">没有匹配结果。</div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, type TextHit, type WorkRow } from '../../api';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';

const router = useRouter();
const route = useRoute();
const q = ref('');
const result = ref<{ works: WorkRow[]; textHits: TextHit[] } | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

function run() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const v = q.value.trim();
    result.value = v ? await api.search(v) : null;
  }, 250);
}

onMounted(() => {
  const initial = typeof route.query.q === 'string' ? route.query.q : '';
  if (initial) {
    q.value = initial;
    run();
  }
});

watch(
  () => route.query.q,
  (v) => {
    if (typeof v === 'string' && v !== q.value) {
      q.value = v;
      run();
    }
  },
);

function openText(id: number) {
  router.push(`/text?open=${id}`);
}

watch(q, run);
</script>
