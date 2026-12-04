<template>
  <div class="ft" :aria-busy="loading">
    <div class="ft-bar">
      <div class="stats">
        <UiBadge pill>{{ list.items.length }} 种类型</UiBadge>
        <UiBadge pill>{{ totalFiles }} 个文件</UiBadge>
        <UiBadge pill>{{ fmtSize(totalBytes) }}</UiBadge>
        <UiBadge pill :tone="list.unknown.length ? 'warn' : 'default'">{{ list.unknown.length }} 个未登记</UiBadge>
      </div>
      <div class="ft-filter">
        <UiSearchInput v-model="q" size="sm" placeholder="筛选扩展名 / 中文名 / 角色" />
      </div>
    </div>

    <div v-if="!loading && list.unknown.length" class="unknown">
      <div class="uh">
        <IconWarn />
        库里有 {{ list.unknown.length }} 个字典中不存在的扩展名，收录后即可参与资产归类与统计
      </div>
      <ul class="ul">
        <li v-for="u in list.unknown" :key="u.ext">
          <code>{{ u.ext }}</code>
          <span class="ui-dim">{{ u.fileCount }} 个 · {{ fmtSize(u.bytes) }}</span>
          <UiButton size="xs" @click="openAdopt(u.ext)">收录</UiButton>
        </li>
      </ul>
      <div>
        <UiButton size="xs" variant="primary" @click="openAdoptAll">全部收录…</UiButton>
      </div>
    </div>

    <p v-if="err" class="ui-err">{{ err }}</p>

    <ScrollArea class="tablewrap" axis="both">
      <table class="ui-table">
        <thead>
          <tr>
            <th>扩展名</th>
            <th>中文名</th>
            <th>角色</th>
            <th class="center">可播放</th>
            <th class="center">可编辑</th>
            <th class="center">忽略</th>
            <th class="num">文件数</th>
            <th class="num">占用</th>
            <th class="center">来源</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="t in filtered" :key="t.ext">
            <tr :class="{ off: t.enabled === 0, zero: t.fileCount === 0 }">
              <td><code class="ext">{{ t.ext }}</code></td>
              <td>
                <input
                  class="ui-input ui-input--xs cell-input"
                  :value="t.label ?? ''"
                  @change="onLabel(t, $event)"
                />
              </td>
              <td class="role">{{ roleLabel(t.role) }}</td>
              <td class="center">
                <span class="ro-flag" :class="{ on: t.playable === 1 }">{{ t.playable === 1 ? '是' : '—' }}</span>
              </td>
              <td class="center">
                <span class="ro-flag" :class="{ on: t.editable === 1 }">{{ t.editable === 1 ? '是' : '—' }}</span>
              </td>
              <td class="center">
                <UiCheckbox
                  size="sm"
                  :model-value="t.enabled === 0"
                  @update:model-value="(v) => setIgnore(t, v)"
                />
              </td>
              <td class="num">{{ t.fileCount }}</td>
              <td class="num">{{ fmtSize(t.bytes) }}</td>
              <td class="center">
                <UiBadge :tone="t.builtin ? 'default' : 'accent'" plain>{{ srcLabel(t) }}</UiBadge>
              </td>
              <td class="center acts">
                <UiButton v-if="t.builtin" size="xs" variant="ghost" @click="reset(t)">恢复默认</UiButton>
                <UiButton v-else size="xs" variant="danger" @click="remove(t)">删除</UiButton>
                <UiButton size="xs" variant="ghost" @click="expanded = expanded === t.ext ? null : t.ext">
                  {{ expanded === t.ext ? '收起' : '更多' }}
                </UiButton>
              </td>
            </tr>
            <tr v-if="expanded === t.ext" class="more">
              <td colspan="10">
                <div class="more-in">
                  <span>
                    <span class="ui-dim">MIME</span>
                    <code class="ro-value">{{ t.mime || '—' }}</code>
                  </span>
                  <span>
                    <span class="ui-dim">图标名</span>
                    <code class="ro-value">{{ t.icon || '—' }}</code>
                  </span>
                  <span class="ui-dim">MIME 与图标名由系统字典维护；图标名为 Phosphor 名称，仅登记，界面展示暂未使用。</span>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </ScrollArea>

    <UiHint>
      只有「中文名」和「忽略」可以改；扩展名、角色、可播放、可编辑、MIME、图标名由系统字典维护，避免改坏资产类型或媒体类型。
      新扩展名在「未登记」里收录时选择角色并补中文名，收录后角色锁定；「忽略」= 扫描时跳过该扩展名（内置的缓存/预设类默认忽略）。把带文件的音频类型设为忽略会二次确认；改动即时保存，重新扫描后生效。
    </UiHint>

    <AdoptExtDialog v-model:open="adoptOpen" :exts="adoptExts" @adopted="onAdopted" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import IconWarn from '~icons/ph/warning-circle';
