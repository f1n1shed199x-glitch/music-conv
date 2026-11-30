const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ledieDesktop', {
  isDesktop: true,
  platform: process.platform,
  listCdDrives: () => ipcRenderer.invoke('cd:list-drives'),
  ripAudioCd: (driveLetter) => ipcRenderer.invoke('cd:rip-disc', driveLetter),
  lookupDiscId: (discId) => ipcRenderer.invoke('cd:lookup-discid', discId),
  onRipProgress: (listener) => {
    const wrapped = (_event, payload) => listener(payload);
    ipcRenderer.on('cd:rip-progress', wrapped);
    return () => {
      ipcRenderer.removeListener('cd:rip-progress', wrapped);
    };
  },
});
