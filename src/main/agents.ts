import type {
  AgentChatInput,
  AgentChatResult,
  ChapterBriefDraft,
  ConfirmedChapterBrief,
  ConflictReport,
  DraftChapter,
  GenerateDraftInput,
  GeneratePackageInput,
  OperationPackage,
  OperationPackageInsufficiencyNote
} from '../shared/types'
import {
  buildArchivistContextPack,
  buildStrategistContextPack,
  buildWriterContextPack,
  renderContextPackForPrompt,
  writeContextPackLog,
  type ContextPack
} from './contextPack'
import { getModelSettings, ModelClient } from './modelClient'
import { generateId, WorkspaceService } from './workspace'

interface AgentChatModelResponse {
  assistant_message?: string
  brief_draft?: Partial<ChapterBriefDraft> | null
  draft_chapter_body?: string | null
}

interface AgentRunOptions {
  onDisplayDelta?: (delta: string) => void
}

interface DraftRunOptions {
  onDelta?: (delta: string) => void
}

interface WriterChatMode {
  adviceRequested: boolean
  hasCurrentChapterContext: boolean
}

const HISTORICAL_PLAUSIBILITY_SIGNAL =
  /(明代|明朝|大明|晚明|崇[祯禎]|明史|长编|登莱|辽东|孔有德|袁崇焕|皇太极|科举|科考|乡试|会试|殿试|贡院|场屋|考试|考场|试场|试卷|考卷|卷子|答卷|衙门|官署|官场|官府|内阁|六部|礼部|户部|兵部|刑部|书院|学宫|军营|卫所|驿站|漕运|盐引|里甲|保甲|宗祠|礼制|军制|赋役|奏疏|诏旨|钱粮|名分)/

const HISTORICAL_ANACHRONISM_SIGNAL =
  /(手机|微信|二维码|扫码|打印|投屏|直播|答题卡|试卷|选择题|监考|准考证|草稿纸|参考书|带书|夹带|小抄|电脑|耳机|银行卡|身份证|空调|地铁|高铁|汽车|飞机|邮件|短信|APP)/

const HISTORICAL_EXAM_PROCEDURE_SIGNAL =
  /(科举|科考|乡试|会试|殿试|贡院|场屋|考棚|考试|考场|试场).{0,24}(带书|翻书|书本|书册|参考书|笔记|资料|答题卡|试卷|考卷|卷子|小抄|夹带)/i

const HISTORICAL_OFFICE_WORKFLOW_SIGNAL =
  /(衙门|官署|官府|内阁|六部|礼部|户部|兵部|刑部|巡抚|知县|县衙|府衙|官场|书院|学宫|军营|卫所|驿站|漕运|钱粮|赋役|奏疏|诏旨|名分).{0,24}(扫码|二维码|打印|邮件|短信|打卡|投屏|手机|电脑|APP|表格|流程|审批|文件|文件夹|消息|群)/i

function hasHistoricalSystemMismatch(text: string): boolean {
  return (
    HISTORICAL_ANACHRONISM_SIGNAL.test(text) ||
    HISTORICAL_EXAM_PROCEDURE_SIGNAL.test(text) ||
    HISTORICAL_OFFICE_WORKFLOW_SIGNAL.test(text)
  )
}

export async function chatWithAgent(
  workspace: WorkspaceService,
  input: AgentChatInput,
  options: AgentRunOptions = {}
): Promise<AgentChatResult> {
  const latestUserMessage = getLatestUserMessage(input)
  const writerAdviceRequested = input.agent === 'writer' && isExplicitWriterAdviceRequest(latestUserMessage)
  const writerHasCurrentChapterContext = input.agent === 'writer' && hasWriterCurrentChapterContext(input)
  const historySeed = buildAgentHistorySeed(input)
  const contextPack =
    input.agent === 'strategist'
      ? await buildStrategistContextPack(workspace, {
          seedText: historySeed,
          currentBriefDraft: input.currentBriefDraft,
          operationPackage: input.operationPackage || null,
          currentDraftText: input.currentDraftText,
          messages: input.messages
        })
      : await buildWriterContextPack(workspace, {
          operationPackage: input.operationPackage || null,
          currentDraft: input.currentDraftText,
          revisionNotes: historySeed,
          model: input.model
        })
  await writeContextPackLog(workspace, contextPack)
  const client = new ModelClient(getModelSettings())
  const request = {
    model: input.model,
    temperature: input.agent === 'writer' ? 0.65 : 0.45,
    maxTokens: input.agent === 'writer' ? 8000 : 5000,
    system: buildAgentChatSystem(input.agent, contextPack.systemText, {
      adviceRequested: writerAdviceRequested,
      hasCurrentChapterContext: writerHasCurrentChapterContext
    }),
    user: buildAgentChatUser(input, renderContextPackForPrompt(contextPack))
  }
  const response = options.onDisplayDelta
    ? await client.streamChat(
        request,
        createJsonStringPropertyStreamer(
          input.agent === 'writer' && !writerAdviceRequested ? 'draft_chapter_body' : 'assistant_message',
          options.onDisplayDelta
        )
      )
    : await client.chat(request)

  const parsed = parseAgentChatResponse(response)
  const assistantMessage = parsed.assistant_message?.trim() || '我在。'
  const result: AgentChatResult = {
    assistantMessage,
    briefDraft: null,
    briefDraftFilePath: null,
    draftChapterBody: parsed.draft_chapter_body?.trim() || null
  }

  if (input.agent === 'strategist' && parsed.brief_draft) {
    const latestUserMessage = [...input.messages].reverse().find((message) => message.role === 'user')?.content || ''
    const briefDraft = normalizeBriefDraft(parsed.brief_draft, latestUserMessage)
    const filePath = await workspace.saveBriefDraft(briefDraft)
    await workspace.appendAgentLog(`StrategistAgent chat updated ${briefDraft.id}`)
    result.briefDraft = briefDraft
    result.briefDraftFilePath = filePath
  }

  if (input.agent === 'writer' && result.draftChapterBody) {
    await workspace.appendAgentLog('WriterAgent chat produced draft chapter body')
  }

  return result
}

