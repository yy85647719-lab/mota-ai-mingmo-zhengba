export type LifecycleState =
  | 'idea'
  | 'brief_draft'
  | 'brief_confirmed'
  | 'operation_packaged'
  | 'drafting'
  | 'draft_review'
  | 'approved'
  | 'ingested'
  | 'cleanup_complete'

export type ChapterFunction =
  | 'pressure'
  | 'breakthrough'
  | 'turn'
  | 'conceal'
  | 'resolve'
  | 'setup'
  | 'mixed'

export interface AppStatus {
  workspaceRoot: string
  projectRoot: string
  apiBaseUrl: string
  defaultModel: string
  hasApiKey: boolean
  dossier: DossierStatus
}

export interface ModelConnectionSettings {
  provider: ModelProvider
  baseUrl: string
  defaultModel: string
  hasApiKey: boolean
  apiKeyStorage: 'none' | 'environment' | 'encrypted' | 'plain'
  proxyUrl: string | null
}

export interface UpdateModelConnectionInput {
  provider?: ModelProvider
  baseUrl: string
  apiKey?: string
  clearSavedApiKey?: boolean
  defaultModel: string
  proxyUrl?: string | null
}

export type ModelProvider =
  | 'openai-compatible'
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'ollama'
  | 'openrouter'
  | 'deepseek'
  | 'siliconflow'
  | 'moonshot'
  | 'qwen'
  | 'zhipu'
  | 'lmstudio'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  createdAt: string
  status?: 'pending' | 'streaming' | 'complete' | 'failed'
}

export interface ArchivistEvent {
  id: string
  level: 'info' | 'warning' | 'error' | 'success'
  title: string
  detail: string
  createdAt: string
}

export interface ChapterBriefDraft {
  id: string
  type: 'ChapterBriefDraft'
  created_at: string
  chapter_label: string | null
  one_sentence_goal: string
  core_content: string
  characters: {
    s_core: string[]
    a_major: string[]
    b_supporting: string[]
    c_background: string[]
  }
  required_changes: {
    protagonist: string | null
    other_characters: string | null
    politics_or_society: string | null
  }
  ending_requirement: string
  genre_requirements: {
    chapter_payoff: string
    reader_satisfaction_beat: string | null
    chapter_hook: string | null
  }
  brief_constraints?: {
    material_constraints: string[]
    institutional_constraints: string[]
    historical_anchors: string[]
    execution_chain: string[]
    limited_payoff: string | null
    aftermath_risks: string[]
  }
  strategist_assessment: {
    chapter_function: ChapterFunction
    risks: string[]
    suggested_additions: string[]
  }
  pending_user_action: Array<'push' | 'edit' | 'ask_clarifying_questions' | 'regenerate' | 'cancel'>
}

export interface ConfirmedChapterBrief {
  id: string
  type: 'ConfirmedChapterBrief'
  created_at: string
  chapter_label: string | null
  user_intent: string
  one_sentence_goal: string
  core_content: string
  characters: ChapterBriefDraft['characters']
  required_changes: string[]
  ending_requirement: string
  genre_requirements: ChapterBriefDraft['genre_requirements']
  brief_constraints?: NonNullable<ChapterBriefDraft['brief_constraints']>
  retrieval_focus: {
    characters: string[]
    plot_threads: string[]
    world_rules: string[]
    style_requirements: string[]
  }
  risk_flags: string[]
}

