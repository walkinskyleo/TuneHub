/**
 * 集中控制中心：跨页面的副作用动作都收在这里，页面只调用、不自己实现。
 *
 * - `folders/` 目录相关、`files/` 文件相关、`media/` 播放、`layout/` 界面、
 *   `nav/` 导航、`open/` 打开对象（详情 / 播放 / 预览）；`commands/` 是全量命令表与全局快捷键。
 * - 唯一入口就是这个文件：页面一律 `import { ... } from '../../control'`，
 *   不要直接 import 子目录，方便以后拆分/改名。
 */
export * from './commands'; // commands / getCommand / runCommand / formatKeybinding / 类型
export * from './folders'; // revealFolder / folderMenuItems
export * from './files'; // reveal / copyPath / openWithDefaultApp / fileMenuItems / parentDir
export * from './media'; // playAsset / toggleAsset / playList / addToQueue / isPlaying
export * from './open'; // openFileDetail / openWork / previewText / openTextLibrary / playAudio / playVideo / previewImage
export * from './layout'; // toggleRegion / showRegion / hideRegion / toggleZen / toggleFullscreen / toggleTheme
export * from './nav'; // back / forward / go / openSearch / closeSearch
export { installGlobalShortcuts } from './commands/shortcuts';
