import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  FolderOpen,
  Loader2,
  Monitor,
  Send,
  Settings,
  SlidersHorizontal,
  Upload
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, Dispatch, SetStateAction } from 'react'
import { modelProviderConfigs } from '../../shared/modelProviders'
import type {
  AppStatus,
  ArchivistEvent,
  ChapterBriefDraft,
  ChatMessage,
  ConfirmedChapterBrief,
  CurrentWorkspaceSnapshot,
  DraftChapter,
  LifecycleState,
  ModelConnectionSettings,
  ModelProvider,
  OperationPackage
} from '../../shared/types'

const lifecycleLabels: Record<LifecycleState, string> = {
  idea: '构思',
  brief_draft: 'brief 草案',
  brief_confirmed: 'brief 已确认',
  operation_packaged: '作战包已生成',
  drafting: '关将军冲锋中',
  draft_review: '正文审阅',
  approved: '定稿确认',
  ingested: '长史入库',
  cleanup_complete: '清场完成'
}

const modelOptions = [
  { value: 'gpt-5.5|xhigh', label: 'gpt5.5 超高' },
  { value: 'gpt-5.5|high', label: 'gpt5.5 高' },
  { value: 'gpt-5.5|medium', label: 'gpt5.5 中' },
  { value: 'gpt-5.5|low', label: 'gpt5.5 低' },
  { value: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
  { value: 'gemini-3-pro-preview', label: 'Gemini 3 Pro' },
  { value: 'deepseek-chat', label: 'DeepSeek Chat' },
  { value: 'qwen-plus', label: 'Qwen Plus' },
  { value: 'kimi-k2-0905-preview', label: 'Kimi K2' },
  { value: 'glm-4.6', label: 'GLM 4.6' }
]

const ARCHIVIST_MODEL = 'gpt-5.5|xhigh'
const providerOptions = modelProviderConfigs

const TYPEWRITER_INTERVAL_MS = 18
const DEFAULT_LEFT_WIDTH = 380
const DEFAULT_RIGHT_WIDTH = 320
const MIN_LEFT_WIDTH = 280
const DEFAULT_MAX_LEFT_WIDTH = 760
const MIN_RIGHT_WIDTH = 280
const DEFAULT_MAX_RIGHT_WIDTH = 560
const MIN_WRITER_WIDTH = 360
const DEFAULT_FONT_SCALE = 0.86
const FONT_SCALE_VERSION = '2'

type BusyLane = 'strategist' | 'writerChat' | 'writerBattle' | 'archivist'
export function App(): JSX.Element {
  if (!window.motaAI) return <BrowserPreviewFallback />
  return <DesktopApp />
}

function DesktopApp(): JSX.Element {
  const [status, setStatus] = useState<AppStatus | null>(null)
  const [lifecycle, setLifecycle] = useState<LifecycleState>('idea')
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth)
  const [leftWidth, setLeftWidth] = useState(() =>
    clamp(Number(localStorage.getItem('mota.leftWidth')) || DEFAULT_LEFT_WIDTH, MIN_LEFT_WIDTH, DEFAULT_MAX_LEFT_WIDTH)
  )
  const [rightWidth, setRightWidth] = useState(() =>
    clamp(Number(localStorage.getItem('mota.rightWidth')) || DEFAULT_RIGHT_WIDTH, MIN_RIGHT_WIDTH, DEFAULT_MAX_RIGHT_WIDTH)
  )
  const [archivistCollapsed, setArchivistCollapsed] = useState(
    () => localStorage.getItem('mota.archivistCollapsed') === 'true'
  )
  const [strategistBusy, setStrategistBusy] = useState<string | null>(null)
  const [writerChatBusy, setWriterChatBusy] = useState<string | null>(null)
  const [writerBattleBusy, setWriterBattleBusy] = useState<string | null>(null)
  const [archivistBusy, setArchivistBusy] = useState<string | null>(null)
  const [strategistModel, setStrategistModel] = useState('gpt-5.5')
  const [writerModel, setWriterModel] = useState('gpt-5.5')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('mota.darkMode') === 'true')
  const [fontScale, setFontScale] = useState(() => {
    const savedVersion = localStorage.getItem('mota.fontScaleVersion')
    if (savedVersion !== FONT_SCALE_VERSION) return DEFAULT_FONT_SCALE
    const saved = Number(localStorage.getItem('mota.fontScale'))
    return Number.isFinite(saved) && saved > 0 ? saved : DEFAULT_FONT_SCALE
  })
  const [connectionBaseUrl, setConnectionBaseUrl] = useState('https://www.msutools.cn')
  const [connectionProvider, setConnectionProvider] = useState<ModelProvider>('openai-compatible')
  const [connectionApiKey, setConnectionApiKey] = useState('')
  const [connectionDefaultModel, setConnectionDefaultModel] = useState('gpt-5.5')
  const [connectionProxyUrl, setConnectionProxyUrl] = useState('')
  const [connectionHasApiKey, setConnectionHasApiKey] = useState(false)
  const [connectionApiKeyStorage, setConnectionApiKeyStorage] = useState<ModelConnectionSettings['apiKeyStorage']>('none')
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [briefEditorOpen, setBriefEditorOpen] = useState(false)

  const [strategistInput, setStrategistInput] = useState('')
  const [writerInput, setWriterInput] = useState('')
  const [briefDraft, setBriefDraft] = useState<ChapterBriefDraft | null>(null)
  const [briefJson, setBriefJson] = useState('')
  const [confirmedBrief, setConfirmedBrief] = useState<ConfirmedChapterBrief | null>(null)
  const [operationPackage, setOperationPackage] = useState<OperationPackage | null>(null)
  const [draft, setDraft] = useState<DraftChapter | null>(null)
  const [draftText, setDraftText] = useState('')
  const [sourceTitle, setSourceTitle] = useState('')
  const [draftFinalizedForUpload, setDraftFinalizedForUpload] = useState(false)
  const [lastApprovedChapterId, setLastApprovedChapterId] = useState<string | null>(null)

  const [strategistMessages, setStrategistMessages] = useState<ChatMessage[]>([])
  const [writerMessages, setWriterMessages] = useState<ChatMessage[]>([])
  const [archivistEvents, setArchivistEvents] = useState<ArchivistEvent[]>([])
  const [currentSnapshot, setCurrentSnapshot] = useState<CurrentWorkspaceSnapshot | null>(null)

  const draftUploadBlockers = useMemo(
    () => getDraftUploadBlockers(draftText, draftFinalizedForUpload),
    [draftText, draftFinalizedForUpload]
  )
  const draftReadyForUpload = draftUploadBlockers.length === 0

  useEffect(() => {
    refreshStatus(true)
  }, [])

  useEffect(() => {
    function handleResize(): void {
      setViewportWidth(window.innerWidth)
    }

    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    localStorage.setItem('mota.leftWidth', String(leftWidth))
  }, [leftWidth])

  useEffect(() => {
    localStorage.setItem('mota.rightWidth', String(rightWidth))
  }, [rightWidth])

  useEffect(() => {
    localStorage.setItem('mota.archivistCollapsed', String(archivistCollapsed))
  }, [archivistCollapsed])

  useEffect(() => {
    localStorage.setItem('mota.darkMode', String(darkMode))
  }, [darkMode])

  useEffect(() => {
    localStorage.setItem('mota.fontScale', String(fontScale))
    localStorage.setItem('mota.fontScaleVersion', FONT_SCALE_VERSION)
  }, [fontScale])

  useEffect(() => {
    const maxLeft = computeMaxLeftWidth(viewportWidth, rightWidth)
    const maxRight = computeMaxRightWidth(viewportWidth, leftWidth)
    setLeftWidth((width) => clamp(width, MIN_LEFT_WIDTH, maxLeft))
    setRightWidth((width) => clamp(width, MIN_RIGHT_WIDTH, maxRight))
  }, [leftWidth, rightWidth, viewportWidth])

  const gridTemplateColumns = useMemo(
    () =>
      archivistCollapsed
        ? `minmax(${MIN_LEFT_WIDTH}px, ${leftWidth}px) 8px minmax(${MIN_WRITER_WIDTH}px, 1fr) 0px 0px`
        : `minmax(${MIN_LEFT_WIDTH}px, ${leftWidth}px) 8px minmax(${MIN_WRITER_WIDTH}px, 1fr) 8px minmax(${MIN_RIGHT_WIDTH}px, ${rightWidth}px)`,
    [archivistCollapsed, leftWidth, rightWidth]
  )
  const maxLeftWidth = computeMaxLeftWidth(viewportWidth, rightWidth)
  const maxRightWidth = computeMaxRightWidth(viewportWidth, leftWidth)
  const canStartNewChapter = lifecycle === 'cleanup_complete' && !archivistBusy && !writerBattleBusy && !writerChatBusy && !strategistBusy

  async function handleStrategistChat(): Promise<void> {
    const content = strategistInput.trim()
    if (!content || strategistBusy) return
    const userMessage = createMessage('user', content, 'complete')
    const nextMessages = [...strategistMessages, userMessage]

    setStrategistMessages(nextMessages)
    setStrategistInput('')
    setStrategistBusy('军师正在思考')
    let assistantMessageId: string | null = null
    let pendingDelta = ''
    const streamId = createStreamId('strategist')

    const result = await runModelStream(streamId, (delta) => {
      if (!delta) return
      pendingDelta += delta
      if (!assistantMessageId && !pendingDelta.trim()) return
      if (!assistantMessageId) {
        const nextAssistantMessage = createMessage('assistant', '', 'streaming')
        assistantMessageId = nextAssistantMessage.id
        setStrategistMessages((messages) => [...messages, nextAssistantMessage])
      }
      if (assistantMessageId) {
        const flushedDelta = pendingDelta
        appendMessageContent(setStrategistMessages, assistantMessageId, flushedDelta)
        pendingDelta = ''
      }
    }, () =>
      window.motaAI.chatWithAgentStream({
        streamId,
        input: {
          agent: 'strategist',
          messages: nextMessages,
          model: strategistModel,
          currentBriefDraft: readEditedBriefDraft(briefJson) || briefDraft
        }
      })
    )
    if (!result.ok || !result.data) {
      if (assistantMessageId) setMessageStatus(setStrategistMessages, assistantMessageId, 'failed')
      return fail(result.error, 'strategist')
    }

    if (assistantMessageId) {
      replaceMessageContent(setStrategistMessages, assistantMessageId, result.data.assistantMessage)
      setMessageStatus(setStrategistMessages, assistantMessageId, 'complete')
    } else {
      pushStrategist('assistant', result.data.assistantMessage)
    }
    if (result.data.briefDraft) {
      setBriefDraft(result.data.briefDraft)
      setBriefJson(JSON.stringify(result.data.briefDraft, null, 2))
      setLifecycle('brief_draft')
    }
    setStrategistBusy(null)
  }

  async function refreshStatus(setDefaultModel = false): Promise<void> {
    const appStatus = await window.motaAI.getStatus()
    const connection = await window.motaAI.getModelConnection()
    const snapshotResult = await window.motaAI.getCurrentWorkspaceSnapshot()
    setStatus(appStatus)
    if (snapshotResult.ok && snapshotResult.data) setCurrentSnapshot(snapshotResult.data)
    setConnectionProvider(connection.provider)
    setConnectionBaseUrl(connection.baseUrl)
    setConnectionDefaultModel(modelPresetForDisplay(connection.defaultModel))
    setConnectionProxyUrl(connection.proxyUrl || '')
    setConnectionHasApiKey(connection.hasApiKey)
    setConnectionApiKeyStorage(connection.apiKeyStorage)
    if (setDefaultModel) {
      const defaultModel = modelPresetForDisplay(connection.defaultModel || appStatus.defaultModel || 'gpt-5.5')
      setStrategistModel(defaultModel)
      setWriterModel(defaultModel)
    }
  }

  async function handleSaveConnection(): Promise<void> {
    if (settingsBusy) return
    await saveConnection(false)
  }

  async function handleClearSavedApiKey(): Promise<void> {
    if (settingsBusy) return
    await saveConnection(true)
  }

  async function saveConnection(clearSavedApiKey: boolean): Promise<void> {
    setSettingsBusy(true)
    const result = await window.motaAI.updateModelConnection({
      provider: connectionProvider,
      baseUrl: connectionBaseUrl,
      apiKey: connectionApiKey,
      clearSavedApiKey,
      defaultModel: connectionDefaultModel,
      proxyUrl: connectionProxyUrl
    })
    if (!result.ok || !result.data) {
      setSettingsBusy(false)
      return fail(result.error, [])
    }

    setConnectionBaseUrl(result.data.baseUrl)
    setConnectionProvider(result.data.provider)
    setConnectionDefaultModel(modelPresetForDisplay(result.data.defaultModel))
    setConnectionProxyUrl(result.data.proxyUrl || '')
    setConnectionHasApiKey(result.data.hasApiKey)
    setConnectionApiKeyStorage(result.data.apiKeyStorage)
    setConnectionApiKey('')
    setStrategistModel(modelPresetForDisplay(result.data.defaultModel))
    setWriterModel(modelPresetForDisplay(result.data.defaultModel))
    await refreshStatus(false)
    setSettingsBusy(false)
    if (!clearSavedApiKey) setSettingsOpen(false)
  }

  async function handlePushToArchivistAndWriter(): Promise<void> {
    if (!briefJson.trim() || archivistBusy || writerBattleBusy) return
    setDraftFinalizedForUpload(false)
    setLastApprovedChapterId(null)
    setArchivistBusy('长史正在确认 brief')

    let editedBrief: ChapterBriefDraft
    try {
      editedBrief = JSON.parse(briefJson) as ChapterBriefDraft
    } catch {
      return fail('brief JSON 无法解析。请检查编辑内容。', 'archivist')
    }

    setBriefDraft(editedBrief)
    const sourceIntent =
      [...strategistMessages].reverse().find((message) => message.role === 'user')?.content ||
      editedBrief.core_content ||
      ''
    pushArchivist('info', '收到军师推送', '正在确认 brief。')
    const confirmResult = await window.motaAI.confirmBrief({ userIntent: sourceIntent, briefDraft: editedBrief })
    if (!confirmResult.ok || !confirmResult.data) return fail(confirmResult.error, 'archivist')

    const confirmed = confirmResult.data.confirmedBrief
    setConfirmedBrief(confirmed)
    setLifecycle('brief_confirmed')
    pushStrategist('assistant', 'brief 已确认，已经推送给蒋长史。')
    pushArchivist('success', 'brief 已确认', confirmed.one_sentence_goal)

    setArchivistBusy('长史正在生成作战包')
    pushArchivist('info', '正在检索案牍', '正在读取 canon、人物状态、近期章节和相关证据。')
    const packageResult = await window.motaAI.generateOperationPackage({
      confirmedBrief: confirmed,
      model: ARCHIVIST_MODEL
    })
    if (!packageResult.ok || !packageResult.data) return fail(packageResult.error, 'archivist')

    const nextPackage = packageResult.data.operationPackage
    setOperationPackage(nextPackage)
    setLifecycle('operation_packaged')
    pushArchivist('success', '作战包已生成', nextPackage.confirmed_brief.one_sentence_goal)
    pushArchivist('success', '已发送给关将军', nextPackage.style_and_output_requirements.target_length)
    setArchivistBusy(null)

    setLifecycle('drafting')
    setWriterBattleBusy('关将军正在思考')
    setDraftText('')
    setDraft(null)
    pushArchivist('info', '关将军开始冲锋', '作战包已送达，正在生成本章正文。')
    let assistantMessageId: string | null = null
    let pendingDelta = ''
    const streamId = createStreamId('writerBattle')
    const draftResult = await runModelStream(streamId, (delta) => {
      if (!delta) return
      pendingDelta += delta
      if (!assistantMessageId && !pendingDelta.trim()) return
      if (!assistantMessageId) {
        const nextAssistantMessage = createMessage('assistant', '', 'streaming')
        assistantMessageId = nextAssistantMessage.id
        setWriterMessages((messages) => [...messages, nextAssistantMessage])
      }
      if (assistantMessageId) {
        const flushedDelta = pendingDelta
        appendMessageContent(setWriterMessages, assistantMessageId, flushedDelta)
        setDraftText((text) => text + flushedDelta)
        pendingDelta = ''
      }
    }, () =>
      window.motaAI.generateDraftStream({
        streamId,
        input: { operationPackage: nextPackage, model: writerModel }
      })
    )
    if (!draftResult.ok || !draftResult.data) {
      if (assistantMessageId) setMessageStatus(setWriterMessages, assistantMessageId, 'failed')
      return fail(draftResult.error, 'writerBattle')
    }

    setDraft(draftResult.data.draft)
    setDraftText(draftResult.data.draft.body)
    setSourceTitle(draftResult.data.draft.chapter_label || '')
    setLifecycle('draft_review')
    if (assistantMessageId) {
      replaceMessageContent(setWriterMessages, assistantMessageId, draftResult.data.draft.body)
      setMessageStatus(setWriterMessages, assistantMessageId, 'complete')
    } else {
      pushWriter('assistant', draftResult.data.draft.body)
    }
    setDraftFinalizedForUpload(true)
    pushArchivist('success', '正文输出完成', '正文已完整返回，合格后可上传定稿。')
    setWriterBattleBusy(null)
  }

  async function handleWriterChat(): Promise<void> {
    const content = writerInput.trim()
    if (!content || writerChatBusy) return
    const userMessage = createMessage('user', content, 'complete')
    const nextMessages = [...writerMessages, userMessage]

    setWriterMessages(nextMessages)
    setWriterInput('')
    setWriterChatBusy('关将军正在思考')
    setDraftFinalizedForUpload(false)
    let assistantMessageId: string | null = null
    let pendingDelta = ''
    const streamId = createStreamId('writerChat')

    const result = await runModelStream(streamId, (delta) => {
      if (!delta) return
      pendingDelta += delta
      if (!assistantMessageId && !pendingDelta.trim()) return
      if (!assistantMessageId) {
        const nextAssistantMessage = createMessage('assistant', '', 'streaming')
        assistantMessageId = nextAssistantMessage.id
        setWriterMessages((messages) => [...messages, nextAssistantMessage])
      }
      if (assistantMessageId) {
        const flushedDelta = pendingDelta
        appendMessageContent(setWriterMessages, assistantMessageId, flushedDelta)
        pendingDelta = ''
      }
    }, () =>
      window.motaAI.chatWithAgentStream({
        streamId,
        input: {
          agent: 'writer',
          messages: nextMessages,
          model: writerModel,
          operationPackage,
          currentDraftText: draftText
        }
      })
    )
    if (!result.ok || !result.data) {
      if (assistantMessageId) setMessageStatus(setWriterMessages, assistantMessageId, 'failed')
      return fail(result.error, 'writerChat')
    }

    if (result.data.draftChapterBody) {
      setDraftText(result.data.draftChapterBody)
      setLifecycle('draft_review')
      if (assistantMessageId) {
        replaceMessageContent(setWriterMessages, assistantMessageId, result.data.draftChapterBody)
        setMessageStatus(setWriterMessages, assistantMessageId, 'complete')
      } else {
        pushWriter('assistant', result.data.draftChapterBody)
      }
      setDraftFinalizedForUpload(true)
    } else if (result.data.assistantMessage.trim()) {
      if (assistantMessageId) {
        replaceMessageContent(setWriterMessages, assistantMessageId, result.data.assistantMessage)
        setMessageStatus(setWriterMessages, assistantMessageId, 'complete')
      } else {
        pushWriter('assistant', result.data.assistantMessage)
      }
    }
    if (assistantMessageId) setMessageStatus(setWriterMessages, assistantMessageId, 'complete')
    setWriterChatBusy(null)
  }

  async function handleApproveChapter(): Promise<void> {
    if (!draftReadyForUpload || archivistBusy || writerBattleBusy || writerChatBusy) return
    setArchivistBusy('定稿保存与长史入库中')
    setLifecycle('approved')
    pushArchivist('info', '收到定稿上传', '正在保存 approved chapter，并更新案牍。')

    try {
      const result = await window.motaAI.approveChapter({
        chapterText: draftText,
        sourceTitle: sourceTitle || briefDraft?.chapter_label || '未命名章节',
        briefId: confirmedBrief?.id || null,
        operationPackageId: operationPackage?.id || null,
        draftVersion: draft ? String(draft.version) : null,
        approvedChapterId: lastApprovedChapterId
      })
      if (!result.ok || !result.data) return fail(result.error, 'archivist')

      const record = result.data.record
      setOperationPackage(null)
      setLastApprovedChapterId(record.chapter_id)
      pushArchivist('success', '定稿入库完成', record.chapter_id)
      await refreshStatus(false)
      setLifecycle('cleanup_complete')
      setArchivistBusy(null)
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error), 'archivist')
    }
  }

  function fail(
    message?: string,
    lanes: BusyLane | BusyLane[] = ['strategist', 'writerChat', 'writerBattle', 'archivist']
  ): void {
    const text = message || '操作失败。'
    const visibleText = simplifyErrorMessage(text)
    const targets = Array.isArray(lanes) ? lanes : [lanes]
    if (targets.includes('strategist')) pushStrategist('system', visibleText)
    if (targets.includes('writerChat') || targets.includes('writerBattle')) {
      pushWriter('system', visibleText)
    }
    if (targets.includes('archivist')) pushArchivist('error', '蒋长史流程失败', visibleText)
    clearBusy(lanes)
  }

  function clearBusy(lanes: BusyLane | BusyLane[]): void {
    const targets = Array.isArray(lanes) ? lanes : [lanes]
    if (targets.includes('strategist')) setStrategistBusy(null)
    if (targets.includes('writerChat')) setWriterChatBusy(null)
    if (targets.includes('writerBattle')) setWriterBattleBusy(null)
    if (targets.includes('archivist')) setArchivistBusy(null)
  }

  function pushStrategist(role: ChatMessage['role'], content: string): void {
    if (role === 'assistant') {
      pushAnimatedMessage(setStrategistMessages, role, content)
      return
    }
    setStrategistMessages((messages) => [...messages, createMessage(role, content)])
  }

  function handleStartNewChapter(): void {
    if (!canStartNewChapter) return
    setLifecycle('idea')
    setBriefDraft(null)
    setBriefJson('')
    setConfirmedBrief(null)
    setOperationPackage(null)
    setDraft(null)
    setDraftText('')
    setSourceTitle('')
    setDraftFinalizedForUpload(false)
    setLastApprovedChapterId(null)
    setStrategistInput('')
    setWriterInput('')
    setStrategistMessages([])
    setWriterMessages([])
    setArchivistEvents([])
    setBriefEditorOpen(false)
    clearBusy(['strategist', 'writerChat', 'writerBattle', 'archivist'])
  }

  function handleResumeCurrentChapter(): void {
    if (!currentSnapshot?.canResume) return
    const nextBrief = currentSnapshot.latestBriefDraft
    const nextConfirmed = currentSnapshot.confirmedBrief
    const nextPackage = currentSnapshot.operationPackage
    const nextDraft = currentSnapshot.draft
    setBriefDraft(nextBrief)
    setBriefJson(nextBrief ? JSON.stringify(nextBrief, null, 2) : '')
    setConfirmedBrief(nextConfirmed)
    setOperationPackage(nextPackage)
    setDraft(nextDraft)
    setDraftText(currentSnapshot.draftText)
    setSourceTitle(currentSnapshot.sourceTitle || nextDraft?.chapter_label || nextConfirmed?.chapter_label || '')
    setDraftFinalizedForUpload(Boolean(currentSnapshot.draftText.trim()))
    setLastApprovedChapterId(null)
    setStrategistMessages(
      nextConfirmed
        ? [
            createMessage(
              'system',
              `已恢复 brief：${nextConfirmed.chapter_label || nextConfirmed.one_sentence_goal}`,
              'complete'
            )
          ]
        : []
    )
    setWriterMessages(
      currentSnapshot.draftText.trim()
        ? [createMessage('assistant', currentSnapshot.draftText, 'complete')]
        : nextPackage
          ? [createMessage('system', '已恢复作战包，可继续要求关将军生成正文。', 'complete')]
          : []
    )
    setLifecycle(inferLifecycleFromSnapshot(currentSnapshot))
    pushArchivist('success', '已恢复当前章节', currentSnapshot.progress?.next_action || '可继续上一轮工作。')
  }

  function pushWriter(role: ChatMessage['role'], content: string, onComplete?: () => void): void {
    if (role === 'assistant') {
      pushAnimatedMessage(setWriterMessages, role, content, onComplete)
      return
    }
    setWriterMessages((messages) => [...messages, createMessage(role, content)])
  }

  function pushArchivist(level: ArchivistEvent['level'], title: string, detail: string): void {
    setArchivistEvents((events) => [...events, createEvent(level, title, detail)].slice(-40))
  }

  return (
    <div className={`app-shell ${darkMode ? 'theme-dark' : 'theme-light'}`} style={{ '--font-scale': fontScale } as CSSProperties}>
      <header className="topbar">
        <div className="brand">
          <strong>墨塔AI</strong>
          <span>《文定书院》三司写作工作台</span>
        </div>
        <div className="status-strip">
          <button className="settings-button" onClick={() => setSettingsOpen(true)} title="模型与接口设置">
            <Settings size={16} />
            模型设置
          </button>
          <button className="settings-button" onClick={() => setAppearanceOpen(true)} title="外观设置">
            <SlidersHorizontal size={16} />
            外观
          </button>
          {lifecycle === 'cleanup_complete' && (
            <button className="primary start-new-button" onClick={handleStartNewChapter} disabled={!canStartNewChapter}>
              开始新章节
            </button>
          )}
          <span className="state-pill">{lifecycleLabels[lifecycle]}</span>
          <button className="icon-button" onClick={() => window.motaAI.openWorkspace()} title="打开工作区">
            <FolderOpen size={18} />
          </button>
        </div>
      </header>
      <main className="workspace" style={{ gridTemplateColumns }}>
        <StrategistPanel
          input={strategistInput}
          briefJson={briefJson}
          messages={strategistMessages}
          busy={Boolean(strategistBusy)}
          pushBusy={Boolean(archivistBusy || writerBattleBusy)}
          onInputChange={setStrategistInput}
          onBriefJsonChange={setBriefJson}
          briefEditorOpen={briefEditorOpen}
          onToggleBriefEditor={() => setBriefEditorOpen((open) => !open)}
          onSend={handleStrategistChat}
          onPush={handlePushToArchivistAndWriter}
          model={strategistModel}
          onModelChange={setStrategistModel}
        />
        <ResizeHandle onDrag={(delta) => setLeftWidth((width) => clamp(width + delta, MIN_LEFT_WIDTH, maxLeftWidth))} />
        <WriterPanel
          draftText={draftText}
          input={writerInput}
          sourceTitle={sourceTitle}
          messages={writerMessages}
          chatBusy={Boolean(writerChatBusy)}
          battleBusy={Boolean(writerBattleBusy)}
          approveBusy={Boolean(archivistBusy || writerBattleBusy || writerChatBusy) || !draftReadyForUpload}
          uploadBlockers={draftUploadBlockers}
          onInputChange={setWriterInput}
          onSend={handleWriterChat}
          onApprove={handleApproveChapter}
          model={writerModel}
          onModelChange={setWriterModel}
        />
        {!archivistCollapsed && (
          <ResizeHandle onDrag={(delta) => setRightWidth((width) => clamp(width - delta, MIN_RIGHT_WIDTH, maxRightWidth))} />
        )}
        <ArchivistPanel
          collapsed={archivistCollapsed}
          events={archivistEvents}
          operationPackage={operationPackage}
          status={status}
          currentSnapshot={currentSnapshot}
          busy={Boolean(archivistBusy)}
          busyText={archivistBusy}
          onCollapse={() => setArchivistCollapsed(true)}
          onResumeCurrentChapter={handleResumeCurrentChapter}
        />
      </main>

      {archivistCollapsed && (
        <button className="restore-archivist" onClick={() => setArchivistCollapsed(false)} title="展开长史">
          <ChevronLeft size={18} />
          长史
        </button>
      )}
      {settingsOpen && (
        <ModelSettingsDialog
          provider={connectionProvider}
          baseUrl={connectionBaseUrl}
          apiKey={connectionApiKey}
          defaultModel={connectionDefaultModel}
          proxyUrl={connectionProxyUrl}
          hasApiKey={connectionHasApiKey}
          apiKeyStorage={connectionApiKeyStorage}
          busy={settingsBusy}
          onProviderChange={(provider) => {
            const config = providerOptions.find((option) => option.value === provider)
            setConnectionProvider(provider)
            if (config) {
              setConnectionBaseUrl(config.baseUrl)
              setConnectionDefaultModel(config.model)
            }
          }}
          onBaseUrlChange={setConnectionBaseUrl}
          onApiKeyChange={setConnectionApiKey}
          onDefaultModelChange={setConnectionDefaultModel}
          onProxyUrlChange={setConnectionProxyUrl}
          onClose={() => setSettingsOpen(false)}
          onSave={handleSaveConnection}
          onClearSavedApiKey={handleClearSavedApiKey}
        />
      )}
      {appearanceOpen && (
        <AppearanceDialog
          darkMode={darkMode}
          fontScale={fontScale}
          onDarkModeChange={setDarkMode}
          onFontScaleChange={setFontScale}
          onClose={() => setAppearanceOpen(false)}
        />
      )}
    </div>
  )
}

