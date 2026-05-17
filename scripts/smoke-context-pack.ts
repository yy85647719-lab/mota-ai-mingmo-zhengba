import type { App } from 'electron'
import { readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  buildArchivistContextPack,
  buildStrategistContextPack,
  buildWriterContextPack,
  writeContextPackLog
} from '../src/main/contextPack'
import { WorkspaceService } from '../src/main/workspace'
import type { ChapterBriefDraft, ConfirmedChapterBrief, OperationPackage } from '../src/shared/types'

const smokeRoot = path.join(os.tmpdir(), 'mota-ai-context-pack-smoke')
process.env.MOTA_AI_WORKSPACE = smokeRoot
delete process.env.MOTA_AI_REFINE_FACT_CARDS

const fakeApp = {
  getPath() {
    return smokeRoot
  },
  getAppPath() {
    return process.cwd()
  }
} as Pick<App, 'getPath' | 'getAppPath'> as App

await rm(smokeRoot, { recursive: true, force: true })

const workspace = new WorkspaceService(fakeApp)
await workspace.ensure()
const importResult = await workspace.importManuscript()
assert(importResult.chapterCount >= 58, 'Expected imported approved chapters for context-pack smoke test.')

const strategistPack = await buildStrategistContextPack(workspace, {
  seedText: '第五十九章写殿试余波，胡维实入宫，周延儒与温体仁各有算计。',
  messages: []
})
assert(strategistPack.manifest.includes('ContextPack Manifest'), 'Strategist pack missed manifest.')
assert(strategistPack.totalChars <= 48000, 'Strategist pack exceeded budget.')
assert(
  strategistPack.sections.some((section) => section.id === 'strategist-outline-compact'),
  'Strategist pack missed compact outline.'
)
assert(
  !strategistPack.userText.includes('## Chapter Fact Card Index'),
  'Strategist pack must not inject raw fact-card index.'
)

const briefDraft: ChapterBriefDraft = {
  id: 'context_pack_brief',
  type: 'ChapterBriefDraft',
  created_at: new Date().toISOString(),
  chapter_label: '第五十九章 烟尘未定',
  one_sentence_goal: '让殿试余波转化成胡维实进入帝王视野后的制度压力。',
  core_content: '胡维实因富国策触动朱由检，周延儒、温体仁和杨一鹏各有试探。',
  characters: {
    s_core: ['胡维实'],
    a_major: ['朱由检', '周延儒', '温体仁', '杨一鹏'],
    b_supporting: ['王承恩'],
    c_background: ['士子', '内侍']
  },
  required_changes: {
    protagonist: '胡维实意识到被皇帝看见既是机会也是枷锁。',
    other_characters: '周延儒和温体仁开始重新估价胡维实。',
    politics_or_society: '殿试文章从士林声望变成朝局筹码。'
  },
  ending_requirement: '以入宫传召或密札落下钩子。',
  genre_requirements: {
    chapter_payoff: '能力被看见，代价也被看见。',
    reader_satisfaction_beat: '行政理性压过虚文。',
    chapter_hook: '一道传召落下。'
  },
  brief_constraints: {
    material_constraints: ['富国策必须落到账册、盐政或商税，不能空谈。'],
    institutional_constraints: ['殿试余波必须经过皇帝、阁臣、部院名分和言官风险。'],
    historical_anchors: ['崇祯五年八月登莱军报入京可作远处压力。'],
    execution_chain: ['殿试策题引发关注', '阁臣试探胡维实', '入宫召对落钩子'],
    limited_payoff: '胡维实被看见，但得到更深权力风险。',
    aftermath_risks: ['党争误伤', '皇帝猜疑', '政策落地成本']
  },
  strategist_assessment: {
    chapter_function: 'pressure',
    risks: ['朱由检不能突然稳定英明', '周延儒不能低级反派化'],
    suggested_additions: ['补一处温体仁冷眼观察', '让杨一鹏说出实际政治成本']
  },
  pending_user_action: ['push', 'edit', 'ask_clarifying_questions', 'regenerate', 'cancel']
}

const confirmedBrief: ConfirmedChapterBrief = {
  id: 'context_pack_confirmed',
  type: 'ConfirmedChapterBrief',
  created_at: new Date().toISOString(),
  chapter_label: briefDraft.chapter_label,
  user_intent: briefDraft.core_content,
  one_sentence_goal: briefDraft.one_sentence_goal,
  core_content: briefDraft.core_content,
  characters: briefDraft.characters,
  required_changes: [
    briefDraft.required_changes.protagonist!,
    briefDraft.required_changes.other_characters!,
    briefDraft.required_changes.politics_or_society!
  ],
  ending_requirement: briefDraft.ending_requirement,
  genre_requirements: briefDraft.genre_requirements,
  brief_constraints: briefDraft.brief_constraints!,
  retrieval_focus: {
    characters: ['胡维实', '朱由检', '周延儒', '温体仁', '杨一鹏'],
    plot_threads: ['科举与士林声望', '崇祯视野与帝王压力', '钱粮财政与富国策'],
    world_rules: ['late_ming_politics', 'bureaucracy'],
    style_requirements: ['冷峻', '压迫', '短段落']
  },
  risk_flags: briefDraft.strategist_assessment.risks
}

const historicalConstraints = await workspace.readHistoricalConstraints('崇祯五年八月，登莱军报入京。')
await workspace.saveConfirmedBrief(confirmedBrief)
const decisionLedgerPath = path.join(workspace.projectRoot, 'dossier/decisions/decision-ledger.json')
const decisionLedger = await readFile(decisionLedgerPath, 'utf8')
assert(decisionLedger.includes('"type": "DecisionLedgerRecord"'), 'DecisionLedger was not created from confirmed brief.')

