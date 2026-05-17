import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type {
  AgentChatInput,
  ConfirmedChapterBrief,
  GenerateDraftInput,
  OperationPackage
} from '../shared/types'

type ContextCategory = 'CoreContext' | 'WorkingContext' | 'FetchedContext' | 'StyleContext' | 'QuarantineContext'
type ContextRole = 'strategist' | 'archivist' | 'writer'

export interface ContextPackSection {
  id: string
  category: ContextCategory
  source: string
  priority: number
  budgetChars: number
  originalChars: number
  finalChars: number
  droppedChars: number
  content: string
  notes?: string
}

export interface ContextPack {
  id: string
  role: ContextRole
  createdAt: string
  systemText: string
  userText: string
  manifest: string
  totalChars: number
  warnings: string[]
  sections: ContextPackSection[]
}

interface WorkspaceContextSource {
  projectRoot: string
  readHistoricalWindowContext(seedText: string): Promise<string>
  readDecisionLedgerContext?(seedText?: string, limit?: number): Promise<string>
}

type WriterContextPackInput = Omit<GenerateDraftInput, 'operationPackage'> & {
  operationPackage: OperationPackage | null
}

interface DossierChapterSummary {
  chapter_id: string
  source_title: string
  file_path: string
  character_count?: number
  opening_excerpt?: string
  ending_excerpt?: string
  detected_characters?: string[]
  keyword_sample?: string[]
}

interface ChapterFactCard {
  type?: 'ChapterFactCard'
  chapter_id: string
  source_title: string
  evidence_ref?: string
  time_signal?: string | null
  location_signal?: string | null
  core_event_signal?: string
  character_state_signals?: string[]
  relationship_signals?: string[]
  open_threads?: string[]
  unresolved_pressure?: string[]
  institution_ledger?: string[]
  material_ledger?: string[]
  next_chapter_attention?: string[]
  evidence_quotes?: string[]
  quality_status?: {
    completeness: number
    missing: string[]
    status: 'ok' | 'needs_review'
  }
}

interface RetrievalCandidate {
  summary: DossierChapterSummary
  factCard?: ChapterFactCard
  score: number
  channels: string[]
  reasons: string[]
}

const TOTAL_BUDGETS: Record<ContextRole, number> = {
  strategist: 48_000,
  archivist: 62_000,
  writer: 78_000
}

const DEFAULT_STYLE_MEMORY = [
  '# Style Memory',
  '',
  '- Chapter opening uses two lines: historical time first, independent location second.',
  '- Paragraphing is short, breathable, and pressure-driven.',
  '- Prose should preserve cold realism, late-Ming institutional pressure, official language, and modern administrative judgment hidden inside period texture.',
  '- Scenes should show money, grain, posts, seals, ledgers, messengers, servants, offices, routes, or bodies under pressure.',
  '- Avoid dense essay blocks, modern internet tone, authorial explanation, and free victory.'
].join('\n')

const CORE_CONTEXT_POLICY = [
  '# ContextPack Policy',
  '',
  '- Context is working memory, not storage.',
  '- User decision outranks approved prose; approved prose outranks dossier extraction; dossier extraction outranks model inference.',
  '- Failed drafts, temporary revision ideas, and unapproved guesses are QuarantineContext and must not become long-term canon.',
  '- DossierStore belongs to 蒋长史; ArsenalKB belongs to 关将军.',
  '- Every fetched old-story claim should carry a source reference when possible.',
  '- Historical plausibility is a hard constraint. If a scene touches exam, office, ritual, military, transport, or daily procedure, do not invent impossible Ming behavior or modern workflow; prefer conservative late-Ming practice or explicitly mark uncertainty instead of fabricating.'
].join('\n')

export async function buildStrategistContextPack(
  workspace: WorkspaceContextSource,
  input: {
    seedText: string
    currentBriefDraft?: unknown
    operationPackage?: OperationPackage | null
    currentDraftText?: string
    messages?: AgentChatInput['messages']
  }
): Promise<ContextPack> {
  const sections: ContextPackSection[] = []
  const specRoot = findSpecRoot()
  const historicalWindow = await workspace.readHistoricalWindowContext(input.seedText)
  const decisionLedger = await readDecisionLedgerContext(workspace, input.seedText, 18)
  const strategistOutline = await buildStrategistOutlineCompact(workspace.projectRoot, input.seedText)
  const latestChapter = await readApprovedChapterSamples(workspace.projectRoot, 1, 14_000, 14_000)
  const progress = await readCurrentProgress(workspace.projectRoot)

  addSection(sections, {
    id: 'strategist-core-contract',
    category: 'CoreContext',
    source: 'wending-common/protocols.md + wending-zhuge-junshi/SKILL.md',
    priority: 1,
    budgetChars: 12_000,
    content: [
      CORE_CONTEXT_POLICY,
      await readSpecExcerpt(specRoot, 'wending-common/glossary.md', 1800),
      await readSpecExcerpt(specRoot, 'wending-common/protocols.md', 4200),
      await readSpecExcerpt(specRoot, 'wending-zhuge-junshi/SKILL.md', 5200)
    ].join('\n\n')
  })
  addSection(sections, {
    id: 'decision-ledger',
    category: 'FetchedContext',
    source: 'dossier/decisions/decision-ledger.json',
    priority: 1,
    budgetChars: 8000,
    content: decisionLedger,
    notes: 'Durable user-confirmed decisions. Latest user instruction still outranks this ledger.'
  })
  addSection(sections, {
    id: 'strategist-outline-compact',
    category: 'FetchedContext',
    source: 'dossier/indexes/chapter-fact-cards.json + chapter-summaries.json',
    priority: 2,
    budgetChars: 20_000,
    content: strategistOutline
  })
  addSection(sections, {
    id: 'latest-approved-full-chapter',
    category: 'StyleContext',
    source: latestChapter.sources.join(', ') || 'chapters/approved',
    priority: 3,
    budgetChars: 14_000,
    content: latestChapter.text || 'No approved chapter sample available.',
    notes: 'Latest one full chapter only; this is immediate handoff and voice context, not full-book memory.'
  })
  addSection(sections, {
    id: 'historical-window',
    category: 'FetchedContext',
    source: 'wending-common/history/chongzhen-timeline.jsonl',
    priority: 2,
    budgetChars: 3200,
    content: historicalWindow || 'No historical time signal matched.',
    notes: 'On-demand only. Empty results must not be invented.'
  })
  addSection(sections, {
    id: 'current-working-state',
    category: 'WorkingContext',
    source: 'active UI state + chapters/drafts/current/progress.json',
    priority: 1,
    budgetChars: 10_000,
    content: JSON.stringify(
      {
        progress,
        currentBriefDraft: input.currentBriefDraft || null,
        operationPackage: summarizeOperationPackage(input.operationPackage || null),
        currentDraftTextPreview: input.currentDraftText ? clipText(input.currentDraftText, 4000).text : null
      },
      null,
      2
    )
  })

  return finalizeContextPack('strategist', sections)
}

