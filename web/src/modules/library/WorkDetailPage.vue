<template>
  <WorkDetailView v-if="valid" :work-id="workId" />
  <section v-else class="page invalid-page">
    <p class="err">无效的作品编号</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import WorkDetailView from '../../components/work/WorkDetailView.vue';

const route = useRoute();
const workId = computed(() => Number(route.params.id));
const valid = computed(() => Number.isInteger(workId.value) && workId.value > 0);
</script>

<style scoped>
.invalid-page {
  height: auto;
  min-height: 100%;
  padding: var(--pad-t) var(--pad-x) var(--pad-b);
}
</style>