export interface OperationPackage {
  id: string
  type: 'OperationPackage'
  created_at: string
  confirmed_brief: ConfirmedChapterBrief
  current_story_position: {
    chapter_id: string | null
    time: string | null
    location: string | null
    previous_chapter_state: string
  }
  must_obey_canon: Array<{
    canon_id: string
    content: string
    evidence_refs: string[]
  }>
  character_states: Array<{
    character: string
    weight: 'S' | 'A' | 'B' | 'C'
    current_state: string
    relationship_to_scene: string
    voice_or_behavior_notes: string
  }>
  relationship_map: string[]
  relevant_evidence: Array<{
    chunk_id: string
    excerpt: string
    usage_note: string
  }>
  historical_constraints?: Array<{
    ym: string
    event: string
    certainty: string
    source: string
    source_urls: string[]
    source_grade?: 'primary' | 'official_history' | 'cross_checked' | 'secondary'
    needs_review?: boolean
    conflict_note?: string
    use: string
  }>
  open_threads: string[]
  constraints_and_taboos: string[]
  reusable_details: string[]
  archivist_audit?: {
    fact_card_refs: string[]
    continuity_risks: string[]
    open_pressure: string[]
    material_ledger: string[]
    institution_ledger: string[]
  }
  genre_execution: {
    chapter_payoff: string
    reader_satisfaction_beat: string | null
    chapter_hook: string | null
    implementation_costs: string[]
  }
  style_and_output_requirements: {
    target_length: '4000-6000 Chinese characters'
    output_mode: 'prose_only'
    style_notes: string[]
  }
  conflict_reports?: ConflictReport[]
  insufficiency_notes?: OperationPackageInsufficiencyNote[]
  missing_context_questions?: string[]
}

export interface OperationPackageInsufficiencyNote {
  area: 'canon' | 'character_state' | 'material' | 'institution' | 'historical' | 'style' | 'revision'
  severity: 'info' | 'warning' | 'blocking'
  note: string
  source_refs: string[]
}

export interface ConflictReport {
  type: 'ConflictReport'
  conflict_type:
    | 'canon'
    | 'timeline'
    | 'character_state'
    | 'relationship'
    | 'world_rule'
    | 'technology'
    | 'style'
    | 'insufficient_context'
    | 'historical'
    | 'material'
    | 'institution'
  severity: 'blocking' | 'warning'
  summary: string
  old_canon_evidence: string[]
  new_input: string
  minimal_fix: string
  requires_user_decision: boolean
}

export interface DecisionLedgerRecord {
  id: string
  type: 'DecisionLedgerRecord'
  category: 'canon' | 'style' | 'taboo' | 'character_fate' | 'world_rule' | 'workflow'
  content: string
  authority: 'user_confirmed' | 'approved_prose' | 'system_inferred'
  source_type: 'confirmed_brief' | 'approved_chapter' | 'manual' | 'operation_package'
  source_id: string
  source_refs: string[]
  created_at: string
  status: 'active' | 'superseded' | 'needs_review'
}

export interface CurrentChapterProgress {
  type: 'CurrentChapterProgress'
  created_at?: string
  updated_at?: string
  current_chapter_label?: string | null
  brief_draft_id?: string | null
  brief_id?: string | null
  package_id?: string | null
  draft_id?: string | null
  draft_version?: string | null
  brief_status?: 'draft' | 'pending' | 'confirmed' | 'cleared'
  package_status?: 'pending' | 'created' | 'cleared'
  draft_status?: 'pending' | 'created' | 'cleared'
  user_decisions?: string[]
  rejected_directions?: string[]
  next_action?: string
}

export interface CurrentWorkspaceSnapshot {
  progress: CurrentChapterProgress | null
  latestBriefDraft: ChapterBriefDraft | null
  confirmedBrief: ConfirmedChapterBrief | null
  operationPackage: OperationPackage | null
  draft: DraftChapter | null
  draftText: string
  sourceTitle: string | null
  canResume: boolean
}

export interface UpdateDecisionLedgerStatusInput {
  id: string
  status: DecisionLedgerRecord['status']
}

export interface FactCardQualityIssue {
  chapterId: string
  sourceTitle: string
  completeness: number
  missing: string[]
  status: 'ok' | 'needs_review'
}

export interface DossierMaintenanceResult {
  updatedCount: number
  skippedCount: number
  failedCount: number
  message: string
}

export interface DraftChapter {
  id: string
  type: 'DraftChapter'
  created_at: string
  chapter_label: string | null
  version: number
  body: string
}

export interface ApprovedChapterRecord {
  chapter_id: string
  source_title: string
  approved_at: string
  file_path: string
  brief_id: string | null
  operation_package_id: string | null
  draft_version: string | null
}