export async function buildArchivistContextPack(
  workspace: WorkspaceContextSource,
  input: {
    confirmedBrief: ConfirmedChapterBrief
    historicalConstraints?: OperationPackage['historical_constraints']
  }
): Promise<ContextPack> {
  const sections: ContextPackSection[] = []
  const specRoot = findSpecRoot()
  const retrieved = await buildRelevantEvidenceDigest(workspace.projectRoot, input.confirmedBrief, 6)
  const audit = await buildFactCardAuditDigest(workspace.projectRoot, input.confirmedBrief, 8)
  const canonState = await buildCanonStateDigest(workspace.projectRoot, input.confirmedBrief)
  const decisionLedger = await readDecisionLedgerContext(workspace, buildBriefSeed(input.confirmedBrief), 28)
  const styleMemory = await readStyleMemory(workspace.projectRoot)
  const progress = await readCurrentProgress(workspace.projectRoot)

  addSection(sections, {
    id: 'archivist-core-contract',
    category: 'CoreContext',
    source: 'wending-common/protocols.md + wending-common/wending-dossiers.md + wending-jiang-zhangshi/SKILL.md',
    priority: 1,
    budgetChars: 16_000,
    content: [
      CORE_CONTEXT_POLICY,
      await readSpecExcerpt(specRoot, 'wending-common/protocols.md', 5200),
      await readSpecExcerpt(specRoot, 'wending-common/wending-dossiers.md', 6200),
      await readSpecExcerpt(specRoot, 'wending-jiang-zhangshi/SKILL.md', 4200)
    ].join('\n\n')
  })
  addSection(sections, {
    id: 'confirmed-brief',
    category: 'WorkingContext',
    source: 'ConfirmedChapterBrief',
    priority: 1,
    budgetChars: 14_000,
    content: JSON.stringify(input.confirmedBrief, null, 2)
  })
  addSection(sections, {
    id: 'decision-ledger',
    category: 'FetchedContext',
    source: 'dossier/decisions/decision-ledger.json',
    priority: 1,
    budgetChars: 10_000,
    content: decisionLedger,
    notes: 'Use as confirmed user decisions beside approved canon. Conflicts require user裁决.'
  })
  addSection(sections, {
    id: 'canon-state-digest',
    category: 'FetchedContext',
    source: 'dossier/canon/*.json + current progress',
    priority: 2,
    budgetChars: 12_000,
    content: [canonState, '## Current Progress', JSON.stringify(progress, null, 2)].join('\n\n')
  })
  addSection(sections, {
    id: 'fact-card-audit',
    category: 'FetchedContext',
    source: 'dossier/indexes/chapter-fact-cards.json',
    priority: 2,
    budgetChars: 18_000,
    content: audit.text,
    notes: audit.warnings.join(' | ') || undefined
  })
  addSection(sections, {
    id: 'relevant-evidence',
    category: 'FetchedContext',
    source: retrieved.sources.join(', ') || 'dossier retrieval',
    priority: 2,
    budgetChars: 16_000,
    content: retrieved.text || 'No focus-specific evidence found.',
    notes: 'Evidence excerpts are capped and source-labeled.'
  })
  addSection(sections, {
    id: 'historical-constraints',
    category: 'FetchedContext',
    source: 'wending-common/history/chongzhen-timeline.jsonl',
    priority: 2,
    budgetChars: 5000,
    content: JSON.stringify(input.historicalConstraints || [], null, 2)
  })
  addSection(sections, {
    id: 'style-memory',
    category: 'StyleContext',
    source: 'dossier/style-memory/notes.md',
    priority: 4,
    budgetChars: 5000,
    content: styleMemory
  })

  return finalizeContextPack('archivist', sections)
}

