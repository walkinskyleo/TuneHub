<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import IconPlus from '~icons/ph/plus';
import IconTrash from '~icons/ph/trash';
import { api, type ScanRule } from '../../api';
import { pushToast } from '../../stores/toast';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiHint from '../../components/ui/UiHint.vue';
import UiIconButton from '../../components/ui/UiIconButton.vue';
import UiInput from '../../components/ui/UiInput.vue';

const rules = ref<ScanRule[]>([]);
const newExt = ref('');
const newGlob = ref('');
const busy = ref(false);
const err = ref('');

const extRules = computed(() => rules.value.filter((r) => r.kind === 'exclude_ext'));
const globRules = computed(() => rules.value.filter((r) => r.kind === 'ignore_glob'));

async function load() {
  try {
    rules.value = (await api.scanRules()).items;
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
  }
}

async function run(fn: () => Promise<unknown>, ok?: string) {
  if (busy.value) return;
  busy.value = true;
  err.value = '';
  try {
    await fn();
    await load();
    if (ok) pushToast(ok, 'success');
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
    pushToast(err.value, 'error');
  } finally {
    busy.value = false;
  }
}

function addExt() {
  const raw = newExt.value.trim();
  if (!raw) return;
  const pattern = raw.startsWith('.') ? raw.toLowerCase() : `.${raw.toLowerCase()}`;
  void run(async () => {
    await api.createScanRule({ kind: 'exclude_ext', pattern });
    newExt.value = '';
  }, '规则已添加');
}

function addGlob() {
  const pattern = newGlob.value.trim();
  if (!pattern) return;
  void run(async () => {
    await api.createScanRule({ kind: 'ignore_glob', pattern });
    newGlob.value = '';
  }, '规则已添加');
}

function toggle(r: ScanRule, enabled: boolean | 'indeterminate') {
  void run(() => api.updateScanRule(r.id, { enabled: enabled === true }), '规则已更新');
}

function remove(r: ScanRule) {
  if (!window.confirm(`删除规则「${r.pattern}」？`)) return;
  void run(() => api.deleteScanRule(r.id), '规则已删除');
}

onMounted(load);
</script>

<template>
  <div class="scan-rules">
    <p v-if="err" class="ui-err">{{ err }}</p>

    <section class="rule-block">
      <header>
        <h3>不索引扩展名</h3>
        <span>扫描时跳过这些扩展名；填 .tmp 或 tmp 都可以。</span>
      </header>
      <div v-for="r in extRules" :key="r.id" class="rule-row">
        <UiCheckbox
          size="sm"
          :model-value="r.enabled"
          :aria-label="`启用 ${r.pattern}`"
          @update:model-value="(v) => toggle(r, v)"
        />
        <code>{{ r.pattern }}</code>
        <UiIconButton label="删除规则" size="sm" ghost :disabled="busy" @click="remove(r)">
          <IconTrash />
        </UiIconButton>
      </div>
      <form class="rule-form" @submit.prevent="addExt">
        <UiInput v-model="newExt" size="sm" placeholder="如 .tmp / .bak" />
        <UiButton size="sm" variant="ghost" type="submit" :disabled="busy || !newExt.trim()">
          <IconPlus /> 添加
        </UiButton>
      </form>
    </section>

    <section class="rule-block">
      <header>
        <h3>忽略目录 glob</h3>
        <span>支持 *、**、?；不含 / 的模式匹配任意一段目录名，如 cache、*.tmp、**/临时/**。</span>
      </header>
      <div v-for="r in globRules" :key="r.id" class="rule-row">
        <UiCheckbox
          size="sm"
          :model-value="r.enabled"
          :aria-label="`启用 ${r.pattern}`"
          @update:model-value="(v) => toggle(r, v)"
        />
        <code>{{ r.pattern }}</code>
        <UiIconButton label="删除规则" size="sm" ghost :disabled="busy" @click="remove(r)">
          <IconTrash />
        </UiIconButton>
      </div>
      <form class="rule-form" @submit.prevent="addGlob">
        <UiInput v-model="newGlob" size="sm" placeholder="如 cache / **/临时/**" />
        <UiButton size="sm" variant="ghost" type="submit" :disabled="busy || !newGlob.trim()">
          <IconPlus /> 添加
        </UiButton>
      </form>
    </section>

    <UiHint>
      规则只影响下一次索引：修改后到「文件夹 → 扫描」执行一次增量/全量。
      目录忽略是扫描级规则；单个目录的忽略入口暂时关闭，历史上已忽略的目录可在文件夹行菜单里恢复。
    </UiHint>
  </div>
</template>

<style scoped>
.scan-rules { display: flex; flex-direction: column; gap: 18px; }
.rule-block { display: flex; flex-direction: column; gap: 6px; }
.rule-block header h3 { margin: 0 0 3px; font-size: var(--fs-md); }
.rule-block header span { color: var(--text-3); font-size: var(--fs-sm); }
.rule-row {
  display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 2px 8px;
  border-radius: var(--r-sm); background: var(--surface);
}
.rule-row code { flex: 1; color: var(--text-2); font-size: var(--fs-sm); }
.rule-form { display: flex; align-items: center; gap: 8px; max-width: 520px; }
.rule-form :deep(.ui-input) { flex: 1; }
</style>
