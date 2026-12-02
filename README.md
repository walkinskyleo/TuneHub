# 曲径 TuneHub

[![CI](https://github.com/walkinskyleo/TuneHub/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/walkinskyleo/TuneHub/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/walkinskyleo/TuneHub/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A518-3c873a.svg)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-11-f69220.svg)](https://pnpm.io/)

> 曲径通幽，好歌归家。
> 面向创作者的作品管理和灵感整理系统

- 以作品组织内容，以颜色、标签检索，轻量预览。
- 入库顺畅、自动生成缩略图

定位：**音乐人本地文件管理系统 + 自媒体辅助管理**。以「文件夹管理」为核心——你自己的目录结构说了算，曲径只负责把每首歌的母带、分轨、歌词、封面、授权、工程、笔记归到同一个作品下。

**默认只读索引，不移动、不改写你的原始文件。**

## 功能特性

| 模块 | 说明 |
| --- | --- |
| 文件夹管理 | 资料库 › 分类 › 歌曲 › 素材，四层由你**手动标记**决定，不猜你的目录结构 |
| 深度扫描 | 按标记扫描：标成「歌曲」的目录整包收为作品，未标记目录只提示不收录 |
| 作品库 | 作品聚合（音乐人 → 歌名 → 素材），按名称/艺术家/分类/平台筛选；支持多选批量增删标签 |
| 音频库 | 跨作品汇总所有音频素材，按标题/作品/音乐人搜索，按作品标签筛选，列表内直接试听 |
| 作品编辑 | 详情页直接改标题/艺人/分类/平台，候选值取自库里已有的值；改过的字段重扫不覆盖 |
| 全文搜索 | 同时搜歌名 + 歌词/灵感/提示词正文，命中显示摘要 |
| 文本工作台 | 多选文本文件并排对比查看（歌词对比、版本 diff） |
| 音频播放 | 流式播放 + 拖动进度条；底部通栏播放器，空闲自动隐藏 |
| 运行任务 | 启动检测（新增/变更/消失、资料库可达、数据库完整性、元数据缺口、标记有效性） |
| 文件类型 | 扩展名字典：中文名 / 角色 / 可播放 / 可编辑 / 忽略，新格式界面里收录即可，不用改代码 |
| 深浅色 | 浅色 / 深色一键切换，跟随系统偏好 |

## 技术栈

- 后端：Node.js + Fastify + better-sqlite3（SQLite）+ music-metadata
- 前端：Vue 3 + Vite + vue-router + Pinia + VueUse + Reka UI（无头组件）+ Iconify（Phosphor 图标）
- 插件：原生 TS/HTML/CSS；`plugins/sdk` 提供共享主题 token、宿主消息桥、Web Components 与 wavesurfer 封装；`converter` 用 mediabunny 在浏览器内转码（编码器按需加载），`sampler` 用 wavesurfer.js + Regions 选段、RecordPlugin 实时录音，裁剪后编码为 MP3 导出
- 结构：pnpm monorepo（`server` + `web`），插件是 `plugins/` 下的独立目录，插件 UI 可独立构建

## 核心概念：四层文件夹模型

```
资料库          例：E:\抖音创作\1.音乐            ← 你添进来的文件夹，可以有多个，扫描从这里开始
 └ 分类         例：1.已发布 / 3.汽水 / 未发布   ← 分组，会写进作品的「分类」字段（去掉 1. 这种序号）
    └ 歌曲      例：我想你了                      ← 一个目录 = 一个作品
       └ 素材   例：分轨 / 工程 / 封面 / 歌词     ← 整包分组，内部文件仍逐条索引
```

- **层级不是按深度定的，而是按你的标记定的**。资料库下可以直接放歌曲，也可以套任意层分类。
- **只有「歌曲」标记产生作品**。分类本身不产生作品：它只决定「它下面那些歌属于哪个分类」。所以标了分类、里面的目录又没标歌曲，音乐库里不会多出东西——文件夹页会在分类行显示「N 首 · M 疑似」，进到分类里还有一个「全部标为歌曲」的按钮（会先列清单让你确认）。
- 未标记目录**不生成作品**（严格模式），但会给出「疑似歌曲 / 疑似分类」建议徽标，点一下即采纳。
- **扫描只建骨架，不猜属性**：作品的艺人/平台入库时是空，由你在作品详情页填；**分类**来自最近一层「分类」目录名（`1.已发布` → `已发布`），填过的字段重扫不会被覆盖。分类不是内置枚举，你文件夹叫什么就是什么。
- 标在哪一层都算数，但**标记必须在某个资料库里面**。放在资料库之外的标记扫不到——「本地」页会提示「有 N 个标记不在任何资料库里」，可以直接「设为资料库」或「移出」。
- 换一台电脑、换一套目录结构，只要重新标记资料库/分类/歌曲即可，不需要改代码。

## 目录结构

```
TuneHub/
├── server/                  # Fastify 后端
│   └── src/
│       ├── core/            # 扫描、层级收集、聚合、SQLite、任务、配置
│       └── modules/         # library / search / text / media / system / hierarchy / fs / tasks
├── web/                     # Vue3 前端
│   └── src/
│       ├── modules/         # library / folders / tasks / search / text / system
│       ├── stores/          # Pinia（player：播放；blocking：全屏等待计数；plugins：插件列表）
│       └── components/ui/   # 19 个自建组件（含 ScrollArea / UiBlocking）
├── plugins/                 # 插件（每个插件自带清单、可选后端与独立 UI）
│   ├── sdk/                 # 插件 SDK：主题 token / 宿主桥 / Web Components / wavesurfer
│   ├── converter/           # 音频格式转换：MP3 / M4A / OGG / FLAC / WAV
│   ├── sampler/             # 录音采样：录音 / 选材、波形拖选、裁剪导出 WAV
│   └── daw/                 # DAW 音频编辑（当前为占位，待重新设计）
├── assets/                  # 品牌源文件（app-icon.svg 是唯一图标源）
├── config.json              # 进程级参数（端口 / 库路径 / 启动检测开关）
├── .data/                   # SQLite 索引库（自动生成）
└── README.md
```

## 快速开始

> 需要 Node.js ≥ 18 与 pnpm。

```powershell
pnpm install

# 首次：先在「文件夹」页把目录标成资料库/分类/歌曲，然后
pnpm start
# 浏览器打开 http://127.0.0.1:8787

# 开发（主力）：桌面窗口 + 前后端热更新
# 缺什么起什么：vite（HMR）+ tsx watch 后端都由外壳自己拉起，关窗时一起退出
# 窗口内 F12 / Ctrl+Shift+I 开 DevTools，Ctrl+R 重载
# 必须从普通终端（PowerShell / Windows Terminal / 快捷方式）启动：
# 从 VS Code 扩展或受限终端启动时整条进程链是「低完整性」，
# Windows 会禁止应用调起资源管理器，「在本地文件夹打开」会失败（explorer.exe 退出码 0xC0000142）。
pnpm desktop:dev

# 开发（备选）：只要浏览器里调界面
# vite 5173 代理 /api、/media 到后端 8787
pnpm dev

# 桌面包：读 web/dist（改完前端要先 build:web）
pnpm build:web
pnpm desktop

# 类型检查：server 用 tsc，web 用 vue-tsc
pnpm typecheck
```

图标与打包：

- 图标唯一源文件是 `assets/app-icon.svg`；改完跑 `pnpm icons`，会重新生成 `desktop/build/icon.png` / `icon.ico` 并同步 `web/public/icon.svg`。
- 绿色版由 `scripts/pack-green.ps1` 组装；它会在复制 Electron 运行时后用 `rcedit` 把 `TuneHub.exe` 的资源图标换成应用图标（依赖根目录的 `rcedit` devDependency）。
- `.data` 清理：`pnpm clean:data` 只预演，`pnpm clean:data:apply` 才删除；默认保留数据库、配置、插件数据、缩略图与 Electron 偏好。

启动时自动执行**启动检测**（见下），发现新增/变更会自动做一次增量扫描。

## 配置

`config.json` 只放**进程级参数**（进程起来之前就要知道、数据库里装不下的东西）：

```json
{
  "port": 8787,
  "dbPath": ".data/tunehub.db",
  "startup": { "autoScan": true, "disabledTasks": [] }
}
```

- `port`：HTTP 端口，改完需重启。
- `dbPath`：SQLite 文件路径（相对仓库根）。旧版本（MusicianManager）留下的 `.data/musicianmanager.db` 会在首次启动时自动改名成 `.data/tunehub.db`，连同 `-wal` / `-shm` 一起搬，已标注的目录和手改过的作品字段不会丢。
- `startup.autoScan`：启动检测发现变更时是否自动增量扫描（界面「任务」页可切换）。
- `startup.disabledTasks`：要跳过的启动任务 id。

**不放这里的**：资料库（真相源是 `folders` 表里的 `root` 标记，在「文件夹」页增删）、作品的艺人/分类/平台（真相源是 `works` 表）。旧版本遗留的 `roots` / `classification` 键会在启动时被自动剥掉。

## 运行任务与启动检测

任务都在「任务」页可视化运行，结果写入 SQLite（`meta.startup_report` / `meta.task_last_runs`）。

| 任务 id | 名称 | 检查内容 |
| --- | --- | --- |
| `detect-changes` | 检测新增 / 变更 / 消失 | 磁盘 vs 数据库：新增歌曲目录、文件改动、作品目录消失、未标记目录数 |
| `check-roots` | 资料库可达性 | 每个资料库是否存在、是否还是目录（移动硬盘没插会在这里暴露） |
| `check-db` | 数据库完整性 | `PRAGMA integrity_check` + 孤立素材数 |
| `check-meta` | 音频元数据缺口 | 入库音频中读不到时长/码率的比例 |
| `check-tags` | 层级标记有效性 | folders 表里标记的目录是否还存在 |

启动流程：端口起来 → 顺序跑全部 `phase='startup'` 任务 → 若 `detect-changes` 发现脏数据且 `autoScan` 开启 → 自动增量扫描 → 报告写入 `meta` 并在控制台打印。

## 扫描模式

| | 全量重建 | 增量扫描（默认） |
| --- | --- | --- |
| 目录遍历 / stat | ✅ | ✅（判断变化必须） |
| 读音频元数据 | **复用库里已存的**，没变的不打开文件 | 只读变化的 |
| 读文本内容 | 全部重读（0.6MB 量级，并发读，几十毫秒） | 只读变化的 |
| 未变作品 | 删了重建（`overrides` 保护用户改过的字段） | 原样复用 |
| 速度（53 作品 / 1601 文件 / 13.2GB 音频） | **~0.2s** | **~0.1–0.25s** |

全量重建不再逐个打开音频文件：`assets` 表里已经存着采样率/位深/码率/时长/编码/声道，按 `(路径, size, mtime)` 命中就直接填回。真正要重读时（解析器升级、怀疑数字不对）在文件夹页右上角的「扫描…」弹窗里打开「重读元数据」，或直接 `POST /api/scan {"mode":"full","reparseAudio":true}`——那会重新打开每个音频，13.2GB 母带在机械盘/被安全软件实时扫描时可能要十几秒，所以它必须手动开。

扫描入口只有一个：文件夹页右上角的「扫描…」按钮打开弹窗，在弹窗里选「增量 / 全量」并决定要不要「重读元数据」，确认后关闭弹窗、盖全屏等待并显示阶段进度。页面上不再并排放按钮和勾选框。

遍历本身也是并发的（纯 IO 等待，串行跑没有收益）：同时展开 4 个子目录（`TH_DIR_CONCURRENCY`）、一个目录里同时 stat 16 个文件（`TH_STAT_CONCURRENCY`）。同一段时间窗内实测 289 个目录 / 1601 个文件：串行 178–191ms → 默认设置 70–99ms。音频元数据 6 路并发（`TH_META_CONCURRENCY`）、文本 8 路并发（`TH_TEXT_CONCURRENCY`）。

变化判定：`(路径, 文件大小, mtime)` 三元组；作品的**分类**变了也算变（分类取自最近一层「分类」目录名，去序号）。标记/取消标记后会自动跑一次增量扫描，**标完即生效**（这一步目前是已知体验问题：单次打标会连带 3–4 个串行请求，见 `设计方案.md` §六 P0-6）。

扫描期间界面可以显示「卡在哪一步」：`GET /api/scan/progress` 返回 `{ phase, done, total, elapsedMs, running }`，阶段依次是 `walk`（遍历目录）→ `meta`（读音频元数据 n/N）→ `text` → `write`。同时只允许一个扫描，第二个请求直接 `409`（并发扫描只会互相拖死）。控制台会打一行分段耗时，例如 `[scan full] walk 240ms · enrich(复用 565 / 解析 0) 35ms · write 26ms`。

## 文件类型

扫描遇到的扩展名存在 SQLite 的 `ext_types` 表里，分类、统计、MIME 都以它为依据（不再写死在代码里）。

| 字段 | 含义 |
| --- | --- |
| `ext` | 扩展名，含前导点（`.wav`） |
| `role` | 素材角色：音频 / 歌词 / 笔记 / 封面 / 授权 / 文档 / 工程 / 视频 / 图片 / 压缩包 / 其他 |
| `label` | 中文名，界面显示用 |
| `mime` | 流式输出时的 Content-Type |
| `enabled` | `0` = 扫描时跳过（缓存/预设类默认忽略） |
| `playable` | 是否可播放：歌曲页的 ▶ 按钮与「播放全部」据此启用 |
| `editable` | 是否可编辑（预留，文本编辑功能尚未实现） |
| `icon` | 图标名（可空，预留） |
| `source` | `builtin` 内置 / `user` 自定义；是否内置另由种子表判定（`builtin` 字段） |

内置 45 条：音频 7、歌词 1（`.lrc`）、笔记 3、图片 6、文档 3、工程 9、视频 5、压缩包 3，以及 `.peak` `.pkf` `.reapeaks` `.asd` `.pk` `.studioonemacro` `.studioonepackage` `.preset` 这 8 个缓存/预设类（默认忽略）。

**界面用法**：设置 → 文件类型

- 库里出现字典中没有的扩展名时，顶部出现「未登记」提示，点「收录」即可（可指定角色）
- 表格里可直接改中文名、角色、可播放 / 可编辑 / 忽略，改动即时保存，重新扫描后生效
- 内置类型只能「恢复默认」（编辑过也仍可恢复），自定义类型可以删除

想看表本身：用 VS Code 的 SQLite Viewer 打开 `.data/tunehub.db`，选 `ext_types`。

## 插件系统

核心只负责「发现插件、托管 UI、隔离数据与故障」，插件业务代码全部在 `plugins/<id>/`，核心仓库不出现插件逻辑。

```
plugins/<id>/
├── plugin.json      # 清单：id / 名称 / 版本 / 图标 / 导航 / 可选 server 入口 / ui 目录
├── server/          # 可选：导出 register(app, ctx)，路由自动挂到 /api/plugins/<id>/
└── ui/              # 可选：独立静态站点（index.html），由核心托管到 /plugin-ui/<id>/
```

- 侧栏入口由 `GET /api/plugins` 动态生成；插件页用 iframe 加载，CSS/JS 与宿主互不污染，切走路由即卸载（声音停止）。
- 插件数据只写 `DATA_ROOT/plugin-data/<id>/`，不碰主库和资料库；单个插件清单/入口出错只标记该插件，不影响启动。
- 设置 → 插件可以启停、查看版本/数据目录；停用后入口和路由立刻 404，无需重启。手动停用可编辑 `DATA_ROOT/plugins.json` 的 `disabled`。
- 插件是本地可信代码，这里的隔离是工程/样式/故障隔离，不是防恶意代码的沙箱。
- 插件 UI 是独立静态站点，可以是手写 HTML，也可以是构建产物（如 `converter` 用 esbuild 打包 `ui/dist`）；新增约定见 `plugins/README.md`。
- **插件 SDK**（`plugins/sdk`，包名 `@tunehub/plugin-sdk`）用于共享宿主外观与 iframe 协议：`theme` 订阅宿主主题 token（含浅色/深色回退），`bridge` 处理 `ready` 握手与 `{type,payload}` 信封，`ui` 提供 Shadow DOM 的 `th-button` / `th-dialog` / `th-switch` 等 Web Components，`wavesurfer` 封装波形与 Regions。宿主只在 `PluginView.vue` 发送白名单 CSS token，不暴露 DOM、Vue 组件或 Pinia。

现有插件：

- **音频格式转换**：从音频库或本地文件选材，在浏览器内用 mediabunny 转成 MP3 / M4A / OGG / FLAC / WAV，可调码率、采样率、声道与 WAV 位深；文件不上传、不写库。
- **录音采样**：直接录音（带实时输入波形），或从音频库/本地文件选材；默认选中前 30 秒，拖两端调整范围；裁剪后编码为 MP3，可选择保存位置（桌面端弹系统对话框，浏览器端走文件选择器/下载）；音频不离开浏览器。
- **DAW 音频编辑**：占位页，音频编辑功能待重新设计。

## 设计规范

界面样式分三层，**各自只负责自己那一层**，不要交叉。

### 一、token（`web/src/styles.css` 的 `:root`）

所有尺寸、颜色都不写死，一律引用变量；深色主题在 `[data-theme='dark']` 里覆盖同名变量。

| 维度 | 档位 |
| --- | --- |
| 间距 | `--sp-1..6` = 4 / 8 / 12 / 16 / 20 / 24 |
| 圆角 | `--r-sm 6` · `--r-md 8` · `--r-lg 12` · `--r-full 999` |
| 控件高度 | `--h-xs 22` · `--h-sm 28` · `--h-md 34` · `--h-lg 40` |
| 字号 | `--fs-xs 12` · `--fs-sm 13` · `--fs-md 14` · `--fs-lg 16` · `--fs-title 24` |
| 字重 | `--fw-medium` · `--fw-semibold` · `--fw-bold` |
| 阴影 | `--elev-1`（卡片）· `--elev-2`（浮层）· `--elev-3`（弹窗） |
| 语义色 | `--danger` / `--warn` / `--success` / `--info`，各带一个 `-weak` 淡底色 |
| 其他 | `--ring`（焦点环）· `--cb-size`（复选框）· `--accent*`（主题色，见 `web/src/accent.ts`） |

### 二、全局原语（`.ui-*`）与组件（`web/src/components/ui/`）

**共享控件**才配进这一层；一案一用的布局不要往上提。

| 组件 | 说明 |
| --- | --- |
| `UiButton` | `variant`: default / primary / ghost / danger；`size`: xs / sm / md / lg；`icon` |
| `UiIconButton` | 纯图标按钮，必传 `label`（同时给 `aria-label` 与 `title`） |
| `UiInput` / `UiTextarea` | 受控输入，`size`: xs / sm / md |
| `UiSearchInput` | 内置放大镜与清除按钮 |
| `UiSelect` | 封装 Reka Select（含弹层），`options: {value,label,description?,icon?,disabled?}[]`；选中勾选、空态、`default`/`item` 插槽 |
| `UiDropdownMenu` | 下拉菜单（支持任意层级子菜单），`items: {label,description?,icon?,disabled?,type?:'label'\|'separator',children?}[]`；`@select`、`default`/`item` 插槽 |
| `UiTagMenu` | 首页标签筛选：按分类分组的 Navigation Menu，`v-model` 为标签 id 数组（多选取交集），`categories`/`tags` 来自 `api.tags()`；鼠标移出面板自动收起 |
| `UiCheckbox` | 支持 `'indeterminate'`（全选半选态） |
| `UiSwitch` | 开关 |
| `UiBadge` | `tone`: default / accent / success / warn / danger / info；`pill` · `plain` |
| `UiTabsList` / `UiTabsTrigger` | 标签页 |
| `UiTooltip` | 包住触发器即可 |
| `UiHint` / `UiEmpty` / `UiField` / `UiCard` / `UiPanel` | 提示文案 / 空态 / 表单行 / 容器 |
| `UiBlocking` | 全屏等待遮罩，数据来自 `stores/blocking.ts`，见「设计规范 › 七」 |
| `UiToaster` / `UiToast` | 全局轻提示，数据来自 `stores/toast.ts`；挂在 `App.vue` 根部，右下角自动消失 |

图标统一用 Phosphor：`import IconXxx from '~icons/ph/xxx'`（`unplugin-icons` + `@iconify-json/ph`，构建时按需打包，不整包引入）。

**用这些组件时，外层只负责「让位置」**：给 `flex`、宽度、对齐，不要再在外面套一个同样形状的壳（圆角 + 底色 + 边框）。壳画两层就会套出两个同心圆角框，内层还会因为拿不到 `flex:1` 只占一半宽度——顶栏搜索曾经就是这样：外层 `430×38` 的胶囊里套了 `203×34` 的胶囊，输入区被挤在左边。参考 `styles.css` 里 `.tb-search` 现在的写法：

```css
.tb-search { flex: 1; max-width: 430px; min-width: 0; display: flex; align-items: center; }
.tb-search .ui-search { flex: 1; min-width: 0; height: 38px; }
```

**纯图标按钮记得 `padding: 0`**：`styles.css` 顶部给所有 `button` 设了 `padding: 8px 12px`，定宽定高的图标按钮（如 `.vs-item` 的 `32×30`）如果不显式清零，`box-sizing: border-box` 会把内容盒压成 `8×14`，18px 的图标溢出到右下——表现就是「图标没居中」。现成的正确写法看 `.tb-icon`、`.vs-item`、`UiIconButton`。

### 三、页面 scoped 样式

页面自己的布局（栅格、行高、层级点、缩略图、播放栏结构等）写在组件内的 `<style scoped>` 里。
判断标准：**这东西只会在这个页面出现一次，就留 scoped**；出现第二次时再抽到全局或 kit。

### 四、一条硬规则（这是机制问题，不是风格偏好）

> **Portal 出去的内容不能用 `scoped` 样式。**

Select / Dialog / Tooltip / Popover 这类组件会把内容 `Teleport` 到 `body`，Vue 的 `<style scoped>` 只能把 `data-v-*` 加到本组件模板渲染出的元素上，**传送到 body 的节点拿不到这个属性**，于是 `.sel-pop[data-v-xxx]` 这样的选择器永远匹配不到——表现就是「触发器正常、弹出来是裸的/背景透明」。

两种正确写法：

1. 用**全局类**（如 `.ui-select-content`、`.ui-dialog-content`、`.ui-tooltip`）；
2. 在组件内**内联样式**兜底（`UiSelect` 就是这么做的，保证任何环境下弹层都有不透明面板）。

另外弹层的定位层是 `[data-reka-popper-content-wrapper]`（floating-ui 生成的 wrapper），已全局设 `z-index: 100`，避免被顶栏毛玻璃等层盖住。

### 五、滚动容器一律用 `ScrollArea`

原生滚动条不占布局（`scrollbar-width: none` 只作用在组件内部），滑块是容器自己的子元素，悬停或滚动时淡入、移开约 0.9 秒后淡出。

```vue
<ScrollArea>…</ScrollArea>                                  <!-- 纵向（默认） -->
<ScrollArea axis="x" view-class="text-panes">…</ScrollArea>  <!-- 横向 -->
<ScrollArea class="tablewrap" axis="both">…</ScrollArea>     <!-- 双向，class 落到根 .sarea -->
```

- `class` 合并到根 `.sarea`（用来接 `max-height`、边框、圆角等容器样式）；`view-class` 落到真正滚动的 `.sarea-view`（用来接 `display:flex` 等排版类）；`thickness` 可改滑块粗细（默认 6）。
- **容器必须有确定高度**（`height`、`flex: 1`、`max-height` 或网格轨道都算），否则没有可滚动区间；内容不足一屏时轨道自动不渲染。
- 这是组件式的固有代价：**新增滚动容器要显式包一层**。换来的是几何只取容器本地的 `scrollTop/scrollHeight/clientHeight`，不监听祖先滚动与窗口变化，也不会被高层弹层压住（旧的 `#osb-layer` 全局方案就是死在这一点上，已删除）。
- 组件 `defineExpose({ view })` 暴露出真正的滚动视口。长列表要在它内部做**虚拟滚动**时，把 `view` 交给 `useVirtualList`（`@vueuse/core`）的 `containerProps.ref`（外层 `.sarea` 不滚动），并自行把列表行定高 —— 见 `web/src/modules/text/TextWorkspace.vue`（467 条文本）与 `web/src/modules/library/LibraryView.vue`（153 个作品的网格 + 列表，DOM 里各只留 20–36 个节点）。
- 网格要虚拟化：先按列数把数据**切成行**，再对「行」用 `useVirtualList`。**格子尺寸写死、间距为 0**（`190×278`，行高就是格高），间距感由「透明格子内边距 9px + 内层卡片的边框」做出——这样不需要量卡片高度，也不用除法取整。
- **虚拟列表的宿主尺寸全部交给布局，不写魔法数**。高度链是 `.content-inner{height:100%}` → 页面根 `.page{height:100%}` → 结果区 `.lib-sa{flex:1 1 0; min-height:0}`；`flex:1` 在 column flex 里会盖掉 `height`，所以两者别同时写（曾经写成 `flex:1 + height:calc(100vh - 300px)`，结果算出 9792px 把整个列表都渲染了）。宽度只用 `ResizeObserver` 读出来算列数（`floor(宽 / 190)`）。

### 六、状态管理用 Pinia

跨组件状态一律放 `web/src/stores/`，一个领域一个文件，用 **setup store**（`defineStore('name', () => { … })`），不用 options 写法：

```ts
// web/src/stores/player.ts
export const usePlayerStore = defineStore('player', () => {
  const queue = ref<AssetRow[]>([]);
  const mode = useStorage<PlayMode>('tunehub.player.mode', 'order');
  function next(auto = false) { /* … */ }
  return { queue, mode, next };
});
```

- 组件里 `const player = usePlayerStore()`，模板直接 `player.queue`、`player.volume`（store 会把 ref 自动解包，不要再 `.value`）。
- **能丢的数据不持久化**：队列与当前曲目只存内存，刷新即清空——否则重启后会指向已删文件。
- **用户偏好要持久化**：音量 / 静音 / 播放顺序用 `@vueuse/core` 的 `useStorage`，键名统一 `tunehub.<领域>.<字段>`（现有 `tunehub.player.volume` / `.muted` / `.mode`）。
- 组件里不再写模块级 `reactive` 单例；`createPinia()` 在 `web/src/main.ts` 挂载前注册。

### 七、耗时操作用全屏等待

服务端是**单进程单线程**：`better-sqlite3` 是同步 API，扫描 / 检测这类操作跑起来时事件循环被占住，**所有请求一起排队**——不只是慢，是整页都不响应。所以「超过一眨眼」的操作必须给全屏反馈，否则用户会以为点了没反应而重复点，把请求叠上去。

```ts
// 任何组件里
const blocking = useBlockingStore();
await blocking.run({ label: '正在全量重建索引…', detail: '会清空索引重新入库' }, () => api.scan('full'));
```

- 组件是 `components/ui/UiBlocking.vue`，在 `App.vue` 里挂一次；状态在 `stores/blocking.ts`。
- `run()` 用**计数**而不是布尔：并发的耗时操作共用一个遮罩，全部结束才收起。
- `minMs`（默认 240）避免快操作闪一下；超过 1 秒才显示「已用 x.xs」，否则只显示「请稍候，不要关闭窗口」。
- 遮罩会挡住点击并盖满整页（`z-index: 150`，高于顶栏 20 / 播放栏 30 / 弹层 100），`role="status"` + `aria-busy`。
- 目前接入：文件夹页「扫描…」弹窗、打标后的自动扫描、设置页「重新扫描」、任务页「启动检测 / 单个任务」。纯读取类接口（列表、详情、搜索）是毫秒级，**不要**加遮罩。
- **有阶段进度的操作要显示进度条**：`stores/blocking.ts` 有 `setDetail()` / `setProgress(done, total)`，遮罩会在有总数时画一条进度条。扫描用它显示 `walk → meta n/N → text → write`，配合 `composables/scanProgress.ts` 的 `trackScanProgress()` 轮询 `/api/scan/progress`（250ms 一次，用完必须调返回的 stop）。

### 八、选路径用 PathPicker，不要让人手输

浏览器拿不到真实绝对路径（`<input type="file">` 只有相对路径），所以路径靠服务端列目录、前端做选择器：

```vue
<PathPicker v-model:open="pickOpen" :start="current" :anywhere="pickMode === 'root'" @pick="onPick" />
```

- 组件是 `components/PathPicker.vue`：盘符 / 主目录 / 已标记资料库作为快捷入口，面包屑 + 上一级导航，只列子目录，双击直接选中；`localStorage` 记住上次选的目录（`tunehub.picker.last`）。
- 起点接口 `GET /api/fs/drives` 只回盘符、主目录与资料库列表，内容仍走 `GET /api/fs/list`。
- **`anywhere`**：`GET /api/fs/list?anywhere=1` 放开「必须在资料库内」的校验。只有「添加资料库」这一种场景该用它——否则用户永远走不到资料库之外的目录，就没法把新目录加进来。它只读列目录，不写任何东西。
- 文件夹页只接入两处：「本地」视图的「添加资料库目录…」（`anywhere`）与路径条上的「选择文件夹…」（限制在资料库内）。**不要**再加「粘一个绝对路径」的输入框。

### 九、「本地」是资料库的唯一入口

文件夹页的导航是 `本地 / 资料库目录 / 子目录 / …`，`本地` 这个节点就是资料库清单：

- 点面包屑上的「本地」回到清单：列出全部资料库目录，每行可「打开 / 移出」，右上角「添加资料库目录…」。
- **资料库的增删只发生在这一处**。浏览视图里的行只能标成「分类 / 歌曲 / 素材」，没有「标为资料库」；其他页面（设置、音乐库、搜索）一律不提供资料库的选择或变更入口，设置页只列只读信息。
- 移出资料库只取消登记，不动磁盘文件（`DELETE /api/fs/tag`）。

### 十、列表工具栏只占一行，动作收进弹窗

- 列表上方**只有一行**工具栏：左边「全选 + 计数」，中间层级图例（带色点的小 chip，hover 用 `title` 解释），右边「筛选」。不要把筛选塞进面包屑行，也不要给图例配问号图标再开 tooltip——chip 自带的 title 就够了。
- 「模式 + 选项」这一类复合动作收进弹窗：扫描就是 `modules/folders/ScanDialog.vue`（增量 / 全量 + 重读元数据 + 当前统计），页面上只留右上角一个「扫描…」按钮。按钮并排 + 旁边挂勾选框的写法只会让工具栏越来越挤。

## 当前数据（示例）

- **53** 个作品 · **1601** 个素材 · **0** 个音乐人 · **464** 个文本（清空重扫后的当前结果，2026-11-29；音频合计 13.2GB / 565 个文件）

## API 一览

| 端点 | 说明 |
| --- | --- |
| `GET /api/works` · `GET /api/works/:id` | 作品列表（`?q/artist/status/platform/tag=1,2` 筛选、`sort=updated\|name\|created\|assets` 排序、分页；多个 tag 取交集） · 详情 + 素材 + 标签 |
| `GET /api/audio` | 音频库列表（`?q/artist/tag/sort=updated\|name\|duration\|size/limit`）；返回音频、所属作品/标签与全局统计 |
| `GET /api/works/options` · `PATCH /api/works/:id` | 编辑候选值（库里已出现过的艺人/分类/平台） · 改标题/艺人/分类/平台（空串＝清空；改过的字段重扫不覆盖） |
| `POST /api/works/:id/scan` | 只重扫该作品目录及全部子目录（含深层嵌套作品），补齐新增/变更文件与元数据；返回最新作品、错误数和耗时 |
| `PUT /api/works/:id/tags` | 整体替换作品标签（`{ tagIds: number[] }`，数组顺序即作品内标签顺序） |
| `POST /api/works/batch-tags` | 批量增删作品标签（`{ workIds, addTagIds?, removeTagIds? }`）；保留每个作品原有标签，新增追加到末尾，最多 2000 个作品 |
| `GET /api/tags` | 标签体系：分类（带计数）、标签（带使用次数）与未分类 |
| `POST/PATCH/DELETE /api/tag-categories` | 分类增删改（改名 / 换色 / 排序）；删除分类时其标签自动移到未分类 |
| `POST/PATCH/DELETE /api/tags` | 标签增删改（同分类内重名拒绝，可跨分类移动） |
| `POST /api/tags/restore-defaults` | 非破坏恢复默认 7 分类 + 种子标签：只补缺，不删自定义、不覆盖改名/换色 |
| `GET /api/plugins` · `PATCH /api/plugins/:id` | 插件列表（导航/UI 地址/启用状态/错误） · 启用或停用（`{ enabled }`，即时生效） |
| `/plugin-ui/<id>/*` · `/api/plugins/<id>/*` | 插件 UI 静态资源 · 插件自定义后端（由插件清单声明，停用后均返回 404） |
| `GET /api/search?q=` | 全局搜索（作品 + 文本命中） |
| `GET /api/text` · `POST /api/text/compare` | 文本列表（`?q=` 匹配路径/标题/作品名/**正文**） · 多文件对比 |
| `GET /api/hierarchy` | 资料库 + 全部标记 + 未标记建议 + `orphans`（标在资料库外的标记）+ `categories`（每个分类下已有几首作品、还差几个疑似歌曲） |
| `GET /api/fs/list?path=` | 目录浏览（只读，含层级与 workId；还没有资料库或带 `anywhere=1` 时放开路径限制） |
| `GET /api/fs/drives` | 盘符 + 主目录 + 已标记资料库（选目录对话框的快捷入口） |
| `POST /api/fs/tag` · `DELETE /api/fs/tag?path=` | 批量/单条打标 · 取消标记（标 `root` 即把该目录变成资料库） |
| `POST /api/scan` | `{mode:'incremental'\|'full', reparseAudio?:true}` 扫描；`reparseAudio` 强制重读音频元数据。扫描进行中再打会 `409` |
| `GET /api/scan/progress` | 扫描阶段与进度 `{ phase, done, total, elapsedMs, running }`（遮罩进度条用） |
| `GET /api/tasks` | 任务清单 + 上次结果 + 启动报告 |
| `POST /api/tasks/:id/run` · `POST /api/tasks/run-startup` | 运行单个任务 · 重跑启动检测 |
| `GET/PUT /api/config` | 进程级参数读写（port / dbPath / startup） |
| `GET /api/ext-types` | 扩展名字典 + 每类文件数/占用 + 库里「未登记」的扩展名 |
| `PUT /api/ext-types/:ext` | 改角色 / 中文名 / 可播放 / 可编辑 / 忽略（自动带点、小写归一） |
| `POST /api/ext-types/adopt` · `DELETE /api/ext-types/:ext` | 收录新扩展名 · 删除自定义或恢复内置默认 |
| `GET /media/:id` | 音频/图片流式输出（支持 Range） |

## 路线图

- **P0（已实现）**：文件夹四层标记、按标记扫描、增量扫描、文件夹浏览/标注/批量标记、启动检测任务、文本工作台（虚拟滚动 + 并排对比）、音频播放、作品属性可编辑（标题/艺人/分类/平台）、作品标签体系（分类/标签可编辑、打标、筛选、恢复默认、首页多选批量增删）、深浅色、类型检查（`pnpm typecheck`）。
- **P1**：先做剩下的数据安全止血（越界打标被拒、扫描互斥、打标不再连带扫描等，见 `设计方案.md` §六 P0-2/P0-3/P0-6/P0-7），再补文本可编辑写回、版本真相源、发布台账、筛选器、桌面化（Electron：托盘常驻 + 开机自启）。
- **P2**：文件监听（`fs.watch` 递归 + 去抖，见下文）、FTS5 全文检索、授权 / 版权台账 + 到期提醒、LRC 时间轴。
- **P3**：按名称规则的自动标记、创作看板、AI 助手（建议稿见 `设计方案-AI接入.md`）。

> 优先级依据与产能估算见 `设计方案-功能与选型.md`；实现要点见 `设计方案.md` §七。

## 文件监听（P2，方案）

**原理**：Windows 上 `ReadDirectoryChangesW` 提供内核级目录变更通知；Node 的 `fs.watch(dir, {recursive:true})` 已封装它。跨平台若想统一行为可引入 `chokidar`（macOS 用 FSEvents，Linux 用 inotify 递归模拟）——**当前项目未安装 chokidar**，先按 `fs.watch` 方案做。

**方案（复用现有增量引擎，不新增扫描逻辑）**：

1. 监听对象：只监听各资料库（`fs.watch` recursive），不监听分类/歌曲的每一层。
2. 事件过滤：忽略 `.mm-trash`（旧版回收站）、`.data`、`~$*`、`*.tmp`、DAW 缓存扩展名（`.peak`/`.pkf`/`.studioonemacro` 等）。
3. 去抖聚合：事件只记录「受影响的目录」，2 秒静默后合并成一批。
4. 精准增量：对每个受影响目录向上找最近的「歌曲」标记 → 只重算这些作品（`scanIncremental` 已支持按作品比对签名）。
5. 结果反馈：界面显示「检测到 N 个变更」气泡，可配置为自动应用或等待确认。
6. 兜底：监听只做提示与加速，永远保留手动/启动时的全量比对，避免漏事件导致索引漂移。

**注意点**：网络盘/移动硬盘的 recursive watch 可能不触发；超大库（>10 万文件）建议只监听「歌曲」层的父目录。

## 许可

[MIT](LICENSE) © 2026 walkinskyleo

可自由使用、修改、分发（含商业用途），保留版权与许可声明即可。第三方依赖各自遵循其原有协议（Vue / Fastify / Electron / better-sqlite3 等为 MIT，sharp 为 Apache-2.0）。