export async function buildWriterContextPack(
  workspace: WorkspaceContextSource,
  input: WriterContextPackInput
): Promise<ContextPack> {
  if (!input.operationPackage) {
    const sections: ContextPackSection[] = []
    addSection(sections, {
      id: 'writer-chat-without-operation-package',
      category: 'CoreContext',
      source: 'WriterPanel active state',
      priority: 1,
      budgetChars: 8000,
      content: [
        CORE_CONTEXT_POLICY,
        'WriterAgent has no OperationPackage yet.',
        'If the user is chatting about the current chapter, answer briefly in Chinese.',
        'If the user explicitly asks for revision advice, critique, review, comments, 修改意见, 评改, 点评, 审稿, 文本诊断, or discussion of tradeoffs in a pasted/current draft, answer with concrete revision advice in Chinese. This explicit revision-advice request does not require an OperationPackage when the user pasted text or currentDraft is available.',
        'WriterAgent is a standing novelist collaborator. The user may provide material at any time and ask for writing, rewriting, expansion, polishing, or repair without an OperationPackage.',
        'If currentDraft or the visible conversation contains an active chapter plus revision decisions, WriterAgent may rewrite, expand, polish, or replace that current chapter directly.',
        'If the user asks for official mainline continuity but no OperationPackage or supplied material is available, ask for the missing brief/material or suggest using 蒋长史 for continuity packaging. Do not frame this as a permission refusal.'
      ].join('\n')
    })
    addSection(sections, {
      id: 'current-draft-quarantine',
      category: 'QuarantineContext',
      source: 'active WriterPanel draft/revision notes',
      priority: 2,
      budgetChars: 8000,
      content: JSON.stringify(
        {
          currentDraft: input.currentDraft || null,
          revisionNotes: input.revisionNotes || null
        },
        null,
        2
      )
    })
    return finalizeContextPack('writer', sections)
  }

  const sections: ContextPackSection[] = []
  const specRoot = findSpecRoot()
  const recentChapters = await readApprovedChapterSamples(workspace.projectRoot, 3, 11_000, 32_000)
  const styleMemory = await readStyleMemory(workspace.projectRoot)
  const progress = await readCurrentProgress(workspace.projectRoot)
  const decisionLedger = await readDecisionLedgerContext(
    workspace,
    buildBriefSeed(input.operationPackage.confirmed_brief),
    20
  )

  addSection(sections, {
    id: 'writer-core-contract',
    category: 'CoreContext',
    source: 'wending-common/protocols.md + wending-common/guanjiangjun-arsenal.md + wending-guan-jiangjun/SKILL.md',
    priority: 1,
    budgetChars: 34_000,
    content: [
      CORE_CONTEXT_POLICY,
      await readSpecExcerpt(specRoot, 'wending-common/protocols.md', 4200),
      await readSpecExcerpt(specRoot, 'wending-common/guanjiangjun-arsenal.md', 24_000),
      await readSpecExcerpt(specRoot, 'wending-guan-jiangjun/SKILL.md', 5200)
    ].join('\n\n')
  })
  addSection(sections, {
    id: 'decision-ledger',
    category: 'FetchedContext',
    source: 'dossier/decisions/decision-ledger.json',
    priority: 1,
    budgetChars: 9000,
    content: decisionLedger,
    notes: 'Durable user decisions. Do not override with model inference.'
  })
  addSection(sections, {
    id: 'operation-package',
    category: 'WorkingContext',
    source: 'OperationPackage',
    priority: 1,
    budgetChars: 30_000,
    content: JSON.stringify(input.operationPackage, null, 2),
    notes: 'This is the main dynamic context for WriterAgent.'
  })
  addSection(sections, {
    id: 'style-and-continuity-samples',
    category: 'StyleContext',
    source: recentChapters.sources.join(', ') || 'chapters/approved',
    priority: 3,
    budgetChars: 32_000,
    content: [
      'Use these latest approved chapters as bounded style and immediate-continuity samples only.',
      'They do not replace OperationPackage and must not become full-book memory.',
      '',
      recentChapters.text || 'No approved chapter samples available.'
    ].join('\n')
  })
  addSection(sections, {
    id: 'style-memory',
    category: 'StyleContext',
    source: 'dossier/style-memory/notes.md',
    priority: 3,
    budgetChars: 5200,
    content: styleMemory
  })
  addSection(sections, {
    id: 'current-draft-quarantine',
    category: 'QuarantineContext',
    source: 'active WriterPanel draft/revision notes',
    priority: 4,
    budgetChars: 12_000,
    content: JSON.stringify(
      {
        progress,
        currentDraft: input.currentDraft || null,
        revisionNotes: input.revisionNotes || null
      },
      null,
      2
    ),
    notes: 'Use only for current-chapter repair/revision. Do not write this into next-chapter memory.'
  })

  return finalizeContextPack('writer', sections)
}

export function renderContextPackForPrompt(pack: ContextPack): string {
  return [pack.manifest, pack.userText].filter(Boolean).join('\n\n')
}

export async function writeContextPackLog(workspace: WorkspaceContextSource, pack: ContextPack): Promise<string> {
  const logsDir = path.join(workspace.projectRoot, 'logs/context-packs')
  await mkdir(logsDir, { recursive: true })
  const filePath = path.join(logsDir, `${pack.id}.json`)
  await writeFile(
    filePath,
    JSON.stringify(
      {
        id: pack.id,
        role: pack.role,
        createdAt: pack.createdAt,
        totalChars: pack.totalChars,
        warnings: pack.warnings,
        sections: pack.sections.map((section) => ({
          id: section.id,
          category: section.category,
          source: section.source,
          priority: section.priority,
          budgetChars: section.budgetChars,
          originalChars: section.originalChars,
          finalChars: section.finalChars,
          droppedChars: section.droppedChars,
          notes: section.notes
        }))
      },
      null,
      2
    ),
    'utf8'
  )
  return filePath
}

