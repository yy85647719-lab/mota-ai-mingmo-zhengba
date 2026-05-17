import type { App } from 'electron'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import type {
  ApprovedChapterRecord,
  ChapterBriefDraft,
  ConfirmedChapterBrief,
  ConflictReport,
  CurrentChapterProgress,
  CurrentWorkspaceSnapshot,
  DecisionLedgerRecord,
  DossierMaintenanceResult,
  DraftChapter,
  DossierStatus,
  FactCardQualityIssue,
  ImportedChapterSummary,
  ImportManuscriptResult,
  OperationPackage
} from '../shared/types'
import { getModelSettings, ModelClient } from './modelClient'

const PROJECT_SLUG = 'wending-shuyuan'
const DEFAULT_MANUSCRIPT_PATHS = [
  'E:/文定书院/文定书院1-20.txt',
  'E:/文定书院/文定书院20-40.txt',
  'E:/文定书院/文定书院40-54.txt'
]
const KNOWN_CHARACTER_NAMES = [
  '胡维实',
  '胡本立',
  '朱由检',
  '崇祯',
  '周延儒',
  '温体仁',
  '杨一鹏',
  '吴伟业',
  '王湘怀',
  '宋一鹤',
  '卢传宗',
  '关大第',
  '阿福',
  '胡伯墉',
  '刘氏',
  '袁崇焕',
  '皇太极',
  '毛文龙',
  '何如宠',
  '陈赞',
  '钟炌'
]

const DEFAULT_STYLE_MEMORY = [
  '# Style Memory',
  '',
  '## Surface Contract',
  '',
  '- 章首采用两行：第一行写历史时间，第二行写独立地点。',
  '- 示例时间行：崇祯四年，三月十五。辰时三刻。',
  '- 示例地点行：皇极殿（太和殿）丹陛。或 紫禁城，文华殿东阁。',
  '- 段落短而可呼吸，多用一到三句推进压力。',
  '- 短句承载震动、判断、停顿和权力落点；长句只用于制度链、账目链和行政推理。',
  '',
  '## Tone',
  '',
  '- 冷峻、克制、制度腐烂感、晚明末世感。',
  '- 不写免费爽点，推进必须留下代价、余波、缺口或下一轮风险。',
  '- 对白承载身份、试探、遮掩和交易，不直接背作者观点。',
  '- 胡维实以现代行政理性观察晚明，但表达必须落在时代场景和人物位置里。',
  '',
  '## Taboos',
  '',
  '- 不用现代网络腔。',
  '- 不把人物写成低级反派或单纯工具人。',
  '- 不把制度、技术、财政写成百科说明。',
  '- 不把失败稿、未确认设想和修订争论写入长期 canon。'
].join('\n')

interface DossierChapterSummary {
  chapter_id: string
  source_title: string
  approved_at: string
  file_path: string
  character_count: number
  opening_excerpt: string
  ending_excerpt: string
  detected_characters: string[]
  keyword_sample: string[]
}

interface CharacterIndexRecord {
  name: string
  mention_count: number
  chapters: string[]
  last_seen_chapter: string | null
}

interface ChapterFactCard {
  type: 'ChapterFactCard'
  chapter_id: string
  source_title: string
  approved_at: string
  evidence_ref: string
  time_signal: string | null
  location_signal: string | null
  core_event_signal: string
  character_state_signals: string[]
  relationship_signals: string[]
  open_threads: string[]
  unresolved_pressure: string[]
  institution_ledger: string[]
  material_ledger: string[]
  next_chapter_attention: string[]
  evidence_quotes: string[]
  quality_status?: {
    completeness: number
    missing: string[]
    status: 'ok' | 'needs_review'
  }
}

interface CharacterStateRecord {
  id: string
  record_type: 'character_state'
  character: string
  current_state: string
  source_chapters: string[]
  evidence_refs: string[]
  last_updated: string
  status: 'confirmed' | 'needs_review'
}

interface PlotThreadRecord {
  id: string
  record_type: 'plot_thread'
  title: string
  status: 'open' | 'resolved' | 'needs_review'
  source_chapters: string[]
  evidence_refs: string[]
  last_signal: string
  last_updated: string
}

interface TimelineCanonRecord {
  id: string
  record_type: 'timeline'
  chapter_id: string
  source_title: string
  time_signal: string | null
  location_signal: string | null
  core_event: string
  evidence_refs: string[]
  last_updated: string
  status: 'confirmed' | 'needs_review'
}

interface TimelineEventRecord {
  ym: string
  event: string
  actors?: string[]
  places?: string[]
  certainty: string
  source: string
  source_urls?: string[]
  source_note?: string
  source_grade?: 'primary' | 'official_history' | 'cross_checked' | 'secondary'
  needs_review?: boolean
  conflict_note?: string
  use: string
}

export class WorkspaceService {
  readonly root: string
  readonly projectRoot: string

  constructor(private readonly electronApp: App) {
    this.root = process.env.MOTA_AI_WORKSPACE || path.join(electronApp.getPath('documents'), 'MotaAIWorkspace')
    this.projectRoot = path.join(this.root, 'projects', PROJECT_SLUG)
  }

  async ensure(): Promise<void> {
    const dirs = [
      'briefs/drafts',
      'briefs/confirmed',
      'packages/operation-packages/current',
      'chapters/drafts/current',
      'chapters/approved',
      'dossier/evidence/approved',
      'dossier/canon',
      'dossier/decisions',
      'dossier/fact-cards',
      'dossier/indexes',
      'dossier/style-memory',
      'cache/current',
      'cache/embeddings',
      'cache/retrieval',
      'cache/model-responses',
      'reports/conflicts',
      'logs/app',
      'logs/agent',
      'logs/context-packs',
      'logs/ingestion',
      'exports'
    ]

    await Promise.all(dirs.map((dir) => mkdir(path.join(this.projectRoot, dir), { recursive: true })))
    await this.ensureJson(path.join(this.projectRoot, 'dossier/canon/chapter-index.json'), [])
    await this.ensureJson(path.join(this.projectRoot, 'dossier/canon/characters.json'), [])
    await this.ensureJson(path.join(this.projectRoot, 'dossier/canon/plot-threads.json'), [])
    await this.ensureJson(path.join(this.projectRoot, 'dossier/canon/timeline.json'), [])
    await this.ensureJson(path.join(this.projectRoot, 'dossier/decisions/decision-ledger.json'), [])
    await this.ensureText(path.join(this.projectRoot, 'dossier/style-memory/notes.md'), DEFAULT_STYLE_MEMORY)
    await this.ensureText(path.join(this.projectRoot, 'dossier/indexes/strategist-outline.md'), '# Strategist Outline Context\n\nNo approved chapters indexed yet.\n')
  }

  async getStatus() {
    const settings = getModelSettings()
    const dossier = await this.getDossierStatus()
    return {
      workspaceRoot: this.root,
      projectRoot: this.projectRoot,
      apiBaseUrl: settings.baseUrl,
      defaultModel: settings.defaultModel,
      hasApiKey: Boolean(settings.apiKey),
      dossier
    }
  }

  async getDossierStatus(): Promise<DossierStatus> {
    const indexPath = path.join(this.projectRoot, 'dossier/canon/chapter-index.json')
    const chapterIndex = await this.readJson<ApprovedChapterRecord[]>(indexPath, [])
    const evidenceDir = path.join(this.projectRoot, 'dossier/evidence/approved')
    const evidenceFiles = existsSync(evidenceDir)
      ? (await readdir(evidenceDir)).filter((file) => file.endsWith('.md'))
      : []
    const summariesPath = path.join(this.projectRoot, 'dossier/indexes/chapter-summaries.json')
    const summaries = await this.readJson<DossierChapterSummary[]>(summariesPath, [])
    const factCardsPath = path.join(this.projectRoot, 'dossier/indexes/chapter-fact-cards.json')
    const factCards = await this.readJson<ChapterFactCard[]>(factCardsPath, [])
    const last = chapterIndex.at(-1)
    const latestFactCard =
      (last && factCards.find((card) => card.chapter_id === last.chapter_id)) || factCards.at(-1) || null
    const factCardQuality = assessFactCardQuality(latestFactCard)
    const latestConflictReports = await this.readLatestConflictReports()
    const lowQualityFactCards = factCards
      .map((card) => assessFactCardQualityIssue(card))
      .filter((issue) => issue.status === 'needs_review')
      .slice(-12)
    const characterStates = await this.readJson<CharacterStateRecord[]>(
      path.join(this.projectRoot, 'dossier/canon/character-states.json'),
      []
    )
    const plotThreads = await this.readJson<PlotThreadRecord[]>(
      path.join(this.projectRoot, 'dossier/canon/plot-threads.json'),
      []
    )
    const timelineRecords = await this.readJson<TimelineCanonRecord[]>(
      path.join(this.projectRoot, 'dossier/canon/timeline.json'),
      []
    )
    const timelineIssues = timelineRecords
      .map((record) => ({
        chapterId: record.chapter_id,
        sourceTitle: record.source_title,
        missing: [
          record.time_signal ? '' : 'time',
          record.location_signal ? '' : 'location'
        ].filter(Boolean)
      }))
      .filter((item) => item.missing.length > 0)
      .slice(-12)

    return {
      approvedChapterCount: chapterIndex.length,
      evidenceChapterCount: evidenceFiles.length,
      indexedChapterCount: summaries.length,
      factCardCount: factCards.length,
      factCardQuality,
      latestFactCardPreview: latestFactCard
        ? {
            chapterId: latestFactCard.chapter_id,
            sourceTitle: latestFactCard.source_title,
            coreEvent: latestFactCard.core_event_signal,
            openThreads: latestFactCard.open_threads.slice(0, 4),
            unresolvedPressure: latestFactCard.unresolved_pressure.slice(0, 4),
            institutionLedger: latestFactCard.institution_ledger.slice(0, 4),
            materialLedger: latestFactCard.material_ledger.slice(0, 4),
            nextChapterAttention: latestFactCard.next_chapter_attention.slice(0, 4)
          }
        : null,
      conflictReportCount: latestConflictReports.length,
      latestConflictSeverity: latestConflictReports.some((report) => report.severity === 'blocking')
        ? 'blocking'
        : latestConflictReports.some((report) => report.severity === 'warning')
          ? 'warning'
          : null,
      latestConflictReports: latestConflictReports.slice(0, 6),
      lowQualityFactCards,
      characterStateCount: characterStates.length,
      latestCharacterStates: characterStates.slice(-8).map((record) => ({
        character: record.character,
        currentState: record.current_state,
        sourceChapters: record.source_chapters,
        status: record.status
      })),
      openPlotThreadCount: plotThreads.filter((record) => record.status === 'open').length,
      latestPlotThreads: plotThreads.slice(-8).map((record) => ({
        title: record.title,
        lastSignal: record.last_signal,
        sourceChapters: record.source_chapters,
        status: record.status
      })),
      timelineIssueCount: timelineIssues.length,
      latestTimelineIssues: timelineIssues,
      lastChapterId: last?.chapter_id || null,
      lastSourceTitle: last?.source_title || null
    }
  }

