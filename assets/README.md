# assets

放品牌与桌面打包用的源文件，不放构建产物。

- `app-icon.svg`：应用图标的唯一源文件。`pnpm icons` 会用它生成：
  - `desktop/build/icon.png`（窗口图标）
  - `desktop/build/icon.ico`（exe 资源图标）
  - `web/public/icon.svg`（前端 favicon 副本）

改图标只改这里，然后跑 `pnpm icons`；不要直接改生成物。
