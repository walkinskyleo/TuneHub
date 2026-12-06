<template>
  <div class="tools" role="toolbar" aria-label="工具栏">
    <div
      v-for="seg in SEGMENTS"
      :key="seg.key"
      class="tools-seg"
      :class="`tools-seg--${seg.key}`"
    >
      <template v-for="(group, gi) in seg.groups" :key="gi">
        <span v-if="gi > 0" class="tools-divider" aria-hidden="true" />
        <div class="tools-group">
          <template v-for="(item, ii) in group" :key="ii">
            <span v-if="item.type === 'divider'" class="tools-divider" aria-hidden="true" />

            <div v-else-if="item.type === 'select'" class="tools-field">
              <UiSelect
                size="xs"
                :model-value="selectValues[item.key]"
                :options="item.options"
                :aria-label="item.label"
                @update:model-value="selectValues[item.key] = $event"
              >
                <template #default="{ option }">
                  <span class="tools-select-label">{{ item.label }}</span>
                  <span class="tools-select-value">{{ option?.label }}</span>
                </template>
              </UiSelect>
            </div>

            <UiTooltip v-else :text="item.label">
              <UiIconButton
                :label="item.label"
                size="sm"
                ghost
                :title="false"
                :active="isActive(item)"
                :disabled="isDisabled(item)"
                @click="runItem(item)"
              >
                <component :is="item.icon" />
              </UiIconButton>
            </UiTooltip>
          </template>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, type Component } from 'vue';
import IconCursor from '~icons/ph/cursor';
import IconSelection from '~icons/ph/selection-plus';
import IconHand from '~icons/ph/hand';
import IconTag from '~icons/ph/tag';
import IconPencil from '~icons/ph/pencil-simple';
import IconCopy from '~icons/ph/copy';
import IconTrash from '~icons/ph/trash';
import IconGrid from '~icons/ph/squares-four';
import IconList from '~icons/ph/list-dashes';
import IconImage from '~icons/ph/image';
import IconZen from '~icons/ph/butterfly';
import IconFullscreen from '~icons/ph/corners-out';
import UiIconButton from '../ui/UiIconButton.vue';
import UiSelect from '../ui/UiSelect.vue';
import UiTooltip from '../ui/UiTooltip.vue';
import { formatKeybinding, getCommand, runCommand, toggleZen } from '../../control';

interface ToolbarButton {
  type: 'button';
  icon: Component;
  /** 按钮说明，同时作为 tooltip / aria-label */
  label: string;
  /** 命令 id：可用性、勾选态自动跟随命令层 */
  command?: string;
  /** 没有命令时直接执行 */
  run?: () => void;
  /** 需要常驻高亮的开关（例如布局开关） */
  active?: () => boolean;
}

interface ToolbarSelect {
  type: 'select';
  /** 下拉前面的小标题（占位） */
  label: string;
  /** selectValues 里的键 */
  key: string;
  options: { value: string; label: string }[];
}

interface ToolbarDivider {
  type: 'divider';
}

type ToolbarItem = ToolbarButton | ToolbarSelect | ToolbarDivider;

interface ToolbarSegment {
  key: 'left' | 'center' | 'right';
  groups: ToolbarItem[][];
}

const SORT_OPTIONS = [
  { value: 'updated', label: '最近更新' },
  { value: 'name', label: '名称' },
  { value: 'created', label: '创建时间' },
  { value: 'assets', label: '资产数量' },
];
const FILTER_OPTIONS = [
  { value: 'all', label: '全部' },
  { value: 'noartist', label: '未署艺人' },
  { value: 'tagged', label: '有标签' },
  { value: 'nocover', label: '缺封面' },
];
const GROUP_OPTIONS = [
  { value: 'none', label: '不分组' },
  { value: 'artist', label: '艺人' },
  { value: 'class', label: '分类' },
];

/** 占位下拉的当前值；接入真实筛选时改成 store / 页面状态 */
const selectValues = reactive<Record<string, string>>({
  sort: 'updated',
  filter: 'all',
  group: 'none',
});

const activeTool = ref<'pointer' | 'range' | 'hand'>('pointer');
const viewMode = ref<'grid' | 'list'>('grid');
const showCover = ref(true);

const noop = () => {};

/**
 * 工具条内容：分左 / 中 / 右三段，中段始终居中。
 * 下面都是占位，正式放什么以后改这里；每组之间自动画一条分隔线。
 */