  async importManuscript(filePaths = DEFAULT_MANUSCRIPT_PATHS): Promise<ImportManuscriptResult> {
    const importedAt = new Date().toISOString()
    const chapters: Array<{ title: string; body: string; sourceFile: string }> = []

    for (const filePath of filePaths) {
      if (!existsSync(filePath)) {
        throw new Error(`旧稿文件不存在：${filePath}`)
      }
      const text = await readFile(filePath, 'utf8')
      chapters.push(...splitManuscriptIntoChapters(text, filePath))
    }

    const uniqueChapters = dedupeExactChapterCopies(chapters)

    if (uniqueChapters.length === 0) {
      throw new Error('没有识别到章节标题。请确认旧稿中包含“第X章”标题。')
    }

    const summaries: ImportedChapterSummary[] = []
    const records: ApprovedChapterRecord[] = []

    for (let index = 0; index < uniqueChapters.length; index += 1) {
      const chapter = uniqueChapters[index]
      const chapterId = `CH${String(index + 1).padStart(3, '0')}`
      const filePath = path.join(this.projectRoot, 'chapters/approved', `${chapterId}.md`)
      const chapterBody = `${chapter.title}\n${chapter.body.trim()}`.trim()
      const markdown = [
        '---',
        `chapter_id: ${chapterId}`,
        `source_title: ${quoteYaml(chapter.title)}`,
        `approved_at: ${quoteYaml(importedAt)}`,
        'brief_id: ""',
        'operation_package_id: ""',
        'draft_version: ""',
        `source_file: ${quoteYaml(chapter.sourceFile)}`,
        'import_source: "initial_manuscript_import"',
        '---',
        '',
        chapterBody
      ].join('\n')

      await writeFile(filePath, markdown, 'utf8')
      const evidencePath = path.join(this.projectRoot, 'dossier/evidence/approved', `${chapterId}.md`)
      await writeFile(evidencePath, chapterBody.slice(0, 12000), 'utf8')

      const record: ApprovedChapterRecord = {
        chapter_id: chapterId,
        source_title: chapter.title,
        approved_at: importedAt,
        file_path: filePath,
        brief_id: null,
        operation_package_id: null,
        draft_version: null
      }
      records.push(record)
      summaries.push({
        chapter_id: chapterId,
        source_title: chapter.title,
        source_file: chapter.sourceFile,
        character_count: countChineseChars(chapterBody),
        file_path: filePath
      })
    }

    const indexPath = path.join(this.projectRoot, 'dossier/canon/chapter-index.json')
    await writeFile(indexPath, JSON.stringify(records, null, 2), 'utf8')
    await this.writeImportArtifacts(importedAt, filePaths, summaries)
    await this.rebuildDossierIndexes()
    await this.appendAgentLog(`ArchivistAgent imported ${summaries.length} manuscript chapters`)

    return {
      importedAt,
      sourceFiles: filePaths,
      chapterCount: summaries.length,
      chapters: summaries,
      indexPath
    }
  }

  async readHistoricalWindowContext(seedText: string): Promise<string> {
    const matches = await this.findHistoricalWindowEvents(seedText)
    if (matches.length === 0) return ''

    const detectedYearMonths = extractChongzhenYearMonths(seedText)
    const detectedYears = extractChongzhenYears(seedText)

    return [
      '# HistoricalWindowContext',
      'Provided by ArchivistAgent from local Chongzhen timeline. Use for historically grounded advice only. If it conflicts with approved canon or user decision, canon and user decision win.',
      `Detected time signal: ${[...new Set([...detectedYearMonths.map((item) => `崇祯${item.year}年${item.month}月`), ...detectedYears.map((year) => `崇祯${year}年`)])].join('、')}`,
      '',
      ...matches.map((item) =>
        [
          `- [${item.certainty}] ${item.ym}: ${item.event}`,
          `  Actors: ${(item.actors || []).join('、') || 'unknown'}`,
          `  Places: ${(item.places || []).join('、') || 'unknown'}`,
          `  Source: ${item.source}`,
          `  Source grade: ${item.source_grade || inferTimelineSourceGrade(item.source)}`,
          item.needs_review ? '  Needs review: true' : '',
          item.conflict_note ? `  Conflict note: ${item.conflict_note}` : '',
          item.source_note ? `  Source note: ${item.source_note}` : '',
          item.source_urls?.length ? `  Source URLs: ${item.source_urls.join(' ; ')}` : '',
          `  Use: ${item.use}`
        ].filter(Boolean).join('\n')
      )
    ].join('\n')
  }

  async readHistoricalConstraints(seedText: string): Promise<Array<{
    ym: string
    event: string
    certainty: string
    source: string
    source_urls: string[]
    source_grade?: 'primary' | 'official_history' | 'cross_checked' | 'secondary'
    needs_review?: boolean
    conflict_note?: string
    use: string
  }>> {
    const matches = await this.findHistoricalWindowEvents(seedText)
    return matches.map((item) => ({
      ym: item.ym,
      event: item.event,
      certainty: item.certainty,
      source: item.source,
      source_urls: item.source_urls || [],
      source_grade: item.source_grade || inferTimelineSourceGrade(item.source),
      needs_review: item.needs_review || item.certainty !== 'high',
      conflict_note: item.conflict_note || item.source_note,
      use: item.use
    }))
  }

