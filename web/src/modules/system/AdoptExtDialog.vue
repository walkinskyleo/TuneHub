<template>
  <DialogRoot :open="open" @update:open="(v: boolean) => (open = v)">
    <DialogPortal>
      <DialogOverlay class="ui-dialog-overlay" />
      <DialogContent class="ui-dialog-content adopt">
        <DialogTitle class="adopt-title">
          {{ exts.length === 1 ? '收录新文件类型' : `收录 ${exts.length} 个新文件类型` }}
        </DialogTitle>
        <DialogDescription class="adopt-desc">
          {{
            exts.length === 1
              ? `「${exts[0]}」不在系统字典中。`
              : '这些扩展名不在系统字典中。'
          }}
          选一个角色{{ exts.length === 1 ? '并补中文名（可留空）' : '' }}，收录后角色由系统锁定。
        </DialogDescription>

        <div class="adopt-exts">
          <code v-for="ext in exts" :key="ext">{{ ext }}</code>
        </div>

        <div class="adopt-field">
          <span>角色</span>
          <UiSelect v-model="role" :options="roleOptions" size="sm" />
        </div>

        <div v-if="exts.length === 1" class="adopt-field">
          <span>中文名（可选）</span>
          <UiInput v-model="label" size="sm" placeholder="例如：Opus 音频" @keydown.enter.prevent="submit" />
        </div>

        <p v-if="error" class="ui-err">{{ error }}</p>

        <div class="adopt-foot">
          <UiButton variant="ghost" size="sm" :disabled="saving" @click="open = false">取消</UiButton>
          <UiButton variant="primary" size="sm" :disabled="saving || !exts.length" @click="submit">
            {{ saving ? '收录中…' : '收录' }}
          </UiButton>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';
import type { AssetRole } from '../../api';
import { api } from '../../api';
import { roleLabel } from '../../utils';
import UiButton from '../../components/ui/UiButton.vue';
import UiInput from '../../components/ui/UiInput.vue';
import UiSelect from '../../components/ui/UiSelect.vue';

const props = defineProps<{ exts: string[] }>();
const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ adopted: [result: { ok: boolean; updated: number }] }>();

const ROLES: AssetRole[] = [
  'audio',
  'lyric',
  'note',
  'cover',
  'auth',
  'document',
  'project',
  'video',
  'image',
  'archive',
  'other',
];
const roleOptions = ROLES.map((r) => ({ value: r, label: roleLabel(r) }));

const role = ref<string>('other');
const label = ref('');
const error = ref('');
const saving = ref(false);

watch(open, (v) => {
  if (!v) return;
  role.value = 'other';
  label.value = '';
  error.value = '';
});

async function submit() {
  if (saving.value || !props.exts.length) return;
  saving.value = true;
  error.value = '';
  try {
    const r = await api.adoptExts(
      props.exts,
      role.value as AssetRole,
      props.exts.length === 1 ? label.value.trim() || null : null,
    );
    emit('adopted', r);
    open.value = false;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.adopt {
  width: min(440px, 92vw);
}
.adopt-title {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 700;
}
.adopt-desc {
  margin: 0 0 12px;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.6;
}
.adopt-exts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 96px;
  overflow: auto;
}
.adopt-exts code {
  padding: 2px 6px;
  border-radius: var(--r-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
}
.adopt-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 12px;
}
.adopt-field > span {
  color: var(--text-2);
  font-size: 12px;
}
.adopt-field :deep(.ui-select-trigger) {
  width: 100%;
}
.adopt-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}
</style>