import { api, type ExtType, type ExtTypeList, type ExtTypePatch } from '../../api';
import { fmtSize, roleLabel } from '../../utils';
import AdoptExtDialog from './AdoptExtDialog.vue';
import UiBadge from '../../components/ui/UiBadge.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiHint from '../../components/ui/UiHint.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';

const list = ref<ExtTypeList>({ items: [], unknown: [] });
const loading = ref(true);
const q = ref('');
const err = ref('');
const expanded = ref<string | null>(null);
const adoptOpen = ref(false);
const adoptExts = ref<string[]>([]);

const totalFiles = computed(() => list.value.items.reduce((s, t) => s + t.fileCount, 0));
const totalBytes = computed(() => list.value.items.reduce((s, t) => s + t.bytes, 0));

function srcLabel(t: ExtType) {
  if (!t.builtin) return '自定义';
  return t.source === 'builtin' ? '内置' : '内置·已改';
}

const filtered = computed(() => {
  const k = q.value.trim().toLowerCase();
  if (!k) return list.value.items;
  return list.value.items.filter(
    (t) =>
      t.ext.includes(k) ||
      (t.label ?? '').toLowerCase().includes(k) ||
      roleLabel(t.role).includes(k) ||
      t.role.includes(k),
  );
});

async function load(showLoading = true) {
  if (showLoading) loading.value = true;
  err.value = '';
  try {
    list.value = await api.extTypes();
  } catch (e) {
    err.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
onMounted(() => {
  void load();
});

async function save(t: ExtType, patch: ExtTypePatch) {
  try {
    const r = await api.saveExtType(t.ext, patch);
    // 保留本地字段：PUT 只回传数据库列（不含 builtin / 文件数 / 占用）
    if (r?.item) Object.assign(t, { ...r.item, builtin: t.builtin, fileCount: t.fileCount, bytes: t.bytes });
  } catch (e) {
    err.value = (e as Error).message;
  }
}

function onLabel(t: ExtType, ev: Event) {
  const v = (ev.target as HTMLInputElement).value.trim();
  void save(t, { label: v || null });
}

async function setIgnore(t: ExtType, v: unknown) {
  const on = v === true;
  if (on && t.role === 'audio' && t.fileCount > 0) {
    const ok = window.confirm(`「${t.ext}」有 ${t.fileCount} 个音频文件，设为忽略后重新扫描将不再收录它们。继续？`);
    if (!ok) return;
  }
  await save(t, { enabled: !on });
}

function openAdopt(ext: string) {
  adoptExts.value = [ext];
  adoptOpen.value = true;
}

function openAdoptAll() {
  adoptExts.value = list.value.unknown.map((u) => u.ext);
  adoptOpen.value = true;
}

async function onAdopted(r: { ok: boolean; updated: number }) {
  if (r.updated) await load(false);
}

async function reset(t: ExtType) {
  try {
    await api.deleteExtType(t.ext);
    await load(false);
  } catch (e) {
    err.value = (e as Error).message;
  }
}

async function remove(t: ExtType) {
  if (!window.confirm(`从字典删除「${t.ext}」？删除后它会重新回到「未登记」。`)) return;
  try {
    await api.deleteExtType(t.ext);
    await load(false);
  } catch (e) {
    err.value = (e as Error).message;
  }
}
</script>

<style scoped>
.ft {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  min-height: 320px;
}
.ft-bar {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  flex-wrap: wrap;
  justify-content: space-between;
}
.stats {
  display: flex;
  gap: var(--sp-2);
  flex-wrap: wrap;
}
.ft-filter {
  width: min(280px, 100%);
}
.unknown {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-3);
  border: 1px dashed color-mix(in srgb, var(--warn) 45%, transparent);
  border-radius: var(--r-lg);
  background: var(--warn-weak);
}
.uh {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--warn);
  font-size: var(--fs-sm);
  font-weight: var(--fw-medium);
}
.ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ul li {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  font-size: var(--fs-xs);
}
.tablewrap {
  max-height: calc(100vh - 320px);
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface);
}
.ext {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-xs);
  color: var(--text);
}
.cell-input {
  width: 130px;
}
.role {
  color: var(--text-2);
  white-space: nowrap;
}
.ro-flag {
  color: var(--text-3);
  font-size: var(--fs-xs);
}
.ro-flag.on {
  color: var(--text-2);
}
.ro-value {
  margin-left: 6px;
  color: var(--text-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--fs-xs);
}
.acts {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
}
tr.off td {
  opacity: 0.5;
}
tr.zero td {
  color: var(--text-3);
}
tr.more td {
  background: var(--surface-2);
}
.more-in {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-3);
  font-size: var(--fs-xs);
}
.more-in label {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
