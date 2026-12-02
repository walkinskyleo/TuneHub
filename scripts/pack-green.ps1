#requires -Version 5.1
<#
  组装曲径 TuneHub 免安装绿色版。
  产物：.release/TuneHub-0.1.0-green-alpha-win64.zip
  数据目录：exe 同级 TuneHubData\（配置/数据库/缩略图/Electron 缓存）。
#>
$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$Release = Join-Path $Root '.release'
$Name = 'TuneHub-0.1.0-green-alpha-win64'
$Version = '0.1.0-green-alpha'
$Stage = Join-Path $Release $Name
$Zip = Join-Path $Release "$Name.zip"
$AppAll = Join-Path $Release 'app-all'

function Invoke-Pnpm {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Args)
  & pnpm @Args
  if ($LASTEXITCODE -ne 0) { throw "pnpm $($Args -join ' ') 失败（exit $LASTEXITCODE）" }
}

Write-Host '[1/7] 图标 / 构建 Web / 插件与类型检查'
Invoke-Pnpm icons
Invoke-Pnpm build:web
Invoke-Pnpm build:plugins
Invoke-Pnpm --filter server typecheck
Invoke-Pnpm --filter @tunehub/plugin-sdk typecheck
Invoke-Pnpm --filter @tunehub/plugin-converter typecheck
Invoke-Pnpm --filter @tunehub/plugin-sampler typecheck

Write-Host '[2/7] 收集生产依赖'
if (Test-Path $AppAll) { Remove-Item $AppAll -Recurse -Force }
Invoke-Pnpm --filter server deploy --prod=false $AppAll

$ElectronDist = Join-Path $Root 'node_modules\electron\dist'
if (-not (Test-Path (Join-Path $ElectronDist 'electron.exe'))) {
  throw "找不到 Electron：$ElectronDist（先 pnpm install）"
}
$NodeExe = (Get-Command node -ErrorAction Stop).Source
if (-not (Test-Path $NodeExe)) { throw "找不到 Node 可执行文件：$NodeExe" }

Write-Host '[3/7] 准备空目录'
if (Test-Path $Stage) { Remove-Item $Stage -Recurse -Force }
New-Item -ItemType Directory -Path $Stage | Out-Null

Write-Host '[4/7] 复制 Electron 运行时'
Copy-Item (Join-Path $ElectronDist '*') $Stage -Recurse -Force
Rename-Item (Join-Path $Stage 'electron.exe') 'TuneHub.exe'

# Electron 发行版自带的是 Electron 图标；用 rcedit 把 exe 资源改成应用图标。
$TuneHubExe = Join-Path $Stage 'TuneHub.exe'
$IconIco = Join-Path $Root 'desktop\build\icon.ico'
if (-not (Test-Path $IconIco)) { throw "找不到图标：$IconIco（先 pnpm icons）" }
& node (Join-Path $Root 'scripts\set-exe-icon.mjs') $TuneHubExe $IconIco
if ($LASTEXITCODE -ne 0) { throw "设置 exe 图标失败（exit $LASTEXITCODE）" }

$AppDir = Join-Path $Stage 'resources\app'
New-Item -ItemType Directory -Path $AppDir -Force | Out-Null
Copy-Item (Join-Path $Root 'desktop') $AppDir -Recurse -Force
New-Item -ItemType Directory -Path (Join-Path $AppDir 'server') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $AppDir 'web') -Force | Out-Null
Copy-Item (Join-Path $Root 'server\src') (Join-Path $AppDir 'server\src') -Recurse -Force
Copy-Item (Join-Path $Root 'server\package.json') (Join-Path $AppDir 'server\package.json') -Force
Copy-Item (Join-Path $Root 'web\dist') (Join-Path $AppDir 'web\dist') -Recurse -Force
# 插件只带清单、可选后端源码和静态 UI；插件自己的 node_modules/src 运行期不需要。
$PluginsDir = Join-Path $AppDir 'plugins'
New-Item -ItemType Directory -Path $PluginsDir -Force | Out-Null
foreach ($plugin in Get-ChildItem (Join-Path $Root 'plugins') -Directory) {
  # sdk 是共享包，不是可启用插件
  if (-not (Test-Path (Join-Path $plugin.FullName 'plugin.json'))) { continue }
  $target = Join-Path $PluginsDir $plugin.Name
  New-Item -ItemType Directory -Path $target -Force | Out-Null
  Copy-Item (Join-Path $plugin.FullName 'plugin.json') $target -Force
  if (Test-Path (Join-Path $plugin.FullName 'server')) {
    Copy-Item (Join-Path $plugin.FullName 'server') (Join-Path $target 'server') -Recurse -Force
  }
  $ui = Join-Path $plugin.FullName 'ui'
  $uiDist = Join-Path $ui 'dist'
  if (Test-Path $uiDist) {
    New-Item -ItemType Directory -Path (Join-Path $target 'ui') -Force | Out-Null
    Copy-Item $uiDist (Join-Path $target 'ui\dist') -Recurse -Force
  } elseif (Test-Path $ui) {
    Copy-Item $ui (Join-Path $target 'ui') -Recurse -Force
    foreach ($junk in @('node_modules', 'src')) {
      $path = Join-Path $target "ui\$junk"
      if (Test-Path $path) { Remove-Item $path -Recurse -Force }
    }
  }
}
Copy-Item (Join-Path $AppAll 'node_modules') (Join-Path $AppDir 'node_modules') -Recurse -Force
New-Item -ItemType Directory -Path (Join-Path $AppDir 'runtime') -Force | Out-Null
Copy-Item $NodeExe (Join-Path $AppDir 'runtime\node.exe') -Force

