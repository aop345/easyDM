const { app, BrowserWindow, dialog, ipcMain, safeStorage, Menu } = require('electron')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { createDatabaseService } = require('./db/index.cjs')

/**
 * 开发模式标识，决定加载 Vite 地址还是打包产物。
 */
const isDev = !app.isPackaged

const PROJECT_FILTERS = [{ name: 'easyDM 项目文件', extensions: ['pdmx'] }]
const RECENT_PROJECTS_FILE = path.join(os.homedir(), '.easyDM', 'recent.json')

let quitAllowed = false
let quitRequested = false
let closePromptPending = false

ipcMain.handle('easydm:choose-save-path', async (_event, defaultName) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: '保存 easyDM 项目',
    defaultPath: defaultName,
    filters: PROJECT_FILTERS
  })
  return canceled ? null : filePath
})

ipcMain.handle('easydm:choose-open-file', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: '打开 easyDM 项目',
    filters: PROJECT_FILTERS,
    properties: ['openFile']
  })
  if (canceled || filePaths.length === 0) {
    return null
  }
  const filePath = filePaths[0]
  return { path: filePath, text: await fs.readFile(filePath, 'utf8') }
})

ipcMain.handle('easydm:write-project-file', async (_event, filePath, text) => {
  await fs.writeFile(filePath, text, 'utf8')
})

ipcMain.handle('easydm:read-recent-projects', async () => {
  try {
    const data = JSON.parse(await fs.readFile(RECENT_PROJECTS_FILE, 'utf8'))
    return Array.isArray(data) ? data.filter((item) => typeof item === 'string') : []
  } catch {
    return []
  }
})

ipcMain.handle('easydm:write-recent-projects', async (_event, paths) => {
  await fs.mkdir(path.dirname(RECENT_PROJECTS_FILE), { recursive: true })
  await fs.writeFile(RECENT_PROJECTS_FILE, JSON.stringify(paths, null, 2), 'utf8')
})

ipcMain.handle('easydm:quit-app', () => {
  quitAllowed = true
  app.quit()
})

ipcMain.handle('easydm:respond-close', (_event, confirmed) => {
  if (!closePromptPending) {
    return
  }
  closePromptPending = false
  if (!confirmed) {
    quitRequested = false
    return
  }
  quitAllowed = true
  if (quitRequested) {
    quitRequested = false
    app.quit()
    return
  }
  BrowserWindow.fromWebContents(_event.sender)?.close()
})

const databaseService = createDatabaseService()

ipcMain.handle('easydm:db-test', async (_event, config, password) => {
  return await databaseService.testConnection(config, password)
})

ipcMain.handle('easydm:db-inspect', async (_event, config, password) => {
  return await databaseService.inspectSchema(config, password)
})

ipcMain.handle('easydm:choose-database-file', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: '选择 SQLite 数据库文件',
    filters: [
      { name: 'SQLite 数据库', extensions: ['db', 'sqlite', 'sqlite3'] },
      { name: '所有文件', extensions: ['*'] }
    ],
    properties: ['openFile']
  })
  return canceled || filePaths.length === 0 ? null : filePaths[0]
})

/**
 * 凭据以系统加密后的密文落盘，密钥来自 OS（Keychain/DPAPI/libsecret）。
 */
const CREDENTIALS_FILE = path.join(app.getPath('userData'), 'credentials.enc.json')
let credentialsCache = null

async function loadCredentials() {
  if (credentialsCache) return credentialsCache
  try {
    const data = JSON.parse(await fs.readFile(CREDENTIALS_FILE, 'utf8'))
    credentialsCache = data && typeof data === 'object' ? data : {}
  } catch {
    credentialsCache = {}
  }
  return credentialsCache
}

async function persistCredentials() {
  await fs.mkdir(path.dirname(CREDENTIALS_FILE), { recursive: true })
  await fs.writeFile(CREDENTIALS_FILE, JSON.stringify(credentialsCache ?? {}), 'utf8')
}

function encryptSecret(value) {
  return safeStorage.encryptString(value).toString('base64')
}

function decryptSecret(encoded) {
  return safeStorage.decryptString(Buffer.from(encoded, 'base64'))
}

ipcMain.handle('easydm:credential-set', async (_event, ref, password) => {
  if (!ref || typeof password !== 'string') return
  const credentials = await loadCredentials()
  credentials[ref] = safeStorage.isEncryptionAvailable() ? encryptSecret(password) : Buffer.from(password, 'utf8').toString('base64')
  await persistCredentials()
})

ipcMain.handle('easydm:credential-get', async (_event, ref) => {
  if (!ref) return null
  const credentials = await loadCredentials()
  const encoded = credentials[ref]
  if (typeof encoded !== 'string') return null
  try {
    return safeStorage.isEncryptionAvailable() ? decryptSecret(encoded) : Buffer.from(encoded, 'base64').toString('utf8')
  } catch {
    return null
  }
})

ipcMain.handle('easydm:credential-delete', async (_event, ref) => {
  const credentials = await loadCredentials()
  if (ref in credentials) {
    delete credentials[ref]
    await persistCredentials()
  }
})

/**
 * LLM 请求统一在主进程发起，便于超时与错误结构与直连路径一致。
 */