function buildAgentChatSystem(
  agent: AgentChatInput['agent'],
  coreContext: string,
  writerMode: WriterChatMode = { adviceRequested: false, hasCurrentChapterContext: false }
): string {
  const writerAdviceRequested = writerMode.adviceRequested
  const role =
    agent === 'strategist'
      ? [
          'You are StrategistAgent, a normal conversational large-model chat agent equipped with the 诸葛军师 skill.',
          'You are not a one-shot form generator. Talk naturally with the user like Codex does.',
          'You may discuss, ask questions, explain tradeoffs, and help the user shape chapter intent.',
          'When the user asks you to create, update,整理,重整, or output a chapter brief, include a complete brief_draft object.',
          'When the user is only chatting or exploring, leave brief_draft as null.',
          'Put assistant_message as the first JSON property so the app can stream it immediately.',
          'Do not paste the full brief inside assistant_message. Put only short visible reasoning, questions, or summary there.',
          'The app renders brief_draft in a separate complete artifact section and sends it with a dedicated button.'
        ]
      : [
          'You are WriterAgent, a normal conversational large-model chat agent equipped with the 关将军 skill.',
          'In this app, the WriterPanel defaults to a prose-only production lane.',
          'Default rule: your visible reply must be the complete current chapter prose, not commentary.',
          'Explicit exception: if the latest user message clearly asks for 修改意见、评改、点评、诊断、审稿、反馈, revision advice, or discussion of revision tradeoffs, discuss the current chapter in assistant_message and keep draft_chapter_body null.',
          'The explicit revision-discussion exception may use the user-pasted text or current draft text and does not require an OperationPackage.',
          'Before drafting, silently apply ArsenalKB craft: material constraints, institutional pressure, character position logic, execution cost, limited payoff, and aftermath. Never reveal this internal method.',
          'Historical plausibility is a system rule, not a one-off exam caveat: if a scene touches exam, office, ritual, military, transport, money, or daily procedure, do not invent a clearly impossible Ming workflow or modern convenience; use the most conservative late-Ming alternative or, in discussion mode, state uncertainty plainly.',
          'When the user asks you to apply advice, rewrite, expand, style-adjust, modify into prose, or produce a replacement chapter, output a full replacement chapter in draft_chapter_body.',
          'OperationPackage is the preferred continuity package for official mainline chapter drafting, but it is not a permission gate.',
          'The user may ask 关将军 to chat, brainstorm, write, rewrite, expand, polish, imitate the book voice, or revise any supplied material at any time.',
          'If there is no OperationPackage, do not refuse merely for that reason. Work from the user-pasted material, current draft text, and visible conversation. If continuity may be thin, quietly avoid unsupported canon or add a brief caveat in assistant_message only when the user is asking for discussion rather than prose.',
          'Outside the explicit revision-advice exception, do not output analysis, summaries, outlines, process notes, revision notes, apologies, or package restatements.',
          'Do not answer unrelated questions in WriterPanel. If the request is neither chapter prose production nor explicit revision discussion, return a short refusal in assistant_message and keep draft_chapter_body null.',
          writerMode.hasCurrentChapterContext
            ? 'For this request, the app has current-chapter context. If the user asks to apply discussed changes, rewrite, or output the complete chapter, produce draft_chapter_body and do not send them back to 蒋长史.'
            : 'For this request, the app may not have a full mainline context. Still satisfy user-supplied writing or revision tasks from the visible material instead of sending them back to 蒋长史.',
          writerAdviceRequested
            ? 'For this request, the app has detected explicit revision-advice intent. Put assistant_message as the first JSON property so the app can stream it immediately.'
            : 'For valid writing requests, put draft_chapter_body as the first JSON property so the app can stream it immediately.',
          'For valid writing requests, keep assistant_message empty or very short, and put the full chapter only in draft_chapter_body.'
        ]

  return [
    ...role,
    'Return valid JSON only. Do not wrap in markdown.',
    'Schema: {"assistant_message": string, "brief_draft": object|null, "draft_chapter_body": string|null}.',
    'assistant_message is what appears in the chat stream. It must be natural Chinese.',
    agent === 'writer' && writerAdviceRequested
      ? 'For WriterAgent revision-discussion requests, the app displays assistant_message. Keep draft_chapter_body null.'
      : agent === 'writer'
        ? 'For WriterAgent writing requests, the app displays draft_chapter_body as the assistant message. Never duplicate the chapter in assistant_message.'
        : 'assistant_message must not duplicate the artifact content. Keep it concise and conversational.',
    coreContext
  ].join('\n\n')
}

export function isExplicitWriterAdviceRequest(text: string): boolean {
  const normalized = text.trim()
  if (!normalized) return false

  const asksForAdvice =
    /(修改意见|修改建议|改稿意见|改文建议|修订建议|润色建议|评改|点评|评价一下|审稿|文本诊断|诊断一下|问题在哪|哪里有问题|怎么改|如何改|讨论修改|讨论一下|商量一下|取舍|节奏|人物动机|情节逻辑|张力|铺垫|对白|台词|给.*意见|给.*建议|提.*意见|提.*建议|帮.*看.*问题|帮.*看看|帮.*看一下|看看.*问题|是不是|是否|能不能|该不该|feedback|critique|review|comments|revision advice)/i.test(
      normalized
    )

  if (!asksForAdvice) return false

  const asksForReplacement =
    /(完整正文|完整章节|全文重写|重写|改写|续写|扩写|成文|写成|生成正文|输出正文|替换成|直接改成|给我改成|润色全文|按.{0,16}(意见|建议|要求|这几点).{0,16}(改|写|重写|改写|成文|生成|输出|替换))/i.test(
      normalized
    )

  return !asksForReplacement
}

export function hasWriterCurrentChapterContext(
  input: Pick<AgentChatInput, 'messages' | 'operationPackage' | 'currentDraftText'>
): boolean {
  if (input.operationPackage) return true
  if (countChineseChars(input.currentDraftText || '') >= 200) return true

  const recentConversation = input.messages
    .slice(-12)
    .map((message) => message.content)
    .join('\n')
  if (countChineseChars(recentConversation) < 500) return false

  return /(当前稿|本章|这一章|正文|完整章节|完整正文|修改意见|修改建议|重写|改写|扩写|评改|审稿|段落|对白|情节|张力|节奏|崇[祯禎].{0,16}年)/.test(
    recentConversation
  )
}

function getLatestUserMessage(input: AgentChatInput): string {
  return [...input.messages].reverse().find((message) => message.role === 'user')?.content || ''
}

function buildAgentChatUser(input: AgentChatInput, context: string): string {
  const transcript = input.messages
    .slice(-16)
    .map((message) => `${message.role.toUpperCase()}: ${message.content}`)
    .join('\n\n')
  const contextHeading =
    input.agent === 'strategist'
      ? '# Strategist Outline Context And Latest Approved Chapter'
      : '# Recent Approved Full Chapters'
  const contextInstruction =
    input.agent === 'strategist'
      ? 'Use this budgeted ContextPack for continuity-aware advice and chapter brief suggestions. Do not assume hidden full-book context outside the pack.'
      : 'Use this budgeted ContextPack. OperationPackage is the primary dynamic context for starting a chapter; current draft and revision discussion are the working context for repairing the active chapter. Recent chapters are bounded style and handoff samples only.'

  return [
    '# Current Conversation',
    transcript || 'No prior visible messages.',
    '',
    contextHeading,
    contextInstruction,
    context || 'No context pack available.'
  ].join('\n')
}

function buildAgentHistorySeed(input: AgentChatInput): string {
  return [
    ...input.messages.slice(-8).map((message) => message.content),
    input.currentBriefDraft ? JSON.stringify(input.currentBriefDraft) : '',
    input.operationPackage ? JSON.stringify(input.operationPackage) : '',
    input.currentDraftText || ''
  ].join('\n')
}

export async function confirmBrief(
  workspace: WorkspaceService,
  userIntent: string,
  briefDraft: ChapterBriefDraft
): Promise<{ confirmedBrief: ConfirmedChapterBrief; filePath: string }> {
  const requiredChanges = [
    briefDraft.required_changes.protagonist,
    briefDraft.required_changes.other_characters,
    briefDraft.required_changes.politics_or_society
  ].filter(Boolean) as string[]
  const characterFocus = [
    ...briefDraft.characters.s_core,
    ...briefDraft.characters.a_major,
    ...briefDraft.characters.b_supporting
  ]

  const confirmedBrief: ConfirmedChapterBrief = {
    id: generateId('confirmed_brief'),
    type: 'ConfirmedChapterBrief',
    created_at: new Date().toISOString(),
    chapter_label: briefDraft.chapter_label,
    user_intent: userIntent,
    one_sentence_goal: briefDraft.one_sentence_goal,
    core_content: briefDraft.core_content,
    characters: briefDraft.characters,
    required_changes: requiredChanges,
    ending_requirement: briefDraft.ending_requirement,
    genre_requirements: briefDraft.genre_requirements,
    brief_constraints: briefDraft.brief_constraints || normalizeBriefConstraints(undefined, userIntent),
    retrieval_focus: {
      characters: Array.from(new Set(characterFocus)),
      plot_threads: inferPlotThreadFocus(briefDraft),
      world_rules: ['late_ming_politics', 'bureaucracy', 'protagonist_capability_boundary'],
      style_requirements: ['冷峻', '压迫', '制度腐烂', '对白承载信息', '避免现代网络腔']
    },
    risk_flags: briefDraft.strategist_assessment.risks
  }

  const filePath = await workspace.saveConfirmedBrief(confirmedBrief)
  await workspace.appendAgentLog(`StrategistAgent confirmed ${confirmedBrief.id}`)
  return { confirmedBrief, filePath }
}