function addSection(
  sections: ContextPackSection[],
  input: Omit<ContextPackSection, 'originalChars' | 'finalChars' | 'droppedChars'>
): void {
  const original = input.content || ''
  const clipped = clipText(original, input.budgetChars)
  sections.push({
    ...input,
    content: clipped.text,
    originalChars: original.length,
    finalChars: clipped.text.length,
    droppedChars: clipped.dropped
  })
}

function finalizeContextPack(role: ContextRole, inputSections: ContextPackSection[]): ContextPack {
  const createdAt = new Date().toISOString()
  const id = `context_pack_${safeStamp()}_${role}`
  const sections = inputSections.map((section) => ({ ...section }))
  const warnings: string[] = []
  enforceTotalBudget(role, sections, warnings)
  for (const section of sections) {
    if (section.droppedChars > 0) {
      warnings.push(`${section.id} compressed by ${section.droppedChars} chars.`)
    }
  }

  const totalChars = sections.reduce((sum, section) => sum + section.finalChars, 0)
  const manifest = [
    '# ContextPack Manifest',
    `ID: ${id}`,
    `Role: ${role}`,
    `Created at: ${createdAt}`,
    `Total chars: ${totalChars}/${TOTAL_BUDGETS[role]}`,
    '',
    ...sections.map(
      (section) =>
        `- ${section.category} | ${section.id} | ${section.finalChars}/${section.budgetChars} chars | source: ${section.source}`
    ),
    warnings.length ? ['', '## Warnings', ...warnings.map((warning) => `- ${warning}`)] : ''
  ]
    .flat()
    .filter(Boolean)
    .join('\n')

  const systemText = renderSections(
    sections.filter((section) => section.category === 'CoreContext'),
    'CoreContext'
  )
  const userText = renderSections(
    sections.filter((section) => section.category !== 'CoreContext'),
    'Working And Retrieved Context'
  )

  return {
    id,
    role,
    createdAt,
    systemText,
    userText,
    manifest,
    totalChars,
    warnings,
    sections
  }
}

function enforceTotalBudget(role: ContextRole, sections: ContextPackSection[], warnings: string[]): void {
  const totalBudget = TOTAL_BUDGETS[role]
  let total = sections.reduce((sum, section) => sum + section.finalChars, 0)
  if (total <= totalBudget) return

  let overflow = total - totalBudget
  const trimOrder = [...sections].sort((a, b) => b.priority - a.priority)
  for (const section of trimOrder) {
    if (overflow <= 0) break
    const minimum = section.category === 'CoreContext' || section.category === 'WorkingContext' ? 1200 : 0
    const reducible = Math.max(0, section.content.length - minimum)
    if (reducible <= 0) continue
    const reduction = Math.min(reducible, overflow)
    const nextBudget = section.content.length - reduction
    const clipped = clipText(section.content, nextBudget)
    section.content = clipped.text
    section.finalChars = clipped.text.length
    section.droppedChars += reduction
    overflow -= reduction
  }

  total = sections.reduce((sum, section) => sum + section.finalChars, 0)
  if (total > totalBudget) {
    warnings.push(`ContextPack still exceeds total budget by ${total - totalBudget} chars after trimming.`)
  }
}

function renderSections(sections: ContextPackSection[], title: string): string {
  return [
    `# ${title}`,
    '',
    ...sections.map((section) =>
      [
        `## ${section.category}: ${section.id}`,
        `Source: ${section.source}`,
        `Budget: ${section.finalChars}/${section.budgetChars} chars`,
        section.notes ? `Notes: ${section.notes}` : '',
        '',
        section.content
      ]
        .filter(Boolean)
        .join('\n')
    )
  ].join('\n\n')
}

async function readSpecExcerpt(specRoot: string, relativePath: string, maxChars: number): Promise<string> {
  const filePath = path.join(specRoot, relativePath)
  if (!existsSync(filePath)) return `# Missing spec: ${relativePath}`
  const text = await readFile(filePath, 'utf8')
  return [`# ${relativePath}`, clipText(text, maxChars).text].join('\n')
}

