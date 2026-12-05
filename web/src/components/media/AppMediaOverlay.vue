<template>
  <!-- 视频：全应用只有这一个播放器浮层 -->
  <UiVideoPlayer
    :open="videoOpen"
    :src="videoView?.src ?? ''"
    :title="videoView?.title ?? ''"
    :subtitle="videoView?.subtitle ?? ''"
    @update:open="(open) => !open && closeVideo()"
  >
    <template v-if="videoView?.assetId != null" #actions>
      <UiButton size="sm" @click="openVideoExternally">
        <IconArrowSquareOut />用系统默认程序打开
      </UiButton>
    </template>
  </UiVideoPlayer>

  <!-- 图片：页面把动作按钮塞进 items[].actions -->
  <UiImagePreview
    :open="imagesOpen"
    :index="imageIndex"
    :items="imageView?.items ?? []"
    @update:open="(open) => !open && closeImages()"
    @update:index="(index) => setImageIndex(index)"
  >
    <template #actions="{ item }">
      <button
        v-for="(action, i) in (item as OverlayImage).actions ?? []"
        :key="i"
        type="button"
        class="ipp-btn"
        :disabled="action.disabled"
        @click="action.run()"
      >
        {{ action.label }}
      </button>
    </template>
  </UiImagePreview>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import IconArrowSquareOut from '~icons/ph/arrow-square-out';
import UiButton from '../ui/UiButton.vue';
import UiVideoPlayer from '../ui/UiVideoPlayer.vue';
import UiImagePreview from '../ui/UiImagePreview.vue';
import { openWithDefaultApp } from '../../control';
import {
  closeImages,
  closeVideo,
  imageView,
  videoView,
} from '../../stores/mediaOverlay';
import type { OverlayImage } from '../../types/media';

/** 浮层的开关直接映射到 store，页面只负责「打开」 */
const videoOpen = computed({
  get: () => videoView.value !== null,
  set: (open: boolean) => {
    if (!open) closeVideo();
  },
});

const imagesOpen = computed({
  get: () => imageView.value !== null,
  set: (open: boolean) => {
    if (!open) closeImages();
  },
});

const imageIndex = computed({
  get: () => imageView.value?.index ?? 0,
  set: (index: number) => {
    if (imageView.value) imageView.value = { ...imageView.value, index };
  },
});

function setImageIndex(index: number) {
  imageIndex.value = index;
}

function openVideoExternally() {
  const id = videoView.value?.assetId;
  closeVideo();
  if (id != null) void openWithDefaultApp(id);
}
</script>