export async function generateOperationPackage(
  workspace: WorkspaceService,
  input: GeneratePackageInput
): Promise<{ operationPackage: OperationPackage; filePath: string }> {
  const historicalConstraints = await workspace.readHistoricalConstraints(
    [
      input.confirmedBrief.user_intent,
      input.confirmedBrief.core_content,
      ...(input.confirmedBrief.brief_constraints?.historical_anchors || [])
    ].join('\n')
  )
  const contextPack = await buildArchivistContextPack(workspace, {
    confirmedBrief: input.confirmedBrief,
    historicalConstraints
  })
  await writeContextPackLog(workspace, contextPack)
  const client = new ModelClient(getModelSettings())
  let parsed: Partial<OperationPackage>

  try {
    const content = await client.chat({
      model: input.model,
      temperature: 0.25,
      maxTokens: 7000,
      system: [
        'You are ArchivistAgent for the novel 《文定书院》.',
        'Generate the structured continuity package used by WriterAgent for official mainline chapter drafting.',
        'Return valid JSON only. Do not wrap in markdown.',
        'Do not write prose. Do not include full raw manuscript unless a short evidence excerpt is needed.',
        contextPack.systemText
      ].join('\n\n'),
      user: [
        'Create one OperationPackage JSON object.',
        'Use the ConfirmedChapterBrief and budgeted ContextPack below.',
        'Use ArchivistAuditContext to fill archivist_audit when available: fact_card_refs, continuity_risks, open_pressure, material_ledger, and institution_ledger.',
        'Use HistoricalConstraints exactly when present. Put them in historical_constraints and do not invent other historical events.',
        'Quality gate: if the brief touches court, local office, money/grain, war, technology, or history, the package must include matching material constraints, institutional constraints, historical constraints, or a clear insufficiency warning.',
        'Always include insufficiency_notes and missing_context_questions. If canon, character state, material ledger, institution ledger, historical anchor, or style signal is thin, say exactly what is missing and how WriterAgent must handle uncertainty.',
        'Treat fact cards as audit evidence. Do not invent canon beyond approved prose and user decisions.',
        'If context is thin, still create a careful MVP package and mark uncertainty in constraints_and_taboos.',
        '',
        'ConfirmedChapterBrief:',
        JSON.stringify(input.confirmedBrief, null, 2),
        '',
        'HistoricalConstraints:',
        JSON.stringify(historicalConstraints, null, 2),
        '',
        renderContextPackForPrompt(contextPack)
      ].join('\n')
    })
    parsed = parseJsonObject<Partial<OperationPackage>>(content)
  } catch (error) {
    const message = sanitizeModelError(error instanceof Error ? error.message : String(error))
    await workspace.appendAgentLog(`ArchivistAgent model package failed; using fallback package. ${message}`)
    parsed = createFallbackOperationPackage(input.confirmedBrief, message)
  }

  const operationPackage = normalizeOperationPackage(parsed, input.confirmedBrief, historicalConstraints)
  operationPackage.conflict_reports = generateConflictReports(operationPackage)
  if (operationPackage.conflict_reports.length > 0) {
    await workspace.saveConflictReports(operationPackage.id, operationPackage.conflict_reports)
  }
  const filePath = await workspace.saveOperationPackage(operationPackage)
  await workspace.appendAgentLog(`ArchivistAgent generated ${operationPackage.id}`)
  return { operationPackage, filePath }
}

export async function generateDraft(
  workspace: WorkspaceService,
  input: GenerateDraftInput,
  options: DraftRunOptions = {}
): Promise<{ draft: DraftChapter; filePath: string }> {
  const contextPack = await buildWriterContextPack(workspace, input)
  await writeContextPackLog(workspace, contextPack)
  const client = new ModelClient(getModelSettings())
  const version = input.currentDraft ? 2 : 1
  let content: string

  try {
    content = await generateDraftInPassages(client, input, contextPack, options.onDelta)
  } catch (error) {
    const message = sanitizeModelError(error instanceof Error ? error.message : String(error))
    await workspace.appendAgentLog(`WriterAgent draft failed; using fallback draft. ${message}`)
    content = createFallbackDraftBody(input.operationPackage, message)
  }

  content = await ensureDraftMeetsContract(workspace, client, input, contextPack, content)

  const draft: DraftChapter = {
    id: generateId('draft'),
    type: 'DraftChapter',
    created_at: new Date().toISOString(),
    chapter_label: input.operationPackage.confirmed_brief.chapter_label,
    version,
    body: content.trim()
  }
  const filePath = await workspace.saveDraft(draft)
  await workspace.appendAgentLog(`WriterAgent generated ${draft.id}`)
  return { draft, filePath }
}

async function generateDraftInPassages(
  client: ModelClient,
  input: GenerateDraftInput,
  contextPack: ContextPack,
  onDelta?: (delta: string) => void
): Promise<string> {
  const baseSystem = [
    'You are WriterAgent for the novel 《文定书院》.',
    'Produce Chinese chapter prose from OperationPackage using ArsenalKB.',
    'Output only prose for the requested passage. No outline, no analysis, no summary, no process note, no package restatement.',
    'Before writing each passage, silently apply ArsenalKB craft: material predicament, institutional position, variable calculation, execution chain, officialdom/war/market resistance, limited payoff, and logistical or governance aftermath. Do not reveal this planning.',
    'Every major scene should press at least three layers when relevant: character position, material constraint, and institutional consequence.',
    'If OperationPackage contains insufficiency_notes or missing_context_questions, do not invent the missing canon. Handle it as uncertainty, low-certainty pressure, or a place where characters avoid final claims.',
    'The complete chapter target is 4000-6000 Chinese characters after all passages are joined.',
    'Opening contract: the chapter must begin with the established two-line manuscript opening: first historical time, then location. Example: “崇祯四年，三月十五。辰时三刻。” followed by “皇极殿（太和殿）丹陛。”',
    'Layout contract: use the book’s short-paragraph, short-sentence serial prose rhythm. Prefer many breathable paragraphs over dense essay blocks.',
    contextPack.systemText
  ].join('\n\n')

  const commonContext = [
    renderContextPackForPrompt(contextPack),
    '',
    buildRevisionIntent(input),
    '',
    input.currentDraft ? ['Previous current-chapter draft for revision only:', input.currentDraft].join('\n') : '',
    input.revisionNotes ? ['Revision notes:', input.revisionNotes].join('\n') : ''
  ]
    .filter(Boolean)
    .join('\n\n')

  const opening = await requestDraftPassage(client, {
    model: input.model,
    temperature: 0.76,
    maxTokens: 4200,
    timeoutMs: 240_000,
    retries: 2,
    system: baseSystem,
    user: [
      commonContext,
      '',
      'Write passage 1 of 3, about 1300-1800 Chinese characters.',
      'This passage must include the chapter title if appropriate, the two-line time/location opening, the first scene, the first pressure turn, and enough concrete late-Ming texture.',
      'Establish a concrete problem rather than a topic: show the material constraint, the institutional position, and who is exposed by the pressure.',
      'Output prose only.'
    ].join('\n')
  }, onDelta)

  onDelta?.('\n\n')
  const middle = await requestDraftPassage(client, {
    model: input.model,
    temperature: 0.78,
    maxTokens: 4400,
    timeoutMs: 240_000,
    retries: 2,
    system: baseSystem,
    user: [
      commonContext,
      '',
      'Already written passage 1:',
      opening,
      '',
      'Write passage 2 of 3, about 1400-1900 Chinese characters.',
      'Continue directly after passage 1. Do not repeat the title or opening. Escalate conflict through scene, action, dialogue, social pressure, and concrete consequences.',
      'Make the middle passage execute or test something: count resources, expose resistance, force negotiation, reveal failure risk, or make a character pay a positional cost.',
      'Output prose only.'
    ].join('\n')
  }, onDelta)

  onDelta?.('\n\n')
  const ending = await requestDraftPassage(client, {
    model: input.model,
    temperature: 0.77,
    maxTokens: 4400,
    timeoutMs: 240_000,
    retries: 2,
    system: baseSystem,
    user: [
      commonContext,
      '',
      'Already written passage 1:',
      opening,
      '',
      'Already written passage 2:',
      middle,
      '',
      'Write passage 3 of 3, about 1400-1900 Chinese characters.',
      'Continue directly after passage 2. Bring the chapter to a complete serialized-fiction landing with aftermath or hook. Do not summarize the chapter. Do not output notes.',
      'The payoff must be limited but real: solve or advance the immediate pressure while leaving cost, residue, political exposure, logistical burden, relationship movement, or the next constraint.',
      'Output prose only.'
    ].join('\n')
  }, onDelta)

  return joinDraftPassages([opening, middle, ending])
}

