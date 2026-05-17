import type { App } from 'electron'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { ModelClient, getModelSettings } from '../src/main/modelClient'
import { WorkspaceService } from '../src/main/workspace'
import type { ApprovedChapterRecord } from '../src/shared/types'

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
}

const projectParent = path.dirname(process.cwd())
const fakeApp = {
  getPath(name: string) {
    if (name === 'documents') return projectParent
    return projectParent
  },
  getAppPath() {
    return process.cwd()
  }
} as Pick<App, 'getPath' | 'getAppPath'> as App

const workspace = new WorkspaceService(fakeApp)
await workspace.ensure()

const settings = getModelSettings()
if (!settings.apiKey) {
  throw new Error('OPENAI_API_KEY is not set. Cannot run model-assisted fact-card enhancement.')
}

const limit = Number(process.env.MOTA_AI_FACT_CARD_LIMIT || '8')
const startChapter = process.env.MOTA_AI_FACT_CARD_START || ''
const onlyMissing = process.env.MOTA_AI_FACT_CARD_ONLY_MISSING !== 'false'
const client = new ModelClient(settings)

const chapterIndex = await readJson<ApprovedChapterRecord[]>(
  path.join(workspace.projectRoot, 'dossier/canon/chapter-index.json'),
  []
)
const startIndex = startChapter
  ? Math.max(0, chapterIndex.findIndex((record) => record.chapter_id === startChapter))
  : 0
const candidates = chapterIndex
  .slice(startIndex < 0 ? 0 : startIndex)
  .filter((record) => existsSync(record.file_path))
  .slice(0, Number.isFinite(limit) && limit > 0 ? limit : 8)

let enhanced = 0
for (const record of candidates) {
  const cardPath = path.join(workspace.projectRoot, 'dossier/fact-cards', `${record.chapter_id}.json`)
  const currentCard = await readJson<ChapterFactCard | null>(cardPath, null)
  if (!currentCard) continue
  if (onlyMissing && factCardLooksRich(currentCard)) continue

  const chapterText = stripFrontMatter(await readFile(record.file_path, 'utf8')).slice(0, 16000)
  const refined = await refineFactCard(client, currentCard, chapterText)
  await writeFile(cardPath, JSON.stringify(refined, null, 2), 'utf8')
  enhanced += 1
  console.log(`Enhanced ${record.chapter_id} ${record.source_title}`)
}

await workspace.rebuildDossierIndexesForMaintenance()
const status = await workspace.getDossierStatus()
console.log(
  `Done. Enhanced ${enhanced} fact card(s). Fact cards: ${status.factCardCount}, latest quality: ${status.factCardQuality.completeness}%.`
)

async function refineFactCard(
  client: ModelClient,
  card: ChapterFactCard,
  chapterText: string
): Promise<ChapterFactCard> {
  const content = await client.chat({
    temperature: 0.2,
    maxTokens: 3200,
    timeoutMs: 120_000,
    retries: 0,
    system: [
      'You are ArchivistAgent refining a ChapterFactCard for 《文定书院》.',
      'Return valid JSON only. Preserve the exact schema.',
      'Extract only from approved chapter text. Do not invent, summarize freely, or add writing advice.',
      'Favor compact evidence-like signals: state changes, relationship changes, open pressure, institution ledger, material ledger, next-chapter attention.'
    ].join('\n\n'),
    user: [
      'Current ChapterFactCard:',
      JSON.stringify(card, null, 2),
      '',
      'Approved chapter text:',
      chapterText
    ].join('\n')
  })
  return normalizeFactCard(parseJsonObject<Partial<ChapterFactCard>>(content), card)
}

function normalizeFactCard(parsed: Partial<ChapterFactCard>, fallback: ChapterFactCard): ChapterFactCard {
  return {
    type: 'ChapterFactCard',
    chapter_id: fallback.chapter_id,
    source_title: fallback.source_title,
    approved_at: fallback.approved_at,
    evidence_ref: fallback.evidence_ref,
    time_signal: typeof parsed.time_signal === 'string' || parsed.time_signal === null ? parsed.time_signal : fallback.time_signal,
    location_signal:
      typeof parsed.location_signal === 'string' || parsed.location_signal === null
        ? parsed.location_signal
        : fallback.location_signal,
    core_event_signal: compact(parsed.core_event_signal || fallback.core_event_signal, 180),
    character_state_signals: stringArray(parsed.character_state_signals, fallback.character_state_signals, 12),
    relationship_signals: stringArray(parsed.relationship_signals, fallback.relationship_signals, 10),
    open_threads: stringArray(parsed.open_threads, fallback.open_threads, 10),
    unresolved_pressure: stringArray(parsed.unresolved_pressure, fallback.unresolved_pressure, 10),
    institution_ledger: stringArray(parsed.institution_ledger, fallback.institution_ledger, 12),
    material_ledger: stringArray(parsed.material_ledger, fallback.material_ledger, 12),
    next_chapter_attention: stringArray(parsed.next_chapter_attention, fallback.next_chapter_attention, 8),
    evidence_quotes: stringArray(parsed.evidence_quotes, fallback.evidence_quotes, 6)
  }
}

function factCardLooksRich(card: ChapterFactCard): boolean {
  const filled = [
    card.time_signal,
    card.location_signal,
    card.core_event_signal,
    card.character_state_signals.length,
    card.open_threads.length + card.unresolved_pressure.length,
    card.institution_ledger.length,
    card.material_ledger.length,
    card.next_chapter_attention.length
  ].filter(Boolean).length
  return filled >= 6
}

function stringArray(value: unknown, fallback: string[], limit: number): string[] {
  if (!Array.isArray(value)) return fallback
  return value.filter((item): item is string => typeof item === 'string').map((item) => compact(item, 220)).slice(0, limit)
}

function compact(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength)}...`
}

function stripFrontMatter(value: string): string {
  return value.replace(/^---[\s\S]*?---\s*/, '')
}

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  if (!existsSync(filePath)) return fallback
  try {
    return JSON.parse(await readFile(filePath, 'utf8')) as T
  } catch {
    return fallback
  }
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
    throw new Error('Model did not return parseable JSON.')
  }
}
