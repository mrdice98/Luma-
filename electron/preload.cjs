const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lumaDesktop', {
  isDesktop: true,
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  getPaths: () => ipcRenderer.invoke('app:get-paths'),
  toggleStartOnLogin: (openAtLogin) => ipcRenderer.invoke('app:toggle-start-on-login', openAtLogin),
  getLoginItemSettings: () => ipcRenderer.invoke('app:get-login-item-settings'),
});