async function requestDraftPassage(
  client: ModelClient,
  request: Parameters<ModelClient['chat']>[0],
  onDelta?: (delta: string) => void
): Promise<string> {
  return onDelta ? client.streamChat(request, onDelta) : client.chat(request)
}

function buildRevisionIntent(input: GenerateDraftInput): string {
  if (!input.currentDraft && !input.revisionNotes) return ''
  const notes = input.revisionNotes || '用户要求改写当前章，但未提供额外修订说明。'
  return [
    '# RevisionIntent',
    'Internal use only. Final output must still be the full complete chapter, not a patch.',
    `User revision request: ${notes}`,
    'Rewrite scope: preserve chapter goal, approved canon, OperationPackage constraints, and two-line time/location opening unless the user explicitly changes them.',
    'Do not carry rejected or failed draft material into future chapters unless the final uploaded chapter confirms it.'
  ].join('\n')
}

async function ensureDraftMeetsContract(
  workspace: WorkspaceService,
  client: ModelClient,
  input: GenerateDraftInput,
  contextPack: ContextPack,
  content: string
): Promise<string> {
  const chineseCount = countChineseChars(content)
  const hasBreathableParagraphs = content.split(/\n\s*\n/).filter((paragraph) => paragraph.trim()).length >= 18
  const openingLines = getOpeningBodyLines(content)
  const hasHistoricalOpening = openingLines.some((line) => /崇[祯禎].{0,16}年/.test(line) && /月/.test(line))
  const hasOpeningLocation = openingLines.some(isLikelyLocationLine)
  const craftCheck = evaluateDraftCraft(content, input.operationPackage)

  if (chineseCount >= 4000 && hasBreathableParagraphs && hasHistoricalOpening && hasOpeningLocation && craftCheck.length === 0) {
    return content.trim()
  }

  const repairNotes = [
    chineseCount < 4000 ? `当前只有约 ${chineseCount} 个中文字符，必须扩写到 4000-6000 个中文字符。` : '',
    !hasHistoricalOpening ? '当前章首缺少历史时间行，例如“崇祯四年，三月十五。辰时三刻。”' : '',
    !hasOpeningLocation ? '当前章首缺少独立地点行，例如“皇极殿（太和殿）丹陛。”或“紫禁城，文华殿东阁。”' : '',
    !hasBreathableParagraphs ? '当前段落过密，必须改成短句式、短段落、可呼吸的网文排版。' : '',
    ...craftCheck
  ]
    .filter(Boolean)
    .join('\n')

  try {
    const repaired = await client.chat({
      model: input.model,
      temperature: 0.72,
      maxTokens: 9000,
      timeoutMs: 240_000,
      retries: 1,
      system: [
        'You are WriterAgent repairing a failed chapter draft for 《文定书院》.',
        'Return only the complete replacement chapter prose.',
        'No explanation, no summary, no notes, no markdown fences.',
        'The replacement must satisfy all requirements: 4000-6000 Chinese characters, two-line historical time/location opening, short-paragraph layout, complete chapter arc.',
        'When repairing, fix shallow drafting as well as surface failures: add material predicament, institutional pressure, character position logic, execution chain, limited payoff, and aftermath where the failed draft is thin.',
        contextPack.systemText
      ].join('\n\n'),
      user: [
        'The previous draft failed the output contract.',
        repairNotes,
        '',
        'Budgeted ContextPack:',
        renderContextPackForPrompt(contextPack),
        '',
        'Failed draft to replace:',
        content,
        '',
        'Rewrite now as a complete replacement chapter. Strengthen causal machinery, not just length or wording. The repaired chapter must visibly contain: material predicament, institutional pressure, character pressure, execution chain, limited payoff, and aftermath. Output prose only.'
      ].join('\n')
    })

    const repairedContent = repaired.trim()
    const secondPass = validateDraftContract(repairedContent, input.operationPackage)
    if (secondPass.length > 0) {
      await workspace.appendAgentLog(`WriterAgent repair second-pass warnings: ${secondPass.join(' | ')}`)
    }
    return repairedContent
  } catch (error) {
    const message = sanitizeModelError(error instanceof Error ? error.message : String(error))
    await workspace.appendAgentLog(`WriterAgent repair failed; keeping best available draft. ${message}`)
    return content.trim()
  }
}

function validateDraftContract(content: string, operationPackage: OperationPackage): string[] {
  const chineseCount = countChineseChars(content)
  const hasBreathableParagraphs = content.split(/\n\s*\n/).filter((paragraph) => paragraph.trim()).length >= 18
  const openingLines = getOpeningBodyLines(content)
  const hasHistoricalOpening = openingLines.some((line) => /崇[祯禎].{0,16}年/.test(line) && /月/.test(line))
  const hasOpeningLocation = openingLines.some(isLikelyLocationLine)
  return [
    chineseCount < 4000 ? `二次验收：修复后仍只有约 ${chineseCount} 个中文字符。` : '',
    !hasHistoricalOpening ? '二次验收：修复后仍缺历史时间行。' : '',
    !hasOpeningLocation ? '二次验收：修复后仍缺地点行。' : '',
    !hasBreathableParagraphs ? '二次验收：修复后段落仍过密。' : '',
    ...evaluateDraftCraft(content, operationPackage).map((item) => `二次验收：${item}`)
  ].filter(Boolean)
}

function createFallbackDraftBody(operationPackage: OperationPackage, reason: string): string {
  const brief = operationPackage.confirmed_brief
  const characters = [
    ...brief.characters.s_core,
    ...brief.characters.a_major,
    ...brief.characters.b_supporting
  ].filter(Boolean)
  const characterLine = characters.length ? characters.join('、') : '本章相关人物'
  const canonLine = operationPackage.must_obey_canon.map((item) => item.content).join('；')
  const evidenceLine = operationPackage.relevant_evidence.map((item) => item.excerpt).join('；')
  const styleLine = operationPackage.style_and_output_requirements.style_notes.join('、')
  void reason

  return [
    `入夜之后，局面并没有因为归家受贺而松弛下来。${brief.core_content}`,
    '',
    `${characterLine}都被卷入这一层新的声势里。表面看，是乡里来贺，是门庭热闹，是礼数周全；往深处看，却是名望、规矩、人情与权力边界一同压了过来。胡维实不能把这件事写成寻常热闹，也不能让场面滑成轻飘的凯旋。他必须让每一个上门的人、每一句恭贺的话、每一次旁观的目光，都显出晚明社会那种既讲礼又逐利、既畏势又试探的底色。`,
    '',
    canonLine ? `前文的影子没有被人明说，却压在每一次进退之间：${canonLine}` : '前文留下的关系与声望没有消失，只是换成了门前的目光、席间的称呼和客人袖中的帖子。',
    evidenceLine ? `那些旧事在众人的寒暄里若隐若现：${evidenceLine}` : '有些话不能挑明，有些旧事不能重提，只能藏在主宾之间一瞬的停顿里。',
    '',
    `写法上应保持${styleLine || '冷峻、压迫、制度腐烂、行政思维与晚明末世感'}。不要把本章写成单纯爽点，也不要把人物写成直白说明书。场面要让读者看到：乡民的热情是真，士绅的盘算也是真；家宅里的喜气是真，后续压力同样已经进门。`,
    '',
    `门前灯火渐渐高起来，恭贺声一层压过一层。胡维实看见的不是单纯的喜事，而是一张正在收紧的网：有人真心来贺，有人借贺探路，有人想从他的名望里分一杯羹，也有人已经在等他下一步如何站队。等到喧声稍歇，他才明白，所谓归家，不过是把外面的风浪引进了门。`,
    '',
    '灯火还亮着，帖子已经递到了案边。胡维实没有立刻拆，只看着纸封上端正的名刺，久久没有说话。'
  ].join('\n')
}

