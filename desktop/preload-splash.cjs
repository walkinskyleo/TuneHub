// 启动界面只拿到启动状态和三个动作，不暴露任何 Node / ipcRenderer 原始对象。
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('splashApi', {
  getState: () => ipcRenderer.invoke('splash:get-state'),
  onState: (cb) => {
    const handler = (_event, state) => cb(state);
    ipcRenderer.on('splash:state', handler);
    return () => ipcRenderer.off('splash:state', handler);
  },
  retry: () => ipcRenderer.invoke('splash:retry'),
  openLog: () => ipcRenderer.invoke('splash:open-log'),
  quit: () => ipcRenderer.invoke('splash:quit'),
});
