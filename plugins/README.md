# TuneHub 插件

插件是 `plugins/<id>/` 下的一个独立目录。核心只负责发现它、托管它的 UI、把它的后端挂到固定前缀下，并把数据关进自己的目录；插件业务代码不进 `server/` 和 `web/`。

```
plugins/<id>/
├── plugin.json          # 必需：清单
├── server/              # 可选：后端入口，导出 register(app, ctx)
└── ui/                  # 可选：前端站点，入口 index.html
    └── index.html
```

`ui` 可以直接手写静态文件（如 `daw/` 的占位页），也可以是一个独立构建的包，构建产物放进 `ui/dist` 并把清单的 `ui` 指向它（如 `converter/`、`sampler/`）。

## plugin.json

```json
{
  "id": "daw",
  "name": "DAW 音频编辑",
  "version": "0.1.0",
  "description": "一句话说明",
  "icon": "ph:waveform",
  "nav": { "label": "DAW" },
  "server": "server/index.ts",
  "ui": "ui"
}
```

- `id` 必须与目录名一致，只允许小写字母、数字、中划线（最长 32）。
- `server` / `ui` 都可省略：没有 `ui` 就没有侧栏入口；没有 `server` 就只有前端。
- `nav.label` 是侧栏文字，缺省用 `name`；`icon` 目前只作为元数据保留，侧栏统一用插件图标。
- 路径必须是插件目录内的相对路径，`..` 越界会被拒绝。

## 后端入口

`server/index.ts`（会被 `tsx` 动态 import）导出：

```ts
import type { FastifyInstance } from 'fastify';

export interface PluginContext {
  id: string;
  dataDir: string; // DATA_ROOT/plugin-data/<id>，已创建
  log: (...args: unknown[]) => void;
}

export async function register(app: FastifyInstance, ctx: PluginContext) {
  app.get('/hello', async () => ({ id: ctx.id }));
}
```

注册的路由自动带 `/api/plugins/<id>` 前缀，例如上面的 `GET /api/plugins/daw/hello`。插件只能用 `ctx.dataDir` 存文件；核心不把数据库或 Store 交给插件。需要读音频库时，前端直接调用公开 API（`GET /api/audio`、`/media/<id>`）即可。

单个插件加载失败只会在 `GET /api/plugins` 的 `error` 字段里显示，不影响其它插件和主服务。

## UI

`ui` 目录是一个独立的静态站点，入口是 `index.html`。它被 iframe 加载，所以：

- 样式、全局变量、第三方库都不会污染宿主；
- 路由离开时 iframe 卸载，声音随之停止；
- 与宿主同源，可以直接 `fetch('/api/...')`、`fetch('/media/<id>')`；
- 宿主在 iframe 就绪后发送 `{ type: 'tunehub:context', payload: { theme, tokens, plugin } }`（白名单 CSS 变量），主题变化时再发 `{ type: 'tunehub:theme', payload: { theme, tokens } }`；旧的 `{ type: 'tunehub:theme', theme }` 仍然兼容；
- 首次可从 `location.search` 的 `?theme=` 读取初始主题；
- 可以手写原生 HTML/CSS/JS；需要 npm 依赖时，在自己的 `ui/` 包里构建后把产物放进 `ui/dist`。

### 使用插件 SDK

需要和宿主一致的外观、消息桥或波形时，给 `ui/package.json` 加 `"@tunehub/plugin-sdk": "workspace:*"`，然后：

```ts
import '@tunehub/plugin-sdk/ui.css';
import { connectTheme } from '@tunehub/plugin-sdk/theme';
import { connectHostBridge } from '@tunehub/plugin-sdk/bridge';
import { createWaveform, createRecorder } from '@tunehub/plugin-sdk/wavesurfer';
import '@tunehub/plugin-sdk/ui'; // 注册 th-button / th-card / th-dialog 等

const theme = connectTheme();
const host = connectHostBridge();
const wave = createWaveform(container, { height: 180 });
const recorder = createRecorder(recordContainer, { scrollingWaveform: true, scrollingWaveformWindow: 5 });
```