interface AppearanceDialogProps {
  darkMode: boolean
  fontScale: number
  onDarkModeChange: (value: boolean) => void
  onFontScaleChange: (value: number) => void
  onClose: () => void
}

function BrowserPreviewFallback(): JSX.Element {
  return (
    <main className="browser-fallback">
      <section className="browser-fallback-panel">
        <div className="fallback-icon">
          <Monitor size={28} />
        </div>
        <h1>墨塔AI 桌面工作台</h1>
        <p>当前是在普通浏览器预览中打开。完整写作流程需要 Electron 桌面窗口提供本地工作区、文件系统和安全 IPC。</p>
        <div className="fallback-steps">
          <span>启动方式</span>
          <code>npm run dev</code>
          <span>然后使用自动打开的桌面窗口。</span>
        </div>
        <div className="fallback-preview-grid">
          <div>
            <strong>诸葛军师</strong>
            <span>整理章节意图与 brief</span>
          </div>
          <div>
            <strong>关将军</strong>
            <span>输出完整正文</span>
          </div>
          <div>
            <strong>蒋长史</strong>
            <span>管理案牍、恢复章节、维护决策</span>
          </div>
        </div>
      </section>
    </main>
  )
}

function AppearanceDialog(props: AppearanceDialogProps): JSX.Element {
  return (
    <div className="modal-backdrop" role="presentation">
      <section className="settings-dialog" role="dialog" aria-modal="true" aria-label="外观设置">
        <div className="settings-dialog-header">
          <h2>外观设置</h2>
          <button className="icon-button" onClick={props.onClose} title="关闭">
            ×
          </button>
        </div>
        <label className="settings-toggle">
          <input
            type="checkbox"
            checked={props.darkMode}
            onChange={(event) => props.onDarkModeChange(event.target.checked)}
          />
          <span>夜间模式</span>
        </label>
        <label className="settings-field">
          <span>字体大小：{Math.round(props.fontScale * 100)}%</span>
          <input
            type="range"
            min="0.78"
            max="1.12"
            step="0.02"
            value={props.fontScale}
            onChange={(event) => props.onFontScaleChange(Number(event.target.value))}
          />
        </label>
        <div className="settings-dialog-actions">
          <button
            onClick={() => {
              props.onDarkModeChange(false)
              props.onFontScaleChange(DEFAULT_FONT_SCALE)
            }}
          >
            恢复默认
          </button>
          <button className="primary" onClick={props.onClose}>
            完成
          </button>
        </div>
      </section>
    </div>
  )
}

