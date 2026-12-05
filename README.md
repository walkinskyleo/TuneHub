# 曲径 TuneHub

[![CI](https://github.com/walkinskyleo/TuneHub/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/walkinskyleo/TuneHub/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/walkinskyleo/TuneHub/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A520.6-3c873a.svg)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-11-f69220.svg)](https://pnpm.io/)

> 曲径通幽，好歌归家。

面向艺人的本地作品与资产管理工具。以「文件夹管理」为核心——你自己的目录结构说了算，曲径只负责把每首歌的母带、分轨、歌词、封面、授权、工程、笔记归到同一个作品下。

**默认只读索引，不移动、不改写你的原始文件。**

## 界面

<p align="center">
  <img src="docs/screenshots/01-works.png" alt="作品库" width="48%" />
  <img src="docs/screenshots/02-work-detail.png" alt="作品详情" width="48%" />
</p>
<p align="center">
  <img src="docs/screenshots/03-audio.png" alt="音频库" width="48%" />
  <img src="docs/screenshots/04-assets.png" alt="资产库" width="48%" />
</p>

## 功能

| 模块 | 说明 |
| --- | --- |
| 文件夹管理 | 资料库 › 分类 › 歌曲 › 资产组；另有「资产库」目录承载不属于作品的独立资产 |
| 作品库 | 按名称 / 艺人 / 分类筛选，100 条/页、滚动到底自动加载，多选批量增删标签或设置艺人 |
| 资产库 | 所有被索引文件都是资产；按类型 / 来源 / 标签 / 关键词筛选，100 条/页 + 虚拟滚动，支持独立资产标签、播放、打开、定位 |
| 音频库 | 跨作品和独立资产汇总音频，100 条/页、滚动到底自动加载，列表内试听；同时显示作品标签和资产标签 |
| 文本工作台 | 歌词、笔记、提示词并排对比；100 条/页、滚动到底自动加载，虚拟滚动 |
| 全文搜索 | 歌名 + 歌词 / 灵感 / 提示词正文，命中给摘要 |
| 播放器 | 流式播放、拖动进度，底部通栏、空闲自动隐藏；播放列表可自由加入 / 单个移除，刷新后保留 |
| 标签体系 | 标签分组 + 标签可编辑，支持批量打标与恢复默认 |
| 艺人管理 | 设置 → 艺人：新增、改名、删除；改名同步作品，删除清空作品上的艺人 |
| 文件类型 | 扩展名字典可配置：中文名、角色、可播放 / 可编辑 / 忽略 |
| 运行任务 | 启动检测：新增 / 变更 / 消失、资料库可达、数据库完整性、元数据缺口、标记有效性 |
| 插件 | 音频格式转换、录音采样、歌词打轴、DAW（占位），侧栏入口自动生成、可即时启停 |
| 桌面端 | Electron 外壳 + 绿色免安装版；绿色版数据放在程序目录，整包可移动 |
| 外观 | 浅色 / 深色，跟随系统 |

## 术语

- **作品**：一个被标成「歌曲」的目录。**资产**：所有被索引的文件；**资产组**：作品内用来给资产分组的目录。**资产库**：承载不属于作品的独立资产目录。
- **艺人、分类**是作品上的主值，单值；分类默认取所在文件夹分类，手填后覆盖，清空恢复。艺人可在「设置 → 艺人」里统一管理，作品里填新名字会自动登记。
- **平台**用「发行渠道」标签记录，可多选。
- **标签**是作品级的多值补充；音频库里的音频共享所属作品的标签。
- **标签分组**只用于整理标签，不是作品分类。默认的「制作状态」是补充标签，主值仍用分类；「发行渠道」用于记录平台。

## 技术栈

- 后端：Node.js + Fastify + better-sqlite3（SQLite）+ music-metadata + sharp
- 前端：Vue 3 + Vite + vue-router + Pinia + VueUse + Reka UI + Iconify（Phosphor）
- 插件：原生 TS / HTML / CSS；`plugins/sdk` 提供主题、宿主桥与 Web Components，converter 用 mediabunny 转码，sampler 用 wavesurfer 选段录音，lyric-timing 是纯静态的 LRC 打轴页
- 桌面：Electron 33；后端仍由 Node 运行（`tsx` 直接跑 TypeScript 源码）
- 结构：pnpm monorepo（`server` + `web`）

## 快速开始

需要 Node.js ≥ 20.6 与 pnpm。

```powershell
pnpm install

# 开发（桌面窗口；前后端热更新由外壳自动拉起）
pnpm desktop:dev

# 开发（只要浏览器界面）
pnpm dev            # http://localhost:5173，API 代理到 8787

# 本地生产模式
pnpm build:web
pnpm start          # http://127.0.0.1:8787

# 类型检查 / 测试
pnpm typecheck
pnpm test
```

> `pnpm desktop:dev` / `dev` 请从普通终端（PowerShell、Windows Terminal、快捷方式）启动。从 VS Code 扩展或受限终端启动时整条进程链是低完整性，Windows 会禁止应用调起资源管理器（`0xC0000142`）。

## 目录结构

```
TuneHub/
├── server/            # Fastify 后端：core（索引 / 扫描 / 数据库）+ modules（API）
├── web/               # Vue 3 前端（构建产物 web/dist，不入库）
├── plugins/           # 插件：sdk + converter / sampler / lyric-timing / daw
├── desktop/           # Electron 外壳、启动界面、图标
├── scripts/           # 绿色版打包、图标生成、数据清理
├── assets/            # 品牌源文件（app-icon.svg）
├── docs/              # 公开文档：手册、架构、规范、索引
├── 开发笔记/          # 本地开发笔记（不入库）：设计、功能、插件、实现、日志、待办
├── config.json        # 进程级参数
└── .data/             # 开发运行数据（自动生成，不入库）
```

前端 `web/src/` 分层：

```
api/          # 接口按领域拆分；api.ts 是公共 barrel，client/query 放通用请求与查询类型
modules/      # 页面 + 领域组件（library / folders / audio / text / system ...）
components/   # 外壳（layout）与通用 UI 原语（ui）
control/      # 命令、菜单、播放/布局等动作
stores/       # Pinia 领域状态
types/        # 跨层共享类型（layout / menu / media）
styles/       # theme / layout / pages / player / ui
```

## 文档

- [入门操作手册](docs/入门操作手册-0.1.0-alpha.md)
- [资产库架构](docs/资产库-架构.md)
- [文档规范](docs/文档规范.md)
- [文档索引](docs/README.md)

## 打包绿色版

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pack-green.ps1
```

- 产物在 `.release\`：`TuneHub-<版本>-green-win64.zip` 和对应的 `.sha256.txt`
- 版本名在 `scripts/pack-green.ps1` 顶部的 `$Name` / `$Version` 修改
- 首次运行可能被 SmartScreen 提示「未知发布者」（未签名），选「更多信息 → 仍要运行」
- 升级时只替换 `TuneHub.exe` 和 `resources\`，保留 `TuneHubData\` 即可保留数据

图标源文件是 `assets/app-icon.svg`，改完跑 `pnpm icons` 重新生成。

开发数据清理：`pnpm clean:data` 只预演，`pnpm clean:data:apply` 才删除。

## 配置

`config.json` 只放**进程级参数**（进程起来之前就要知道、数据库里装不下的东西）：

| 键 | 说明 |
| --- | --- |
| `port` | HTTP 端口，默认 `8787`，改完需重启 |
| `dbPath` | SQLite 路径；开发默认 `.data/tunehub.db`，绿色版默认 `tunehub.db` |
| `startup.autoScan` | 预留开关；当前启动统一走索引对账，尚未接入 |
| `startup.prewarm` | 启动后是否后台预热缩略图 |
| `startup.disabledTasks` | 启动时要跳过的任务 id |

资料库、艺人、分类都不在这里——它们的真相源是文件夹标记和数据库。开发数据在 `.data/`；绿色版在 exe 旁的 `TuneHubData/`（配置、数据库、缩略图、Electron 缓存）。

## 插件

插件放在 `plugins/<id>/`，包含 `plugin.json`，可选 `server/` 与独立 UI。宿主负责发现插件、托管 UI、隔离数据与故障；单个插件出错不影响启动。启用 / 停用在「设置 → 插件」，即时生效。

新增插件的约定和清单字段见 [plugins/README.md](plugins/README.md)。

## 设计规范（摘要）

- **token**：尺寸、颜色只用 `web/src/styles/theme.css` 的 `:root` 变量；z-index 只用 `--z-*`，不写裸数字。
- **Portal 内容不能用 scoped**：Select / Dialog / Tooltip / Popover 会 Teleport 到 `body`，样式必须用全局类或内联。
- **滚动容器用 `ScrollArea`**：容器要有确定高度；虚拟列表把 `view` 交给 `useVirtualList`，宿主尺寸交给布局。
- **跨页面业务状态用 Pinia**：setup store，一个领域一个文件；用户偏好用 `useStorage`，键名 `tunehub.<领域>.<字段>`。标签 / 艺人 / 统计统一走 `useLibraryMetaStore`，不要在页面里各调一次接口。
- **瞬时 UI 单例用模块 ref**：toast、inspector、媒体浮层这类不需要持久化和 devtools 的，保留模块级 ref，不必都塞 Pinia。
- **接口从 `web/src/api.ts` 引入**：领域实现在 `api/<domain>.ts`，通用请求在 `api/client.ts`，查询类型在 `api/query.ts`；不要绕过这层直接 fetch。
- **耗时操作用 `UiBlocking`**：带阶段进度时显示进度条；毫秒级读取不加遮罩。
- **选路径用 `PathPicker`**：不要让人手输绝对路径。
- **页面骨架**：侧栏 200（窄屏 64）+ 顶栏 56 + 页头 44 + 工具栏 44；页面标题在顶栏（`route.meta.title`），每页自己滚动，不再套外层 `ScrollArea`。
- **顶栏搜索**：约 220px 的短入口，点击打开 `SearchPalette`，结果里作品 / 文本各前 5 条；Enter 进完整搜索页。
- **少用线**：顶栏 / 页头 / 工具栏不画分割线；卡片和列表不套边框、不用重阴影，用底色、hover 和选中态区分。
- **工具栏只占一行**：扫描等复合动作收进弹窗；批量编辑走底部操作条。
- **批量编辑**：页头「编辑 / 完成」切换，行 / 卡片复选框；底部 `batch-bar` 放全选、计数、动作、清空；主题色渐变背景，样式在 `styles/` 共用。

组件清单、token 档位与实现细节见 `web/src/components/ui/` 和 `web/src/styles/`。

## 路线图

- **P1**：发布台账、文本可编辑写回、数据安全收尾（越界打标、打标后扫描收敛）
- **P2**：FTS5 全文检索、授权 / 版权台账、筛选器（缺封面 / 授权 / 重复）、LRC 时间轴、桌面托盘 / 开机自启
- **P3**：按名称规则自动标记、创作看板、AI 助手

## 许可

[MIT](LICENSE) © 2026 walkinskyleo

可自由使用、修改、分发（含商业用途），保留版权与许可声明即可。第三方依赖各自遵循其原有协议（Vue / Fastify / Electron / better-sqlite3 等为 MIT，sharp 为 Apache-2.0）。