- `theme` 负责应用宿主 token、跟随切换，并提供深/浅色回退；
- `bridge` 负责 `ready` 握手、白名单消息、全屏请求和 `requestSaveFile()`（宿主返回 `{ok,path,canceled,error}`）；导出大文件统一走 `{type:'request',action:'save-file'}` 信封，宿主优先调用桌面端 `saveFile` IPC，其次用浏览器下载兜底；
- `ui` 是 Shadow DOM Web Components（`th-button`、`th-input`、`th-select`、`th-switch`、`th-card`、`th-dialog`、`th-spinner`），只消费 token；
- `wavesurfer` 封装 wavesurfer.js（固定 8.1.1）、Regions 与 RecordPlugin，并从 token 取波形/选区颜色；
- 不依赖 SDK 的纯手写插件仍然可用。

## 现有插件

- `converter`：音频格式转换。原生 TS + esbuild + SDK，依赖 mediabunny（`@mediabunny/mp3-encoder` / `aac-encoder` / `flac-encoder` 按需动态加载）；无后端，转换与下载都在浏览器内完成。开发：`pnpm --filter @tunehub/plugin-converter watch` / `test`。
- `sampler`：录音采样。原生 TS + esbuild + SDK；录音用 wavesurfer `RecordPlugin`（5 秒滚动实时波形），波形与选区用 wavesurfer.js + Regions（载入后默认整段，两端手柄可缩放，按住选区可整体左右移动），裁剪后用 mediabunny 的 MP3 编码器导出；保存位置优先原生文件选择器，桌面端经宿主 `save-file` 请求弹系统对话框，最后退回下载；无后端。开发：`pnpm --filter @tunehub/plugin-sampler watch` / `test`。
- `lyric-timing`：歌词打轴。纯静态页（`plugins/lyric-timing/ui/`），可从本地文件或音频库（弹窗搜索）选音频播放，空格 / 回车逐行写入当前时间，支持整体平移微调和导出 LRC；点任意行可单独改时间 / 清除，改完自动回到默认打轴并聚焦下一行；音频用 `Blob` URL 或 `/media` 在浏览器内播放，不上传，无后端。
- `sdk`：不是可启用插件，而是插件共用的主题/消息桥/Web Components/wavesurfer 包（`@tunehub/plugin-sdk`）。单测：`pnpm --filter @tunehub/plugin-sdk test`。
- `daw`：占位页（`plugins/daw/ui/index.html`），只保留入口和主题适配；音频编辑功能待重新设计。

## 启停与数据

- 设置 → 插件：启用/停用、打开、查看版本与数据目录。
- 停用是运行期门控：侧栏入口消失，`/plugin-ui/<id>/` 和 `/api/plugins/<id>/*` 立即返回 404；再启用无需重启。
- 状态存于 `DATA_ROOT/plugins.json`（`{ "disabled": ["id"] }`）；插件数据在 `DATA_ROOT/plugin-data/<id>/`。
- 插件是本地可信代码，隔离目标是工程/样式/故障隔离，不是防恶意代码的安全沙箱。

## 新增一个插件

1. 建 `plugins/<id>/plugin.json`，`id` 与目录名一致。
2. 需要后端就写 `server/index.ts` 并导出 `register`。
3. 需要界面就写 `ui/index.html`；如果 UI 需要依赖和构建，把包放进 `ui/` 并加入 `pnpm-workspace.yaml` 的 `plugins/*/ui`，构建到 `ui/dist` 后在清单里写 `"ui": "ui/dist"`；需要宿主主题/共用组件时加 `"@tunehub/plugin-sdk": "workspace:*"`。
4. 重启服务（或等 `pnpm dev` 的 tsx watch），侧栏和设置页会自动出现。
5. 需要进绿色版时，确认 `scripts/pack-green.ps1` 的插件复制覆盖到你的 `ui/dist`；`pnpm build:plugins` 会构建所有带 `build` 脚本的插件 UI。