interface StrategistPanelProps {
  input: string
  briefJson: string
  messages: ChatMessage[]
  busy: boolean
  pushBusy: boolean
  onInputChange: (value: string) => void
  onBriefJsonChange: (value: string) => void
  briefEditorOpen: boolean
  onToggleBriefEditor: () => void
  onSend: () => void
  onPush: () => void
  model: string
  onModelChange: (value: string) => void
}

interface ModelSettingsDialogProps {
  provider: ModelProvider
  baseUrl: string
  apiKey: string
  defaultModel: string
  proxyUrl: string
  hasApiKey: boolean
  apiKeyStorage: ModelConnectionSettings['apiKeyStorage']
  busy: boolean
  onProviderChange: (value: ModelProvider) => void
  onBaseUrlChange: (value: string) => void
  onApiKeyChange: (value: string) => void
  onDefaultModelChange: (value: string) => void
  onProxyUrlChange: (value: string) => void
  onClose: () => void
  onSave: () => void
  onClearSavedApiKey: () => void
}

function ModelSettingsDialog(props: ModelSettingsDialogProps): JSX.Element {
  const provider = providerOptions.find((option) => option.value === props.provider) || providerOptions[0]
  const apiKeyOptional = props.provider === 'ollama'
  const canClearSavedApiKey = props.apiKeyStorage === 'encrypted' || props.apiKeyStorage === 'plain'

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="settings-dialog" role="dialog" aria-modal="true" aria-label="模型与接口设置">
        <div className="settings-dialog-header">
          <h2>模型与接口设置</h2>
          <button className="icon-button" onClick={props.onClose} disabled={props.busy} title="关闭">
            ×
          </button>
        </div>
        <label className="settings-field">
          <span>接口类型</span>
          <select
            value={props.provider}
            onChange={(event) => props.onProviderChange(event.target.value as ModelProvider)}
          >
            {providerOptions.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="settings-field">
          <span>API URL</span>
          <input
            value={props.baseUrl}
            onChange={(event) => props.onBaseUrlChange(event.target.value)}
            placeholder={provider.baseUrl}
          />
        </label>
        <label className="settings-field">
          <span>{apiKeyOptional ? 'API Key（可选）' : 'API Key'}</span>
          <input
            value={props.apiKey}
            onChange={(event) => props.onApiKeyChange(event.target.value)}
            placeholder={apiKeyOptional ? '本地接口通常可留空' : props.hasApiKey ? '已保存；留空则继续使用原 Key' : '请输入 API Key'}
            type="password"
          />
        </label>
        <div className="settings-key-status">
          <span>{apiKeyStorageLabel(props.apiKeyStorage)}</span>
          {canClearSavedApiKey && (
            <button onClick={props.onClearSavedApiKey} disabled={props.busy} type="button">
              清除已保存 Key
            </button>
          )}
        </div>
        <label className="settings-field">
          <span>默认模型</span>
          <input
            list="model-presets"
            value={props.defaultModel}
            onChange={(event) => props.onDefaultModelChange(event.target.value)}
            placeholder={provider.model}
          />
          <datalist id="model-presets">
            {modelOptions.map((option) => (
              <option value={option.value} key={option.value} label={option.label} />
            ))}
          </datalist>
        </label>
        <label className="settings-field">
          <span>代理地址</span>
          <input
            value={props.proxyUrl}
            onChange={(event) => props.onProxyUrlChange(event.target.value)}
            placeholder="例如：http://127.0.0.1:10809；不需要代理可留空"
          />
        </label>
        <p className="settings-hint">{provider.hint}</p>
        <div className="settings-dialog-actions">
          <button onClick={props.onClose} disabled={props.busy}>
            取消
          </button>
          <button className="primary" onClick={props.onSave} disabled={props.busy || !props.baseUrl.trim()}>
            {props.busy ? '保存中' : '保存'}
          </button>
        </div>
      </section>
    </div>
  )
}

