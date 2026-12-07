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

  <!-- 文本：应用级查看器，只读预览正文，不离开当前页面 -->
  <UiTextViewer
    :open="textOpen"
    :title="textView?.title ?? ''"
    :subtitle="textView?.subtitle ?? ''"
    :path="textView?.path ?? ''"
    :content="textView?.content ?? ''"
    @update:open="(open) => !open && closeText()"
  >
    <template #actions>
      <button v-if="textView" type="button" class="ui-btn ui-btn--sm" @click="openInTextLibrary">
        <IconNotebook />在文本库打开
      </button>
    </template>
  </UiTextViewer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import IconArrowSquareOut from '~icons/ph/arrow-square-out';
import IconNotebook from '~icons/ph/notebook';
import UiButton from '../ui/UiButton.vue';
import UiVideoPlayer from '../ui/UiVideoPlayer.vue';
import UiImagePreview from '../ui/UiImagePreview.vue';
import UiTextViewer from '../ui/UiTextViewer.vue';
import { openTextLibrary, openWithDefaultApp } from '../../control';
import {
  closeImages,
  closeText,
  closeVideo,
  imageView,
  textView,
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

const textOpen = computed({
  get: () => textView.value !== null,
  set: (open: boolean) => {
    if (!open) closeText();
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

/** 查看器的「在文本库打开」：关掉浮层，进入文本页并定位到这条 */
function openInTextLibrary() {
  const id = textView.value?.id;
  closeText();
  if (id != null) void openTextLibrary({ id });
}
</script>
