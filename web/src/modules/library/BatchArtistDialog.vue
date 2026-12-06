<template>
  <DialogRoot :open="open" @update:open="onOpenChange">
    <DialogPortal>
      <DialogOverlay class="ui-dialog-overlay" />
      <DialogContent class="ui-dialog-content bartist">
        <header class="ba-head">
          <DialogTitle class="ba-title">批量设置艺人</DialogTitle>
          <p class="ba-sub">已选 {{ works.length }} 个作品；输入后统一设置。</p>
        </header>

        <label class="ba-field">
          <span class="ba-label">艺人</span>
          <UiInputMenu
            v-model="name"
            :options="artistNames"
            :maxlength="200"
            placeholder="留空表示清空艺人"
            aria-label="艺人"
          />
        </label>

        <p class="ba-hint">{{ hint }}</p>
        <p v-if="error" class="ba-error" role="alert">{{ error }}</p>

        <footer class="ba-foot">
          <p class="ba-summary">{{ preview }}</p>
          <div class="ba-actions">
            <UiButton variant="ghost" size="sm" :disabled="saving" @click="close">取消</UiButton>
            <UiButton variant="primary" size="sm" :disabled="saving" @click="apply">
              {{ saving ? '保存中…' : '应用' }}
            </UiButton>
          </div>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { api, type ArtistCount, type WorkRow } from '../../api';
import { useLibraryMetaStore } from '../../stores/libraryMeta';
import UiButton from '../../components/ui/UiButton.vue';
import UiInputMenu from '../../components/ui/UiInputMenu.vue';

const props = defineProps<{ open: boolean; works: WorkRow[] }>();
const emit = defineEmits<{
  'update:open': [open: boolean];
  saved: [res: { updated: number; artist: string | null }];
}>();

const name = ref('');
const artists = ref<ArtistCount[]>([]);
const meta = useLibraryMetaStore();
const saving = ref(false);
const error = ref('');
const artistNames = computed(() => artists.value.map((a) => a.name));

const distinctArtists = computed(() => new Set(props.works.map((w) => w.artist || '')).size);
const commonArtist = computed(() => {
  if (distinctArtists.value !== 1) return '';
  return props.works[0]?.artist || '';
});
const hint = computed(() => {
  if (distinctArtists.value > 1) return '所选作品当前艺人不同；输入一个名字会统一覆盖，留空会清空。';
  if (commonArtist.value) return `当前统一为「${commonArtist.value}」；留空会清空。`;
  return '所选作品目前都没有艺人；留空保持清空。';
});
const preview = computed(() => {
  const value = name.value.trim();
  return value ? `将把 ${props.works.length} 个作品设为「${value}」` : `将清空 ${props.works.length} 个作品的艺人`;
});

async function loadArtists() {
  try {
    artists.value = await meta.ensureArtists();
  } catch {
    artists.value = [];
  }
}

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    name.value = commonArtist.value;
    error.value = '';
    saving.value = false;
    void loadArtists();
  },
  { immediate: true },
);

function onOpenChange(v: boolean) {
  emit('update:open', v);
}

function close() {
  emit('update:open', false);
}

async function apply() {
  if (saving.value) return;
  const value = name.value.trim();
  if (value.length > 200) {
    error.value = '艺人名最长 200 字符';
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const res = await api.setWorksArtist(
      props.works.map((w) => w.id),
      value || null,
    );
    emit('saved', { updated: res.updated, artist: res.artist });
    emit('update:open', false);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.bartist {
  width: min(420px, calc(100vw - 32px));
  padding: 20px;
  gap: 0;
  background: var(--surface-overlay);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--elev-3);
}
.ba-head {
  margin-bottom: 14px;
}
.ba-title {
  margin: 0;
  font-size: var(--fs-lg);
  font-weight: var(--fw-semibold);
}
.ba-sub {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.5;
}
.ba-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-2);
}
.ba-label {
  color: var(--text-2);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
}
.ba-hint {
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.5;
}
.ba-error {
  margin: 8px 0 0;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--danger-weak);
  color: var(--danger);
  font-size: var(--fs-xs);
}
.ba-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 18px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
.ba-summary {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ba-actions {
  display: flex;
  flex: none;
  gap: 8px;
}
</style>
