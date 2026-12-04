const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('__EASYDM_FILES__', {
  chooseProjectSavePath: (defaultName) => ipcRenderer.invoke('easydm:choose-save-path', defaultName),
  chooseProjectOpenFile: () => ipcRenderer.invoke('easydm:choose-open-file'),
  writeProjectFile: (path, text) => ipcRenderer.invoke('easydm:write-project-file', path, text),
  readRecentProjects: () => ipcRenderer.invoke('easydm:read-recent-projects'),
  writeRecentProjects: (paths) => ipcRenderer.invoke('easydm:write-recent-projects', paths),
  chooseDatabaseFilePath: () => ipcRenderer.invoke('easydm:choose-database-file'),
  quitApp: () => ipcRenderer.invoke('easydm:quit-app'),
  onCloseRequest: (handler) => ipcRenderer.on('easydm:request-close-confirm', handler),
  offCloseRequest: (handler) => ipcRenderer.removeListener('easydm:request-close-confirm', handler),
  respondClose: (confirmed) => ipcRenderer.invoke('easydm:respond-close', confirmed)
})

contextBridge.exposeInMainWorld('__EASYDM_CREDENTIALS__', {
  setPassword: (ref, password) => ipcRenderer.invoke('easydm:credential-set', ref, password),
  getPassword: (ref) => ipcRenderer.invoke('easydm:credential-get', ref),
  deletePassword: (ref) => ipcRenderer.invoke('easydm:credential-delete', ref)
})

contextBridge.exposeInMainWorld('__EASYDM_LLM__', {
  chat: (payload) => ipcRenderer.invoke('easydm:llm-chat', payload),
  streamChat: (payload, onChunk) => {
    const requestId = payload?.requestId
    const listener = (_event, chunk) => {
      if (chunk?.requestId === requestId) {
        onChunk(chunk)
      }
    }
    ipcRenderer.on('easydm:llm-chunk', listener)
    return ipcRenderer.invoke('easydm:llm-chat-stream', payload).finally(() => {
      ipcRenderer.removeListener('easydm:llm-chunk', listener)
    })
  },
  cancel: (requestId) => ipcRenderer.invoke('easydm:llm-cancel', requestId),
  test: (payload) => ipcRenderer.invoke('easydm:llm-test', payload)
})

contextBridge.exposeInMainWorld('__EASYDM_DATABASE__', {
  testConnection: (config, password) => ipcRenderer.invoke('easydm:db-test', config, password),
  inspectSchema: (config, password) => ipcRenderer.invoke('easydm:db-inspect', config, password)
})
