import { ref } from 'vue';
import type { LayoutRegion, LayoutVisible } from '../components/layout/LayoutMain.vue';

/**
 * 主框架各分区的显隐：顶栏「查看」菜单、三个开关按钮、快捷键、命令层共用这一份。
 * 右栏与面板默认收起。
 */
export const layout = ref<LayoutVisible>({ right: false, panel: false });

export function setLayout(next: LayoutVisible) {
  layout.value = { ...next };
}

export function isRegionOn(region: LayoutRegion): boolean {
  return layout.value[region] !== false;
}

export function setRegion(region: LayoutRegion, on: boolean) {
  layout.value = { ...layout.value, [region]: on };
}

export function toggleRegion(region: LayoutRegion) {
  setRegion(region, !isRegionOn(region));
}

/** 禅模式：收起所有侧栏，只留内容区；退出时恢复进来之前的显隐 */
let zenSaved: Pick<LayoutVisible, 'left' | 'right' | 'panel'> | null = null;

export function toggleZen() {
  if (zenSaved) {
    layout.value = { ...layout.value, ...zenSaved };
    zenSaved = null;
    return;
  }
  zenSaved = { left: layout.value.left, right: layout.value.right, panel: layout.value.panel };
  layout.value = { ...layout.value, left: false, right: false, panel: false };
}
