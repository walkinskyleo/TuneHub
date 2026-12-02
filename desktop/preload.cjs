// 只暴露窗口操作这几个口子给页面，别的什么都不给（contextIsolation 开着）。
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tunehub', {
  isDesktop: true,
  platform: process.platform,
  minimize: () => ipcRenderer.send('win:minimize'),
  close: () => ipcRenderer.send('win:close'),
  toggleMaximize: () => ipcRenderer.invoke('win:toggle-maximize'),
  isMaximized: () => ipcRenderer.invoke('win:is-maximized'),
  onMaximizedChange: (cb) => {
    const handler = (_event, value) => cb(Boolean(value));
    ipcRenderer.on('win:maximized-changed', handler);
    return () => ipcRenderer.off('win:maximized-changed', handler);
  },
  saveFile: (options) => ipcRenderer.invoke('file:save', options),
});