  async readDecisionLedgerContext(seedText = '', limit = 24): Promise<string> {
    const filePath = path.join(this.projectRoot, 'dossier/decisions/decision-ledger.json')
    const records = await this.readJson<DecisionLedgerRecord[]>(filePath, [])
    const active = records.filter((record) => record.status === 'active')
    if (active.length === 0) {
      return '# DecisionLedger\n\nNo active user decisions recorded yet.'
    }

    const terms = expandRetrievalTerms(buildPlainFocusTerms(seedText))
    const scored = active
      .map((record, index) => ({
        record,
        score:
          scorePlainText(
            [
              record.category,
              record.content,
              record.source_id,
              ...(record.source_refs || [])
            ].join('\n'),
            terms
          ) +
          recencyBonus(index, active.length) +
          (record.authority === 'user_confirmed' ? 3 : 0)
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)

    return [
      '# DecisionLedger',
      'Authority: latest user instruction > DecisionLedger / ApprovedChapter > dossier extraction > model inference.',
      'Use these as durable user-confirmed decisions. If a decision conflicts with the current user request, ask for user裁决 rather than inventing a merge.',
      '',
      ...scored.map(({ record, score }) =>
        [
          `- [${record.category}] ${record.content}`,
          `  Authority: ${record.authority}; source: ${record.source_type}:${record.source_id}; score: ${score.toFixed(2)}`,
          `  Refs: ${record.source_refs.join(', ') || 'none'}`
        ].join('\n')
      )
    ].join('\n')
  }

  async listDecisionLedger(status: DecisionLedgerRecord['status'] | 'all' = 'active'): Promise<DecisionLedgerRecord[]> {
    const records = await this.readDecisionLedgerRecords()
    return status === 'all' ? records : records.filter((record) => record.status === status)
  }

  async updateDecisionLedgerStatus(
    id: string,
    status: DecisionLedgerRecord['status']
  ): Promise<DecisionLedgerRecord[]> {
    const records = await this.readDecisionLedgerRecords()
    const updatedAt = new Date().toISOString()
    let changed = false
    const next = records.map((record) => {
      if (record.id !== id) return record
      changed = true
      return {
        ...record,
        status,
        source_refs: uniqStrings([...record.source_refs, `decision-status:${status}:${updatedAt}`])
      }
    })
    if (!changed) throw new Error(`Decision ledger record not found: ${id}`)
    await this.writeDecisionLedgerRecords(next)
    return next
  }

  async getCurrentWorkspaceSnapshot(): Promise<CurrentWorkspaceSnapshot> {
    const progress = await this.readCurrentChapterProgress()
    const latestBriefDraft = await this.readLatestJsonFile<ChapterBriefDraft>('briefs/drafts')
    const confirmedBrief =
      (progress?.brief_id ? await this.findJsonFileById<ConfirmedChapterBrief>('briefs/confirmed', progress.brief_id) : null) ||
      (await this.readLatestJsonFile<ConfirmedChapterBrief>('briefs/confirmed'))
    const operationPackage =
      (progress?.package_id
        ? await this.findJsonFileById<OperationPackage>('packages/operation-packages/current', progress.package_id)
        : null) || (await this.readLatestJsonFile<OperationPackage>('packages/operation-packages/current'))
    const draftFile = await this.readLatestDraftFile()
    const draftText = draftFile?.body || ''
    const draft = draftFile
      ? {
          id: draftFile.draftId || progress?.draft_id || generateId('restored_draft'),
          type: 'DraftChapter' as const,
          created_at: draftFile.createdAt || progress?.updated_at || new Date().toISOString(),
          chapter_label:
            draftFile.chapterLabel ||
            operationPackage?.confirmed_brief.chapter_label ||
            confirmedBrief?.chapter_label ||
            progress?.current_chapter_label ||
            null,
          version: Number(draftFile.version || progress?.draft_version || 1),
          body: draftText
        }
      : null

    return {
      progress,
      latestBriefDraft,
      confirmedBrief,
      operationPackage,
      draft,
      draftText,
      sourceTitle:
        draft?.chapter_label ||
        operationPackage?.confirmed_brief.chapter_label ||
        confirmedBrief?.chapter_label ||
        progress?.current_chapter_label ||
        null,
      canResume: Boolean(confirmedBrief || operationPackage || draftText.trim())
    }
  }

  async rebuildDossierIndexesForMaintenance(): Promise<DossierMaintenanceResult> {
    await this.rebuildDossierIndexes()
    const status = await this.getDossierStatus()
    return {
      updatedCount: status.indexedChapterCount,
      skippedCount: 0,
      failedCount: 0,
      message: `已重建案牍索引：${status.indexedChapterCount} 章，事实卡 ${status.factCardCount} 张。`
    }
  }

  async enhanceFactCardsForMaintenance(limit = 6): Promise<DossierMaintenanceResult> {
    const records = await this.readJson<ApprovedChapterRecord[]>(
      path.join(this.projectRoot, 'dossier/canon/chapter-index.json'),
      []
    )
    let updatedCount = 0
    let failedCount = 0
    const selected = records.slice(-Math.max(1, limit))
    for (const record of selected) {
      try {
        if (!existsSync(record.file_path)) continue
        const body = stripFrontMatter(await readFile(record.file_path, 'utf8')).trim()
        const factCard = await this.buildApprovedChapterFactCard(record, body)
        await writeFile(
          path.join(this.projectRoot, 'dossier/fact-cards', `${record.chapter_id}.json`),
          JSON.stringify(factCard, null, 2),
          'utf8'
        )
        updatedCount += 1
      } catch {
        failedCount += 1
      }
    }
    await this.rebuildDossierIndexes()
    return {
      updatedCount,
      skippedCount: Math.max(0, selected.length - updatedCount - failedCount),
      failedCount,
      message: `已精炼最近 ${selected.length} 章事实卡，更新 ${updatedCount}，失败 ${failedCount}。`
    }
  }

  async saveConflictReports(operationPackageId: string, reports: ConflictReport[]): Promise<string> {
    const filePath = path.join(this.projectRoot, 'reports/conflicts', `${safeStamp()}-${operationPackageId}.json`)
    await writeFile(filePath, JSON.stringify(reports, null, 2), 'utf8')
    return filePath
  }

  private async readLatestConflictReports(): Promise<ConflictReport[]> {
    const reportsDir = path.join(this.projectRoot, 'reports/conflicts')
    if (!existsSync(reportsDir)) return []
    const files = (await readdir(reportsDir)).filter((file) => file.endsWith('.json')).sort()
    const latest = files.at(-1)
    if (!latest) return []
    return this.readJson<ConflictReport[]>(path.join(reportsDir, latest), [])
  }

  private async findHistoricalWindowEvents(seedText: string): Promise<TimelineEventRecord[]> {
    const root = this.findSpecRoot()
    const timelinePath = path.join(root, 'wending-common/history/chongzhen-timeline.jsonl')
    if (!existsSync(timelinePath)) return []

    const timeline = await this.readTimelineEvents(timelinePath)
    if (timeline.length === 0) return []

    const detectedYearMonths = extractChongzhenYearMonths(seedText)
    const detectedYears = extractChongzhenYears(seedText)
    const matchedKeys = new Set<string>()

    for (const yearMonth of detectedYearMonths) {
      const center = timelineKey(yearMonth.year, yearMonth.month)
      for (const item of timeline) {
        const parsed = parseTimelineYm(item.ym)
        if (!parsed) continue
        if (Math.abs(timelineKey(parsed.year, parsed.month) - center) <= 1) {
          matchedKeys.add(item.ym)
        }
      }
    }

    if (matchedKeys.size === 0 && detectedYears.length > 0) {
      const years = new Set(detectedYears)
      for (const item of timeline) {
        const parsed = parseTimelineYm(item.ym)
        if (parsed && years.has(parsed.year)) matchedKeys.add(item.ym)
      }
    }

    if (matchedKeys.size === 0) return []

    return timeline
      .filter((item) => matchedKeys.has(item.ym))
      .slice(0, 5)
  }

  private async readTimelineEvents(filePath: string): Promise<TimelineEventRecord[]> {
    const lines = (await readFile(filePath, 'utf8'))
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    const events: TimelineEventRecord[] = []
    for (const line of lines) {
      try {
        events.push(this.normalizeTimelineEvent(JSON.parse(line) as TimelineEventRecord))
      } catch {
        // Skip malformed timeline rows; the file is advisory context, not a runtime blocker.
      }
    }
    return events
  }

  private normalizeTimelineEvent(record: TimelineEventRecord): TimelineEventRecord {
    return {
      ...record,
      source_urls: record.source_urls || [],
      source_grade: record.source_grade || inferTimelineSourceGrade(record.source),
      needs_review: record.needs_review ?? record.certainty !== 'high'
    }
  }

  async saveBriefDraft(briefDraft: ChapterBriefDraft): Promise<string> {
    const filePath = path.join(this.projectRoot, 'briefs/drafts', `${safeStamp()}-${briefDraft.id}.json`)
    await writeFile(filePath, JSON.stringify(briefDraft, null, 2), 'utf8')
    return filePath
  }

  async readRecentApprovedFullChapters(limit = 3): Promise<string> {
    const approvedDir = path.join(this.projectRoot, 'chapters/approved')
    if (!existsSync(approvedDir)) return ''
    const files = (await readdir(approvedDir)).filter((file) => file.endsWith('.md')).sort().slice(-limit)
    const chunks: string[] = []
    for (const file of files) {
      const text = stripFrontMatter(await readFile(path.join(approvedDir, file), 'utf8')).trim()
      chunks.push(`### ${file}\n${text}`)
    }
    return chunks.join('\n\n')
  }

  async saveConfirmedBrief(confirmedBrief: ConfirmedChapterBrief): Promise<string> {
    const filePath = path.join(this.projectRoot, 'briefs/confirmed', `${safeStamp()}-${confirmedBrief.id}.json`)
    await writeFile(filePath, JSON.stringify(confirmedBrief, null, 2), 'utf8')
    await this.appendDecisionLedgerRecords(this.buildDecisionLedgerFromConfirmedBrief(confirmedBrief))
    await this.writeCurrentChapterProgress({
      current_chapter_label: confirmedBrief.chapter_label,
      brief_id: confirmedBrief.id,
      brief_status: 'confirmed',
      package_status: 'pending',
      draft_status: 'pending',
      user_decisions: [confirmedBrief.user_intent],
      rejected_directions: [],
      next_action: '蒋长史生成 OperationPackage。'
    })
    return filePath
  }

  async saveOperationPackage(operationPackage: OperationPackage): Promise<string> {
    const filePath = path.join(
      this.projectRoot,
      'packages/operation-packages/current',
      `${safeStamp()}-${operationPackage.id}.json`
    )
    await writeFile(filePath, JSON.stringify(operationPackage, null, 2), 'utf8')
    await this.writeCurrentChapterProgress({
      current_chapter_label: operationPackage.confirmed_brief.chapter_label,
      brief_id: operationPackage.confirmed_brief.id,
      package_id: operationPackage.id,
      brief_status: 'confirmed',
      package_status: 'created',
      draft_status: 'pending',
      user_decisions: [operationPackage.confirmed_brief.user_intent],
      rejected_directions: [],
      next_action: '关将军根据 OperationPackage 生成正文。'
    })
    return filePath
  }

  async saveDraft(draft: DraftChapter): Promise<string> {
    const filePath = path.join(this.projectRoot, 'chapters/drafts/current', `${safeStamp()}-${draft.id}.md`)
    const body = [
      '---',
      `draft_id: ${draft.id}`,
      `chapter_label: ${quoteYaml(draft.chapter_label || '')}`,
      `created_at: ${quoteYaml(draft.created_at)}`,
      `version: ${draft.version}`,
      '---',
      '',
      draft.body
    ].join('\n')
    await writeFile(filePath, body, 'utf8')
    await this.writeCurrentChapterProgress({
      current_chapter_label: draft.chapter_label,
      draft_id: draft.id,
      draft_version: String(draft.version),
      draft_status: 'created',
      next_action: '用户审阅正文；未定稿前所有草稿均为 QuarantineContext。'
    })
    return filePath
  }

  async approveChapter(input: {
    chapterText: string
    sourceTitle: string
    briefId?: string | null
    operationPackageId?: string | null
    draftVersion?: string | null
    approvedChapterId?: string | null
  }): Promise<ApprovedChapterRecord> {
    const approvedAt = new Date().toISOString()
    const chapterId = input.approvedChapterId || (await this.nextApprovedChapterId())
    const filePath = path.join(this.projectRoot, 'chapters/approved', `${chapterId}.md`)
    const body = [
      '---',
      `chapter_id: ${chapterId}`,
      `source_title: ${quoteYaml(input.sourceTitle)}`,
      `approved_at: ${quoteYaml(approvedAt)}`,
      `brief_id: ${quoteYaml(input.briefId || '')}`,
      `operation_package_id: ${quoteYaml(input.operationPackageId || '')}`,
      `draft_version: ${quoteYaml(input.draftVersion || '')}`,
      '---',
      '',
      input.chapterText
    ].join('\n')

    await writeFile(filePath, body, 'utf8')
    const record: ApprovedChapterRecord = {
      chapter_id: chapterId,
      source_title: input.sourceTitle,
      approved_at: approvedAt,
      file_path: filePath,
      brief_id: input.briefId || null,
      operation_package_id: input.operationPackageId || null,
      draft_version: input.draftVersion || null
    }

    await this.ingestApprovedChapter(record, input.chapterText)
    await this.appendDecisionLedgerRecords(this.buildDecisionLedgerFromApprovedChapter(record))
    await this.rebuildDossierIndexes()
    await this.finalizationCleanup()
    return record
  }

  async appendAgentLog(message: string): Promise<void> {
    const filePath = path.join(this.projectRoot, 'logs/agent', `${new Date().toISOString().slice(0, 10)}.log`)
    const line = `[${new Date().toISOString()}] ${message.replace(/sk-[a-zA-Z0-9_-]+/g, 'sk-***')}\n`
    const current = existsSync(filePath) ? await readFile(filePath, 'utf8') : ''
    await writeFile(filePath, current + line, 'utf8')
  }

  private async writeCurrentChapterProgress(update: Record<string, unknown>): Promise<void> {
    const filePath = path.join(this.projectRoot, 'cache/current/current-chapter-progress.json')
    const current = await this.readJson<Record<string, unknown>>(filePath, {})
    const now = new Date().toISOString()
    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(
      filePath,
      JSON.stringify(
        {
          type: 'CurrentChapterProgress',
          created_at: current.created_at || now,
          updated_at: now,
          ...current,
          ...update
        },
        null,
        2
      ),
      'utf8'
    )
  }

  private async readCurrentChapterProgress(): Promise<CurrentChapterProgress | null> {
    return this.readJson<CurrentChapterProgress | null>(
      path.join(this.projectRoot, 'cache/current/current-chapter-progress.json'),
      null
    )
  }

  private async readLatestJsonFile<T extends { id?: string }>(relativeDir: string): Promise<T | null> {
    const dir = path.join(this.projectRoot, relativeDir)
    if (!existsSync(dir)) return null
    const files = (await readdir(dir)).filter((file) => file.endsWith('.json')).sort()
    const latest = files.at(-1)
    return latest ? this.readJson<T | null>(path.join(dir, latest), null) : null
  }

  private async findJsonFileById<T extends { id?: string }>(relativeDir: string, id: string): Promise<T | null> {
    const dir = path.join(this.projectRoot, relativeDir)
    if (!existsSync(dir)) return null
    const files = (await readdir(dir)).filter((file) => file.endsWith('.json')).sort().reverse()
    for (const file of files) {
      const record = await this.readJson<T | null>(path.join(dir, file), null)
      if (record?.id === id) return record
    }
    return null
  }

  private async readLatestDraftFile(): Promise<{
    draftId: string | null
    chapterLabel: string | null
    createdAt: string | null
    version: string | null
    body: string
  } | null> {
    const dir = path.join(this.projectRoot, 'chapters/drafts/current')
    if (!existsSync(dir)) return null
    const files = (await readdir(dir)).filter((file) => file.endsWith('.md')).sort()
    const latest = files.at(-1)
    if (!latest) return null
    const text = await readFile(path.join(dir, latest), 'utf8')
    const frontMatter = parseFrontMatter(text)
    return {
      draftId: frontMatter.draft_id || null,
      chapterLabel: frontMatter.chapter_label || null,
      createdAt: frontMatter.created_at || null,
      version: frontMatter.version || null,
      body: stripFrontMatter(text).trim()
    }
  }

  private buildDecisionLedgerFromConfirmedBrief(confirmedBrief: ConfirmedChapterBrief): DecisionLedgerRecord[] {
    const createdAt = new Date().toISOString()
    const sourceRefs = [`briefs/confirmed/${confirmedBrief.id}`]
    const decisions: DecisionLedgerRecord[] = [
      {
        id: generateId('decision'),
        type: 'DecisionLedgerRecord',
        category: 'workflow',
        content: `Confirmed brief for ${confirmedBrief.chapter_label || confirmedBrief.id}: ${compactSingleLine(confirmedBrief.one_sentence_goal, 220)}`,
        authority: 'user_confirmed',
        source_type: 'confirmed_brief',
        source_id: confirmedBrief.id,
        source_refs: sourceRefs,
        created_at: createdAt,
        status: 'active'
      }
    ]

    for (const item of [
      confirmedBrief.user_intent,
      confirmedBrief.core_content,
      ...confirmedBrief.required_changes,
      confirmedBrief.ending_requirement
    ]) {
      if (!item) continue
      decisions.push({
        id: generateId('decision'),
        type: 'DecisionLedgerRecord',
        category: inferDecisionCategory(item),
        content: compactSingleLine(item, 260),
        authority: 'user_confirmed',
        source_type: 'confirmed_brief',
        source_id: confirmedBrief.id,
        source_refs: sourceRefs,
        created_at: createdAt,
        status: 'active'
      })
    }

    for (const taboo of confirmedBrief.risk_flags) {
      decisions.push({
        id: generateId('decision'),
        type: 'DecisionLedgerRecord',
        category: 'taboo',
        content: compactSingleLine(taboo, 260),
        authority: 'user_confirmed',
        source_type: 'confirmed_brief',
        source_id: confirmedBrief.id,
        source_refs: sourceRefs,
        created_at: createdAt,
        status: 'active'
      })
    }

    for (const style of confirmedBrief.retrieval_focus.style_requirements) {
      decisions.push({
        id: generateId('decision'),
        type: 'DecisionLedgerRecord',
        category: 'style',
        content: compactSingleLine(style, 180),
        authority: 'user_confirmed',
        source_type: 'confirmed_brief',
        source_id: confirmedBrief.id,
        source_refs: sourceRefs,
        created_at: createdAt,
        status: 'active'
      })
    }

    return decisions
  }

  private buildDecisionLedgerFromApprovedChapter(record: ApprovedChapterRecord): DecisionLedgerRecord[] {
    return [
      {
        id: generateId('decision'),
        type: 'DecisionLedgerRecord',
        category: 'canon',
        content: `${record.chapter_id} ${record.source_title} 已定稿，是后续章节可引用的正式 canon。`,
        authority: 'approved_prose',
        source_type: 'approved_chapter',
        source_id: record.chapter_id,
        source_refs: [`chapters/approved/${record.chapter_id}.md`],
        created_at: record.approved_at,
        status: 'active'
      }
    ]
  }

  private async appendDecisionLedgerRecords(records: DecisionLedgerRecord[]): Promise<void> {
    if (records.length === 0) return
    const current = await this.readDecisionLedgerRecords()
    const seen = new Set(current.map((record) => decisionDedupeKey(record)))
    const next = [...current]
    for (const record of records) {
      const key = decisionDedupeKey(record)
      if (seen.has(key)) continue
      seen.add(key)
      next.push(record)
    }
    await this.writeDecisionLedgerRecords(next)
  }

  private async readDecisionLedgerRecords(): Promise<DecisionLedgerRecord[]> {
    return this.readJson<DecisionLedgerRecord[]>(
      path.join(this.projectRoot, 'dossier/decisions/decision-ledger.json'),
      []
    )
  }

  private async writeDecisionLedgerRecords(records: DecisionLedgerRecord[]): Promise<void> {
    const filePath = path.join(this.projectRoot, 'dossier/decisions/decision-ledger.json')
    const next = records
    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, JSON.stringify(next, null, 2), 'utf8')
  }

  private async ingestApprovedChapter(record: ApprovedChapterRecord, chapterText: string): Promise<void> {
    const chapterIndexPath = path.join(this.projectRoot, 'dossier/canon/chapter-index.json')
    const chapterIndex = (await this.readJson<ApprovedChapterRecord[]>(chapterIndexPath, [])).filter(
      (item) => item.chapter_id !== record.chapter_id
    )
    chapterIndex.push(record)
    await writeFile(chapterIndexPath, JSON.stringify(chapterIndex, null, 2), 'utf8')

    const evidencePath = path.join(this.projectRoot, 'dossier/evidence/approved', `${record.chapter_id}.md`)
    await writeFile(evidencePath, chapterText.slice(0, 12000), 'utf8')

    const factCard = await this.buildApprovedChapterFactCard(record, chapterText)
    await writeFile(
      path.join(this.projectRoot, 'dossier/fact-cards', `${record.chapter_id}.json`),
      JSON.stringify(factCard, null, 2),
      'utf8'
    )

    const ingestionLogPath = path.join(this.projectRoot, 'logs/ingestion', `${record.chapter_id}.json`)
    await writeFile(
      ingestionLogPath,
      JSON.stringify(
        {
          type: 'IngestionRecord',
          record,
          cleanup: 'failed drafts and active operation packages removed from next-chapter context'
        },
        null,
        2
      ),
      'utf8'
    )
  }

  private async buildApprovedChapterFactCard(
    record: ApprovedChapterRecord,
    chapterText: string
  ): Promise<ChapterFactCard> {
    const ruleCard = buildChapterFactCard(record, chapterText)
    if (process.env.MOTA_AI_REFINE_FACT_CARDS !== 'true') return ruleCard
    try {
      const refined = await refineChapterFactCardWithModel(ruleCard, chapterText)
      await this.appendAgentLog(`ArchivistAgent refined fact card ${record.chapter_id}`)
      return refined
    } catch (error) {
      const message = sanitizeLocalModelError(error instanceof Error ? error.message : String(error))
      await this.appendAgentLog(`ArchivistAgent fact-card refine skipped for ${record.chapter_id}; using rule card. ${message}`)
      return ruleCard
    }
  }

  private async writeImportArtifacts(
    importedAt: string,
    sourceFiles: string[],
    chapters: ImportedChapterSummary[]
  ): Promise<void> {
    const importLogPath = path.join(this.projectRoot, 'logs/ingestion', `initial-import-${safeStamp()}.json`)
    await writeFile(
      importLogPath,
      JSON.stringify(
        {
          type: 'InitialManuscriptImport',
          imported_at: importedAt,
          source_files: sourceFiles,
          chapter_count: chapters.length,
          chapters
        },
        null,
        2
      ),
      'utf8'
    )

    const summaryPath = path.join(this.projectRoot, 'dossier/indexes/recent-chapters.md')
    const recent = chapters
      .slice(-12)
      .map((chapter) => `- ${chapter.chapter_id} ${chapter.source_title}（${chapter.character_count} 字）`)
      .join('\n')
    await writeFile(summaryPath, `# Recent Chapters\n\n${recent}\n`, 'utf8')
  }

  private async rebuildDossierIndexes(): Promise<void> {
    const chapterIndexPath = path.join(this.projectRoot, 'dossier/canon/chapter-index.json')
    const records = await this.readJson<ApprovedChapterRecord[]>(chapterIndexPath, [])
    const summaries: DossierChapterSummary[] = []
    const characterIndex = new Map<string, CharacterIndexRecord>()
    const factCards: ChapterFactCard[] = []
    const characterStates = new Map<string, CharacterStateRecord>()
    const plotThreads = new Map<string, PlotThreadRecord>()
    const timelineRecords: TimelineCanonRecord[] = []

    for (const record of records) {
      if (!existsSync(record.file_path)) continue
      const fullText = stripFrontMatter(await readFile(record.file_path, 'utf8'))
      const body = fullText.trim()
      const detectedCharacters = KNOWN_CHARACTER_NAMES.filter((name) => body.includes(name))
      const existingFactCard = await this.readJson<ChapterFactCard | null>(
        path.join(this.projectRoot, 'dossier/fact-cards', `${record.chapter_id}.json`),
        null
      )
      const factCard = existingFactCard?.type === 'ChapterFactCard' ? existingFactCard : buildChapterFactCard(record, body)
      const qualityCard = withFactCardQuality(factCard)
      factCards.push(qualityCard)
      await writeFile(
        path.join(this.projectRoot, 'dossier/fact-cards', `${record.chapter_id}.json`),
        JSON.stringify(qualityCard, null, 2),
        'utf8'
      )
      updateCharacterStates(characterStates, qualityCard, record)
      updatePlotThreads(plotThreads, qualityCard, record)
      timelineRecords.push(buildTimelineRecord(qualityCard, record))

      for (const name of detectedCharacters) {
        const existing =
          characterIndex.get(name) ||
          ({
            name,
            mention_count: 0,
            chapters: [],
            last_seen_chapter: null
          } satisfies CharacterIndexRecord)
        existing.mention_count += countOccurrences(body, name)
        existing.chapters.push(record.chapter_id)
        existing.last_seen_chapter = record.chapter_id
        characterIndex.set(name, existing)
      }

      summaries.push({
        chapter_id: record.chapter_id,
        source_title: record.source_title,
        approved_at: record.approved_at,
        file_path: record.file_path,
        character_count: countChineseChars(body),
        opening_excerpt: body.slice(0, 520),
        ending_excerpt: body.slice(-720),
        detected_characters: detectedCharacters,
        keyword_sample: extractKeywordSample(body)
      })
    }

    await writeFile(
      path.join(this.projectRoot, 'dossier/indexes/chapter-summaries.json'),
      JSON.stringify(summaries, null, 2),
      'utf8'
    )
    await writeFile(
      path.join(this.projectRoot, 'dossier/canon/characters.json'),
      JSON.stringify(Array.from(characterIndex.values()), null, 2),
      'utf8'
    )
    await writeFile(
      path.join(this.projectRoot, 'dossier/canon/character-states.json'),
      JSON.stringify(Array.from(characterStates.values()), null, 2),
      'utf8'
    )
    await writeFile(
      path.join(this.projectRoot, 'dossier/canon/plot-threads.json'),
      JSON.stringify(Array.from(plotThreads.values()), null, 2),
      'utf8'
    )
    await writeFile(
      path.join(this.projectRoot, 'dossier/canon/timeline.json'),
      JSON.stringify(timelineRecords, null, 2),
      'utf8'
    )
    await writeFile(
      path.join(this.projectRoot, 'dossier/indexes/chapter-fact-cards.json'),
      JSON.stringify(factCards, null, 2),
      'utf8'
    )
    await this.writeStrategistOutline(summaries, factCards)
  }

  private async writeStrategistOutline(summaries: DossierChapterSummary[], factCards: ChapterFactCard[]): Promise<void> {
    const factCardByChapter = new Map(factCards.map((card) => [card.chapter_id, card]))
    const lines = [
      '# Strategist Outline Context',
      '',
      'Maintained by ArchivistAgent. This is the compressed completed-story outline and fact-card digest for StrategistAgent. It is for global planning, continuity, foreshadowing, and next-chapter advice; it is not raw prose context for WriterAgent.',
      ''
    ]

    if (summaries.length === 0) {
      lines.push('No approved chapters indexed yet.')
    } else {
      for (const summary of summaries) {
        const factCard = factCardByChapter.get(summary.chapter_id)
        lines.push(
          `## ${summary.chapter_id} ${summary.source_title}`,
          factCard?.time_signal ? `- Time: ${factCard.time_signal}` : '- Time: unknown',
          factCard?.location_signal ? `- Location: ${factCard.location_signal}` : '- Location: unknown',
          `- Core event: ${factCard?.core_event_signal || compactSingleLine(summary.opening_excerpt, 180)}`,
          `- Characters: ${summary.detected_characters.join('、') || 'none detected'}`,
          `- Keywords: ${summary.keyword_sample.join('、') || 'none extracted'}`,
          `- Open pressure: ${factCard?.unresolved_pressure.join('；') || 'none extracted'}`,
          `- Institution ledger: ${factCard?.institution_ledger.join('；') || 'none extracted'}`,
          `- Material ledger: ${factCard?.material_ledger.join('；') || 'none extracted'}`,
          `- Next attention: ${factCard?.next_chapter_attention.join('；') || 'none extracted'}`,
          `- Opening signal: ${compactSingleLine(summary.opening_excerpt, 220)}`,
          `- Ending signal: ${compactSingleLine(summary.ending_excerpt, 260)}`,
          `- Evidence ref: dossier/fact-cards/${summary.chapter_id}.json and chapters/approved/${summary.chapter_id}.md`,
          `- Strategist use: use the fact-card signals for global continuity, unresolved pressure, foreshadowing, and next-chapter attention.`,
          ''
        )
      }
    }

    await writeFile(path.join(this.projectRoot, 'dossier/indexes/strategist-outline.md'), lines.join('\n'), 'utf8')
  }

  private async finalizationCleanup(): Promise<void> {
    await rm(path.join(this.projectRoot, 'chapters/drafts/current'), { recursive: true, force: true })
    await rm(path.join(this.projectRoot, 'packages/operation-packages/current'), { recursive: true, force: true })
    await mkdir(path.join(this.projectRoot, 'chapters/drafts/current'), { recursive: true })
    await mkdir(path.join(this.projectRoot, 'packages/operation-packages/current'), { recursive: true })
    await this.writeCurrentChapterProgress({
      brief_status: 'cleared',
      package_status: 'cleared',
      draft_status: 'cleared',
      next_action: '开始新章节前只允许读取 approved、dossier canon、fact cards 和 style memory。'
    })
  }

  private async nextApprovedChapterId(): Promise<string> {
    const approvedDir = path.join(this.projectRoot, 'chapters/approved')
    const files = existsSync(approvedDir) ? await readdir(approvedDir) : []
    const max = files.reduce((currentMax, file) => {
      const fileMatch = file.match(/^CH(\d{3,})\.md$/)
      return fileMatch ? Math.max(currentMax, Number(fileMatch[1])) : currentMax
    }, 0)
    return `CH${String(max + 1).padStart(3, '0')}`
  }

  private async ensureJson(filePath: string, defaultValue: unknown): Promise<void> {
    if (!existsSync(filePath)) {
      await mkdir(path.dirname(filePath), { recursive: true })
      await writeFile(filePath, JSON.stringify(defaultValue, null, 2), 'utf8')
    }
  }

  private async ensureText(filePath: string, defaultValue: string): Promise<void> {
    if (!existsSync(filePath)) {
      await mkdir(path.dirname(filePath), { recursive: true })
      await writeFile(filePath, defaultValue, 'utf8')
    }
  }

  private async readJson<T>(filePath: string, fallback: T): Promise<T> {
    if (!existsSync(filePath)) return fallback
    try {
      return JSON.parse(await readFile(filePath, 'utf8')) as T
    } catch {
      return fallback
    }
  }

  private findSpecRoot(): string {
    const resourcesPath = typeof process.resourcesPath === 'string' ? process.resourcesPath : ''
    const candidates = [
      process.cwd(),
      this.electronApp.getAppPath(),
      path.dirname(this.electronApp.getAppPath()),
      resourcesPath ? path.join(resourcesPath, 'app.asar.unpacked') : '',
      resourcesPath
    ].filter(Boolean)
    for (const candidate of candidates) {
      if (existsSync(path.join(candidate, 'wending-common/protocols.md'))) {
        return candidate
      }
    }
    return process.cwd()
  }
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function safeStamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function quoteYaml(value: string): string {
  return JSON.stringify(value)
}

function parseChineseOrArabicNumber(raw: string): number | null {
  const normalized = raw.replace(/[０-９]/g, (char) => String(char.charCodeAt(0) - 0xff10))
  if (/^\d+$/.test(normalized)) return Number(normalized)

  const digitMap: Record<string, number> = {
    零: 0,
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9
  }

  if (normalized === '十') return 10
  const hundredParts = normalized.split('百')
  let total = 0
  let rest = normalized
  if (hundredParts.length === 2) {
    total += (digitMap[hundredParts[0]] || 1) * 100
    rest = hundredParts[1]
  }
  const tenParts = rest.split('十')
  if (tenParts.length === 2) {
    total += (tenParts[0] ? digitMap[tenParts[0]] || 1 : 1) * 10
    total += tenParts[1] ? digitMap[tenParts[1]] || 0 : 0
    return total || null
  }
  return digitMap[rest] || total || null
}

function splitManuscriptIntoChapters(
  text: string,
  sourceFile: string
): Array<{ title: string; body: string; sourceFile: string }> {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const headingPattern = /^\s*(第[0-9０-９一二三四五六七八九十百〇零两]+章[^\n]*)\s*$/gm
  const headings: Array<{ title: string; index: number; end: number }> = []
  let match: RegExpExecArray | null

  while ((match = headingPattern.exec(normalized))) {
    headings.push({
      title: match[1].trim(),
      index: match.index,
      end: match.index + match[0].length
    })
  }

  return headings.map((heading, index) => {
    const next = headings[index + 1]
    const body = normalized.slice(heading.end, next?.index ?? normalized.length).trim()
    return {
      title: heading.title,
      body,
      sourceFile
    }
  })
}

function dedupeExactChapterCopies(
  chapters: Array<{ title: string; body: string; sourceFile: string }>
): Array<{ title: string; body: string; sourceFile: string }> {
  const seen = new Set<string>()
  const unique: Array<{ title: string; body: string; sourceFile: string }> = []
  for (const chapter of chapters) {
    const signature = `${chapter.title}\n${chapter.body}`.replace(/\s+/g, '')
    if (seen.has(signature)) continue
    seen.add(signature)
    unique.push(chapter)
  }
  return unique
}

function countChineseChars(value: string): number {
  return (value.match(/[\u4e00-\u9fa5]/g) || []).length
}

function stripFrontMatter(value: string): string {
  return value.replace(/^---\n[\s\S]*?\n---\n?/, '').trim()
}

function parseFrontMatter(value: string): Record<string, string> {
  const match = value.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!match) return {}
  const result: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const separatorIndex = line.indexOf(':')
    if (separatorIndex <= 0) continue
    const key = line.slice(0, separatorIndex).trim()
    const rawValue = line.slice(separatorIndex + 1).trim()
    result[key] = rawValue.replace(/^"|"$/g, '').replace(/\\"/g, '"')
  }
  return result
}

function compactSingleLine(value: string, maxLength: number): string {
  const compact = value.replace(/\s+/g, ' ').trim()
  if (compact.length <= maxLength) return compact
  return `${compact.slice(0, maxLength)}...`
}

function inferDecisionCategory(value: string): DecisionLedgerRecord['category'] {
  if (/不要|不得|禁止|不能|禁写|不许|避免/.test(value)) return 'taboo'
  if (/文风|排版|短句|短段|语气|冷峻|压迫|网文|章首/.test(value)) return 'style'
  if (/死|活|命运|背叛|投靠|转向|关系|立场/.test(value)) return 'character_fate'
  if (/世界观|规则|制度|官场|朝廷|科举|士绅|财政|钱粮|技术/.test(value)) return 'world_rule'
  return 'canon'
}

function decisionDedupeKey(record: DecisionLedgerRecord): string {
  return [record.category, record.source_type, record.source_id, record.content].join('|')
}

function buildPlainFocusTerms(value: string): string[] {
  const normalized = value.replace(/[，。、“”‘’：:；;！!？?（）()\[\]{}]/g, ' ')
  const chineseTerms = normalized.match(/[\u4e00-\u9fa5]{2,8}/g) || []
  const asciiTerms = normalized.match(/[A-Za-z][A-Za-z0-9_-]{2,}/g) || []
  return [...KNOWN_CHARACTER_NAMES.filter((name) => value.includes(name)), ...chineseTerms, ...asciiTerms]
}

function scorePlainText(value: string, terms: string[]): number {
  return terms.reduce((score, term) => score + countOccurrences(value, term), 0)
}

function buildChapterFactCard(record: ApprovedChapterRecord, chapterText: string): ChapterFactCard {
    const body = stripFrontMatter(chapterText).trim()
    const evidenceRef = `chapters/approved/${record.chapter_id}.md`
  const timeSignal = extractTimeSignal(body)
  const locationSignal = extractLocationSignal(body)
  const detectedCharacters = KNOWN_CHARACTER_NAMES.filter((name) => body.includes(name))
  const sentences = extractChineseSentences(body)
  const importantSentences = pickImportantSentences(sentences, [
    ...detectedCharacters,
    ...MATERIAL_TERMS,
    ...INSTITUTION_TERMS,
    ...PRESSURE_TERMS
  ])
  const opening = compactSingleLine(body.slice(0, 360), 180)
  const ending = compactSingleLine(body.slice(-520), 220)
  const coreEvent = importantSentences[0] || opening

  const card: ChapterFactCard = {
    type: 'ChapterFactCard',
    chapter_id: record.chapter_id,
    source_title: record.source_title,
    approved_at: record.approved_at,
    evidence_ref: evidenceRef,
    time_signal: timeSignal,
    location_signal: locationSignal,
    core_event_signal: compactSingleLine(coreEvent, 180),
    character_state_signals: detectedCharacters
      .map((name) => `${name}: ${compactSingleLine(selectSentenceAround(body, name), 150)}`)
      .slice(0, 10),
    relationship_signals: pickImportantSentences(sentences, RELATIONSHIP_TERMS).slice(0, 8),
    open_threads: pickImportantSentences(sentences, OPEN_THREAD_TERMS).slice(0, 8),
    unresolved_pressure: pickImportantSentences(sentences, PRESSURE_TERMS).slice(0, 8),
    institution_ledger: extractLedgerSignals(sentences, INSTITUTION_TERMS, 10),
    material_ledger: extractLedgerSignals(sentences, MATERIAL_TERMS, 10),
    next_chapter_attention: uniqStrings([
      ...pickImportantSentences(sentences.slice(-12), NEXT_ATTENTION_TERMS),
      ending
    ]).slice(0, 6),
    evidence_quotes: uniqStrings([opening, ...importantSentences.slice(0, 3), ending]).slice(0, 5)
  }
  return withFactCardQuality(card)
}

async function refineChapterFactCardWithModel(
  ruleCard: ChapterFactCard,
  chapterText: string
): Promise<ChapterFactCard> {
  const client = new ModelClient(getModelSettings())
  const content = await client.chat({
    temperature: 0.2,
    maxTokens: 3200,
    timeoutMs: 120_000,
    retries: 0,
    system: [
      'You are ArchivistAgent refining a ChapterFactCard for 《文定书院》.',
      'Return valid JSON only. Do not write prose or analysis.',
      'Extract only from the approved chapter text and existing rule card. Do not invent facts.',
      'Keep every string compact and evidence-like.'
    ].join('\n\n'),
    user: [
      'Refine this ChapterFactCard. Preserve schema exactly.',
      'Improve character_state_signals, relationship_signals, open_threads, unresolved_pressure, institution_ledger, material_ledger, and next_chapter_attention when the chapter text supports it.',
      'If uncertain, keep the rule-card value. Do not add creative suggestions.',
      '',
      'Rule card:',
      JSON.stringify(ruleCard, null, 2),
      '',
      'Approved chapter text:',
      chapterText.slice(0, 14000)
    ].join('\n')
  })
  const parsed = parseLocalJsonObject<Partial<ChapterFactCard>>(content)
  return normalizeChapterFactCard(parsed, ruleCard)
}

function normalizeChapterFactCard(parsed: Partial<ChapterFactCard>, fallback: ChapterFactCard): ChapterFactCard {
  const card: ChapterFactCard = {
    type: 'ChapterFactCard',
    chapter_id: fallback.chapter_id,
    source_title: fallback.source_title,
    approved_at: fallback.approved_at,
    evidence_ref: fallback.evidence_ref,
    time_signal: parsed.time_signal ?? fallback.time_signal,
    location_signal: parsed.location_signal ?? fallback.location_signal,
    core_event_signal: compactSingleLine(parsed.core_event_signal || fallback.core_event_signal, 180),
    character_state_signals: asLocalStringArray(parsed.character_state_signals, fallback.character_state_signals).slice(0, 12),
    relationship_signals: asLocalStringArray(parsed.relationship_signals, fallback.relationship_signals).slice(0, 10),
    open_threads: asLocalStringArray(parsed.open_threads, fallback.open_threads).slice(0, 10),
    unresolved_pressure: asLocalStringArray(parsed.unresolved_pressure, fallback.unresolved_pressure).slice(0, 10),
    institution_ledger: asLocalStringArray(parsed.institution_ledger, fallback.institution_ledger).slice(0, 12),
    material_ledger: asLocalStringArray(parsed.material_ledger, fallback.material_ledger).slice(0, 12),
    next_chapter_attention: asLocalStringArray(parsed.next_chapter_attention, fallback.next_chapter_attention).slice(0, 8),
    evidence_quotes: asLocalStringArray(parsed.evidence_quotes, fallback.evidence_quotes).slice(0, 6)
  }
  return withFactCardQuality(card)
}

function asLocalStringArray(value: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(value)) return fallback
  return value.filter((item): item is string => typeof item === 'string').map((item) => compactSingleLine(item, 220))
}

