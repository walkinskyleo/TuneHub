# 曲匣 TuneBox 接入 AI 功能 · 建议方案

> 版本：v0.2（建议稿） · 日期：2026-11-29 · 状态：**待定，暂不实现**
> 说明：本文档只作方案存档，等以后需要时再重新评估。当前代码库**未做任何 AI 相关改动**（已核对 `server/src/modules/` 无 `ai.ts`、`web/src/modules/` 无 `ai/`）。
>
> **与现状校准（2026-11-29，基线 `fc2e154`）**：
> - 设置页现有 **4 个 Tab**（常规 / 文件类型 / 外观 / 关于），AI 面板应是**第 5 个**。
> - 文本工作台左栏已改为虚拟滚动（`useVirtualList`），右栏仍是只读 `<pre>`，无编辑能力 → 本期 AI 输出只能"另存为 md"，不能写回原文。文本编辑写回排在 `设计方案.md` §七 P1-2，AI 的"写回"能力要等它落地。
> - 类型检查已接入：`pnpm typecheck`（server `tsc` + web `vue-tsc`），§九 第 1 条可直接执行。
> - 前端状态已是 Pinia（`web/src/stores/player.ts`）：AI 的开关状态、选中动作等若跨组件，按 setup store 放 `web/src/stores/ai.ts`。
> - `POST /api/fs/tag` 存在但**不校验 path 是否在资料库根内**（`server/src/modules/hierarchy.ts:43-57`）；AI 层级建议的"一键采纳"落地时，必须先补这个校验（`设计方案.md` §六 P0-2），否则等于给越界写入开后门。
> - `GET /api/text?q=` 现在会搜正文（`assets.text_content`），AI 的输入检索可直接复用。

---

## 一、结论先行

**建议做「AI 助手」，不做「AI 自动操作」。** 所有 AI 产物默认是**建议**：先预览、再确认，不自动改名/移动/删除/覆盖文件。这条原则与现有「层级标记驱动 + 可撤销」是同一套逻辑。

按「投入产出」排序，先做这三条线：

| 优先级 | 方向 | 为什么 |
| --- | --- | --- |
| **1** | **文本工作台 AI**：歌词润色 / 续写 / 结构押韵分析 / 中英日翻译 / 灵感扩写成 brief / AIGC 提示词生成 | 天天用歌词+灵感+提示词；纯文本、无版权风险、单次约 1k tokens，几乎零成本 |
| **2** | **发布文案生成**：按平台（抖音/汽水/网易云）生成文案 + 标签 + 话题，输入自动带上歌词、风格、时长 | 直接服务「自媒体辅助管理」定位，补上发布台账的第一步 |
| **3** | **层级判定增强**：把「未标记」目录批量交给 LLM，输出 `L2/L3 + 置信度 + 理由`，勾选采纳 | 手工标记是当前最大摩擦点；AI 只提建议，走现有 `/api/fs/tag` 批量落地，风险为零 |

**暂不建议**（放 P3）：封面视觉打标、音频风格/情绪识别、合同 PDF 摘要 —— 成本高、准确率不稳、需引入视觉/OCR 依赖。

---

## 二、技术形态（关键决策）

1. **统一走 OpenAI 兼容协议**（`POST {baseUrl}/chat/completions`）：
   - 默认 **DeepSeek**：`https://api.deepseek.com`，`model: deepseek-chat`
   - 可切 **本地 Ollama**：`http://127.0.0.1:11434/v1`（同一套代码，如 `qwen2.5:7b`）
   - 也可指向任何兼容网关（通义 / 月之暗面 / 自建 One-API）
2. **不引入任何 SDK 依赖**：Node 22 自带全局 `fetch`；SSE 用 `reply.raw` 手写（当前 `server/package.json` 无 HTTP 客户端）。
3. **密钥不进 `config.json`**：优先环境变量 `MM_AI_API_KEY`，其次 `.data/secrets.json`（`.data/` 已在 `.gitignore`）。
4. **Prompt 模板放服务端**，前端只传 `action + 参数`，避免行为漂移。
5. **默认关闭**，开启时明确告知「内容会发送到云端」。

---

## 三、配置与数据变更（向后兼容，无破坏性）

`config.json` 新增一段（`withDefaults` 深合并，缺省关闭）：

