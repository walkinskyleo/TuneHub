<script setup lang="ts">
import { computed } from 'vue';
import type { FsEntry } from '../../api';
import { playAudio, playVideo, previewImage, previewText } from '../../control';
import { fmtSize } from '../../utils';
import IconCopy from '~icons/ph/copy';
import IconFile from '~icons/ph/file';
import IconFilmStrip from '~icons/ph/film-strip';
import IconFolderOpen from '~icons/ph/folder-open';
import IconImage from '~icons/ph/image';
import IconNotebook from '~icons/ph/notebook';
import IconPlayFill from '~icons/ph/play-fill';

const props = defineProps<{ file: FsEntry; parentPath?: string }>();
const emit = defineEmits<{ reveal: []; copy: [] }>();

const extLabel = computed(() => {
  const ext = props.file.ext.replace(/^\./, '').toUpperCase();
  return ext || '无扩展名';
});

const mtimeText = computed(() => {
  const date = new Date(props.file.mtime);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('zh-CN', { hour12: false });
});

/**
 * 文件角色 → 能做什么。角色由服务端按类型字典判定，这里只决定按钮文案；
 * 真正的播放 / 预览 / 进文本页统一走 control/open。
 */
const kind = computed<'audio' | 'video' | 'image' | 'text' | null>(() => {
  const role = props.file.role;
  if (role === 'audio') return 'audio';
  if (role === 'video') return 'video';
  if (role === 'cover' || role === 'image' || role === 'auth') return 'image';
  if (role === 'lyric' || role === 'note') return 'text';
  return null;
});
</script>

<template>
  <div class="file-detail">
    <header class="fd-head">
      <span class="fd-ico" aria-hidden="true"><IconFile /></span>
      <div class="fd-title">
        <h1>{{ file.name }}</h1>
        <p class="fd-path" :title="file.path">{{ file.path }}</p>
      </div>
    </header>

    <dl class="fd-grid">
      <div class="fd-field">
        <dt>类型</dt>
        <dd>{{ extLabel }}</dd>
      </div>
      <div class="fd-field">
        <dt>大小</dt>
        <dd>{{ fmtSize(file.size) }}</dd>
      </div>
      <div class="fd-field">
        <dt>修改时间</dt>
        <dd>{{ mtimeText }}</dd>
      </div>
      <div class="fd-field fd-field--path">
        <dt>所在目录</dt>
        <dd :title="parentPath">{{ parentPath || '—' }}</dd>
      </div>
    </dl>

    <div class="fd-actions">
      <button
        v-if="kind === 'audio'"
        class="ui-btn ui-btn--primary"
        title="在应用内播放"
        @click="playAudio({ path: file.path })"
      >
        <IconPlayFill class="fd-btn-ico" />
        播放
      </button>
      <button
        v-else-if="kind === 'video'"
        class="ui-btn ui-btn--primary"
        title="在应用内播放视频"
        @click="playVideo({ path: file.path })"
      >
        <IconFilmStrip class="fd-btn-ico" />
        播放视频
      </button>
      <button
        v-else-if="kind === 'image'"
        class="ui-btn"
        title="在应用内预览图片"
        @click="previewImage({ path: file.path })"
      >
        <IconImage class="fd-btn-ico" />
        预览图片
      </button>
      <button
        v-else-if="kind === 'text'"
        class="ui-btn"
        title="在应用内查看文本内容"
        @click="previewText({ path: file.path })"
      >
        <IconNotebook class="fd-btn-ico" />
        查看文本
      </button>

      <button class="ui-btn" :disabled="!parentPath" @click="emit('reveal')">
        <IconFolderOpen class="fd-btn-ico" />
        打开本地文件夹
      </button>
      <button class="ui-btn" @click="emit('copy')">
        <IconCopy class="fd-btn-ico" />
        复制路径
      </button>
    </div>
  </div>
</template>

<style scoped>
.file-detail {
  display: flex;
  flex-direction: column;
  gap: 18px;
  height: 100%;
  min-height: 0;
  padding: 20px;
  overflow: auto;
}

.fd-head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  min-width: 0;
}

.fd-ico {
  display: grid;
  flex: none;
  place-items: center;
  width: 42px;
  height: 42px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 20px;
}

.fd-title {
  min-width: 0;
}

.fd-title h1 {
  margin: 0;
  color: var(--text);
  font-size: var(--fs-title);
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.fd-path {
  margin: 4px 0 0;
  color: var(--text-3);
  font-size: var(--fs-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.fd-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 1px;
  margin: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--border);
}

.fd-field {
  min-width: 0;
  padding: 10px 12px;
  background: var(--surface);
}

.fd-field--path {
  grid-column: 1 / -1;
}

.fd-field dt {
  color: var(--text-3);
  font-size: var(--fs-xs);
}

.fd-field dd {
  margin: 4px 0 0;
  color: var(--text);
  font-size: var(--fs-sm);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.fd-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.fd-btn-ico {
  margin-right: 5px;
  font-size: 14px;
  vertical-align: -2px;
}

@media (max-width: 720px) {
  .fd-grid {
    grid-template-columns: 1fr;
  }
}
</style>