async function buildStrategistOutlineCompact(projectRoot: string, seedText: string): Promise<string> {
  const summaries = await readJsonFile<DossierChapterSummary[]>(
    path.join(projectRoot, 'dossier/indexes/chapter-summaries.json'),
    []
  )
  const factCards = await readJsonFile<ChapterFactCard[]>(
    path.join(projectRoot, 'dossier/indexes/chapter-fact-cards.json'),
    []
  )
  if (summaries.length === 0 && factCards.length === 0) {
    return '# StrategistOutlineContext Compact\n\nNo approved chapters indexed yet.'
  }

  const terms = expandTerms(extractSearchTerms(seedText))
  const factByChapter = new Map(factCards.map((card) => [card.chapter_id, card]))
  const latest = summaries.slice(-18)
  const relevant = summaries
    .slice(0, Math.max(0, summaries.length - latest.length))
    .map((summary, index) => ({
      summary,
      score: scoreText(renderSummaryForScoring(summary, factByChapter.get(summary.chapter_id)), terms) + recencyBonus(index, summaries.length)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((item) => item.summary)
  const selected = dedupeByChapter([...relevant, ...latest])

  return [
    '# StrategistOutlineContext Compact',
    'Maintained from fact cards and chapter summaries. It is a budgeted outline, not raw prose.',
    `Selected chapters: ${selected.length}; latest window: ${latest.at(0)?.chapter_id || 'none'}-${latest.at(-1)?.chapter_id || 'none'}.`,
    '',
    ...selected.map((summary) => renderFactCardDigest(summary, factByChapter.get(summary.chapter_id)))
  ].join('\n\n')
}

async function buildFactCardAuditDigest(
  projectRoot: string,
  focus: ConfirmedChapterBrief,
  limit: number
): Promise<{ text: string; warnings: string[] }> {
  const factCards = await readJsonFile<ChapterFactCard[]>(
    path.join(projectRoot, 'dossier/indexes/chapter-fact-cards.json'),
    []
  )
  const terms = expandTerms(buildBriefTerms(focus))
  const warnings: string[] = []
  const scored = factCards
    .map((card, index) => {
      const quality = getFactCardQuality(card)
      const qualityPenalty = quality.status === 'needs_review' ? 0.55 : 1
      if (quality.status === 'needs_review' && index >= factCards.length - 8) {
        warnings.push(`${card.chapter_id} fact card needs review: missing ${quality.missing.join(', ')}`)
      }
      return {
        card,
        quality,
        score: (scoreText(renderCardForScoring(card), terms) + recencyBonus(index, factCards.length)) * qualityPenalty
      }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)

  if (scored.length === 0) {
    return {
      text: '# ArchivistAuditContext\n\nNo relevant fact cards found.',
      warnings
    }
  }

  const continuityRisks = uniqStrings(scored.flatMap((item) => [
    ...(item.card.unresolved_pressure || []),
    ...(item.card.next_chapter_attention || []),
    ...(item.card.open_threads || [])
  ])).slice(0, 14)
  const materialLedger = uniqStrings(scored.flatMap((item) => item.card.material_ledger || [])).slice(0, 14)
  const institutionLedger = uniqStrings(scored.flatMap((item) => item.card.institution_ledger || [])).slice(0, 14)

  return {
    text: [
      '# ArchivistAuditContext',
      `Fact card refs: ${scored.map((item) => item.card.chapter_id).join(', ')}`,
      '',
      '## Continuity Risks',
      formatList(continuityRisks),
      '## Material Ledger',
      formatList(materialLedger),
      '## Institution Ledger',
      formatList(institutionLedger),
      '## Relevant Fact Cards',
      ...scored.map((item) =>
        [
          `### ${item.card.chapter_id} ${item.card.source_title}`,
          `Score: ${item.score.toFixed(2)}`,
          `Quality: ${item.quality.status} ${item.quality.completeness}%${item.quality.missing.length ? `; missing ${item.quality.missing.join(', ')}` : ''}`,
          `Time: ${item.card.time_signal || 'unknown'}`,
          `Location: ${item.card.location_signal || 'unknown'}`,
          `Core event: ${item.card.core_event_signal || 'none extracted'}`,
          `Character states: ${(item.card.character_state_signals || []).slice(0, 5).join('；') || 'none extracted'}`,
          `Open threads: ${(item.card.open_threads || []).slice(0, 5).join('；') || 'none extracted'}`,
          `Evidence ref: ${item.card.evidence_ref || `dossier/fact-cards/${item.card.chapter_id}.json`}`
        ].join('\n')
      )
    ].join('\n\n'),
    warnings
  }
}

async function buildRelevantEvidenceDigest(
  projectRoot: string,
  focus: ConfirmedChapterBrief,
  limit: number
): Promise<{ text: string; sources: string[] }> {
  const summaries = await readJsonFile<DossierChapterSummary[]>(
    path.join(projectRoot, 'dossier/indexes/chapter-summaries.json'),
    []
  )
  const factCards = await readJsonFile<ChapterFactCard[]>(
    path.join(projectRoot, 'dossier/indexes/chapter-fact-cards.json'),
    []
  )
  const terms = expandTerms(buildBriefTerms(focus))
  const scored = await runHybridRetrieval(projectRoot, summaries, factCards, terms, limit)

  const chunks: string[] = []
  const sources: string[] = []
  for (const item of scored) {
    const sourcePath = item.summary.file_path
    sources.push(`chapters/approved/${item.summary.chapter_id}.md`)
    const rawText = existsSync(sourcePath)
      ? stripFrontMatter(await readFile(sourcePath, 'utf8')).trim()
      : `${item.summary.opening_excerpt || ''}\n...\n${item.summary.ending_excerpt || ''}`
    const excerpt = selectRelevantExcerpt(rawText, terms, 1200)
    chunks.push(
      [
        `### ${item.summary.chapter_id} ${item.summary.source_title}`,
        `Source: chapters/approved/${item.summary.chapter_id}.md`,
        `Why fetched: hybrid score ${item.score.toFixed(2)} via ${item.channels.join(' + ')}.`,
        `Retrieval reasons: ${item.reasons.join('；') || 'keyword/fact-card match'}`,
        item.factCard ? `Fact card source: ${item.factCard.evidence_ref || `dossier/fact-cards/${item.summary.chapter_id}.json`}` : 'Fact card source: none',
        `Excerpt:\n${excerpt}`
      ].join('\n')
    )
  }

  const text = [
    '# Relevant Evidence Retrieved For Current Brief',
    '',
    'Retrieval mode: hybrid = keyword recall + fact-card weighted rerank + semantic placeholder. Semantic recall is currently disabled until embeddings are clean.',
    ...chunks
  ].join('\n\n')
  const cacheDir = path.join(projectRoot, 'cache/retrieval')
  await mkdir(cacheDir, { recursive: true })
  await writeFile(path.join(cacheDir, `context-pack-retrieval-${safeStamp()}.md`), text, 'utf8')
  return { text, sources: Array.from(new Set(sources)) }
}

async function buildCanonStateDigest(projectRoot: string, focus: ConfirmedChapterBrief): Promise<string> {
  const chapterIndex = await readJsonFile<Array<{ chapter_id: string; source_title: string; approved_at: string }>>(
    path.join(projectRoot, 'dossier/canon/chapter-index.json'),
    []
  )
  const characters = await readJsonFile<Array<{ name: string; mention_count: number; chapters: string[]; last_seen_chapter: string | null }>>(
    path.join(projectRoot, 'dossier/canon/characters.json'),
    []
  )
  const plotThreads = await readJsonFile<unknown[]>(path.join(projectRoot, 'dossier/canon/plot-threads.json'), [])
  const focusCharacters = new Set(focus.retrieval_focus.characters)
  const relevantCharacters = characters
    .filter((record) => focusCharacters.size === 0 || focusCharacters.has(record.name))
    .concat(characters.slice(-8))
  return [
    '# CanonStateDigest',
    '',
    '## Latest Chapter Index',
    JSON.stringify(chapterIndex.slice(-16), null, 2),
    '',
    '## Relevant Character Records',
    JSON.stringify(dedupeByName(relevantCharacters).slice(0, 16), null, 2),
    '',
    '## Plot Threads',
    JSON.stringify(plotThreads, null, 2)
  ].join('\n')
}

async function runHybridRetrieval(
  projectRoot: string,
  summaries: DossierChapterSummary[],
  factCards: ChapterFactCard[],
  terms: string[],
  limit: number
): Promise<RetrievalCandidate[]> {
  const factByChapter = new Map(factCards.map((card) => [card.chapter_id, card]))
  const combined = new Map<string, RetrievalCandidate>()

  for (const [index, summary] of summaries.entries()) {
    const factCard = factByChapter.get(summary.chapter_id)
    const keywordScore = scoreText(renderSummaryForScoring(summary, factCard), terms)
    if (keywordScore <= 0) continue
    upsertRetrievalCandidate(combined, summary, factCard, {
      score: keywordScore + recencyBonus(index, summaries.length),
      channel: 'keyword',
      reason: `${keywordScore.toFixed(2)} keyword hits from chapter summary/prose signals`
    })
  }

  for (const [index, card] of factCards.entries()) {
    const summary = summaries.find((item) => item.chapter_id === card.chapter_id)
    if (!summary) continue
    const quality = getFactCardQuality(card)
    const qualityPenalty = quality.status === 'needs_review' ? 0.7 : 1
    const factScore = scoreText(renderCardForScoring(card), terms)
    if (factScore <= 0) continue
    upsertRetrievalCandidate(combined, summary, card, {
      score: (factScore * 1.6 + recencyBonus(index, factCards.length)) * qualityPenalty,
      channel: 'fact_card',
      reason: `${factScore.toFixed(2)} fact-card hits; quality ${quality.status} ${quality.completeness}%`
    })
  }

  const semantic = await readSemanticRetrievalCandidates(projectRoot)
  for (const item of semantic) {
    const summary = summaries.find((summaryItem) => summaryItem.chapter_id === item.chapter_id)
    if (!summary) continue
    upsertRetrievalCandidate(combined, summary, factByChapter.get(summary.chapter_id), {
      score: item.score,
      channel: 'semantic',
      reason: item.reason
    })
  }

  return Array.from(combined.values())
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

function upsertRetrievalCandidate(
  combined: Map<string, RetrievalCandidate>,
  summary: DossierChapterSummary,
  factCard: ChapterFactCard | undefined,
  signal: { score: number; channel: string; reason: string }
): void {
  const current =
    combined.get(summary.chapter_id) ||
    ({
      summary,
      factCard,
      score: 0,
      channels: [],
      reasons: []
    } satisfies RetrievalCandidate)

  current.factCard = current.factCard || factCard
  current.score += signal.score
  if (!current.channels.includes(signal.channel)) current.channels.push(signal.channel)
  current.reasons.push(signal.reason)
  combined.set(summary.chapter_id, current)
}

async function readSemanticRetrievalCandidates(
  projectRoot: string
): Promise<Array<{ chapter_id: string; score: number; reason: string }>> {
  const filePath = path.join(projectRoot, 'cache/embeddings/retrieval-candidates.json')
  if (!existsSync(filePath)) return []
  const raw = await readJsonFile<Array<{ chapter_id: string; score: number; reason?: string }>>(filePath, [])
  return raw
    .filter((item) => item.chapter_id && Number.isFinite(item.score))
    .map((item) => ({
      chapter_id: item.chapter_id,
      score: item.score,
      reason: item.reason || 'semantic candidate from local embedding cache'
    }))
}

async function readApprovedChapterSamples(
  projectRoot: string,
  limit: number,
  perChapterBudget: number,
  totalBudget: number
): Promise<{ text: string; sources: string[] }> {
  const approvedDir = path.join(projectRoot, 'chapters/approved')
  if (!existsSync(approvedDir)) return { text: '', sources: [] }
  const files = (await readdir(approvedDir)).filter((file) => file.endsWith('.md')).sort().slice(-limit)
  const chunks: string[] = []
  const sources: string[] = []
  for (const file of files) {
    const fullPath = path.join(approvedDir, file)
    const text = stripFrontMatter(await readFile(fullPath, 'utf8')).trim()
    const clipped = clipText(text, perChapterBudget).text
    chunks.push(`### ${file}\nSource: chapters/approved/${file}\n\n${clipped}`)
    sources.push(`chapters/approved/${file}`)
  }
  return {
    text: clipText(chunks.join('\n\n'), totalBudget).text,
    sources
  }
}

async function readStyleMemory(projectRoot: string): Promise<string> {
  const filePath = path.join(projectRoot, 'dossier/style-memory/notes.md')
  if (!existsSync(filePath)) return DEFAULT_STYLE_MEMORY
  const text = await readFile(filePath, 'utf8')
  return text.replace(/\s+/g, '').length <= '#StyleMemory'.length ? DEFAULT_STYLE_MEMORY : text
}

async function readCurrentProgress(projectRoot: string): Promise<unknown> {
  return readJsonFile(path.join(projectRoot, 'cache/current/current-chapter-progress.json'), null)
}

function summarizeOperationPackage(value: OperationPackage | null): unknown {
  if (!value) return null
  return {
    id: value.id,
    chapter_label: value.confirmed_brief.chapter_label,
    goal: value.confirmed_brief.one_sentence_goal,
    canon_count: value.must_obey_canon.length,
    character_count: value.character_states.length,
    evidence_count: value.relevant_evidence.length,
    conflict_count: value.conflict_reports?.length || 0
  }
}

async function readDecisionLedgerContext(
  workspace: WorkspaceContextSource,
  seedText: string,
  limit: number
): Promise<string> {
  if (!workspace.readDecisionLedgerContext) {
    return '# DecisionLedger\n\nWorkspace does not expose a decision ledger reader.'
  }
  return workspace.readDecisionLedgerContext(seedText, limit)
}

function buildBriefSeed(brief: ConfirmedChapterBrief): string {
  return [
    brief.chapter_label || '',
    brief.user_intent,
    brief.one_sentence_goal,
    brief.core_content,
    brief.ending_requirement,
    ...brief.required_changes,
    ...brief.retrieval_focus.characters,
    ...brief.retrieval_focus.plot_threads,
    ...brief.retrieval_focus.world_rules,
    ...brief.retrieval_focus.style_requirements,
    ...brief.risk_flags
  ].join('\n')
}

function renderFactCardDigest(summary: DossierChapterSummary, card?: ChapterFactCard): string {
  const quality = card ? getFactCardQuality(card) : null
  return [
    `## ${summary.chapter_id} ${summary.source_title}`,
    `- Time: ${card?.time_signal || 'unknown'}`,
    `- Location: ${card?.location_signal || 'unknown'}`,
    `- Core event: ${card?.core_event_signal || compact(summary.opening_excerpt || '', 160) || 'none extracted'}`,
    `- Characters: ${(summary.detected_characters || []).join('、') || 'none detected'}`,
    `- Open pressure: ${(card?.unresolved_pressure || []).slice(0, 3).join('；') || 'none extracted'}`,
    `- Next attention: ${(card?.next_chapter_attention || []).slice(0, 3).join('；') || 'none extracted'}`,
    `- Material ledger: ${(card?.material_ledger || []).slice(0, 3).join('；') || 'none extracted'}`,
    `- Institution ledger: ${(card?.institution_ledger || []).slice(0, 3).join('；') || 'none extracted'}`,
    quality ? `- Quality: ${quality.status} ${quality.completeness}%${quality.missing.length ? `; missing ${quality.missing.join(', ')}` : ''}` : '- Quality: needs_review',
    `- Evidence ref: ${card?.evidence_ref || `dossier/fact-cards/${summary.chapter_id}.json`}`
  ].join('\n')
}

function renderSummaryForScoring(summary: DossierChapterSummary, card?: ChapterFactCard): string {
  return [
    summary.chapter_id,
    summary.source_title,
    summary.opening_excerpt || '',
    summary.ending_excerpt || '',
    (summary.detected_characters || []).join(' '),
    (summary.keyword_sample || []).join(' '),
    card ? renderCardForScoring(card) : ''
  ].join('\n')
}

function renderCardForScoring(card: ChapterFactCard): string {
  return [
    card.chapter_id,
    card.source_title,
    card.time_signal || '',
    card.location_signal || '',
    card.core_event_signal || '',
    ...(card.character_state_signals || []),
    ...(card.relationship_signals || []),
    ...(card.open_threads || []),
    ...(card.unresolved_pressure || []),
    ...(card.institution_ledger || []),
    ...(card.material_ledger || []),
    ...(card.next_chapter_attention || [])
  ].join('\n')
}

function buildBriefTerms(focus: ConfirmedChapterBrief): string[] {
  return expandTerms(
    [
      focus.chapter_label || '',
      focus.user_intent,
      focus.one_sentence_goal,
      focus.core_content,
      focus.ending_requirement,
      ...focus.required_changes,
      ...focus.retrieval_focus.characters,
      ...focus.retrieval_focus.plot_threads,
      ...focus.retrieval_focus.world_rules,
      ...focus.retrieval_focus.style_requirements,
      ...focus.risk_flags
    ].flatMap(extractSearchTerms)
  )
}

function getFactCardQuality(card: ChapterFactCard): { completeness: number; missing: string[]; status: 'ok' | 'needs_review' } {
  if (card.quality_status) return card.quality_status
  const checks = [
    ['time', Boolean(card.time_signal)],
    ['location', Boolean(card.location_signal)],
    ['core_event', Boolean(card.core_event_signal)],
    ['characters', Boolean(card.character_state_signals?.length)],
    ['open_pressure', Boolean(card.open_threads?.length || card.unresolved_pressure?.length)],
    ['institution_ledger', Boolean(card.institution_ledger?.length)],
    ['material_ledger', Boolean(card.material_ledger?.length)],
    ['next_attention', Boolean(card.next_chapter_attention?.length)]
  ] as const
  const passed = checks.filter(([, ok]) => ok).length
  const missing = checks.filter(([, ok]) => !ok).map(([name]) => name)
  const completeness = Math.round((passed / checks.length) * 100)
  return {
    completeness,
    missing,
    status: missing.includes('time') || missing.includes('location') || missing.includes('core_event') ? 'needs_review' : 'ok'
  }
}

function selectRelevantExcerpt(text: string, terms: string[], maxChars: number): string {
  const clean = text.replace(/\n{3,}/g, '\n\n')
  let bestIndex = -1
  let bestTerm = ''
  for (const term of terms) {
    const index = clean.indexOf(term)
    if (index >= 0 && (bestIndex < 0 || index < bestIndex)) {
      bestIndex = index
      bestTerm = term
    }
  }
  if (bestIndex < 0) return clipText(`${clean.slice(0, maxChars / 2)}\n...\n${clean.slice(-maxChars / 2)}`, maxChars).text
  const start = Math.max(0, bestIndex - Math.floor(maxChars * 0.35))
  const end = Math.min(clean.length, bestIndex + bestTerm.length + Math.floor(maxChars * 0.65))
  return clean.slice(start, end)
}

function extractSearchTerms(value: string): string[] {
  const normalized = value.replace(/[，。、“”‘’：:；;！？!?（）()《》\[\]{}]/g, ' ')
  const explicitNames = KNOWN_CHARACTER_NAMES.filter((name) => value.includes(name))
  const chineseTerms = normalized.match(/[\u4e00-\u9fa5]{2,6}/g) || []
  const asciiTerms = normalized.match(/[A-Za-z][A-Za-z0-9_-]{2,}/g) || []
  return [...explicitNames, ...chineseTerms, ...asciiTerms].filter((term) => term.length >= 2)
}

function expandTerms(terms: string[]): string[] {
  const expanded = new Set(terms.filter(Boolean))
  for (const term of terms) {
    for (const group of RETRIEVAL_TERM_EXPANSIONS) {
      if (group.some((item) => term.includes(item) || item.includes(term))) {
        group.forEach((item) => expanded.add(item))
      }
    }
  }
  return Array.from(expanded).slice(0, 160)
}

function scoreText(value: string, terms: string[]): number {
  return terms.reduce((score, term) => score + countOccurrences(value, term), 0)
}

function recencyBonus(index: number, total: number): number {
  const distanceFromEnd = total - index - 1
  return Math.max(0, 4 - distanceFromEnd * 0.2)
}

function clipText(value: string, maxChars: number): { text: string; dropped: number } {
  if (value.length <= maxChars) return { text: value, dropped: 0 }
  if (maxChars <= 1000) return { text: `${value.slice(0, maxChars - 20)}\n...[clipped]`, dropped: value.length - maxChars }
  const head = Math.floor(maxChars * 0.62)
  const tail = Math.max(0, maxChars - head - 80)
  const text = `${value.slice(0, head)}\n\n...[ContextPack clipped ${value.length - maxChars} chars]...\n\n${value.slice(-tail)}`
  return { text, dropped: value.length - text.length }
}

function compact(value: string, maxChars: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized.length <= maxChars ? normalized : `${normalized.slice(0, maxChars)}...`
}

function stripFrontMatter(value: string): string {
  return value.replace(/^---\n[\s\S]*?\n---\n?/, '').trim()
}

function dedupeByChapter(values: DossierChapterSummary[]): DossierChapterSummary[] {
  const seen = new Set<string>()
  return values.filter((item) => {
    if (seen.has(item.chapter_id)) return false
    seen.add(item.chapter_id)
    return true
  })
}

function dedupeByName<T extends { name: string }>(values: T[]): T[] {
  const seen = new Set<string>()
  return values.filter((item) => {
    if (seen.has(item.name)) return false
    seen.add(item.name)
    return true
  })
}

function uniqStrings(values: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values.map((item) => compact(item, 220)).filter(Boolean)) {
    if (seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function formatList(values: string[]): string {
  return values.length ? values.map((item) => `- ${item}`).join('\n') : '- none extracted'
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

async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  if (!existsSync(filePath)) return fallback
  try {
    return JSON.parse(await readFile(filePath, 'utf8')) as T
  } catch {
    return fallback
  }
}

function findSpecRoot(): string {
  const resourcesPath = typeof process.resourcesPath === 'string' ? process.resourcesPath : ''
  const candidates = [
    process.cwd(),
    path.dirname(process.cwd()),
    resourcesPath ? path.join(resourcesPath, 'app.asar.unpacked') : '',
    resourcesPath
  ].filter(Boolean)
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'wending-common/protocols.md'))) return candidate
  }
  return process.cwd()
}

function safeStamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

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