function parseLocalJsonObject<T>(content: string): T {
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

function sanitizeLocalModelError(message: string): string {
  return message
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220)
}

const MATERIAL_TERMS = [
  '钱',
  '银',
  '粮',
  '米',
  '盐',
  '船',
  '火器',
  '工匠',
  '账',
  '账册',
  '人手',
  '差役',
  '饷',
  '田',
  '仓',
  '税',
  '商'
]

const INSTITUTION_TERMS = [
  '朝廷',
  '皇上',
  '皇帝',
  '内阁',
  '吏部',
  '户部',
  '兵部',
  '礼部',
  '都察院',
  '御史',
  '科举',
  '乡试',
  '殿试',
  '官',
  '诏',
  '奏',
  '名分',
  '士绅',
  '书院',
  '衙门'
]

const PRESSURE_TERMS = ['不可', '不能', '不敢', '只得', '必须', '难', '险', '疑', '压', '责', '罪', '怕', '代价', '风险', '祸']
const OPEN_THREAD_TERMS = ['未', '尚未', '还要', '以后', '下一', '伏', '等', '等着', '记住', '欠', '债', '再', '将来']
const NEXT_ATTENTION_TERMS = ['传召', '诏', '旨', '入宫', '进京', '下一', '明日', '夜里', '信', '帖子', '密札', '召见']
const RELATIONSHIP_TERMS = ['看着', '问', '答', '笑', '沉默', '拱手', '低声', '盯', '护', '疑', '信', '试探']

