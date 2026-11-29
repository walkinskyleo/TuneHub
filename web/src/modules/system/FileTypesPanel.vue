<template>
  <div class="ft">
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

    <div v-if="list.unknown.length" class="unknown">
      <div class="uh">
        <IconWarn />
        库里有 {{ list.unknown.length }} 个字典中不存在的扩展名，收录后即可参与分类与统计
      </div>
      <ul class="ul">
        <li v-for="u in list.unknown" :key="u.ext">
          <code>{{ u.ext }}</code>
          <span class="ui-dim">{{ u.fileCount }} 个 · {{ fmtSize(u.bytes) }}</span>
          <UiButton size="xs" @click="adopt(u.ext)">收录</UiButton>
        </li>
      </ul>
      <div>
        <UiButton size="xs" variant="primary" @click="adoptAll">全部收录为「其他」</UiButton>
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
              <td>
                <UiSelect
                  :model-value="t.role"
                  :options="roleOptions"
                  size="xs"
                  aria-label="角色"
                  @update:model-value="(v) => onRole(t, v)"
                />
              </td>
              <td class="center">
                <UiCheckbox
                  size="sm"
                  :model-value="t.playable === 1"
                  @update:model-value="(v) => setFlag(t, 'playable', v)"
                />
              </td>
              <td class="center">
                <UiCheckbox
                  size="sm"
                  :model-value="t.editable === 1"
                  @update:model-value="(v) => setFlag(t, 'editable', v)"
                />
              </td>
              <td class="center">
                <UiCheckbox
                  size="sm"
                  :model-value="t.enabled === 0"
                  @update:model-value="(v) => setFlag(t, 'ignore', v)"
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
                  <label>
                    <span class="ui-dim">MIME</span>
                    <input
                      class="ui-input ui-input--xs cell-input wide"
                      :value="t.mime ?? ''"
                      placeholder="audio/wav"
                      @change="onMime(t, $event)"
                    />
                  </label>
                  <label>
                    <span class="ui-dim">图标名</span>
                    <input
                      class="ui-input ui-input--xs cell-input wide"
                      :value="t.icon ?? ''"
                      placeholder="file-audio"
                      @change="onIcon(t, $event)"
                    />
                  </label>
                  <span class="ui-dim">图标名为 Phosphor 图标名，可留空；目前仅登记，界面展示暂未使用。</span>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </ScrollArea>

    <UiHint>
      「忽略」= 扫描时跳过该扩展名（内置的缓存/预设类默认忽略）。把带文件的音频类型设为忽略会二次确认；改动即时保存，重新扫描后生效。
      「可播放」已接入：歌曲页的 ▶ 与此处联动；「可编辑 / 图标」为预留字段。
    </UiHint>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import IconWarn from '~icons/ph/warning-circle';
import { api, type AssetRole, type ExtType, type ExtTypeList, type ExtTypePatch } from '../../api';
import { fmtSize, roleLabel } from '../../utils';
import UiBadge from '../../components/ui/UiBadge.vue';
import UiButton from '../../components/ui/UiButton.vue';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiHint from '../../components/ui/UiHint.vue';
import UiSearchInput from '../../components/ui/UiSearchInput.vue';
import ScrollArea from '../../components/ui/ScrollArea.vue';
import UiSelect from '../../components/ui/UiSelect.vue';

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

const list = ref<ExtTypeList>({ items: [], unknown: [] });
const q = ref('');
const err = ref('');
const expanded = ref<string | null>(null);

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

async function load() {
  err.value = '';
  try {
    list.value = await api.extTypes();
  } catch (e) {
    err.value = (e as Error).message;
  }
}
onMounted(load);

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

function onRole(t: ExtType, v: unknown) {
  if (typeof v === 'string' && v) void save(t, { role: v as AssetRole });
}

function onMime(t: ExtType, ev: Event) {
  const v = (ev.target as HTMLInputElement).value.trim();
  void save(t, { mime: v || null });
}

function onIcon(t: ExtType, ev: Event) {
  const v = (ev.target as HTMLInputElement).value.trim();
  void save(t, { icon: v || null });
}

async function setFlag(t: ExtType, key: 'playable' | 'editable' | 'ignore', v: unknown) {
  const on = v === true;
  if (key === 'ignore') {
    if (on && t.role === 'audio' && t.fileCount > 0) {
      const ok = window.confirm(`「${t.ext}」有 ${t.fileCount} 个音频文件，设为忽略后重新扫描将不再收录它们。继续？`);
      if (!ok) return;
    }
    await save(t, { enabled: !on });
    return;
  }
  await save(t, { [key]: on } as ExtTypePatch);
}

async function adopt(ext: string) {
  try {
    const r = await api.adoptExts([ext]);
    if (r.updated) await load();
  } catch (e) {
    err.value = (e as Error).message;
  }
}

async function adoptAll() {
  try {
    const r = await api.adoptExts(list.value.unknown.map((u) => u.ext));
    if (r.updated) await load();
  } catch (e) {
    err.value = (e as Error).message;
  }
}

async function reset(t: ExtType) {
  try {
    await api.deleteExtType(t.ext);
    await load();
  } catch (e) {
    err.value = (e as Error).message;
  }
}

async function remove(t: ExtType) {
  if (!window.confirm(`从字典删除「${t.ext}」？删除后它会重新回到「未登记」。`)) return;
  try {
    await api.deleteExtType(t.ext);
    await load();
  } catch (e) {
    err.value = (e as Error).message;
  }
}
</script>

<style scoped>
.ft {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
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
.cell-input.wide {
  width: 180px;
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