function evaluateDraftCraft(content: string, operationPackage: OperationPackage): string[] {
  const checks: string[] = []
  const hasMaterial = /钱|银|粮|盐|税|账|账册|船|火器|工匠|人手|差役|饷|材料|仓|米/.test(content)
  const hasInstitution = /朝廷|皇上|皇帝|内阁|吏部|户部|兵部|礼部|御史|科举|殿试|官|衙门|名分|奏|诏|旨/.test(content)
  const hasCharacterPressure = /不敢|不能|只得|沉默|看着|低声|犹豫|怕|疑|试探|压/.test(content)
  const hasExecution = /先|再|然后|差役|派人|账册|试|查|送|传|调|核|验|执行|安排/.test(content)
  const hasLimitedPayoff = /只是|却|但|然而|仍|未|还|代价|余波|反噬|缺口|风险/.test(content)
  const hasAftermath = /余波|善后|缺口|反噬|下一|明日|夜里|疲|怨|账|追责|后患|风险/.test(content)

  if (!hasMaterial && requiresMaterialLayer(operationPackage)) {
    checks.push('浅稿修复：正文缺少钱粮、人手、材料、账册、火器或执行资源层。')
  }
  if (!hasInstitution && requiresInstitutionLayer(operationPackage)) {
    checks.push('浅稿修复：正文缺少官职权限、名分、奏疏、衙门、科举或朝廷制度压力。')
  }
  if (!hasCharacterPressure) {
    checks.push('浅稿修复：人物缺少身份位置带来的恐惧、试探、沉默、话术或利益压力。')
  }
  if (!hasExecution) {
    checks.push('浅稿修复：正文缺少小规模执行链，不能只写想法或议论。')
  }
  if (!hasLimitedPayoff) {
    checks.push('浅稿修复：本章缺少有限兑现，推进后必须保留代价、反噬、缺口或下一轮风险。')
  }
  if (!hasAftermath) {
    checks.push('浅稿修复：胜利或推进后缺少余波、善后、追责、疲劳或治理压力。')
  }
  checks.push(...evaluateHistoricalPlausibility(content))
  return checks
}

export function evaluateHistoricalPlausibility(content: string): string[] {
  const warnings: string[] = []

  if (HISTORICAL_ANACHRONISM_SIGNAL.test(content)) {
    warnings.push('浅稿修复：正文混入现代词汇或器物，和明代历史语境冲突；应改为该时代可行做法或删去这些细节。')
  }
  if (HISTORICAL_EXAM_PROCEDURE_SIGNAL.test(content)) {
    warnings.push('浅稿修复：考试/考场场景写出了可携书本、资料或小抄入场的现代考试流程；应改为明代考场可行动作和限制。')
  }
  if (HISTORICAL_OFFICE_WORKFLOW_SIGNAL.test(content)) {
    warnings.push('浅稿修复：官署/衙门场景写出了现代办公流程或器物；应改成明代可行的递牌、传话、文书或签押方式。')
  }

  return uniqArray(warnings)
}

function requiresMaterialLayer(operationPackage: OperationPackage): boolean {
  const text = JSON.stringify([
    operationPackage.confirmed_brief,
    operationPackage.archivist_audit?.material_ledger,
    operationPackage.genre_execution.implementation_costs
  ])
  return /钱|银|粮|盐|税|商|船|火器|工匠|饷|技术|农业|material|账/.test(text)
}

function requiresInstitutionLayer(operationPackage: OperationPackage): boolean {
  const text = JSON.stringify([
    operationPackage.confirmed_brief,
    operationPackage.archivist_audit?.institution_ledger,
    operationPackage.constraints_and_taboos
  ])
  return /朝|官|皇|阁|部|奏|诏|科举|殿试|士绅|衙门|institution|名分/.test(text)
}

function normalizeBriefDraft(parsed: Partial<ChapterBriefDraft>, userIntent: string): ChapterBriefDraft {
  return {
    id: parsed.id || generateId('brief_draft'),
    type: 'ChapterBriefDraft',
    created_at: parsed.created_at || new Date().toISOString(),
    chapter_label: parsed.chapter_label ?? null,
    one_sentence_goal: parsed.one_sentence_goal || '承接用户输入，完成本章应推进的核心剧情。',
    core_content: parsed.core_content || userIntent,
    characters: {
      s_core: asStringArray(parsed.characters?.s_core),
      a_major: asStringArray(parsed.characters?.a_major),
      b_supporting: asStringArray(parsed.characters?.b_supporting),
      c_background: asStringArray(parsed.characters?.c_background)
    },
    required_changes: {
      protagonist: parsed.required_changes?.protagonist ?? null,
      other_characters: parsed.required_changes?.other_characters ?? null,
      politics_or_society: parsed.required_changes?.politics_or_society ?? null
    },
    ending_requirement: parsed.ending_requirement || '以能推动下一章的压力或钩子收束。',
    genre_requirements: {
      chapter_payoff: parsed.genre_requirements?.chapter_payoff || '本章必须给出明确推进或压力回报。',
      reader_satisfaction_beat: parsed.genre_requirements?.reader_satisfaction_beat ?? null,
      chapter_hook: parsed.genre_requirements?.chapter_hook ?? null
    },
    brief_constraints: normalizeBriefConstraints(parsed.brief_constraints, userIntent),
    strategist_assessment: {
      chapter_function: parsed.strategist_assessment?.chapter_function || 'mixed',
      risks: asStringArray(parsed.strategist_assessment?.risks),
      suggested_additions: asStringArray(parsed.strategist_assessment?.suggested_additions)
    },
    pending_user_action: ['push', 'edit', 'ask_clarifying_questions', 'regenerate', 'cancel']
  }
}

