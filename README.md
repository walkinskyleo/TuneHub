# 曲径 TuneHub

[![CI](https://github.com/walkinskyleo/TuneHub/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/walkinskyleo/TuneHub/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/walkinskyleo/TuneHub/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A520.6-3c873a.svg)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-11-f69220.svg)](https://pnpm.io/)

> 曲径通幽，好歌归家。

面向个人音乐人和小型工作室的本地作品 / 资产索引工具。目录结构由你决定：把目录标成「作品」或「分类」，曲径负责扫描、归类、打标签、试听和查找。

**索引默认只读**：不移动、不改写入库文件。「整理」里执行计划时才按确认动文件，并支持撤销和回收站。

## 功能

| 模块 | 说明 |
| --- | --- |
| 文件夹与标记 | 资料库根、作品目录、自定义分类目录；标记后立即增量扫描，也可手动全量 / 增量扫描 |
| 首次启动 | 主页引导选择第一个资料库目录，自动扫描后继续引导标记作品 / 分类 |
| 作品库 | 网格 / 列表、搜索、艺人 / 标签筛选、排序、保存视图、批量打标签 / 改艺人；详情以内容层打开 |
| 分类页 | 自定义分类下的目录卡片；点开按文件类型分组查看资产，可编辑目录标签 |
| 全部资产 | 全部索引文件；按类型 / 来源 / 标签 / 关键词筛选，虚拟滚动，批量打标签 |
| 音频库 | 跨作品和分类汇总音频，列表内试听，按艺人 / 标签筛选、排序、保存视图 |
| 文本工作台 | 歌词、笔记、提示词浏览与并排对比 |
| 搜索 | 作品标题 / 艺人 + 文本正文关键词，命中给摘要 |
| 播放器 | 流式播放、进度、音量、顺序 / 循环 / 随机 / 单曲；播放列表跨重启保留 |
| 标签体系 | 分类 → 分组 → 标签；作品标签、资产标签、目录标签；支持批量与恢复默认 |
| 艺人管理 | 设置中新增 / 改名 / 删除，改名同步作品 |
| 文件类型 | 扩展名字典：角色、可播放 / 可编辑 / 忽略、中文名 |
| 整理 | 文件夹页右侧「整理」：体检（只读）、问题计划、执行、撤销、回收站 |
| 任务 | 启动检测、启动时自动增量扫描、缩略图预热 |
| 插件 | 转换、采样、歌词打轴、DAW 占位；侧栏入口与启停即时生效 |
| 外观 | 浅色 / 深色 / 跟随系统，皮肤、主色、背景与布局预设 |
| 桌面端 | Electron 外壳 + 绿色免安装版；数据可随程序目录整体移动 |

## 概念

| 词 | 含义 |
| --- | --- |
| 资料库 | 你添加进来的根目录，可以有多个，扫描从这里开始 |
| 作品 | 被标成「作品」的目录，一个目录 = 一部作品（文件夹菜单里的「默认分类」） |
| 分类 | 在「设置 → 标签」里新建的自定义分类，再到文件夹页把目录标为该分类；分类目录里的文件是资产，不产生作品 |
| 资产 | 所有被索引的文件：音频、歌词、笔记、封面、图片、文档、工程、视频、压缩包等 |
| 零散资产 | 资料库内既不属于作品、也不属于分类目录的文件 |
| 标签 | 作品 / 资产 / 分类目录的多值补充；分类目录的标签会被目录内资产继承 |

- 作品 / 分类目录都是边界，内部不能再嵌套标记。
- 作品和分类内部目录不再作为独立概念，资产按文件类型展示。
- 作品标题、艺人等手改字段不会被重新扫描覆盖。
- 标签按路径关联资产；重扫不丢，文件被移动时由「整理」同步迁移。

## 技术栈

- 后端：Node.js、Fastify、better-sqlite3、music-metadata、sharp
- 前端：Vue 3、Vite、vue-router、Pinia、VueUse、Reka UI、Iconify（Phosphor）
- 插件：独立 `plugin.json` + 可选后端入口 + iframe UI；`plugins/sdk` 提供主题、宿主桥、Web Components 与波形工具
- 桌面：Electron 33；后端仍由系统 Node 通过 `tsx` 运行
- 仓库：pnpm workspace（`server`、`web`、`plugins/*/ui`）

## 快速开始

需要 Node.js ≥ 20.6（CI 使用 22）与 pnpm 11。

```powershell
pnpm install

# 桌面开发：Electron + vite + tsx watch
pnpm desktop:dev

# 浏览器开发：http://localhost:5173，API 代理到 8787
pnpm dev

# 生产模式：先构建前端，再由后端托管 web/dist
pnpm build:web
pnpm start            # http://127.0.0.1:8787

# 检查与测试
pnpm typecheck
pnpm test

# 插件构建
pnpm build:plugins
```

- 开发端口固定：前端 `5173`（被占用会直接报错），后端 `8787`。
- `pnpm desktop:dev` / `pnpm dev` 建议从普通终端启动；受限终端里 Electron 可能无法初始化沙箱。
- `pnpm start` 不会自动构建前端，先跑 `pnpm build:web`。
- `pnpm test` 跑 server、plugin-sdk、converter、sampler 的测试；前端目前以 `typecheck` + 构建为准。

## 目录结构

```text
TuneHub/
├── server/          # Fastify + SQLite + 索引引擎
│   └── src/
│       ├── main.ts  # 进程生命周期
│       ├── app.ts   # Fastify 组装与错误契约
│       ├── core/    # 纯类型、文件分类、扩展名等定义
│       ├── db/      # 迁移、schema、Store 各领域
│       ├── index/   # 扫描、队列、抽取、对账、watcher
│       ├── features/# HTTP 路由（works/assets/audio/folders/tags/...）
│       ├── platform/# 配置、路径、错误、缩略图、shell
│       ├── jobs/    # 启动检测、缩略图预热
│       ├── organize/# 体检 / 计划 / 执行 / 撤销
│       └── plugins/ # 插件发现与宿主
├── web/             # Vue 3 前端
│   └── src/
│       ├── api/     # 按领域拆分的接口层
│       ├── modules/ # 页面与领域组件
│       ├── components/ # layout / ui / work / asset / media
│       ├── control/ # 跨页面动作与命令
│       ├── stores/  # Pinia 状态
│       ├── styles/  # token、布局、页面、播放器、UI
│       └── theme/   # 皮肤、主色、背景、布局
├── plugins/         # converter / sampler / lyric-timing / daw / sdk
├── desktop/         # Electron 主进程、启动窗、图标
├── scripts/         # 打包、图标、清理、重置
├── docs/            # 使用手册、架构、开发指南、文档规范
└── assets/          # 品牌源文件
```

## 数据与配置

- 开发数据：仓库根目录 `.data/`。
- 绿色版：`TuneHub.exe` 同级的 `TuneHubData/`。
- 可用 `TUNEHUB_HOME` 指定其他数据目录。
- 数据目录内包含 `config.json`、`tunehub.db`、`thumbs/`、`electron/`、`plugin-data/`、`plugins.json`。

`config.json` 只放进程级参数：

| 键 | 说明 |
| --- | --- |
| `port` | HTTP 端口，默认 `8787`，改后重启 |
| `dbPath` | SQLite 路径；开发默认 `.data/tunehub.db`，绿色版默认 `tunehub.db` |
| `startup.autoScan` | 启动时发现变更是否自动增量扫描 |
| `startup.prewarm` | 启动后是否后台预热缩略图 |
| `startup.disabledTasks` | 启动时跳过的任务 id |

资料库根、作品、分类、标签、艺人的真相源都在数据库 / 文件夹标记里，不在 `config.json` 中。

## 文档

- [文档索引](docs/README.md)
- [使用手册](docs/使用手册.md)
- [文件夹标注](docs/文件夹标注.md)
- [架构与数据](docs/架构与数据.md)
- [开发指南](docs/开发指南.md)
- [文档规范](docs/文档规范.md)
- [插件开发](plugins/README.md)

## 打包绿色版

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\pack-green.ps1
```

产物在 `.release/`，包含 `TuneHub-<版本>-green-win64.zip` 和 `.sha256.txt`。升级时替换 `TuneHub.exe` 与 `resources\`，保留 `TuneHubData\` 即可保留数据。

图标源文件是 `assets/app-icon.svg`；改动后跑 `pnpm icons`。

开发数据清理：`pnpm clean:data` 只预演，`pnpm clean:data:apply` 才删除。

## 许可

[MIT](LICENSE) © 2026 walkinskyleo

可自由使用、修改、分发（含商业用途），保留版权与许可声明即可。第三方依赖各自遵循其原有协议。
