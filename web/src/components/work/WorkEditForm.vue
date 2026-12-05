<template>
  <form class="edit-panel" @submit.prevent="submit">
    <div class="edit-head">
      <h2 class="edit-title">编辑信息</h2>
      <p class="edit-hint">留空＝未填；分类留空会恢复文件夹分类；改过的字段重新扫描不会被覆盖。</p>
    </div>
    <div class="edit-grid">
      <label class="field">
        <span class="field-label">标题</span>
        <UiInput v-model="title" placeholder="作品名" />
      </label>
      <label class="field">
        <span class="field-label">艺人</span>
        <UiInputMenu
          v-model="artist"
          :options="artists"
          :maxlength="200"
          placeholder="留空表示未填"
          aria-label="艺人"
        />
        <span class="field-hint">
          新名字会自动加入；可在
          <router-link to="/settings/artists" class="link">设置 → 艺人</router-link>
          管理
        </span>
      </label>
    </div>
    <p class="err" v-if="error">{{ error }}</p>
    <div class="edit-foot">
      <UiButton variant="ghost" @click="cancel">取消</UiButton>
      <UiButton variant="primary" type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存' }}</UiButton>
    </div>
  </form>
</template>

<script setup lang="ts">
import UiButton from '../ui/UiButton.vue';
import UiInput from '../ui/UiInput.vue';
import UiInputMenu from '../ui/UiInputMenu.vue';

/**
 * 作品信息编辑面板：只负责表单呈现与 v-model 回传。
 * 表单值、保存请求、错误文案都留在详情页，保存 / 取消通过事件交给页面处理。
 */
const title = defineModel<string>('title', { required: true });
const artist = defineModel<string>('artist', { required: true });

defineProps<{
  artists: string[];
  saving: boolean;
  error: string;
}>();

const emit = defineEmits<{
  cancel: [];
  submit: [];
}>();

function cancel() {
  emit('cancel');
}
function submit() {
  emit('submit');
}
</script>

<style scoped>
/* ---------- 编辑面板 ---------- */
.edit-panel {
  box-sizing: border-box;
  width: 100%;
  max-width: var(--work-max);
  margin-inline: auto;
  padding: 16px clamp(16px, 2cqi, 20px);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface);
  box-shadow: var(--elev-1);
}
.edit-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.edit-title {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: var(--fw-bold);
}
.edit-hint {
  margin: 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.edit-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.field-label {
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.field-hint {
  color: var(--text-3);
  font-size: 11px;
  line-height: 1.5;
  opacity: 0.85;
}
.err {
  margin: 10px 0 0;
  color: var(--danger);
  font-size: var(--fs-xs);
}
.edit-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}

@container (max-width: 560px) {
  .edit-grid { grid-template-columns: 1fr; }
}
</style>