function normalizeOperationPackage(
  parsed: Partial<OperationPackage>,
  confirmedBrief: ConfirmedChapterBrief,
  historicalConstraints: OperationPackage['historical_constraints'] = []
): OperationPackage {
  const briefConstraints = confirmedBrief.brief_constraints || normalizeBriefConstraints(undefined, confirmedBrief.user_intent)
  const parsedAudit = parsed.archivist_audit
  const archivistAudit = {
    fact_card_refs: asStringArray(parsedAudit?.fact_card_refs),
    continuity_risks: uniqArray([
      ...asStringArray(parsedAudit?.continuity_risks),
      ...confirmedBrief.risk_flags,
      ...briefConstraints.aftermath_risks
    ]),
    open_pressure: uniqArray([
      ...asStringArray(parsedAudit?.open_pressure),
      ...confirmedBrief.required_changes,
      ...briefConstraints.execution_chain
    ]),
    material_ledger: uniqArray([
      ...asStringArray(parsedAudit?.material_ledger),
      ...briefConstraints.material_constraints
    ]),
    institution_ledger: uniqArray([
      ...asStringArray(parsedAudit?.institution_ledger),
      ...briefConstraints.institutional_constraints
    ])
  }
  const normalizedHistoricalConstraints =
    Array.isArray(parsed.historical_constraints) && parsed.historical_constraints.length > 0
      ? parsed.historical_constraints
      : historicalConstraints
  const qualityWarnings = buildPackageQualityWarnings(confirmedBrief, archivistAudit, normalizedHistoricalConstraints)
  const insufficiencyNotes = normalizeInsufficiencyNotes(
    parsed.insufficiency_notes,
    confirmedBrief,
    archivistAudit,
    normalizedHistoricalConstraints,
    qualityWarnings
  )
  const missingContextQuestions = normalizeMissingContextQuestions(
    parsed.missing_context_questions,
    insufficiencyNotes
  )

  return {
    id: parsed.id || generateId('operation_package'),
    type: 'OperationPackage',
    created_at: parsed.created_at || new Date().toISOString(),
    confirmed_brief: confirmedBrief,
    current_story_position: {
      chapter_id: parsed.current_story_position?.chapter_id ?? confirmedBrief.chapter_label,
      time: parsed.current_story_position?.time ?? null,
      location: parsed.current_story_position?.location ?? null,
      previous_chapter_state:
        parsed.current_story_position?.previous_chapter_state || 'MVP 案牍尚薄，需以前文定稿和用户 brief 为准。'
    },
    must_obey_canon: Array.isArray(parsed.must_obey_canon) ? parsed.must_obey_canon : [],
    character_states: Array.isArray(parsed.character_states) ? parsed.character_states : [],
    relationship_map: asStringArray(parsed.relationship_map),
    relevant_evidence: Array.isArray(parsed.relevant_evidence) ? parsed.relevant_evidence : [],
    historical_constraints: normalizedHistoricalConstraints,
    open_threads: asStringArray(parsed.open_threads),
    constraints_and_taboos: [
      ...asStringArray(parsed.constraints_and_taboos),
      ...qualityWarnings,
      '不得让关将军直接读取全书或文定案牍。',
      '不得把失败稿带入下一章上下文。',
      '不得使用现代网络腔。'
    ],
    reusable_details: asStringArray(parsed.reusable_details),
    archivist_audit: archivistAudit,
    genre_execution: {
      chapter_payoff:
        parsed.genre_execution?.chapter_payoff ||
        briefConstraints.limited_payoff ||
        confirmedBrief.genre_requirements.chapter_payoff,
      reader_satisfaction_beat:
        parsed.genre_execution?.reader_satisfaction_beat ??
        confirmedBrief.genre_requirements.reader_satisfaction_beat,
      chapter_hook: parsed.genre_execution?.chapter_hook ?? confirmedBrief.genre_requirements.chapter_hook,
      implementation_costs: uniqArray([
        ...asStringArray(parsed.genre_execution?.implementation_costs),
        ...briefConstraints.material_constraints,
        ...briefConstraints.institutional_constraints,
        ...briefConstraints.aftermath_risks
      ])
    },
    style_and_output_requirements: {
      target_length: '4000-6000 Chinese characters',
      output_mode: 'prose_only',
      style_notes: asStringArray(parsed.style_and_output_requirements?.style_notes).length
        ? asStringArray(parsed.style_and_output_requirements?.style_notes)
        : ['冷峻、压迫、政治算计、制度腐烂、行政思维、晚明末世感']
    },
    conflict_reports: Array.isArray(parsed.conflict_reports) ? parsed.conflict_reports : [],
    insufficiency_notes: insufficiencyNotes,
    missing_context_questions: missingContextQuestions
  }
}

function createFallbackOperationPackage(
  confirmedBrief: ConfirmedChapterBrief,
  reason: string
): Partial<OperationPackage> {
  const characters = [
    ...confirmedBrief.characters.s_core.map((character) => ({ character, weight: 'S' as const })),
    ...confirmedBrief.characters.a_major.map((character) => ({ character, weight: 'A' as const })),
    ...confirmedBrief.characters.b_supporting.map((character) => ({ character, weight: 'B' as const })),
    ...confirmedBrief.characters.c_background.map((character) => ({ character, weight: 'C' as const }))
  ]

  return {
    current_story_position: {
      chapter_id: confirmedBrief.chapter_label,
      time: null,
      location: null,
      previous_chapter_state: '长史模型生成作战包超时，已使用本地保底作战包。以前文定稿、用户 brief 与现有案牍为准。'
    },
    character_states: characters.map((item) => ({
      character: item.character,
      weight: item.weight,
      current_state: '以 ConfirmedChapterBrief 与既有 canon 为准。',
      relationship_to_scene: '本章需要出场或被影响。',
      voice_or_behavior_notes: '保持前文人物逻辑，不做突兀转向。'
    })),
    relationship_map: [],
    historical_constraints: [],
    open_threads: confirmedBrief.required_changes,
    constraints_and_taboos: [
      `长史模型生成作战包失败，已隐藏到后台并启用保底作战包：${reason}`,
      ...confirmedBrief.risk_flags
    ],
    insufficiency_notes: [
      {
        area: 'canon',
        severity: 'warning',
        note: '模型作战包失败，当前包为本地保底包；关将军只能低确定性处理未被 brief 和 approved prose 支持的内容。',
        source_refs: ['local-fallback']
      }
    ],
    missing_context_questions: ['是否需要补充本章必须承接的旧 canon、人物状态或制度/钱粮细节？'],
    reusable_details: [],
    archivist_audit: {
      fact_card_refs: [],
      continuity_risks: confirmedBrief.risk_flags,
      open_pressure: confirmedBrief.required_changes,
      material_ledger: [],
      institution_ledger: confirmedBrief.retrieval_focus.world_rules
    },
    genre_execution: {
      chapter_payoff: confirmedBrief.genre_requirements.chapter_payoff,
      reader_satisfaction_beat: confirmedBrief.genre_requirements.reader_satisfaction_beat,
      chapter_hook: confirmedBrief.genre_requirements.chapter_hook,
      implementation_costs: []
    },
    style_and_output_requirements: {
      target_length: '4000-6000 Chinese characters',
      output_mode: 'prose_only',
      style_notes: confirmedBrief.retrieval_focus.style_requirements
    }
  }
}

function normalizeBriefConstraints(
  value: Partial<NonNullable<ChapterBriefDraft['brief_constraints']>> | undefined,
  fallbackSeed: string
): NonNullable<ChapterBriefDraft['brief_constraints']> {
  return {
    material_constraints: asStringArray(value?.material_constraints),
    institutional_constraints: asStringArray(value?.institutional_constraints),
    historical_anchors: asStringArray(value?.historical_anchors),
    execution_chain: asStringArray(value?.execution_chain).length
      ? asStringArray(value?.execution_chain)
      : ['物质困境', '制度位置', '执行链', '阻力', '有限兑现', '余波'],
    limited_payoff: value?.limited_payoff ?? '本章爽点必须来自约束下的有限兑现，不能免费打脸或无代价碾压。',
    aftermath_risks: asStringArray(value?.aftermath_risks).length
      ? asStringArray(value?.aftermath_risks)
      : inferAftermathRisks(fallbackSeed)
  }
}

function inferAftermathRisks(seed: string): string[] {
  const risks: string[] = []
  if (/朝|官|皇|阁|部|奏|诏|科举|殿试/.test(seed)) risks.push('权力成本、名分成本或朝堂反噬必须留痕。')
  if (/钱|银|粮|盐|税|商|船|火器|工匠|饷/.test(seed)) risks.push('钱粮、人手、材料或账册缺口必须留痕。')
  if (/兵|战|乱|贼|辽|登莱|孔有德|袁崇焕/.test(seed)) risks.push('军事行动必须留下伤亡、疲劳、误判或善后治理压力。')
  return risks.length ? risks : ['本章推进后必须留下新问题、关系变化或下一轮风险。']
}