function extractTimeSignal(value: string): string | null {
  const candidates = [
    value.match(/崇[祯禎][^。\n]{0,24}(?:年|月|日|时|刻)/),
    value.match(/(?:辰时|巳时|午时|未时|申时|酉时|戌时|亥时|子时|丑时|寅时|卯时)[^。\n]{0,12}/)
  ]
  return candidates.find((match) => match)?.[0] || null
}

function extractLocationSignal(value: string): string | null {
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 8)
  const locationLine = lines.find((line) => /殿|阁|院|府|衙|门|堂|宅|书房|贡院|京师|南京|武昌/.test(line) && line.length <= 40)
  if (locationLine) return locationLine
  const sentence = extractChineseSentences(value).find((item) => /在|入|至|到/.test(item) && /殿|阁|院|府|衙|门|堂|宅|贡院|京师/.test(item))
  return sentence ? compactSingleLine(sentence, 80) : null
}

function extractChineseSentences(value: string): string[] {
  return value
    .replace(/\r\n/g, '\n')
    .split(/(?<=[。！？!?；;])|\n+/)
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter((item) => countChineseChars(item) >= 8)
}

function pickImportantSentences(sentences: string[], terms: string[]): string[] {
  return uniqStrings(
    sentences
      .map((sentence) => ({
        sentence,
        score: terms.reduce((total, term) => total + (sentence.includes(term) ? 1 : 0), 0)
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => compactSingleLine(item.sentence, 180))
  )
}

function extractLedgerSignals(sentences: string[], terms: string[], limit: number): string[] {
  return pickImportantSentences(sentences, terms).slice(0, limit)
}

function selectSentenceAround(value: string, term: string): string {
  const sentences = extractChineseSentences(value)
  return sentences.find((sentence) => sentence.includes(term)) || ''
}

function uniqStrings(values: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values.map((item) => compactSingleLine(item, 220)).filter(Boolean)) {
    if (seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function extractChongzhenYearMonths(value: string): Array<{ year: number; month: number }> {
  const results: Array<{ year: number; month: number }> = []
  const pattern = /崇[祯禎]\s*([0-9０-９一二三四五六七八九十百〇零两元]+)\s*年\s*(?:闰|閏)?\s*([0-9０-９一二三四五六七八九十百〇零两正冬腊臘]+)\s*月/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(value))) {
    const year = parseChongzhenYear(match[1])
    const month = parseChineseMonth(match[2])
    if (year && month) results.push({ year, month })
  }
  return dedupeYearMonths(results)
}

function extractChongzhenYears(value: string): number[] {
  const results: number[] = []
  const pattern = /崇[祯禎]\s*([0-9０-９一二三四五六七八九十百〇零两元]+)\s*年/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(value))) {
    const year = parseChongzhenYear(match[1])
    if (year) results.push(year)
  }
  return Array.from(new Set(results))
}

