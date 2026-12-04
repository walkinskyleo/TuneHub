<template>
  <section class="page">
    <PageHeader title="搜索" :meta="query ? `包含「${query}」` : '输入关键词'" />
    <ScrollArea class="page-body">
      <div class="search-body">
        <template v-if="result">
          <h3>作品 ({{ result.works.length }})</h3>
          <div class="cards">
            <router-link v-for="w in result.works" :key="w.id" :to="`/work/${w.id}`" class="card">
              <div class="cover" v-if="w.cover_asset_id"><img :src="api.thumbUrl(w.cover_asset_id, 384)" alt="" loading="lazy" decoding="async" /></div>
              <div class="cover" v-else>♪</div>
              <div class="meta">
                <div class="title">{{ w.title }}</div>
                <div class="sub">{{ w.artist || '未署艺人' }} · {{ w.status || '未分类' }}</div>
              </div>
            </router-link>
          </div>

          <h3>文本命中 ({{ result.textHits.length }})</h3>
          <div class="hit" v-for="t in result.textHits" :key="t.id" @click="openText(t.id)">
            <div class="tname">{{ t.work_title || t.path }}</div>
            <div class="snippet">{{ t.snippet }}</div>
          </div>
          <div class="empty" v-if="!result.works.length && !result.textHits.length">没有匹配结果。</div>
        </template>
        <div v-else class="empty">在上方搜索框输入作品、艺人、歌词或提示词。</div>
      </div>
    </ScrollArea>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, type TextHit, type WorkRow } from '../../api';
import PageHeader from '../../components/layout/PageHeader.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';

const router = useRouter();
const route = useRoute();
const query = computed(() => (typeof route.query.q === 'string' ? route.query.q.trim() : ''));
const result = ref<{ works: WorkRow[]; textHits: TextHit[] } | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

function run() {
  clearTimeout(timer);
  const v = query.value;
  const my = ++seq;
  if (!v) {
    result.value = null;
    return;
  }
  timer = setTimeout(async () => {
    const res = await api.search(v);
    // 只认最后一次查询：慢请求返回时用户可能已经改了词
    if (my === seq) result.value = res;
  }, 250);
}

onBeforeUnmount(() => clearTimeout(timer));
onMounted(run);

watch(
  () => route.query.q,
  () => run(),
);

function openText(id: number) {
  router.push(`/text?open=${id}`);
}
</script>

<style scoped>
.page {
  height: 100%;
  padding: 0;
}
.search-body {
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
}
h3 {
  margin: 18px 0 10px;
  font-size: 14px;
  font-weight: 600;
}
</style>