function useAutoScroll<T extends HTMLElement>(dependencies: unknown[]) {
  const ref = useRef<T | null>(null)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' })
  }, dependencies)

  return ref
}

function StrategistPanel(props: StrategistPanelProps): JSX.Element {
  const streamRef = useAutoScroll<HTMLDivElement>([
    props.messages,
    props.busy,
    props.briefJson,
    props.briefEditorOpen
  ])
  const hasStreamingAssistant = props.messages.some(
    (message) => message.role === 'assistant' && message.status === 'streaming'
  )

  return (
    <section className="panel strategist-panel">
      <div className="panel-heading title-action">
        <PanelTitle title="诸葛军师" />
        <button
          className="panel-title-action-button"
          onClick={props.onPush}
          disabled={props.pushBusy || !props.briefJson.trim()}
          title="推送给蒋长史"
        >
          <Send size={15} />
          推送长史
        </button>
      </div>
      {props.briefJson.trim() && (
        <BriefArtifactCard
          briefJson={props.briefJson}
          onBriefJsonChange={props.onBriefJsonChange}
          editorOpen={props.briefEditorOpen}
          onToggleEditor={props.onToggleBriefEditor}
        />
      )}
      <div className="message-stream conversation-stream" ref={streamRef}>
        {props.messages.length === 0 && !props.briefJson.trim() && (
          <EmptyConversation text="把下一章的想法、疑问或修改要求交给军师，他会帮你梳理成可执行的章纲。" />
        )}
        {props.messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        {props.busy && !hasStreamingAssistant && <ThinkingStatus text="军师正在思考" />}
      </div>
      <Composer
        value={props.input}
        placeholder="和军师正常交流。你可以讨论章节，也可以让它生成或修改 brief。"
        disabled={props.busy}
        sendDisabled={props.busy || !props.input.trim()}
        sendTitle="发送给军师"
        model={props.model}
        onModelChange={props.onModelChange}
        onChange={props.onInputChange}
        onSend={props.onSend}
      />
    </section>
  )
}

interface WriterPanelProps {
  draftText: string
  input: string
  sourceTitle: string
  messages: ChatMessage[]
  chatBusy: boolean
  battleBusy: boolean
  approveBusy: boolean
  uploadBlockers: string[]
  onInputChange: (value: string) => void
  onSend: () => void
  onApprove: () => void
  model: string
  onModelChange: (value: string) => void
}

function WriterPanel(props: WriterPanelProps): JSX.Element {
  const uploadLabel = props.approveBusy ? '等待完整正文' : '上传全章节'
  const uploadTitle = props.uploadBlockers.length > 0 ? props.uploadBlockers.join('；') : '上传全章节'
  const streamRef = useAutoScroll<HTMLDivElement>([props.messages, props.chatBusy, props.battleBusy, props.draftText])
  const hasStreamingAssistant = props.messages.some(
    (message) => message.role === 'assistant' && message.status === 'streaming'
  )

  return (
    <section className="panel writer-panel">
      <div className="panel-heading title-action">
        <PanelTitle title="关将军" />
        <button
          className="panel-title-action-button"
          onClick={props.onApprove}
          disabled={props.approveBusy || !props.draftText.trim()}
          title={uploadTitle}
        >
          <Upload size={15} />
          {uploadLabel}
        </button>
      </div>
      <div className="message-stream conversation-stream writer-stream" ref={streamRef}>
        {props.messages.length === 0 && !props.draftText.trim() && !props.battleBusy && (
          <EmptyConversation text="关将军可以随时讨论、试写、修改或按作战包输出主线正文。明确要求重写时会重新成文。" />
        )}
        {props.messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        {(props.chatBusy || props.battleBusy) && !hasStreamingAssistant && <ThinkingStatus text="关将军正在思考" />}
      </div>
      <Composer
        value={props.input}
        placeholder="和关将军讨论、试写、修改；也可粘贴内容要求重写、扩写、重新成文。"
        disabled={props.chatBusy}
        sendDisabled={props.chatBusy || !props.input.trim()}
        sendTitle="发送给关将军"
        model={props.model}
        onModelChange={props.onModelChange}
        onChange={props.onInputChange}
        onSend={props.onSend}
      />
      {props.uploadBlockers.length > 0 && props.draftText.trim() && (
        <p className="draft-upload-hint">{props.uploadBlockers.join('；')}</p>
      )}
    </section>
  )
}

function ThinkingStatus({ text }: { text: string }): JSX.Element {
  return (
    <div className="thinking-status">
      <Loader2 size={14} className="spin inline-spinner" />
      <span>{text}</span>
    </div>
  )
}

interface BriefArtifactCardProps {
  briefJson: string
  onBriefJsonChange: (value: string) => void
  editorOpen: boolean
  onToggleEditor: () => void
}

function BriefArtifactCard(props: BriefArtifactCardProps): JSX.Element {
  const parsedBrief = readEditedBriefDraft(props.briefJson)

  return (
    <article className="artifact-card brief-artifact">
      <div className="artifact-header">
        <div>
          <span className="artifact-kicker">ChapterBriefDraft</span>
          <h3>{parsedBrief?.chapter_label || '生成的 brief'}</h3>
        </div>
        <button className="artifact-toggle" onClick={props.onToggleEditor} type="button">
          <ChevronsUpDown size={14} />
          {props.editorOpen ? '收起' : '编辑'}
        </button>
      </div>
      {props.editorOpen && (
        <textarea
          className="artifact-editor brief-editor"
          value={props.briefJson}
          onChange={(event) => props.onBriefJsonChange(event.target.value)}
          placeholder="军师生成的 ChapterBriefDraft 会出现在这里。"
        />
      )}
    </article>
  )
}

interface ComposerProps {
  value: string
  placeholder: string
  disabled: boolean
  sendDisabled: boolean
  sendTitle: string
  model: string
  onModelChange: (value: string) => void
  onChange: (value: string) => void
  onSend: () => void
}

function Composer(props: ComposerProps): JSX.Element {
  return (
    <div className="composer">
      <textarea
        value={props.value}
        disabled={props.disabled}
        onChange={(event) => props.onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
          event.preventDefault()
          if (!props.sendDisabled) {
            props.onSend()
          }
        }}
        placeholder={props.placeholder}
      />
      <div className="composer-toolbar">
        <div className="composer-left-tools" />
        <div className="composer-right-tools">
          <div className="composer-model">
            <span className="provider-label">OpenAI</span>
            <select value={props.model} onChange={(event) => props.onModelChange(event.target.value)}>
              {modelOptions.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
              {!modelOptions.some((option) => option.value === props.model) && (
                <option value={props.model}>{modelForApi(props.model)}</option>
              )}
            </select>
          </div>
          <button
            className="send-circle"
            onClick={props.onSend}
            disabled={props.sendDisabled}
            title={props.sendTitle}
            aria-label={props.sendTitle}
          >
            <ArrowUp size={18} />
          </button>
        </div>
      </div>
    </div>
  )
}

interface ArchivistPanelProps {
  collapsed: boolean
  events: ArchivistEvent[]
  operationPackage: OperationPackage | null
  status: AppStatus | null
  currentSnapshot: CurrentWorkspaceSnapshot | null
  busy: boolean
  busyText: string | null
  onCollapse: () => void
  onResumeCurrentChapter: () => void
}

function ArchivistPanel(props: ArchivistPanelProps): JSX.Element {
  if (props.collapsed) return <aside className="panel archivist-panel collapsed" />
  const emptyProject =
    (props.status?.dossier.approvedChapterCount ?? 0) === 0 &&
    !props.currentSnapshot?.canResume &&
    props.events.length === 0

  return (
    <aside className="panel archivist-panel">
      <div className="panel-heading with-action">
        <PanelTitle title="蒋长史" />
        <button className="icon-button" onClick={props.onCollapse} title="收起长史">
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="dossier-card">
        <div>
          <h3>案牍状态</h3>
          <p>
            已入库 {props.status?.dossier.approvedChapterCount ?? 0} 章，证据切片{' '}
            {props.status?.dossier.evidenceChapterCount ?? 0} 份，索引{' '}
            {props.status?.dossier.indexedChapterCount ?? 0} 章，事实卡{' '}
            {props.status?.dossier.factCardCount ?? 0} 张
          </p>
          <span>
            {props.status?.dossier.lastChapterId
              ? `${props.status.dossier.lastChapterId} ${props.status.dossier.lastSourceTitle || ''}`
              : '案牍待建立'}
          </span>
        </div>
      </div>
      {emptyProject && <EmptyProjectGuide hasApiKey={Boolean(props.status?.hasApiKey)} />}
      <CurrentSnapshotCard snapshot={props.currentSnapshot} onResume={props.onResumeCurrentChapter} />
      <div className="dossier-card quality-card">
        <div>
          <h3>事实卡质量</h3>
          <p>{factCardQualitySummary(props.status)}</p>
          <span>{factCardQualityDetail(props.status)}</span>
        </div>
      </div>
      <div className="archivist-status">
        <h3>处理状态</h3>
        {props.events.length === 0 && !props.busy && <p className="muted">等待军师推送 brief。</p>}
        <div className="archivist-timeline">
          {props.events.map((event) => (
            <div className={`timeline-row ${event.level}`} key={event.id}>
              <span className="timeline-dot" />
              <div>
                <strong>{event.title}</strong>
                <p>{event.detail}</p>
              </div>
            </div>
          ))}
          {props.busy && <ArchivistThinking text={props.busyText} />}
        </div>
      </div>
    </aside>
  )
}

function factCardQualitySummary(status: AppStatus | null): string {
  const quality = status?.dossier.factCardQuality
  if (!quality?.latestChapterId) return '暂无事实卡。'
  return `${quality.latestChapterId}：${quality.completeness}%`
}

function factCardQualityDetail(status: AppStatus | null): string {
  const missing = status?.dossier.factCardQuality.missing || []
  return missing.length ? `缺项：${missing.join('、')}` : '缺项：无'
}

function EmptyProjectGuide({ hasApiKey }: { hasApiKey: boolean }): JSX.Element {
  return (
    <div className="dossier-card guide-card">
      <h3>起步路径</h3>
      <div className="guide-path">
        <div className="guide-step">
          <strong>1. 模型</strong>
          <span>{hasApiKey ? '已连接，可直接进入章节准备。' : '先打开“模型设置”，保存 API Key。'}</span>
        </div>
        <div className="guide-step">
          <strong>2. 案牍</strong>
          <span>
            有旧稿时先运行 <code>npm run import:manuscript</code>；没有旧稿就直接从军师对话开始。
          </span>
        </div>
        <div className="guide-step">
          <strong>3. Brief</strong>
          <span>左侧写下本章目标、人物和冲突，让军师生成 brief。</span>
        </div>
        <div className="guide-step">
          <strong>4. 正文</strong>
          <span>主线章节推送长史生成作战包；试写、修改和打磨可直接找关将军。</span>
        </div>
      </div>
    </div>
  )
}

function CurrentSnapshotCard({
  snapshot,
  onResume
}: {
  snapshot: CurrentWorkspaceSnapshot | null
  onResume: () => void
}): JSX.Element {
  const progress = snapshot?.progress
  const title = snapshot?.sourceTitle || progress?.current_chapter_label || '暂无可恢复章节'
  const statusParts = [
    progress?.brief_status ? `brief ${progress.brief_status}` : '',
    progress?.package_status ? `package ${progress.package_status}` : '',
    progress?.draft_status ? `draft ${progress.draft_status}` : ''
  ].filter(Boolean)

  return (
    <div className="dossier-card current-card">
      <div>
        <div className="card-title-row">
          <h3>当前章节</h3>
          <button onClick={onResume} disabled={!snapshot?.canResume} type="button">
            恢复
          </button>
        </div>
        <p>{title}</p>
        <span>{statusParts.join(' / ') || '没有未完成进度'}</span>
        {progress?.next_action && <span>{progress.next_action}</span>}
      </div>
    </div>
  )
}

function ArchivistThinking({ text }: { text: string | null }): JSX.Element {
  return (
    <div className="timeline-row info thinking-event">
      <span className="timeline-dot" />
      <div>
        <strong>蒋长史正在处理</strong>
        <p>
          <Loader2 size={14} className="spin inline-spinner" />
          {archivistBusyDetail(text)}
        </p>
      </div>
    </div>
  )
}

function archivistBusyDetail(text: string | null): string {
  if (!text) return '正在处理任务。'
  if (text.includes('确认 brief')) return '正在确认 brief。'
  if (text.includes('生成作战包')) return '检索案牍、整理 canon、生成作战包。'
  if (text.includes('入库') || text.includes('保存')) return '正在保存定稿并更新案牍。'
  return text
}

function PanelTitle(props: { title: string }): JSX.Element {
  return (
    <div className="panel-title">
      <h2>{props.title}</h2>
    </div>
  )
}

function MessageBubble({ message }: { message: ChatMessage }): JSX.Element {
  return (
    <div className={`message ${message.role} ${message.status || 'complete'}`}>
      <span>{message.role === 'user' ? '用户' : message.role === 'assistant' ? 'AI' : '系统'}</span>
      <p>{message.content}</p>
    </div>
  )
}

function EmptyConversation({ text }: { text: string }): JSX.Element {
  return <div className="empty-conversation">{text}</div>
}

function ResizeHandle({ onDrag }: { onDrag: (deltaX: number) => void }): JSX.Element {
  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>): void {
    let lastX = event.clientX
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)

    function handlePointerMove(moveEvent: PointerEvent): void {
      const deltaX = moveEvent.clientX - lastX
      lastX = moveEvent.clientX
      onDrag(deltaX)
    }

    function handlePointerUp(): void {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
  }

  return <div className="resize-handle" onPointerDown={handlePointerDown} />
}

function createMessage(role: ChatMessage['role'], content: string, status: ChatMessage['status'] = 'complete'): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString(),
    status
  }
}

