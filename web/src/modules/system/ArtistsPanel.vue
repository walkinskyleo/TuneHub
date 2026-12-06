<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue';
import IconPlus from '~icons/ph/plus';
import IconTrash from '~icons/ph/trash';
import { api, type ArtistCount } from '../../api';
import { pushToast } from '../../stores/toast';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import UiBadge from '../../components/ui/UiBadge.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiHint from '../../components/ui/UiHint.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiInput from '../../components/ui/UiInput.vue';

const artists = ref<ArtistCount[]>([]);
const meta = useLibraryMetaStore();
const loading = ref(true);
const busy = ref(false);
const err = ref('');
const newName = ref('');

const totalWorks = computed(() => artists.value.reduce((n, a) => n + a.workCount, 0));
const totalAudio = computed(() => artists.value.reduce((n, a) => n + a.audioCount, 0));

async function load(showLoading = true) {
  if (showLoading) loading.value = true;
  err.value = '';
  try {
    artists.value = await meta.refreshArtists();
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}

async function addArtist() {
  const name = newName.value.trim();
  if (!name || busy.value) return;
  busy.value = true;
  err.value = '';
  try {
    await api.createArtist(name);
    newName.value = '';
    await load(false);
    pushToast('艺人已添加', 'success');
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
  } finally {
    busy.value = false;
  }
}

async function renameArtist(a: ArtistCount, event: Event) {
  const input = event.target as HTMLInputElement;
  const name = input.value.trim();
  if (!name || name === a.name) {
    input.value = a.name;
    return;
  }
  if (busy.value) {
    input.value = a.name;
    return;
  }
  busy.value = true;
  err.value = '';
  try {
    const res = await api.updateArtist(a.id, name);
    await load(false);
    pushToast(res.updatedWorks ? `已改名，同步了 ${res.updatedWorks} 个作品` : '已改名', 'success');
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
    input.value = a.name;
  } finally {
    busy.value = false;
  }
}

async function removeArtist(a: ArtistCount) {
  if (busy.value) return;
  const tip = a.workCount
    ? `删除艺人「${a.name}」后，${a.workCount} 个作品会变为未署艺人。继续？`
    : `删除艺人「${a.name}」？`;
  if (!window.confirm(tip)) return;
  busy.value = true;
  err.value = '';
  try {
    const res = await api.deleteArtist(a.id);
    await load(false);
    pushToast(res.clearedWorks ? `已删除，${res.clearedWorks} 个作品已清空艺人` : '艺人已删除', 'success');
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
  } finally {
    busy.value = false;
  }
}

onMounted(() => void load());
onActivated(() => {
  if (!loading.value) void load(false);
});
</script>

<template>
  <div class="artists-panel" :aria-busy="loading">
    <div class="ap-bar">
      <div class="stats">
        <UiBadge pill>{{ artists.length }} 位艺人</UiBadge>
        <UiBadge pill>{{ totalWorks }} 个作品使用</UiBadge>
        <UiBadge v-if="totalAudio" pill>{{ totalAudio }} 个音频</UiBadge>
      </div>
      <form class="ap-add" @submit.prevent="addArtist">
        <UiInput v-model="newName" size="sm" placeholder="新艺人名" aria-label="新艺人名" :maxlength="200" />
        <UiButton size="sm" variant="primary" type="submit" :disabled="busy || !newName.trim()">
          <IconPlus />添加
        </UiButton>
      </form>
    </div>

    <p v-if="err" class="ui-err">{{ err }}</p>

    <div class="ap-list">
      <div v-for="a in artists" :key="a.id" class="ap-row">
        <input
          class="ui-input ui-input--xs ap-name"
          :value="a.name"
          aria-label="艺人名"
          maxlength="200"
          :disabled="busy"
          @change="renameArtist(a, $event)"
        />
        <span class="ap-count">{{ a.workCount }} 作品<template v-if="a.audioCount"> · {{ a.audioCount }} 音频</template></span>
        <UiIconButton label="删除艺人" size="sm" ghost :disabled="busy" @click="removeArtist(a)">
          <IconTrash />
        </UiIconButton>
      </div>
      <p v-if="!loading && !artists.length" class="ui-dim">还没有艺人；在作品详情里填写，或在上方添加。</p>
    </div>

    <UiHint>
      作品详情里直接填写新名字会自动登记到这里。改名会同步所有作品；删除会清空使用该艺人的作品，但不会删除作品本身。
    </UiHint>
  </div>
</template>

<style scoped>
.artists-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 320px;
}
.ap-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ap-bar .stats {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.ap-add {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}
.ap-add :deep(.ui-input) {
  width: 180px;
}
.ap-list {
  display: flex;
  flex-direction: column;
  border: 0;
  border-radius: var(--r-md);
  background: var(--surface);
  overflow: hidden;
}
.ap-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--r-md);
}
.ap-row:hover {
  background: var(--surface-2);
}
.ap-name {
  width: 220px;
  max-width: 45vw;
}
.ap-count {
  margin-left: auto;
  color: var(--text-3);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}
.ap-list > .ui-dim {
  padding: 16px 10px;
}
</style>