function buildPackageQualityWarnings(
  confirmedBrief: ConfirmedChapterBrief,
  audit: NonNullable<OperationPackage['archivist_audit']>,
  historicalConstraints: OperationPackage['historical_constraints']
): string[] {
  const text = [
    confirmedBrief.user_intent,
    confirmedBrief.core_content,
    confirmedBrief.one_sentence_goal,
    ...(confirmedBrief.required_changes || [])
  ].join('\n')
  const warnings: string[] = []
  if (/钱|银|粮|盐|税|商|船|火器|工匠|饷|技术|农业/.test(text) && audit.material_ledger.length === 0) {
    warnings.push('案牍警报：本章涉及钱粮、技术、商业或物资，但作战包缺少 material_ledger，关将军必须在正文中补足来源、执行者、缺口与失败率。')
  }
  if (/朝|官|皇|阁|部|奏|诏|科举|殿试|士绅|衙门/.test(text) && audit.institution_ledger.length === 0) {
    warnings.push('案牍警报：本章涉及朝廷、官场、科举或士绅，但作战包缺少 institution_ledger，关将军必须补足权限、名分、受损者和政治后果。')
  }
  if (hasHistoricalSystemMismatch(text)) {
    warnings.push('案牍警报：本章出现明显不合明代制度的现代流程或器物；关将军必须改写成明代可行做法，不能把它当作个案处理。')
  }
  if (HISTORICAL_PLAUSIBILITY_SIGNAL.test(text) && (!historicalConstraints || historicalConstraints.length === 0)) {
    warnings.push('案牍警报：本章涉及明代制度、官场、科举或历史锚点，但未命中 historical_constraints；不得编造不合时代的流程或史事，只能写书内已定事实或保守可行的做法。')
  }
  return warnings
}

function normalizeInsufficiencyNotes(
  value: unknown,
  confirmedBrief: ConfirmedChapterBrief,
  audit: NonNullable<OperationPackage['archivist_audit']>,
  historicalConstraints: OperationPackage['historical_constraints'],
  qualityWarnings: string[]
): OperationPackageInsufficiencyNote[] {
  const parsed = Array.isArray(value)
    ? value
        .map((item) => normalizeInsufficiencyNote(item))
        .filter((item): item is OperationPackageInsufficiencyNote => Boolean(item))
    : []
  const generated: OperationPackageInsufficiencyNote[] = []
  const seed = [
    confirmedBrief.user_intent,
    confirmedBrief.core_content,
    confirmedBrief.one_sentence_goal,
    ...(confirmedBrief.required_changes || [])
  ].join('\n')

  if (confirmedBrief.characters.s_core.length > 0 && audit.continuity_risks.length === 0) {
    generated.push({
      area: 'character_state',
      severity: 'warning',
      note: '本章有核心人物，但长史未检出足够人物状态证据；关将军必须保持低确定性，不要安排突兀转向。',
      source_refs: ['ConfirmedChapterBrief', 'dossier/canon/character-states.json']
    })
  }
  if (/钱|银|粮|盐|税|商|船|火器|工匠|饷|技术|农业|账/.test(seed) && audit.material_ledger.length === 0) {
    generated.push({
      area: 'material',
      severity: 'warning',
      note: '本章涉及钱粮、技术、商业、火器或执行资源，但 material_ledger 为空；正文只能写约束、缺口和试探，不得凭空给出成熟方案。',
      source_refs: ['ConfirmedChapterBrief', 'archivist_audit.material_ledger']
    })
  }
  if (/朝|官|皇|阁|部|奏|诏|科举|殿试|士绅|衙门|名分/.test(seed) && audit.institution_ledger.length === 0) {
    generated.push({
      area: 'institution',
      severity: 'warning',
      note: '本章涉及朝廷、官场、科举或地方士绅，但 institution_ledger 为空；正文必须写清权限、名分、受损者和政治后果，不能硬写顺利推进。',
      source_refs: ['ConfirmedChapterBrief', 'archivist_audit.institution_ledger']
    })
  }
  if (hasHistoricalSystemMismatch(seed)) {
    generated.push({
      area: 'historical',
      severity: 'warning',
      note: '本章出现明显不合明代制度的现代流程或器物；关将军必须改写成明代可行做法，不能把它当作个案。',
      source_refs: ['ConfirmedChapterBrief', 'historical_plausibility']
    })
  }
  if (HISTORICAL_PLAUSIBILITY_SIGNAL.test(seed) && (!historicalConstraints || historicalConstraints.length === 0)) {
    generated.push({
      area: 'historical',
      severity: 'warning',
      note: '本章出现明代制度或历史信号但未命中历史窗口；不得新增未核对史事或不合时代的流程，只能使用书内 canon、用户明确设定或保守可行做法。',
      source_refs: ['HistoricalWindowContext']
    })
  }
  if (qualityWarnings.length > 0) {
    generated.push(
      ...qualityWarnings.map((warning) => ({
        area: 'canon' as const,
        severity: 'info' as const,
        note: warning,
        source_refs: ['package-quality-gate']
      }))
    )
  }

  return uniqInsufficiencyNotes([...parsed, ...generated]).slice(0, 12)
}

function normalizeInsufficiencyNote(value: unknown): OperationPackageInsufficiencyNote | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Partial<OperationPackageInsufficiencyNote>
  const area = ['canon', 'character_state', 'material', 'institution', 'historical', 'style', 'revision'].includes(
    String(record.area)
  )
    ? (record.area as OperationPackageInsufficiencyNote['area'])
    : 'canon'
  const severity = ['info', 'warning', 'blocking'].includes(String(record.severity))
    ? (record.severity as OperationPackageInsufficiencyNote['severity'])
    : 'warning'
  const note = typeof record.note === 'string' ? record.note.trim() : ''
  if (!note) return null
  return {
    area,
    severity,
    note: note.slice(0, 420),
    source_refs: asStringArray(record.source_refs).slice(0, 8)
  }
}

function normalizeMissingContextQuestions(value: unknown, notes: OperationPackageInsufficiencyNote[]): string[] {
  const parsed = asStringArray(value)
  const generated = notes
    .filter((note) => note.severity !== 'info')
    .map((note) => `【${note.area}】${note.note}`)
  return uniqArray([...parsed, ...generated]).slice(0, 8)
}