async function callLlm(payload, forTest = false) {
  const { endpoint, apiKey, model, messages, tools, timeout = 120 } = payload ?? {}
  if (!endpoint || !model) {
    throw new Error('请先配置 LLM API 地址与模型名称。')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(1, Number(timeout) || 120) * 1000)
  try {
    const body = {
      model,
      messages: forTest
        ? [{ role: 'user', content: 'Reply with OK.' }]
        : messages,
      temperature: 0
    }
    if (!forTest && tools) {
      body.tools = tools
      body.tool_choice = { type: 'function', function: { name: 'submit_easydm_proposal' } }
    }
    const response = await fetch(`${String(endpoint).replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey ?? ''}` },
      body: JSON.stringify(body),
      signal: controller.signal
    })
    if (!response.ok) {
      throw new Error(`LLM 服务返回 ${response.status} ${response.statusText}`)
    }
    const data = await response.json()
    const message = data?.choices?.[0]?.message
    if (forTest) {
      return { success: true, message: `连接成功：${model}` }
    }
    return message?.tool_calls?.[0]?.function?.arguments || message?.content || ''
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || /aborted/i.test(error.message))) {
      const seconds = Math.max(1, Number(timeout) || 120)
      throw new Error(`LLM 请求超时（${seconds} 秒），请检查网络或增加请求超时时间。`)
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

const llmStreamControllers = new Map()
const llmCancelledRequests = new Set()

/**
 * 流式调用逐块转发模型输出；分片只用于展示，最终内容仍由渲染侧统一校验。
 */
async function callLlmStream(payload, sender) {
  const { endpoint, apiKey, model, messages, tools, timeout = 120, requestId } = payload ?? {}
  if (!endpoint || !model) {
    throw new Error('请先配置 LLM API 地址与模型名称。')
  }
  const controller = new AbortController()
  const seconds = Math.max(1, Number(timeout) || 120)
  llmStreamControllers.set(requestId, controller)
  const timer = setTimeout(() => controller.abort(), seconds * 1000)
  const emit = (type, text) => {
    if (!sender.isDestroyed()) {
      sender.send('easydm:llm-chunk', { requestId, type, text })
    }
  }
  let content = ''
  let toolArguments = ''
  try {
    const body = { model, messages, tools, temperature: 0, stream: true }
    if (tools) {
      body.tool_choice = { type: 'function', function: { name: 'submit_easydm_proposal' } }
    }
    const response = await fetch(`${String(endpoint).replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey ?? ''}` },
      body: JSON.stringify(body),
      signal: controller.signal
    })
    if (!response.ok) {
      throw new Error(`LLM 服务返回 ${response.status} ${response.statusText}`)
    }
    if (!response.body) {
      throw new Error('LLM 服务未返回流式响应。')
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) {
          continue
        }
        const data = trimmed.slice(5).trim()
        if (!data || data === '[DONE]') {
          continue
        }
        let parsed
        try {
          parsed = JSON.parse(data)
        } catch {
          continue
        }
        const delta = parsed?.choices?.[0]?.delta
        if (!delta) {
          continue
        }
        if (typeof delta.content === 'string' && delta.content) {
          content += delta.content
          emit('content', delta.content)
        }
        for (const call of delta.tool_calls ?? []) {
          const args = call?.function?.arguments
          if (typeof args === 'string' && args) {
            toolArguments += args
            emit('toolArgs', args)
          }
        }
      }
    }
    return { content, toolArguments }
  } catch (error) {
    if (llmCancelledRequests.has(requestId)) {
      llmCancelledRequests.delete(requestId)
      return { content, toolArguments, cancelled: true }
    }
    if (error instanceof Error && (error.name === 'AbortError' || /aborted/i.test(error.message))) {
      throw new Error(`LLM 请求超时（${seconds} 秒），请检查网络或增加请求超时时间。`)
    }
    throw error
  } finally {
    clearTimeout(timer)
    llmStreamControllers.delete(requestId)
    llmCancelledRequests.delete(requestId)
  }
}

ipcMain.handle('easydm:llm-chat', async (_event, payload) => callLlm(payload, false))
ipcMain.handle('easydm:llm-chat-stream', async (event, payload) => callLlmStream(payload, event.sender))
ipcMain.handle('easydm:llm-cancel', (_event, requestId) => {
  const controller = llmStreamControllers.get(requestId)
  if (controller) {
    llmCancelledRequests.add(requestId)
    controller.abort()
  }
})

ipcMain.handle('easydm:llm-test', async (_event, payload) => {
  try {
    return await callLlm(payload, true)
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : '连接测试失败，请检查地址、模型、API Key 与网络。' }
  }
})

function createWindow() {
  quitAllowed = false
  quitRequested = false
  closePromptPending = false

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    title: 'easyDM',
    icon: path.join(app.getAppPath(), 'build', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true
    }
  })

  win.on('close', (event) => {
    if (quitAllowed) {
      return
    }
    if (closePromptPending) {
      event.preventDefault()
      return
    }
    event.preventDefault()
    closePromptPending = true
    win.webContents.send('easydm:request-close-confirm')
  })

  if (isDev) {
    win.loadURL('http://localhost:5173')
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

app.on('before-quit', () => {
  if (!quitAllowed) {
    quitRequested = true
  }
})

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
