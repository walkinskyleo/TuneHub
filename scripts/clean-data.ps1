#Requires -Version 5.1
<#
  清理开发数据目录 .data 里的测试产物。

  默认只预演，不删除任何东西：
    pwsh -File scripts/clean-data.ps1

  确认后执行默认清理（测试浏览器 profile、截图、日志、tmp/perf）：
    pwsh -File scripts/clean-data.ps1 -Apply

  可选：
    -IncludeThumbs        清理缩略图缓存（会重新生成，比较慢）
    -IncludeBackup        清理 backup-* 旧库备份
    -IncludeElectronCache 清理 Electron 的 Cache（需要先退出桌面窗口）
#>
[CmdletBinding()]
param(
  [switch]$Apply,
  [switch]$IncludeThumbs,
  [switch]$IncludeBackup,
  [switch]$IncludeElectronCache
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Data = Join-Path $Root '.data'

if (-not (Test-Path -LiteralPath $Data)) {
  throw "找不到开发数据目录：$Data"
}

$script:Targets = [System.Collections.Generic.List[object]]::new()

function Get-SizeMb([string]$Path) {
  $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  if (-not $item) { return 0 }
  if (-not $item.PSIsContainer) { return [math]::Round($item.Length / 1MB, 2) }
  $sum = (Get-ChildItem -LiteralPath $Path -Recurse -Force -File -ErrorAction SilentlyContinue |
    Measure-Object Length -Sum).Sum
  if (-not $sum) { return 0 }
  return [math]::Round($sum / 1MB, 2)
}

function Add-Target([string]$Path, [string]$Kind) {
  if (-not (Test-Path -LiteralPath $Path)) { return }
  $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  if (-not $item) { return }
  $script:Targets.Add([pscustomobject]@{
    Kind = $Kind
    Path = $item.FullName
    Relative = $item.FullName.Substring($Data.Length).TrimStart('\')
    Mb = Get-SizeMb $item.FullName
    IsLink = [bool]($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
  })
}

# 1. 历次 headless Edge 测试 profile
Get-ChildItem -LiteralPath $Data -Directory -Force -Filter 'edge-*' -ErrorAction SilentlyContinue |
  ForEach-Object { Add-Target $_.FullName '测试浏览器 profile' }

# 2. 根目录截图、日志、临时文本
Get-ChildItem -LiteralPath $Data -File -Force -ErrorAction SilentlyContinue |
  Where-Object { $_.Extension -in '.png', '.log', '.txt' } |
  ForEach-Object { Add-Target $_.FullName '截图 / 日志' }

# 3. 调试临时目录与性能脚本
Add-Target (Join-Path $Data 'tmp') '临时目录'
Add-Target (Join-Path $Data 'perf') '性能测试'
Add-Target (Join-Path $Data 'perf.cjs') '性能测试'

# 4. 可选：旧库备份
if ($IncludeBackup) {
  Get-ChildItem -LiteralPath $Data -Directory -Force -Filter 'backup-*' -ErrorAction SilentlyContinue |
    ForEach-Object { Add-Target $_.FullName '旧库备份' }
}

# 5. 可选：缩略图缓存
if ($IncludeThumbs) {
  Add-Target (Join-Path $Data 'thumbs') '缩略图缓存'
}

# 6. 可选：Electron 缓存（保留 Local Storage / Preferences 等）
if ($IncludeElectronCache) {
  $electronRunning = [bool](Get-Process electron -ErrorAction SilentlyContinue)
  if ($electronRunning) {
    Write-Warning '检测到 Electron 正在运行，本次跳过 electron 缓存；请先退出桌面窗口再执行。'
  } else {
    foreach ($name in 'Cache', 'Code Cache', 'GPUCache', 'DawnWebGPUCache', 'DawnGraphiteCache', 'DawnCache') {
      Add-Target (Join-Path $Data (Join-Path 'electron' $name)) 'Electron 缓存'
    }
  }
}

if ($script:Targets.Count -eq 0) {
  Write-Host '没有需要清理的内容。'
  exit 0
}

$totalMb = [math]::Round(($script:Targets | Measure-Object Mb -Sum).Sum, 1)
Write-Host ''
Write-Host ("模式：{0}" -f ($(if ($Apply) { '执行删除' } else { '预演（不会删除）' })))
Write-Host ''
$script:Targets |
  Sort-Object Mb -Descending |
  Format-Table @{ Label = '类别'; Expression = { $_.Kind } },
               @{ Label = '大小(MB)'; Expression = { $_.Mb }; Align = 'right' },
               @{ Label = '路径'; Expression = { ".data\$($_.Relative)" } } -AutoSize
Write-Host ("合计：{0:N1} MB，{1} 项" -f $totalMb, $script:Targets.Count)
Write-Host ''
Write-Host '保留：tunehub.db* / config.json / plugins.json / plugin-data / electron 偏好设置 / thumbs（除非显式指定）'
Write-Host ''

if (-not $Apply) {
  Write-Host '这是预演。确认无误后加 -Apply 执行。'
  exit 0
}

$dataFull = [IO.Path]::GetFullPath($Data).TrimEnd('\') + '\'
$failed = [System.Collections.Generic.List[string]]::new()
$removedMb = 0.0
$removed = 0

foreach ($target in $script:Targets) {
  $full = [IO.Path]::GetFullPath($target.Path)
  if (-not $full.StartsWith($dataFull, [StringComparison]::OrdinalIgnoreCase)) {
    $failed.Add("拒绝越界路径：$full")
    continue
  }
  if ($target.IsLink) {
    Write-Warning "跳过符号链接/目录联结：$($target.Relative)"
    continue
  }
  try {
    Remove-Item -LiteralPath $full -Recurse -Force -ErrorAction Stop
    $removed += 1
    $removedMb += [double]$target.Mb
    Write-Host "已删除：$($target.Relative)（$($target.Mb) MB）"
  } catch {
    $failed.Add("$($target.Relative)：$($_.Exception.Message)")
  }
}

Write-Host ''
Write-Host ("完成：删除 {0} 项，释放约 {1:N1} MB" -f $removed, $removedMb)
if ($failed.Count -gt 0) {
  Write-Warning '以下项目未能删除（可能被占用）：'
  $failed | ForEach-Object { Write-Warning "  $_" }
  exit 1
}