# 构建期依赖不进入绿色包；tsx 运行时只需要 esbuild。
$Prune = @('typescript', '@types')
foreach ($p in $Prune) {
  $target = Join-Path $AppDir "node_modules\$p"
  if (Test-Path $target) { Remove-Item $target -Recurse -Force }
}

Write-Host '[5/7] 写 manifest 与数据目录'
$manifest = [ordered]@{
  name = 'tunehub'
  productName = '曲径 TuneHub'
  version = $Version
  private = $true
  description = '曲径 TuneHub 绿色版'
  main = 'desktop/main.cjs'
} | ConvertTo-Json -Depth 4
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path $AppDir 'package.json'), $manifest, $utf8NoBom)

$dataDir = Join-Path $Stage 'TuneHubData'
New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
$config = [ordered]@{
  port = 8787
  dbPath = 'tunehub.db'
  startup = [ordered]@{ autoScan = $true; prewarm = $true; disabledTasks = @() }
} | ConvertTo-Json -Depth 4
[IO.File]::WriteAllText((Join-Path $dataDir 'config.json'), $config, $utf8NoBom)

$readme = @'
曲径 TuneHub · 绿色版 0.1.0-green-alpha（Windows x64 免安装）

【启动】
1. 把整个文件夹解压到有写权限的位置（例如 D:\TuneHub，不要放 Program Files 或只读盘）。
2. 双击 TuneHub.exe。
3. 首次启动会自动创建数据库和默认标签；进入「文件夹」页，把资料库根目录添加/标记进来即可扫描。

【绿色版说明】
- 不写注册表、不建开始菜单、不需要安装 Node.js / pnpm。
- 配置、数据库、缩略图、Electron 缓存都在 TuneHubData\ 下；整个文件夹可以拷到 U 盘或另一台电脑继续用。
- 升级时只替换 TuneHub.exe 和 resources\，保留 TuneHubData\ 即可保留数据。
- 配置在 TuneHubData\config.json；数据库是 TuneHubData\tunehub.db。
- 页面由本机 127.0.0.1:8787 提供；端口被占用时修改 config.json 的 port，或先关闭占用程序。
- 退出应用时后台服务会一并结束；异常时可删除 TuneHubData\electron 后重启窗口壳。
- 若双击后没有窗口，查看 TuneHubData\desktop.log 的启动日志。

【注意】
- 这是未签名版本，Windows SmartScreen 可能提示“未知发布者”；选择“更多信息 → 仍要运行”。
- 测试/整理资料前请先备份 TuneHubData\，不要直接对重要资料库做删除操作。

【版本】
- TuneHub 0.1.0-green-alpha
- Electron 33
- 数据目录：程序目录\TuneHubData
'@
[IO.File]::WriteAllText((Join-Path $Stage 'README-绿色版.txt'), $readme, $utf8NoBom)

# 确保 resources/app 下没有测试残留
$stale = Join-Path $AppDir '.data'
if (Test-Path $stale) { Remove-Item $stale -Recurse -Force }
$staleConfig = Join-Path $AppDir 'config.json'
if (Test-Path $staleConfig) { Remove-Item $staleConfig -Force }

Write-Host '[6/7] 打包 ZIP'
if (Test-Path $Zip) { Remove-Item $Zip -Force }
Compress-Archive -Path $Stage -DestinationPath $Zip -CompressionLevel Optimal

Write-Host '[7/7] 校验与哈希'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [IO.Compression.ZipFile]::OpenRead($Zip)
try {
  $names = @($z.Entries | ForEach-Object { $_.FullName })
  $required = @(
    "$Name\TuneHub.exe",
    "$Name\README-绿色版.txt",
    "$Name\TuneHubData\config.json",
    "$Name\resources\app\package.json",
    "$Name\resources\app\desktop\main.cjs",
    "$Name\resources\app\server\src\core\config.ts",
    "$Name\resources\app\runtime\node.exe",
    "$Name\resources\app\web\dist\index.html",
    "$Name\resources\app\plugins\daw\plugin.json",
    "$Name\resources\app\plugins\daw\ui\index.html",
    "$Name\resources\app\plugins\converter\plugin.json",
    "$Name\resources\app\plugins\converter\ui\dist\app.js",
    "$Name\resources\app\plugins\sampler\plugin.json",
    "$Name\resources\app\plugins\sampler\ui\dist\app.js"
  )
  foreach ($item in $required) {
    if ($names -notcontains $item) { throw "ZIP 缺少：$item" }
  }
  $bad = $names | Where-Object { $_ -match '\\\.data\\|tunehub\.db$|musicianmanager\.db' }
  if ($bad) { throw "ZIP 含测试数据：$($bad -join ', ')" }
} finally {
  $z.Dispose()
}

$file = Get-Item $Zip
$hash = (Get-FileHash $Zip -Algorithm SHA256).Hash
$shaFile = Join-Path $Release "$Name.sha256.txt"
[IO.File]::WriteAllText($shaFile, "$hash *$Name.zip`r`n", $utf8NoBom)

Write-Host ''
Write-Host "绿色版：$Zip"
Write-Host ("大小：{0:N1} MB" -f ($file.Length / 1MB))
Write-Host "SHA256：$hash"
Write-Host "校验：$shaFile"