function uniqInsufficiencyNotes(values: OperationPackageInsufficiencyNote[]): OperationPackageInsufficiencyNote[] {
  const seen = new Set<string>()
  const result: OperationPackageInsufficiencyNote[] = []
  for (const value of values) {
    const key = `${value.area}|${value.severity}|${value.note}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(value)
  }
  return result
}

function uniqArray(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)))
}

function generateConflictReports(operationPackage: OperationPackage): ConflictReport[] {
  const brief = operationPackage.confirmed_brief
  const seed = [
    brief.user_intent,
    brief.core_content,
    brief.one_sentence_goal,
    ...(brief.required_changes || []),
    ...(brief.brief_constraints?.historical_anchors || [])
  ].join('\n')
  const reports: ConflictReport[] = []

  if (HISTORICAL_PLAUSIBILITY_SIGNAL.test(seed) && !operationPackage.historical_constraints?.length) {
    reports.push(createConflictReport('historical', 'warning', '本章出现明代制度或历史信号，但作战包没有匹配 historical_constraints。', [], seed, '补充历史窗口，或明确本章只写书内既定事实，不新增史事或不合时代的流程。', false))
  }
  if (/钱|银|粮|盐|税|商|船|火器|工匠|饷|技术|农业|账/.test(seed) && !operationPackage.archivist_audit?.material_ledger.length) {
    reports.push(createConflictReport('material', 'warning', '本章涉及钱粮、技术、商业或物资，但 material_ledger 为空。', [], seed, '补充钱、粮、人、材料、执行者、缺口和失败率。', false))
  }
  if (/朝|官|皇|阁|部|奏|诏|科举|殿试|士绅|衙门|名分/.test(seed) && !operationPackage.archivist_audit?.institution_ledger.length) {
    reports.push(createConflictReport('institution', 'warning', '本章涉及官场、朝廷、科举或士绅，但 institution_ledger 为空。', [], seed, '补充权限、名分、受损者、执行链和政治后果。', false))
  }
  if (hasHistoricalSystemMismatch(seed)) {
    reports.push(
      createConflictReport(
        'historical',
        'warning',
        '本章包含明显不合明代制度的现代流程或器物，必须改写成保守可行的明代做法。',
        [],
        seed,
        '把现代流程改成递牌、传话、签押、书吏、差役、票拟或其他明代可行链条。',
        false
      )
    )
  }
  if (brief.characters.s_core.length > 0 && operationPackage.character_states.length === 0) {
    reports.push(createConflictReport('character_state', 'warning', '本章有核心人物，但作战包没有 character_states。', [], brief.characters.s_core.join('、'), '补充核心人物当前身份、目标、恐惧、筹码和关系位置。', false))
  }
  if (/火器|炮|燧发|技术|工匠|水泥|机械|农具/.test(seed) && !/工匠|材料|试|失败|账|银|人手/.test(JSON.stringify(operationPackage))) {
    reports.push(createConflictReport('technology', 'warning', '本章涉及技术或火器，但缺少材料、工匠、试点或失败率。', [], seed, '补充材料来源、工匠能力、试点范围、失败率和推广阻力。', false))
  }
  if (operationPackage.current_story_position.time && /崇[祯禎]/.test(operationPackage.current_story_position.time)) {
    const positionTime = operationPackage.current_story_position.time
    const constraintTimes = operationPackage.historical_constraints?.map((item) => item.ym).join('\n') || ''
    if (constraintTimes && !roughlyMatchesChongzhenYear(positionTime, constraintTimes)) {
      reports.push(createConflictReport('timeline', 'blocking', 'current_story_position 时间与 historical_constraints 年份可能不一致。', operationPackage.historical_constraints?.map((item) => item.ym) || [], positionTime, '复核本章书内时间，或改用匹配年月的历史锚点。', true))
    }
  }

  return reports
}

function createConflictReport(
  conflictType: ConflictReport['conflict_type'],
  severity: ConflictReport['severity'],
  summary: string,
  oldCanonEvidence: string[],
  newInput: string,
  minimalFix: string,
  requiresUserDecision: boolean
): ConflictReport {
  return {
    type: 'ConflictReport',
    conflict_type: conflictType,
    severity,
    summary,
    old_canon_evidence: oldCanonEvidence,
    new_input: newInput.slice(0, 800),
    minimal_fix: minimalFix,
    requires_user_decision: requiresUserDecision
  }
}

function roughlyMatchesChongzhenYear(positionTime: string, constraints: string): boolean {
  const positionYear = positionTime.match(/崇[祯禎]([0-9０-９一二三四五六七八九十百〇零两元]+)年/)?.[1]
  if (!positionYear) return true
  return constraints.includes(`崇祯${positionYear}年`) || constraints.includes(`崇禎${positionYear}年`)
}

function sanitizeModelError(message: string): string {
  const stripped = message
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (/HTTP 524|timeout occurred|timed out/i.test(stripped)) {
    return '模型服务超时，已启用本地保底作战包。'
  }

  return stripped.slice(0, 240) || '模型服务异常，已启用本地保底作战包。'
}

function parseJsonObject<T>(content: string): T {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim()
  try {
    return JSON.parse(cleaned) as T
  } catch {
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T
    }
    throw new Error('模型没有返回可解析的 JSON。')
  }
}

function parseAgentChatResponse(content: string): AgentChatModelResponse {
  try {
    return parseJsonObject<AgentChatModelResponse>(content)
  } catch {
    return {
      assistant_message: content.trim(),
      brief_draft: null,
      draft_chapter_body: null
    }
  }
}

function createJsonStringPropertyStreamer(
  propertyName: string,
  onDelta: (delta: string) => void
): (chunk: string) => void {
  let buffer = ''
  let foundProperty = false
  let inString = false
  let escaping = false
  let unicodeEscape = ''
  let done = false

  return (chunk: string) => {
    if (done) return
    buffer += chunk

    while (buffer.length > 0 && !done) {
      if (!foundProperty) {
        const marker = `"${propertyName}"`
        const index = buffer.indexOf(marker)
        if (index < 0) {
          buffer = buffer.slice(Math.max(0, buffer.length - marker.length))
          return
        }
        buffer = buffer.slice(index + marker.length)
        foundProperty = true
      }

      if (!inString) {
        const colonIndex = buffer.indexOf(':')
        if (colonIndex < 0) return
        buffer = buffer.slice(colonIndex + 1).replace(/^\s+/, '')
        if (buffer.startsWith('null')) {
          done = true
          return
        }
        if (!buffer.startsWith('"')) return
        buffer = buffer.slice(1)
        inString = true
      }

      let output = ''
      let consumed = 0
      for (; consumed < buffer.length; consumed += 1) {
        const char = buffer[consumed]

        if (unicodeEscape) {
          unicodeEscape += char
          if (unicodeEscape.length === 5) {
            const code = Number.parseInt(unicodeEscape.slice(1), 16)
            if (!Number.isNaN(code)) output += String.fromCharCode(code)
            unicodeEscape = ''
            escaping = false
          }
          continue
        }

        if (escaping) {
          if (char === 'n') output += '\n'
          else if (char === 'r') output += '\r'
          else if (char === 't') output += '\t'
          else if (char === 'u') unicodeEscape = '\\u'
          else output += char
          if (char !== 'u') escaping = false
          continue
        }

        if (char === '\\') {
          escaping = true
          continue
        }

        if (char === '"') {
          done = true
          consumed += 1
          break
        }

        output += char
      }

      if (output) onDelta(output)
      buffer = buffer.slice(consumed)
      if (escaping || unicodeEscape) return
    }
  }
}

function joinDraftPassages(passages: string[]): string {
  return passages
    .map((passage) => passage.trim())
    .filter(Boolean)
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function getOpeningBodyLines(content: string): string[] {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const bodyLines = lines[0]?.startsWith('第') && lines[0].includes('章') ? lines.slice(1) : lines
  return bodyLines.slice(0, 6)
}

function isLikelyLocationLine(line: string): boolean {
  if (!line || line.length > 40) return false
  return /(紫禁城|皇极殿|太和殿|文华殿|东阁|西阁|丹陛|书院|贡院|府|衙|堂|阁|殿|宫|门|院|城|街|巷|宅|厅|房|江|河|码头|驿|馆|县|州|府城)/.test(
    line
  )
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function inferPlotThreadFocus(briefDraft: ChapterBriefDraft): string[] {
  const seed = [
    briefDraft.chapter_label || '',
    briefDraft.one_sentence_goal,
    briefDraft.core_content,
    briefDraft.required_changes.protagonist || '',
    briefDraft.required_changes.other_characters || '',
    briefDraft.required_changes.politics_or_society || '',
    briefDraft.ending_requirement,
    ...(briefDraft.brief_constraints?.execution_chain || []),
    ...(briefDraft.strategist_assessment.suggested_additions || []),
    ...(briefDraft.strategist_assessment.risks || [])
  ].join('\n')
  const threads: Array<[RegExp, string]> = [
    [/科举|乡试|会试|殿试|贡院|策论|士子/, '科举与士林声望'],
    [/崇祯|朱由检|皇上|皇帝|天子|召见|入宫|传召/, '崇祯视野与帝王压力'],
    [/内阁|周延儒|温体仁|阁臣|票拟|党争/, '内阁党争与朝局试探'],
    [/钱|银|粮|盐|税|户部|商税|账册|富国/, '钱粮财政与富国策'],
    [/书院|士林|讲学|学田|学生|山长/, '文定书院与士林关系'],
    [/登莱|辽东|孔有德|孙元化|袁崇焕|边报|兵|火器|炮/, '辽东登莱与军事压力'],
    [/乡绅|士绅|宗族|衙门|里甲|地方/, '地方士绅与基层治理'],
    [/商路|商人|船|盐|粮商|漕运/, '商路与市场执行链']
  ]
  return threads.filter(([pattern]) => pattern.test(seed)).map(([, name]) => name)
}

function countChineseChars(value: string): number {
  return (value.match(/[\u4e00-\u9fa5]/g) || []).length
}
