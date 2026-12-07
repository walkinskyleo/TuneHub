<template>
  <div class="about">
    <div class="about-brand">
      <span class="about-mark"><IconMusic /></span>
      <div>
        <div class="about-name">曲径 <span class="about-en">TuneHub</span></div>
        <div class="about-tag">曲径通幽，好歌归家</div>
      </div>
    </div>

    <div class="about-chips">
      <span class="chip">v{{ version }}</span>
      <span class="chip">纯本地 · 不联网 · 不上传</span>
      <span class="chip">Windows</span>
    </div>

    <section class="about-adv">
      <h3 class="adv-title">为什么比直接翻文件夹好用</h3>
      <p class="adv-lead">
        作品、资产和歌词正文全部进了本地数据库索引，搜一个词直接出结果，不必再在资源管理器里一层层点开
        「资料库 › 分类 › 作品」。同一件找歌的事，在文件夹里通常要点开三四层、再靠眼睛比对文件名，这里一次输入就出结果
        —— 文件越多，差距越大，常见情形是一个数量级的差别。
      </p>
      <p class="adv-metric">
        首次全量索引的时间随文件量增长，之后每次改动只做增量更新，通常百毫秒级出结果。
      </p>
      <div class="adv-grid">
        <div class="adv">
          <span class="adv-ico"><IconSearch /></span>
          <div>
            <b>秒级检索，不用点开文件夹</b>
            <p>作品名、艺人、分类、资产类型一次筛出，结果直接列给你看。</p>
          </div>
        </div>
        <div class="adv">
          <span class="adv-ico"><IconArticle /></span>
          <div>
            <b>连正文一起搜</b>
            <p>歌词、灵感、AIGC 提示词的<strong>内容</strong>也能命中并给摘要；资源管理器只能搜文件名。</p>
          </div>
        </div>
        <div class="adv">
          <span class="adv-ico"><IconStack /></span>
          <div>
            <b>资产自动归集</b>
            <p>母带、分轨、歌词、封面、授权证明、工程文件按歌曲自动归集，不靠记忆翻目录。</p>
          </div>
        </div>
        <div class="adv">
          <span class="adv-ico"><IconBolt /></span>
          <div>
            <b>标完即生效</b>
            <p>改完层级标记自动增量更新，百毫秒级出结果，不必等整库重扫。</p>
          </div>
        </div>
        <div class="adv">
          <span class="adv-ico"><IconLock /></span>
          <div>
            <b>只读，不动你的文件</b>
            <p>索引只读目录，不改名、不搬家；原文件随时用任何软件打开。</p>
          </div>
        </div>
        <div class="adv">
          <span class="adv-ico"><IconDrive /></span>
          <div>
            <b>纯本地，断网可用</b>
            <p>数据只写在本机，无账号、无云同步、不上传任何音频。</p>
          </div>
        </div>
      </div>
    </section>

    <div class="stat-grid">
      <div class="stat"><b>{{ stats.works }}</b><span>作品</span></div>
      <div class="stat"><b>{{ stats.assets }}</b><span>资产</span></div>
      <div class="stat"><b>{{ stats.artists }}</b><span>艺人</span></div>
      <div class="stat"><b>{{ stats.textAssets }}</b><span>文本</span></div>
    </div>

    <dl class="about-list">
      <div><dt>技术栈</dt><dd>Vue 3 + Vite + Reka UI · Fastify + better-sqlite3 · music-metadata</dd></div>
      <div><dt>索引方式</dt><dd>只读扫描本地目录，按「资料库 › 分类 › 作品」的层级标记归集作品</dd></div>
      <div><dt>数据位置</dt><dd><code>.data/tunehub.db</code>（SQLite），配置文件 <code>config.json</code></dd></div>
      <div><dt>许可</dt><dd>MIT · 可自由使用、修改、分发（含商业用途），保留版权与许可声明</dd></div>
      <div><dt>说明</dt><dd>本工具为个人本地音频库管理用途，不提供任何在线服务。</dd></div>
    </dl>
  </div>
</template>

<script setup lang="ts">
import { onActivated, onMounted, ref } from 'vue';
import IconMusic from '~icons/ph/music-notes';
import IconSearch from '~icons/ph/magnifying-glass';
import IconArticle from '~icons/ph/article';
import IconStack from '~icons/ph/stack';
import IconBolt from '~icons/ph/lightning';
import IconLock from '~icons/ph/lock-simple';
import IconDrive from '~icons/ph/hard-drives';
import type { Stats } from '../../api';
import { useLibraryMetaStore } from '../../stores/libraryMeta';

const version = '0.1.0';
const stats = ref<Stats>({ works: 0, assets: 0, artists: 0, textAssets: 0, lastScan: null });
const meta = useLibraryMetaStore();

async function loadStats() {
  try {
    stats.value = await meta.ensureStats();
  } catch {
    /* 离线时保持 0 */
  }
}

onMounted(() => void loadStats());
let activatedOnce = false;
onActivated(() => {
  if (activatedOnce) void loadStats();
  activatedOnce = true;
});
</script>

<style scoped>
.about-brand {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 16px;
}
.about-mark {
  width: 46px;
  height: 46px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: var(--r-xl);
  color: #fff;
  font-size: 22px;
  background: linear-gradient(135deg, var(--accent), var(--accent-strong));
  box-shadow: 0 6px 16px color-mix(in srgb, var(--accent) 28%, transparent);
}
.about-name {
  font-size: 20px;
  font-weight: 600;
  color: var(--text);
}
.about-en {
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-3);
  border: 1px solid var(--border);
  border-radius: var(--r-xs);
  padding: 1px 6px;
  margin-left: 6px;
  vertical-align: middle;
}
.about-tag {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-3);
}

.about-chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}
.chip {
  font-size: 12px;
  padding: 4px 10px;
  border-radius: var(--r-full);
  background: var(--surface-2);
  color: var(--text-2);
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 20px;
}
.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 14px 16px;
  border: 0;
  border-radius: var(--r-md);
  background: var(--surface-2);
}
.stat b {
  font-size: 22px;
  font-weight: 600;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.stat span {
  font-size: 12px;
  color: var(--text-3);
}

.about-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.about-list > div {
  display: grid;
  grid-template-columns: 84px 1fr;
  gap: 12px;
  font-size: 13px;
}
.about-list dt {
  color: var(--text-3);
}
.about-list dd {
  margin: 0;
  color: var(--text-2);
  line-height: 1.6;
}
.about-list code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  padding: 1px 5px;
  border-radius: var(--r-xs);
  background: var(--surface-2);
}

.about-adv {
  margin-bottom: 22px;
}
.adv-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  margin: 0 0 8px;
}
.adv-lead {
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 1.75;
  color: var(--text-2);
}
.adv-metric {
  margin: 0 0 16px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-3);
  padding: 10px 14px;
  border-radius: var(--r-md);
  background: color-mix(in srgb, var(--accent) 6%, var(--surface-2));
  border-left: 3px solid var(--accent);
}
.adv-metric b {
  color: var(--text);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.adv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
}
.adv {
  display: flex;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--surface);
}
.adv-ico {
  flex: none;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: var(--r-md);
  font-size: 16px;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
}
.adv b {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 3px;
}
.adv p {
  margin: 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-3);
}
.adv p strong {
  color: var(--text-2);
  font-weight: 600;
}
</style>