function pushAnimatedMessage(
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>,
  role: ChatMessage['role'],
  content: string,
  onComplete?: () => void
): void {
  const message = createMessage(role, '', role === 'assistant' ? 'streaming' : 'complete')
  const chars = Array.from(content)

  setMessages((messages) => [...messages, message])
  chars.forEach((_, index) => {
    window.setTimeout(() => {
      setMessages((messages) =>
        messages.map((item) =>
          item.id === message.id
            ? {
                ...item,
                content: chars.slice(0, index + 1).join(''),
                status: index === chars.length - 1 ? 'complete' : item.status
              }
            : item
        )
      )
      if (index === chars.length - 1) onComplete?.()
    }, index * TYPEWRITER_INTERVAL_MS)
  })
  if (chars.length === 0) {
    setMessageStatus(setMessages, message.id, 'complete')
    onComplete?.()
  }
}

function appendMessageContent(
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>,
  messageId: string,
  delta: string
): void {
  setMessages((messages) =>
    messages.map((message) => (message.id === messageId ? { ...message, content: message.content + delta } : message))
  )
}

function replaceMessageContent(
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>,
  messageId: string,
  content: string
): void {
  setMessages((messages) => messages.map((message) => (message.id === messageId ? { ...message, content } : message)))
}

function setMessageStatus(
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>,
  messageId: string,
  status: ChatMessage['status']
): void {
  setMessages((messages) => messages.map((message) => (message.id === messageId ? { ...message, status } : message)))
}