const SEGMENTS: ToolbarSegment[] = [
  {
    key: 'left',
    groups: [
      [
        { type: 'select', label: '排序', key: 'sort', options: SORT_OPTIONS },
        { type: 'select', label: '筛选', key: 'filter', options: FILTER_OPTIONS },
        { type: 'select', label: '分组', key: 'group', options: GROUP_OPTIONS },
      ],
    ],
  },
  {
    key: 'center',
    groups: [
      [
        {
          type: 'button',
          icon: IconCursor,
          label: '指针',
          active: () => activeTool.value === 'pointer',
          run: () => {
            activeTool.value = 'pointer';
          },
        },
        {
          type: 'button',
          icon: IconSelection,
          label: '范围选择',
          active: () => activeTool.value === 'range',
          run: () => {
            activeTool.value = 'range';
          },
        },
        {
          type: 'button',
          icon: IconHand,
          label: '抓手',
          active: () => activeTool.value === 'hand',
          run: () => {
            activeTool.value = 'hand';
          },
        },
      ],
      [
        { type: 'button', icon: IconTag, label: '标签', run: noop },
        { type: 'button', icon: IconPencil, label: '编辑', run: noop },
        { type: 'button', icon: IconCopy, label: '复制', run: noop },
        { type: 'button', icon: IconTrash, label: '删除', run: noop },
      ],
      [
        {
          type: 'button',
          icon: IconGrid,
          label: '网格',
          active: () => viewMode.value === 'grid',
          run: () => {
            viewMode.value = 'grid';
          },
        },
        {
          type: 'button',
          icon: IconList,
          label: '列表',
          active: () => viewMode.value === 'list',
          run: () => {
            viewMode.value = 'list';
          },
        },
        {
          type: 'button',
          icon: IconImage,
          label: '封面',
          active: () => showCover.value,
          run: () => {
            showCover.value = !showCover.value;
          },
        },
      ],
    ],
  },
  {
    key: 'right',
    groups: [
      [
        {
          type: 'button',
          icon: IconZen,
          label: `禅模式（隐藏工具栏与侧栏，${formatKeybinding('mod+shift+z')}）`,
          run: () => toggleZen(),
        },
        {
          type: 'button',
          icon: IconFullscreen,
          label: `全屏（${formatKeybinding('f11')}）`,
          command: 'layout.fullscreen',
        },
      ],
    ],
  },
];

function isDisabled(item: ToolbarButton): boolean {
  if (!item.command) return false;
  const cmd = getCommand(item.command);
  if (!cmd) return true;
  return cmd.enabled ? !cmd.enabled() : false;
}

function isActive(item: ToolbarButton): boolean {
  if (item.active) return item.active();
  const cmd = item.command ? getCommand(item.command) : undefined;
  return cmd?.checked ? cmd.checked() : false;
}

function runItem(item: ToolbarButton) {
  if (item.command) runCommand(item.command);
  else item.run?.();
}
</script>

<style scoped>
/* 三段式：两侧等宽 1fr，中段按内容宽度自动居中 */
.tools {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  height: var(--h-md);
  padding: 0 5px;
  min-width: 0;
}
.tools-seg {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  padding: 3px 0;
}
/* 两侧段填满各自列；内容超出时只在本段内横滚，中段不受影响 */
.tools-seg--left,
.tools-seg--right {
  width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}
.tools-seg--left::-webkit-scrollbar,
.tools-seg--right::-webkit-scrollbar {
  display: none;
}
.tools-seg--left {
  justify-content: flex-start;
  padding-left: 3px;
}
.tools-seg--center {
  justify-content: center;
  flex: none;
}
.tools-seg--right {
  justify-content: flex-end;
  padding-right: 3px;
}
.tools-group {
  display: flex;
  flex: none;
  align-items: center;
  gap: 2px;
}
/* 占位下拉：去掉胶囊边框，靠 hover 底色区分 */
.tools-field {
  display: flex;
  flex: none;
  align-items: center;
}
.tools-field :deep(.ui-select-trigger) {
  border-color: transparent;
  background: transparent;
}
.tools-field :deep(.ui-select-trigger:hover:not(:disabled):not([data-disabled])) {
  background: var(--surface-3);
  color: var(--text);
}
.tools-field :deep(.ui-select-value) {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.tools-field :deep(.ui-select-icon) {
  font-size: 10px;
}
.tools-select-label {
  color: var(--text-3);
}
.tools-select-value {
  color: var(--text);
}
/* 分组之间只用一根短细线，不画整条分割线 */
.tools-divider {
  flex: none;
  width: 1px;
  height: 14px;
  margin: 0 6px;
  background: var(--border);
}
.tools :deep(.ui-icon-btn--ghost:hover) {
  background: var(--surface-3);
}
</style>