```json
"ai": {
  "enabled": false,
  "provider": "deepseek",
  "baseUrl": "https://api.deepseek.com",
  "model": "deepseek-chat",
  "temperature": 0.7,
  "maxTokens": 1200,
  "maxInputChars": 20000,
  "timeoutMs": 60000
}
```

- **新增 `server/src/core/secrets.ts`**：`loadKey()`（env → `.data/secrets.json`）、`hasKey()`、`saveKey()`；key 永不返回前端（只返回 `hasKey` 与来源标记）。
- **新增表 `ai_runs`**（`db.ts` migrate 里 `CREATE TABLE IF NOT EXISTS`）：
  `id, action, provider, model, input_chars, output_chars, duration_ms, ok, error, created_at`
  → 用于用量估算与排错，**不存正文**。

---

## 四、API 设计（`server/src/modules/ai.ts`）

| 端点 | 说明 |
| --- | --- |
| `GET /api/ai/config` | `{...config.ai, hasKey, keySource}` |
| `PUT /api/ai/config` | 局部合并；不含 key |
| `POST /api/ai/key` | 写入/清除密钥（body `{apiKey}`，空串=清除） |
| `POST /api/ai/test` | 连通性：1 次最小 chat，返回 `{ok, latencyMs, model, sample}` |
| `GET /api/ai/actions` | 动作清单 + 参数 schema（前端据此渲染） |
| `POST /api/ai/action` | `{action, payload, stream?}`；`stream:true` 时 SSE 逐 token 输出 |
| `POST /api/ai/save` | 结果落为 `.data/ai-output/<时间戳>-<slug>.md`，返回路径（**绝不覆盖原文件**） |
| `POST /api/ai/hierarchy-suggest` | 批量层级建议（非流式 JSON），同时注册为 `tasks.ts` 的 `manual` 任务 |

**错误码**：`400 ai_not_configured`（无 key / 未开启）、`409 ai_busy`（同动作并发）、`502 ai_upstream`（上游非 2xx，回传脱敏信息）、`504 ai_timeout`。

**SSE 帧格式**：`data: {"delta":"..."}` / `data: {"done":true,"usage":{...}}` / `data: {"error":"..."}`。

---

## 五、动作清单（服务端模板）

| id | 输入 | 输出 | 落点 |
| --- | --- | --- | --- |
| `lyric.polish` | 一个 `.txt/.lrc` 正文 + 风格要求 | 2–3 个改法（保持段落结构） | 文本工作台右侧 |
| `lyric.extend` | 歌词 + 方向 | 续写副歌/第二段（标注可替换） | 同上 |
| `lyric.analyze` | 歌词 | 结构（主/预副/副歌）、押韵、意象、可改点 | 同上 |
| `lyric.translate` | 歌词 + 目标语言 | 直译 + 意译两版（适合上字幕） | 同上 |
| `note.expand` | 灵感/碎片笔记 | 扩写成创作 brief（主题/情绪/编曲/参考曲） | 同上 |
| `prompt.aigc` | 想法 + 目标工具 | Suno / ACE-Step 提示词（风格+结构标签） | 同上 |
| `publish.copy` | workId + 平台 + 字数上限 | 文案(主/备) + 标签 + 话题 | 作品详情抽屉 |
| `hierarchy.suggest` | 未标记目录列表（名称+深度+子项统计） | `[{path, level, confidence, reason}]` | 文件夹页批量弹层 |
| `search.nl` *(P2)* | 自然语言 | FTS/LIKE 关键词 + 结果重排 | 搜索页 |
| `cover.describe` *(P3)* | 图片 | 描述 + 风格标签 | 素材页 |

---

## 六、前端改动

新增 `web/src/modules/ai/`：

- `useAi.ts`：SSE 客户端（`fetch` + `ReadableStream` 读取、`AbortController` 取消、断流兜底、429/5xx 重试 1 次）。
- `AiDrawer.vue`：右侧抽屉（宽 420px，`position:fixed`，Esc 关闭），含动作选择、输入预览、流式输出、`复制` / `另存为 md` / `停止`。
- `AiSettingsPanel.vue` → 设置页新增第 5 个 Tab「AI」（现有：常规 / 文件类型 / 外观 / 关于）：开关、provider 预设（DeepSeek/Ollama/自定义）、baseUrl、model、温度、maxTokens、密钥输入（只显示「已配置/未配置」）、`测试连接`。

接入点：

