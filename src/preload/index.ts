import { contextBridge, ipcRenderer } from 'electron'
import type {
  ApproveChapterInput,
  ConfirmBriefInput,
  GeneratePackageInput,
  MotaAIApi,
  UpdateDecisionLedgerStatusInput,
  UpdateModelConnectionInput
} from '../shared/types'

const api: MotaAIApi = {
  getStatus: () => ipcRenderer.invoke('app:get-status'),
  getModelConnection: () => ipcRenderer.invoke('app:get-model-connection'),
  updateModelConnection: (input: UpdateModelConnectionInput) =>
    ipcRenderer.invoke('app:update-model-connection', input),
  getCurrentWorkspaceSnapshot: () => ipcRenderer.invoke('workspace:get-current-snapshot'),
  listDecisionLedger: (status) => ipcRenderer.invoke('decision-ledger:list', status),
  updateDecisionLedgerStatus: (input: UpdateDecisionLedgerStatusInput) =>
    ipcRenderer.invoke('decision-ledger:update-status', input),
  chatWithAgentStream: (input) => ipcRenderer.invoke('agent:chat-stream', input),
  confirmBrief: (input: ConfirmBriefInput) => ipcRenderer.invoke('strategist:confirm-brief', input),
  generateOperationPackage: (input: GeneratePackageInput) => ipcRenderer.invoke('archivist:generate-package', input),
  generateDraftStream: (input) => ipcRenderer.invoke('writer:generate-draft-stream', input),
  approveChapter: (input: ApproveChapterInput) => ipcRenderer.invoke('chapter:approve', input),
  openWorkspace: () => ipcRenderer.invoke('app:open-workspace'),
  onModelStreamDelta: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown): void => callback(payload as never)
    ipcRenderer.on('model-stream:delta', listener)
    return () => ipcRenderer.removeListener('model-stream:delta', listener)
  }
}

contextBridge.exposeInMainWorld('motaAI', api)
