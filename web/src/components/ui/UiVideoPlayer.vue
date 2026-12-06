<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="ui-dialog-overlay" />
      <DialogContent class="ui-dialog-content vp" @open-auto-focus="focusVideo">
        <header class="vp-head">
          <div class="vp-heading">
            <DialogTitle class="vp-title">{{ title || '视频' }}</DialogTitle>
            <DialogDescription class="vp-sub">{{ subtitle || '视频播放' }}</DialogDescription>
          </div>
          <DialogClose as-child>
            <UiIconButton label="关闭（Esc）" ghost>
              <IconX />
            </UiIconButton>
          </DialogClose>
        </header>

        <div class="vp-stage">
          <video
            ref="videoEl"
            class="vp-video"
            :src="src"
            controls
            autoplay
            playsinline
            preload="metadata"
            @loadedmetadata="videoError = false"
            @error="videoError = true"
          ></video>
          <div v-if="videoError" class="vp-error" role="status">
            <IconWarningCircle class="vp-error-ico" />
            <p class="vp-error-t">这个视频无法在应用内播放</p>
            <p class="vp-error-d">格式或编码可能不受支持；可以用系统默认程序打开。</p>
          </div>
        </div>

        <footer v-if="$slots.actions" class="vp-foot">
          <div class="vp-actions"><slot name="actions" /></div>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';
import IconWarningCircle from '~icons/ph/warning-circle';
import IconX from '~icons/ph/x';
import UiIconButton from './UiIconButton.vue';

const props = withDefaults(
  defineProps<{
    /** 视频地址，通常是 /media/<assetId> */
    src: string;
    /** 弹窗标题，通常是文件名 */
    title: string;
    /** 标题下方的说明，例如「作品名 · 视频 · 12 MB」 */
    subtitle?: string;
  }>(),
  { subtitle: '' },
);

const open = defineModel<boolean>('open', { default: false });

const videoEl = ref<HTMLVideoElement | null>(null);
const videoError = ref(false);

watch(open, (v) => {
  if (v) videoError.value = false;
  else videoEl.value?.pause();
});
watch(
  () => props.src,
  () => (videoError.value = false),
);

/** 焦点落在视频上：空格是播放/暂停，不会像聚焦关闭按钮那样一按就关 */
async function focusVideo() {
  await nextTick();
  videoEl.value?.focus({ preventScroll: true });
}
</script>

<style scoped>
/* DialogContent 由 reka 传送到 body，节点仍属于本组件，scoped 样式有效 */
.vp {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(960px, 92vw);
  padding: 14px 16px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface-overlay);
  box-shadow: var(--elev-3);
}

.vp-head {
  flex: none;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-width: 0;
}

.vp-heading {
  flex: 1;
  min-width: 0;
}

.vp-title {
  margin: 0;
  color: var(--text);
  font-size: var(--fs-lg);
  font-weight: var(--fw-semibold);
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.vp-sub {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: var(--fs-xs);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

/* 黑底舞台：视频按原始比例居中，竖屏也不拉变形 */
.vp-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  overflow: hidden;
  border-radius: var(--r-md);
  background: #000;
}

.vp-video {
  display: block;
  width: 100%;
  max-height: 72vh;
  background: #000;
  object-fit: contain;
}

.vp-error {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 24px;
  background: color-mix(in srgb, var(--scrim) 86%, transparent);
  color: var(--scrim-ink);
  text-align: center;
}

.vp-error-ico {
  width: 28px;
  height: 28px;
  margin-bottom: 2px;
  opacity: 0.9;
}

.vp-error-t {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: var(--fw-semibold);
}

.vp-error-d {
  margin: 0;
  max-width: 420px;
  color: color-mix(in srgb, var(--scrim-ink) 72%, transparent);
  font-size: var(--fs-xs);
  line-height: 1.6;
}

.vp-foot {
  flex: none;
  display: flex;
  justify-content: flex-end;
}

.vp-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

@media (max-width: 640px) {
  .vp {
    width: 94vw;
    padding: 12px;
  }

  .vp-video {
    max-height: 64vh;
  }
}
</style>