- `TextWorkspace.vue`：并排只读保持不动，右侧加「AI」页签 → 对当前选中文本执行动作。
- `WorkDetailView.vue`：标题区加 `生成发布文案`。
- `FoldersView.vue`：多选批量条加 `AI 猜层级` → 弹层表格（勾选 + 置信度）→ 复用现有 `api.tag()` 批量写入。

---

## 七、成本、隐私与失败处理

- **成本量级**：一首歌歌词约 600 字 ≈ 1k tokens，DeepSeek 单次约「几分钱」级别；`ai_runs` 记录字符数便于估算。
- **隐私**：默认关闭；第一次调用弹确认「将发送约 N 字到 `{provider}/{model}`」，可勾「本次不再提示」；`ai_runs` 不存正文。
- **硬边界**：`maxInputChars` 20000 截断并提示；`maxTokens` 上限 4000；`timeoutMs` 60s；同动作并发返回 `409`。
- **失败**：上游错误只透传脱敏信息；断流保留已生成内容并标「未完成」；**不改动任何本地文件**。

---

## 八、实施阶段（每阶段可独立验收，不 build，dev 验证）

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| **AI-0 基座** | `secrets.ts`、`ai.ts` 模块、SSE、`ai_runs`、`/api/ai/test`、设置页「AI」Tab | 无 key 时 400；有 key 时 `test` 返回延迟+样例；key 不回传前端 |
| **AI-1 文本工作台** | 5 个 lyric/note/prompt 动作 + `AiDrawer` + 另存 | 选一首歌词 → 润色流式输出 → 停止/复制/另存 md |
| **AI-2 发布文案** | `publish.copy` + WorkDetail 入口 | 选作品 + 平台 → 输出文案与标签 |
| **AI-3 层级建议** | `hierarchy-suggest` + 批量弹层 + 一键采纳 | 未标记 20 条 → 返回层级+置信度 → 勾选后 marks 增加且增量扫描生效 |
| **AI-4 可选** | `search.nl` 语义检索、`cover.describe` | P2/P3 再排 |

---

## 九、验证方案

1. `pnpm --filter server exec tsc --noEmit` 干净。
2. 无 key / 关闭时：`POST /api/ai/action` → `400 ai_not_configured`（前端提示去设置页）。
3. 本地桩：起 `127.0.0.1:18080` 的 OpenAI 兼容假服务（`stream:true` 逐帧返回），验证 SSE 解析、`AbortController` 取消、超时 `504`、5xx 只重试 1 次。
4. 真实冒烟（提供 key 后）：`/api/ai/test`、`lyric.polish` 流式、`hierarchy-suggest` 批量。
5. `ai_runs` 每次调用 1 行，正文不入库。
6. 全程 `pnpm dev` + `http://localhost:5173` 验证，**未经同意不 build**。

---

## 十、明确假设（若要改，直接说）

1. 默认用 **DeepSeek**（`deepseek-chat`）：价格低、中文强；同时保留 Ollama 本地选项。
2. **AI 不直接改文件**。真正的「写回原 `.txt` 并自动快照」要等 P1 的文本编辑能力落地后再开，本期只做「另存为 md」。
3. 所有 AI 动作**手动触发**，不做后台自动调用（启动检测任务里也不加 AI）。
4. 现有 `folders` 表结构、扫描引擎、层级语义**完全不动**。
5. 若要求「完全离线、不上传任何歌词」，那就只配 Ollama —— 代码同一套，改 `baseUrl` 即可，不需要另做方案。

---

## 附：与现有模块的衔接

| 现有能力 | 复用方式 |
| --- | --- |
| `tasks.ts` 任务框架（`phase:'startup'|'manual'`、`recordRun`） | `hierarchy-suggest` 注册为 `manual` 任务，启动检测不跑 |
| `POST /api/fs/tag` 批量打标 | AI 层级建议的「采纳」直接调用它（**前提**：先补 `withinAnyRoot` 校验，见前文校准） |
| `GET /api/text` / `POST /api/text/compare` | 文本工作台 AI 的输入来源 |
| `GET /api/works/:id` | 发布文案的上下文来源（标题/艺术家/状态/资产清单） |
| `config.json` + `withDefaults` 深合并 | 新增 `ai` 段不破坏旧配置 |
| `better-sqlite3` migrate（`CREATE TABLE IF NOT EXISTS`） | 新增 `ai_runs` 表 |