export interface DossierStatus {
  approvedChapterCount: number
  evidenceChapterCount: number
  indexedChapterCount: number
  factCardCount: number
  factCardQuality: {
    latestChapterId: string | null
    completeness: number
    missing: string[]
  }
  latestFactCardPreview: {
    chapterId: string
    sourceTitle: string
    coreEvent: string
    openThreads: string[]
    unresolvedPressure: string[]
    institutionLedger: string[]
    materialLedger: string[]
    nextChapterAttention: string[]
  } | null
  conflictReportCount: number
  latestConflictSeverity: 'blocking' | 'warning' | null
  latestConflictReports: ConflictReport[]
  lowQualityFactCards: FactCardQualityIssue[]
  characterStateCount: number
  latestCharacterStates: Array<{
    character: string
    currentState: string
    sourceChapters: string[]
    status: 'confirmed' | 'needs_review'
  }>
  openPlotThreadCount: number
  latestPlotThreads: Array<{
    title: string
    lastSignal: string
    sourceChapters: string[]
    status: 'open' | 'resolved' | 'needs_review'
  }>
  timelineIssueCount: number
  latestTimelineIssues: Array<{
    chapterId: string
    sourceTitle: string
    missing: string[]
  }>
  lastChapterId: string | null
  lastSourceTitle: string | null
}

export interface ImportedChapterSummary {
  chapter_id: string
  source_title: string
  source_file: string
  character_count: number
  file_path: string
}

export interface ImportManuscriptResult {
  importedAt: string
  sourceFiles: string[]
  chapterCount: number
  chapters: ImportedChapterSummary[]
  indexPath: string
}

export interface IpcResult<T> {
  ok: boolean
  data?: T
  error?: string
}

export interface ConfirmBriefInput {
  userIntent: string
  briefDraft: ChapterBriefDraft
}

export interface GeneratePackageInput {
  confirmedBrief: ConfirmedChapterBrief
  model?: string
}

export interface GenerateDraftInput {
  operationPackage: OperationPackage
  currentDraft?: string
  revisionNotes?: string
  model?: string
}

export interface ApproveChapterInput {
  chapterText: string
  sourceTitle: string
  briefId?: string | null
  operationPackageId?: string | null
  draftVersion?: string | null
  approvedChapterId?: string | null
}

export interface AgentChatInput {
  agent: 'strategist' | 'writer'
  messages: ChatMessage[]
  model?: string
  currentBriefDraft?: ChapterBriefDraft | null
  operationPackage?: OperationPackage | null
  currentDraftText?: string
}

export interface StreamedRequest<T> {
  streamId: string
  input: T
}

export interface ModelStreamDelta {
  streamId: string
  delta: string
}

export interface AgentChatResult {
  assistantMessage: string
  briefDraft?: ChapterBriefDraft | null
  briefDraftFilePath?: string | null
  draftChapterBody?: string | null
}

export interface MotaAIApi {
  getStatus: () => Promise<AppStatus>
  getModelConnection: () => Promise<ModelConnectionSettings>
  updateModelConnection: (input: UpdateModelConnectionInput) => Promise<IpcResult<ModelConnectionSettings>>
  getCurrentWorkspaceSnapshot: () => Promise<IpcResult<CurrentWorkspaceSnapshot>>
  listDecisionLedger: (status?: DecisionLedgerRecord['status'] | 'all') => Promise<IpcResult<{ records: DecisionLedgerRecord[] }>>
  updateDecisionLedgerStatus: (
    input: UpdateDecisionLedgerStatusInput
  ) => Promise<IpcResult<{ records: DecisionLedgerRecord[] }>>
  chatWithAgentStream: (input: StreamedRequest<AgentChatInput>) => Promise<IpcResult<AgentChatResult>>
  confirmBrief: (input: ConfirmBriefInput) => Promise<IpcResult<{ confirmedBrief: ConfirmedChapterBrief; filePath: string }>>
  generateOperationPackage: (
    input: GeneratePackageInput
  ) => Promise<IpcResult<{ operationPackage: OperationPackage; filePath: string }>>
  generateDraftStream: (
    input: StreamedRequest<GenerateDraftInput>
  ) => Promise<IpcResult<{ draft: DraftChapter; filePath: string }>>
  approveChapter: (input: ApproveChapterInput) => Promise<IpcResult<{ record: ApprovedChapterRecord }>>
  openWorkspace: () => Promise<IpcResult<{ opened: boolean }>>
  onModelStreamDelta: (callback: (payload: ModelStreamDelta) => void) => () => void
}