function parseTimelineYm(value: string): { year: number; month: number } | null {
  const match = value.match(/^崇[祯禎]([0-9０-９一二三四五六七八九十百〇零两元]+)年(?:(?:闰|閏))?([0-9０-９一二三四五六七八九十百〇零两正冬腊臘]+)月?$/)
  if (!match) {
    const yearOnly = value.match(/^崇[祯禎]([0-9０-９一二三四五六七八九十百〇零两元]+)年$/)
    if (!yearOnly) return null
    const year = parseChongzhenYear(yearOnly[1])
    return year ? { year, month: 6 } : null
  }
  const year = parseChongzhenYear(match[1])
  const month = parseChineseMonth(match[2])
  return year && month ? { year, month } : null
}

function parseChongzhenYear(raw: string): number | null {
  if (raw === '元') return 1
  return parseChineseOrArabicNumber(raw)
}

function parseChineseMonth(raw: string): number | null {
  if (raw === '正') return 1
  if (raw === '冬') return 10
  if (raw === '腊' || raw === '臘') return 12
  return parseChineseOrArabicNumber(raw)
}

function timelineKey(year: number, month: number): number {
  return year * 12 + month
}

function dedupeYearMonths(items: Array<{ year: number; month: number }>): Array<{ year: number; month: number }> {
  const seen = new Set<string>()
  return items.filter((item) => {
    const key = `${item.year}-${item.month}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function inferTimelineSourceGrade(
  source: string
): 'primary' | 'official_history' | 'cross_checked' | 'secondary' {
  const hasChronicle = /崇祯长编|崇禎長編|崇祯实录|崇禎實錄|明实录|明實錄/.test(source)
  const hasOfficialHistory = /明史/.test(source)
  const hasQingRecord = /清太宗实录|清太宗實錄/.test(source)
  if ((hasChronicle && hasOfficialHistory) || (hasOfficialHistory && hasQingRecord) || /互证/.test(source)) {
    return 'cross_checked'
  }
  if (hasChronicle) return 'primary'
  if (hasOfficialHistory) return 'official_history'
  return 'secondary'
}

const RETRIEVAL_TERM_EXPANSIONS = [
  ['崇祯', '朱由检', '皇上', '皇帝', '天子', '圣上'],
  ['内阁', '阁臣', '首辅', '次辅', '票拟', '廷议'],
  ['科举', '乡试', '会试', '殿试', '贡院', '策论', '士子'],
  ['钱', '银', '饷', '税', '盐', '商税', '账册', '户部'],
  ['粮', '米', '仓', '漕运', '赈济', '饥荒'],
  ['登莱', '登州', '莱州', '孔有德', '耿仲明', '孙元化', '吴桥'],
  ['辽东', '后金', '清', '皇太极', '边报', '辽饷'],
  ['火器', '炮', '红夷炮', '工匠', '硝磺', '铳', '试炮'],
  ['士绅', '乡绅', '宗族', '里甲', '差役', '衙门'],
  ['书院', '学田', '学生', '山长', '讲学', '士林'],
  ['胡维实', '胡本立', '胡伯墉', '刘氏', '阿福'],
  ['杨一鹏', '周延儒', '温体仁', '朱由检', '王湘怀']
]

function expandRetrievalTerms(terms: string[]): string[] {
  const expanded = new Set(terms.filter(Boolean))
  for (const term of terms) {
    for (const group of RETRIEVAL_TERM_EXPANSIONS) {
      if (group.some((item) => term.includes(item) || item.includes(term))) {
        group.forEach((item) => expanded.add(item))
      }
    }
  }
  return Array.from(expanded).slice(0, 140)
}

function extractSearchTerms(value: string): string[] {
  const normalized = value.replace(/[，。、“”‘’：:；;！？!?（）()《》\[\]{}]/g, ' ')
  const explicitNames = KNOWN_CHARACTER_NAMES.filter((name) => value.includes(name))
  const chineseTerms = normalized.match(/[\u4e00-\u9fa5]{2,6}/g) || []
  const asciiTerms = normalized.match(/[A-Za-z][A-Za-z0-9_-]{2,}/g) || []
  return [...explicitNames, ...chineseTerms, ...asciiTerms].filter((term) => term.length >= 2)
}

function assessFactCardQuality(card: ChapterFactCard | null): DossierStatus['factCardQuality'] {
  if (!card) {
    return {
      latestChapterId: null,
      completeness: 0,
      missing: ['time', 'location', 'core_event', 'characters', 'open_pressure', 'institution_ledger', 'material_ledger']
    }
  }

  const checks = [
    ['time', Boolean(card.time_signal)],
    ['location', Boolean(card.location_signal)],
    ['core_event', Boolean(card.core_event_signal)],
    ['characters', card.character_state_signals.length > 0],
    ['open_pressure', card.open_threads.length > 0 || card.unresolved_pressure.length > 0],
    ['institution_ledger', card.institution_ledger.length > 0],
    ['material_ledger', card.material_ledger.length > 0],
    ['next_attention', card.next_chapter_attention.length > 0],
    ['evidence_quotes', card.evidence_quotes.length > 0]
  ] as const
  const passed = checks.filter(([, ok]) => ok).length
  return {
    latestChapterId: card.chapter_id,
    completeness: Math.round((passed / checks.length) * 100),
    missing: checks.filter(([, ok]) => !ok).map(([name]) => name)
  }
}

function assessFactCardQualityIssue(card: ChapterFactCard): FactCardQualityIssue {
  const quality = assessFactCardQuality(card)
  const needsReview =
    quality.completeness < 70 || quality.missing.some((item) => ['time', 'location', 'core_event'].includes(item))
  return {
    chapterId: card.chapter_id,
    sourceTitle: card.source_title,
    completeness: quality.completeness,
    missing: quality.missing,
    status: needsReview ? 'needs_review' : 'ok'
  }
}

function withFactCardQuality(card: ChapterFactCard): ChapterFactCard {
  const quality = assessFactCardQuality(card)
  return {
    ...card,
    quality_status: {
      completeness: quality.completeness,
      missing: quality.missing,
      status: quality.missing.some((item) => ['time', 'location', 'core_event'].includes(item)) ? 'needs_review' : 'ok'
    }
  }
}

function updateCharacterStates(
  characterStates: Map<string, CharacterStateRecord>,
  card: ChapterFactCard,
  record: ApprovedChapterRecord
): void {
  for (const signal of card.character_state_signals) {
    const match = signal.match(/^([^:：]{2,12})[:：]\s*(.+)$/)
    const character = match?.[1]?.trim()
    if (!character || !KNOWN_CHARACTER_NAMES.includes(character)) continue
    characterStates.set(character, {
      id: `character_state_${character}`,
      record_type: 'character_state',
      character,
      current_state: compactSingleLine(match?.[2] || signal, 220),
      source_chapters: [record.chapter_id],
      evidence_refs: [card.evidence_ref],
      last_updated: record.approved_at,
      status: card.quality_status?.status === 'needs_review' ? 'needs_review' : 'confirmed'
    })
  }
}

function updatePlotThreads(
  plotThreads: Map<string, PlotThreadRecord>,
  card: ChapterFactCard,
  record: ApprovedChapterRecord
): void {
  for (const signal of [...card.open_threads, ...card.next_chapter_attention].slice(0, 8)) {
    const title = inferPlotThreadTitle(signal)
    if (!title) continue
    const existing = plotThreads.get(title)
    plotThreads.set(title, {
      id: `plot_thread_${slugifyTitle(title)}`,
      record_type: 'plot_thread',
      title,
      status: 'open',
      source_chapters: uniqStrings([...(existing?.source_chapters || []), record.chapter_id]),
      evidence_refs: uniqStrings([...(existing?.evidence_refs || []), card.evidence_ref]),
      last_signal: compactSingleLine(signal, 220),
      last_updated: record.approved_at
    })
  }
}

function buildTimelineRecord(card: ChapterFactCard, record: ApprovedChapterRecord): TimelineCanonRecord {
  return {
    id: `timeline_${record.chapter_id}`,
    record_type: 'timeline',
    chapter_id: record.chapter_id,
    source_title: record.source_title,
    time_signal: card.time_signal,
    location_signal: card.location_signal,
    core_event: card.core_event_signal,
    evidence_refs: [card.evidence_ref],
    last_updated: record.approved_at,
    status: card.quality_status?.status === 'needs_review' ? 'needs_review' : 'confirmed'
  }
}

function inferPlotThreadTitle(signal: string): string | null {
  if (/科举|乡试|会试|殿试|贡院|士子/.test(signal)) return '科举与士林声望'
  if (/崇祯|皇上|皇帝|天子|传召|入宫|诏|旨/.test(signal)) return '崇祯视野与帝王压力'
  if (/内阁|周延儒|温体仁|票拟|阁臣|党争/.test(signal)) return '内阁党争与朝局试探'
  if (/钱|银|粮|盐|税|商|户部|账册|富国/.test(signal)) return '钱粮财政与富国策'
  if (/书院|士林|讲学|学田|学生/.test(signal)) return '文定书院与士林关系'
  if (/登莱|辽东|孔有德|孙元化|袁崇焕|兵|炮|火器/.test(signal)) return '辽东登莱与军事压力'
  if (/乡绅|士绅|宗族|衙门|里甲|地方/.test(signal)) return '地方士绅与基层治理'
  return null
}

function slugifyTitle(title: string): string {
  return title
    .replace(/[^\u4e00-\u9fa5A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}

function recencyBonus(index: number, total: number): number {
  const distanceFromEnd = total - index - 1
  return Math.max(0, 3 - distanceFromEnd * 0.25)
}

function extractKeywordSample(value: string): string[] {
  const candidates = extractSearchTerms(value).filter((term) => !KNOWN_CHARACTER_NAMES.includes(term))
  const counts = new Map<string, number>()
  for (const term of candidates) {
    if (term.length < 2 || term.length > 6) continue
    counts.set(term, (counts.get(term) || 0) + 1)
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 16)
    .map(([term]) => term)
}

function countOccurrences(value: string, needle: string): number {
  if (!needle) return 0
  let count = 0
  let index = value.indexOf(needle)
  while (index >= 0) {
    count += 1
    index = value.indexOf(needle, index + needle.length)
  }
  return count
}