function createStreamId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`
}

async function runModelStream<T>(
  streamId: string,
  onDelta: (delta: string) => void,
  work: () => Promise<T>
): Promise<T> {
  const unsubscribeDelta = window.motaAI.onModelStreamDelta((payload) => {
    if (payload.streamId === streamId) onDelta(payload.delta)
  })

  try {
    return await work()
  } finally {
    unsubscribeDelta()
  }
}

function createEvent(level: ArchivistEvent['level'], title: string, detail: string): ArchivistEvent {
  return {
    id: crypto.randomUUID(),
    level,
    title,
    detail,
    createdAt: new Date().toISOString()
  }
}

function readEditedBriefDraft(value: string): ChapterBriefDraft | null {
  if (!value.trim()) return null
  try {
    return JSON.parse(value) as ChapterBriefDraft
  } catch {
    return null
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function computeMaxLeftWidth(viewportWidth: number, rightWidth: number): number {
  return Math.max(MIN_LEFT_WIDTH, viewportWidth - MIN_WRITER_WIDTH - rightWidth - 32)
}

function computeMaxRightWidth(viewportWidth: number, leftWidth: number): number {
  return Math.max(MIN_RIGHT_WIDTH, viewportWidth - MIN_WRITER_WIDTH - leftWidth - 32)
}

function modelForApi(value: string): string {
  return value.split('|')[0]?.trim() || 'gpt-5.5'
}

function modelPresetForDisplay(value: string): string {
  const model = modelForApi(value)
  if (model === 'gpt-5.5') return 'gpt-5.5|xhigh'
  return value
}

function countChineseChars(value: string): number {
  return (value.match(/[\u4e00-\u9fa5]/g) || []).length
}

function getDraftUploadBlockers(value: string, finalized: boolean): string[] {
  const blockers: string[] = []
  if (!finalized) blockers.push('等待模型完整返回正文')
  const text = value.trim()
  if (!text) {
    blockers.push('暂无正文')
    return blockers
  }

  const chineseCharCount = countChineseChars(text)
  if (chineseCharCount < 4000) blockers.push(`正文不足 4000 中文字（当前 ${chineseCharCount}）`)

  const paragraphCount = text.split(/\n\s*\n/).filter((paragraph) => paragraph.trim()).length
  if (paragraphCount < 18) blockers.push(`段落不足 18 段（当前 ${paragraphCount}）`)

  const openingLines = getOpeningBodyLines(text)
  const hasHistoricalTime = openingLines.some((line) => /崇[祯禎].{0,16}年/.test(line) && /月/.test(line))
  const hasLocation = openingLines.some((line) =>
    /(紫禁城|皇极殿|太和殿|文华殿|东阁|西阁|丹陛|书院|贡院|府|衙|堂|阁|殿|宫|门|院|城|街|巷|宅|厅|房|江|河|码头|驿|馆|县|州|府城)/.test(
      line
    )
  )

  if (!hasHistoricalTime) blockers.push('开头六行缺少崇祯年月')
  if (!hasLocation) blockers.push('开头六行缺少明确地点')

  return blockers
}

function getOpeningBodyLines(value: string): string[] {
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const bodyLines = lines[0]?.startsWith('第') && lines[0].includes('章') ? lines.slice(1) : lines
  return bodyLines.slice(0, 6)
}

function apiKeyStorageLabel(value: ModelConnectionSettings['apiKeyStorage']): string {
  switch (value) {
    case 'encrypted':
      return 'API Key 已用系统加密保存。'
    case 'plain':
      return 'API Key 已保存；当前系统不支持加密。'
    case 'environment':
      return 'API Key 来自 OPENAI_API_KEY 环境变量。'
    default:
      return '尚未保存 API Key。'
  }
}

function inferLifecycleFromSnapshot(snapshot: CurrentWorkspaceSnapshot): LifecycleState {
  if (snapshot.draftText.trim()) return 'draft_review'
  if (snapshot.operationPackage) return 'operation_packaged'
  if (snapshot.confirmedBrief) return 'brief_confirmed'
  if (snapshot.latestBriefDraft) return 'brief_draft'
  return 'idea'
}

function simplifyErrorMessage(value: string): string {
  const normalized = value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  if (/HTTP 524/i.test(normalized)) return '模型服务超时，已尝试启用本地保底流程。'
  return normalized.slice(0, 180)
}
