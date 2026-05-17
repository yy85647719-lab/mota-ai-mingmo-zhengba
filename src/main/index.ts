import { app, BrowserWindow, ipcMain, safeStorage, shell } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import fs from 'node:fs/promises'
import path, { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  ApproveChapterInput,
  AgentChatInput,
  ConfirmBriefInput,
  GenerateDraftInput,
  GeneratePackageInput,
  IpcResult,
  ModelConnectionSettings,
  StreamedRequest,
  UpdateModelConnectionInput
} from '../shared/types'
import { getModelProviderConfig, normalizeModelProvider } from '../shared/modelProviders'
import { chatWithAgent, confirmBrief, generateDraft, generateOperationPackage } from './agents'
import { getModelSettings, setModelSettingsOverride } from './modelClient'
import { WorkspaceService } from './workspace'

const __dirname = dirname(fileURLToPath(import.meta.url))

let workspace: WorkspaceService
let savedModelSettings: {
  provider?: ModelConnectionSettings['provider']
  baseUrl?: string
  apiKey?: string
  encryptedApiKey?: string
  defaultModel?: string
  proxyUrl?: string
} = {}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1080,
    minHeight: 760,
    title: '墨塔AI',
    backgroundColor: '#f7f5ef',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (rendererUrl) {
    mainWindow.loadURL(rendererUrl)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function registerIpc(): void {
  ipcMain.handle('app:get-status', () => workspace.getStatus())

  ipcMain.handle('app:get-model-connection', () => getPublicModelConnection())

  ipcMain.handle('workspace:get-current-snapshot', () => safeIpc(() => workspace.getCurrentWorkspaceSnapshot()))

  ipcMain.handle('decision-ledger:list', async (_event, status) =>
    safeIpc(async () => ({ records: await workspace.listDecisionLedger(status || 'active') }))
  )

  ipcMain.handle('decision-ledger:update-status', async (_event, input) =>
    safeIpc(async () => ({
      records: await workspace.updateDecisionLedgerStatus(input.id, input.status)
    }))
  )

  ipcMain.handle('app:update-model-connection', async (_event, input: UpdateModelConnectionInput) =>
    safeIpc(() => updateModelConnection(input))
  )

  ipcMain.handle('agent:chat-stream', async (event, request: StreamedRequest<AgentChatInput>) =>
    safeStreamingIpc(event, request.streamId, () =>
      chatWithAgent(workspace, request.input, {
        onDisplayDelta: (delta) => event.sender.send('model-stream:delta', { streamId: request.streamId, delta })
      })
    )
  )

  ipcMain.handle('strategist:confirm-brief', async (_event, input: ConfirmBriefInput) =>
    safeIpc(() => confirmBrief(workspace, input.userIntent, input.briefDraft))
  )

  ipcMain.handle('archivist:generate-package', async (_event, input: GeneratePackageInput) =>
    safeIpc(() => generateOperationPackage(workspace, input))
  )

  ipcMain.handle('writer:generate-draft-stream', async (event, request: StreamedRequest<GenerateDraftInput>) =>
    safeStreamingIpc(event, request.streamId, () =>
      generateDraft(workspace, request.input, {
        onDelta: (delta) => event.sender.send('model-stream:delta', { streamId: request.streamId, delta })
      })
    )
  )

  ipcMain.handle('chapter:approve', async (_event, input: ApproveChapterInput) =>
    safeIpc(async () => {
      const record = await workspace.approveChapter({
        chapterText: input.chapterText,
        sourceTitle: input.sourceTitle,
        briefId: input.briefId,
        operationPackageId: input.operationPackageId,
        draftVersion: input.draftVersion,
        approvedChapterId: input.approvedChapterId
      })
      return { record }
    })
  )

  ipcMain.handle('app:open-workspace', async () =>
    safeIpc(async () => {
      await shell.openPath(workspace.projectRoot)
      return { opened: true }
    })
  )
}

async function loadModelConnection(): Promise<void> {
  try {
    const text = await fs.readFile(getModelConnectionPath(), 'utf8')
    savedModelSettings = decodeSavedModelSettings(JSON.parse(text) as typeof savedModelSettings)
    setModelSettingsOverride(savedModelSettings)
  } catch {
    savedModelSettings = {}
    setModelSettingsOverride({})
  }
}

async function updateModelConnection(input: UpdateModelConnectionInput): Promise<ModelConnectionSettings> {
  const current = getModelSettings()
  const provider = normalizeModelProvider(input.provider || savedModelSettings.provider || current.provider)
  const nextApiKey = resolveNextApiKey(input)
  const next = {
    provider,
    baseUrl: normalizeBaseUrl(input.baseUrl || current.baseUrl, provider),
    apiKey: nextApiKey,
    defaultModel: input.defaultModel?.trim() || getModelProviderConfig(provider).model || current.defaultModel,
    proxyUrl: normalizeOptionalProxyUrl(input.proxyUrl)
  }

  const diskSettings = encodeSavedModelSettings(next)
  savedModelSettings = decodeSavedModelSettings(diskSettings)
  setModelSettingsOverride(savedModelSettings)
  await fs.mkdir(path.dirname(getModelConnectionPath()), { recursive: true })
  await fs.writeFile(getModelConnectionPath(), JSON.stringify(diskSettings, null, 2), 'utf8')
  return getPublicModelConnection()
}

function getPublicModelConnection(): ModelConnectionSettings {
  const settings = getModelSettings()
  return {
    provider: settings.provider || 'openai-compatible',
    baseUrl: settings.baseUrl,
    defaultModel: settings.defaultModel,
    hasApiKey: Boolean(settings.apiKey),
    apiKeyStorage: getApiKeyStorage(),
    proxyUrl: settings.proxyUrl || null
  }
}

function resolveNextApiKey(input: UpdateModelConnectionInput): string | undefined {
  if (input.clearSavedApiKey) {
    return process.env.OPENAI_API_KEY || undefined
  }
  return input.apiKey?.trim() || savedModelSettings.apiKey || process.env.OPENAI_API_KEY || undefined
}

function encodeSavedModelSettings(settings: typeof savedModelSettings): typeof savedModelSettings {
  const { apiKey, encryptedApiKey: _encryptedApiKey, ...rest } = settings
  if (!apiKey || apiKey === process.env.OPENAI_API_KEY) return rest
  if (!safeStorage.isEncryptionAvailable()) {
    return { ...rest, apiKey }
  }
  return {
    ...rest,
    encryptedApiKey: safeStorage.encryptString(apiKey).toString('base64')
  }
}

function decodeSavedModelSettings(settings: typeof savedModelSettings): typeof savedModelSettings {
  if (!settings.encryptedApiKey) return settings
  try {
    return {
      ...settings,
      apiKey: safeStorage.decryptString(Buffer.from(settings.encryptedApiKey, 'base64'))
    }
  } catch {
    const { encryptedApiKey: _encryptedApiKey, apiKey: _apiKey, ...rest } = settings
    return rest
  }
}

function getApiKeyStorage(): ModelConnectionSettings['apiKeyStorage'] {
  if (savedModelSettings.encryptedApiKey && savedModelSettings.apiKey) return 'encrypted'
  if (savedModelSettings.apiKey && savedModelSettings.apiKey !== process.env.OPENAI_API_KEY) return 'plain'
  if (process.env.OPENAI_API_KEY) return 'environment'
  return 'none'
}

function getModelConnectionPath(): string {
  return path.join(app.getPath('userData'), 'model-connection.json')
}

function normalizeBaseUrl(value: string, provider: ModelConnectionSettings['provider']): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  if (trimmed) return trimmed
  return getModelProviderConfig(provider).baseUrl
}

function normalizeOptionalProxyUrl(value?: string | null): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed.replace(/\/+$/, '') : undefined
}

async function safeIpc<T>(work: () => Promise<T>): Promise<IpcResult<T>> {
  try {
    return { ok: true, data: await work() }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { ok: false, error: message.replace(/sk-[a-zA-Z0-9_-]+/g, 'sk-***') }
  }
}

async function safeStreamingIpc<T>(
  event: IpcMainInvokeEvent,
  streamId: string,
  work: () => Promise<T>
): Promise<IpcResult<T>> {
  try {
    const data = await work()
    event.sender.send('model-stream:end', { streamId })
    return { ok: true, data }
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).replace(/sk-[a-zA-Z0-9_-]+/g, 'sk-***')
    event.sender.send('model-stream:error', { streamId, error: message })
    return { ok: false, error: message }
  }
}

app.whenReady().then(async () => {
  await loadModelConnection()
  workspace = new WorkspaceService(app)
  await workspace.ensure()
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