const archivistPack = await buildArchivistContextPack(workspace, { confirmedBrief, historicalConstraints })
const logPath = await writeContextPackLog(workspace, archivistPack)
assert(archivistPack.totalChars <= 62000, 'Archivist pack exceeded budget.')
assert(archivistPack.id.startsWith('context_pack_'), 'ContextPack missed first-class id.')
assert(archivistPack.manifest.includes('ID: context_pack_'), 'ContextPack manifest missed id.')
assert(archivistPack.userText.includes('ArchivistAuditContext'), 'Archivist pack missed audit digest.')
assert(archivistPack.userText.includes('Source:'), 'Archivist pack should preserve source labels.')
assert(archivistPack.userText.includes('DecisionLedger'), 'Archivist pack missed DecisionLedger.')
assert(archivistPack.userText.includes('Retrieval mode: hybrid'), 'Archivist pack missed hybrid retrieval marker.')
assert(logPath.includes('context-packs'), 'ContextPack log path should be under logs/context-packs.')
const contextPackLog = await readFile(logPath, 'utf8')
assert(contextPackLog.includes('"id": "context_pack_'), 'ContextPack log missed id.')

const operationPackage: OperationPackage = {
  id: 'context_pack_package',
  type: 'OperationPackage',
  created_at: new Date().toISOString(),
  confirmed_brief: confirmedBrief,
  current_story_position: {
    chapter_id: 'CH059',
    time: '崇祯四年三月，殿试之后',
    location: '京师',
    previous_chapter_state: '殿试策题已把胡维实推入帝王视野。'
  },
  must_obey_canon: [
    {
      canon_id: 'recent_exam',
      content: '胡维实已因富国策进入崇祯视野。',
      evidence_refs: ['chapters/approved/CH058.md']
    }
  ],
  character_states: [
    {
      character: '胡维实',
      weight: 'S',
      current_state: '士子身份，被皇帝注意。',
      relationship_to_scene: '压力中心。',
      voice_or_behavior_notes: '冷静、行政理性。'
    }
  ],
  relationship_map: ['朱由检关注胡维实，但并未真正信任。'],
  relevant_evidence: [
    {
      chunk_id: 'CH058-excerpt',
      excerpt: '殿试余波未定，富国策被皇帝看见。',
      usage_note: '承接上一章压力。'
    }
  ],
  historical_constraints: historicalConstraints,
  open_threads: ['富国策后续', '入宫召对'],
  constraints_and_taboos: ['不得让胡维实情绪化失控。', '不得让朱由检突然稳定英明。'],
  reusable_details: ['殿试策题', '富国策', '阁臣试探'],
  archivist_audit: {
    fact_card_refs: ['CH058'],
    continuity_risks: ['朱由检不能突然稳定英明'],
    open_pressure: ['入宫召对'],
    material_ledger: ['账册', '盐政', '商税'],
    institution_ledger: ['皇帝', '内阁', '殿试']
  },
  genre_execution: {
    chapter_payoff: '能力被看见，代价也被看见。',
    reader_satisfaction_beat: '行政理性拆穿空谈。',
    chapter_hook: '入宫传召。',
    implementation_costs: ['权力信任成本', '党争误伤成本']
  },
  style_and_output_requirements: {
    target_length: '4000-6000 Chinese characters',
    output_mode: 'prose_only',
    style_notes: ['冷峻', '压迫', '短段落']
  },
  insufficiency_notes: [
    {
      area: 'historical',
      severity: 'warning',
      note: 'Historical anchor is thin; do not invent unverified events.',
      source_refs: ['HistoricalWindowContext']
    }
  ],
  missing_context_questions: ['是否需要补充本章精确历史锚点？']
}

const writerPack = await buildWriterContextPack(workspace, { operationPackage })
assert(writerPack.totalChars <= 78000, 'Writer pack exceeded budget.')
assert(writerPack.userText.includes('OperationPackage'), 'Writer pack missed OperationPackage.')
assert(writerPack.userText.includes('DecisionLedger'), 'Writer pack missed DecisionLedger.')
assert(writerPack.userText.includes('insufficiency_notes'), 'Writer pack missed insufficiency notes.')
assert(writerPack.userText.includes('bounded style'), 'Writer pack missed bounded style warning.')
assert(
  !writerPack.userText.includes('dossier/indexes/chapter-fact-cards.json'),
  'Writer pack must not expose raw dossier indexes.'
)

const approvedFactCards = await readFile(path.join(workspace.projectRoot, 'dossier/indexes/chapter-fact-cards.json'), 'utf8')
assert(approvedFactCards.includes('"quality_status"'), 'Fact cards missed quality metadata.')
const characterStates = await readFile(path.join(workspace.projectRoot, 'dossier/canon/character-states.json'), 'utf8')
const plotThreads = await readFile(path.join(workspace.projectRoot, 'dossier/canon/plot-threads.json'), 'utf8')
const timeline = await readFile(path.join(workspace.projectRoot, 'dossier/canon/timeline.json'), 'utf8')
assert(characterStates.includes('"record_type": "character_state"'), 'Character state canon was not rebuilt.')
assert(plotThreads.includes('"record_type": "plot_thread"'), 'Plot thread canon was not rebuilt.')
assert(timeline.includes('"record_type": "timeline"'), 'Timeline canon was not rebuilt.')

console.log('ContextPack smoke test passed.')
console.log(`Workspace: ${workspace.projectRoot}`)
console.log(`ContextPack log: ${logPath}`)

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
