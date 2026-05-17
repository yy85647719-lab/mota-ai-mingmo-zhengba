import type { App } from 'electron'
import { readdir, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { confirmBrief } from '../src/main/agents'
import {
  buildArchivistContextPack,
  buildStrategistContextPack,
  buildWriterContextPack,
  writeContextPackLog
} from '../src/main/contextPack'
import { WorkspaceService } from '../src/main/workspace'
import type { ChapterBriefDraft, DraftChapter, OperationPackage } from '../src/shared/types'

const smokeRoot = path.join(os.tmpdir(), 'mota-ai-smoke-workspace')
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
assert(importResult.chapterCount >= 58, `Expected at least 58 imported sections, got ${importResult.chapterCount}.`)

const initialStrategistOutline = await readFile(
  path.join(workspace.projectRoot, 'dossier/indexes/strategist-outline.md'),
  'utf8'
)
assert(initialStrategistOutline.includes('Strategist Outline Context'), 'Strategist outline was not created on import.')
assert(initialStrategistOutline.includes('CH001'), 'Strategist outline missed imported chapter entries.')
assert(initialStrategistOutline.includes('Core event:'), 'Strategist outline should include fact-card core event signals.')
assert(initialStrategistOutline.includes('Material ledger:'), 'Strategist outline should include fact-card material ledger signals.')

const initialFactCardIndex = await readFile(
  path.join(workspace.projectRoot, 'dossier/indexes/chapter-fact-cards.json'),
  'utf8'
)
assert(initialFactCardIndex.includes('"type": "ChapterFactCard"'), 'Chapter fact-card index was not created on import.')
assert(initialFactCardIndex.includes('"chapter_id": "CH001"'), 'Chapter fact-card index missed imported chapters.')

const strategistContextBeforeApproval = await buildStrategistContextPack(workspace, {
  seedText: '殿试 富国 胡维实',
  messages: []
})
assert(
  strategistContextBeforeApproval.userText.includes('StrategistOutlineContext Compact'),
  'Strategist context missed completed-story outline.'
)
assert(
  strategistContextBeforeApproval.userText.includes('latest-approved-full-chapter'),
  'Strategist context missed latest full chapter section.'
)
assert(
  strategistContextBeforeApproval.userText.includes('### CH058.md'),
  'Strategist context should include the latest one approved chapter.'
)
assert(
  !strategistContextBeforeApproval.userText.includes('### CH057.md'),
  'Strategist context should not include the previous second full chapter by default.'
)

const historicalWindow = await workspace.readHistoricalWindowContext('崇祯五年八月，下一章想写登莱军报入京。')
assert(historicalWindow.includes('HistoricalWindowContext'), 'Historical window context was not created for a date hit.')
assert(historicalWindow.includes('崇祯五年八月'), 'Historical window missed the requested month.')
assert(historicalWindow.includes('解莱州围'), 'Historical window missed the expected Chongzhen 5/8 event.')
assert(historicalWindow.length < 2500, 'Historical window should remain compact.')

const emptyHistoricalWindow = await workspace.readHistoricalWindowContext('下一章写胡维实和杨一鹏谈入仕。')
assert(emptyHistoricalWindow === '', 'Historical window should be empty without a time signal.')

const userIntent =
  '第59章围绕殿试余波展开：胡维实因富国策触动朱由检，周延儒和温体仁各自计算，杨一鹏提醒他朝堂上没有白来的信任。'

const briefDraft: ChapterBriefDraft = {
  id: 'smoke_brief_draft',
  type: 'ChapterBriefDraft',
  created_at: new Date().toISOString(),
  chapter_label: '第五十九章 烟尘未定',
  one_sentence_goal: '让殿试后的政治压力落到胡维实身上，并为下一步入仕埋下钩子。',
  core_content: userIntent,
  characters: {
    s_core: ['胡维实'],
    a_major: ['朱由检', '周延儒', '温体仁', '杨一鹏'],
    b_supporting: ['王承恩'],
    c_background: ['贡士', '内侍']
  },
  required_changes: {
    protagonist: '胡维实意识到皇帝的兴趣既是机会也是枷锁。',
    other_characters: '朱由检把胡维实视为可用之刀，周延儒和温体仁开始重新估价。',
    politics_or_society: '殿试富国策从文章变成朝局筹码。'
  },
  ending_requirement: '结尾落在一道入宫传召或一封密札上。',
  genre_requirements: {
    chapter_payoff: '读者看到胡维实的能力被最高权力捕捉，同时危险同步升级。',
    reader_satisfaction_beat: '以行政理性拆穿朝堂虚文，但必须付出被盯上的代价。',
    chapter_hook: '皇帝临时改动召对安排。'
  },
  brief_constraints: {
    material_constraints: ['富国策必须落到账册、盐政或商税，不可空谈。'],
    institutional_constraints: ['殿试余波必须经过皇帝、阁臣、部院名分和言官风险。'],
    historical_anchors: ['崇祯五年八月登莱军报入京可作远处压力。'],
    execution_chain: ['先由殿试策题引发关注', '再由阁臣试探胡维实', '最后落到入宫召对钩子'],
    limited_payoff: '胡维实被看见，但得到的是更深的权力风险。',
    aftermath_risks: ['党争误伤', '皇帝猜疑', '政策落地成本']
  },
  strategist_assessment: {
    chapter_function: 'pressure',
    risks: ['朱由检不能突然英明稳定', '周延儒不能低级反派化'],
    suggested_additions: ['补一处温体仁的冷眼观察', '让杨一鹏说出实际政治成本']
  },
  pending_user_action: ['push', 'edit', 'ask_clarifying_questions', 'regenerate', 'cancel']
}

const savedBriefPath = await workspace.saveBriefDraft(briefDraft)
const { confirmedBrief } = await confirmBrief(workspace, userIntent, briefDraft)
assert(confirmedBrief.brief_constraints?.execution_chain.length, 'Confirmed brief missed execution-chain constraints.')
assert(confirmedBrief.brief_constraints?.material_constraints.length, 'Confirmed brief missed material constraints.')

const historicalConstraints = await workspace.readHistoricalConstraints('崇祯五年八月，登莱军报入京。')
assert(historicalConstraints.length > 0, 'Historical constraints should be available for package generation.')
assert(historicalConstraints.some((item) => item.event.includes('解莱州围')), 'Historical constraints missed 解莱州围.')
assert(
  historicalConstraints.every((item) => item.source_grade && typeof item.needs_review === 'boolean'),
  'Historical constraints should include source-grade and review metadata.'
)
const archivistContextPack = await buildArchivistContextPack(workspace, { confirmedBrief, historicalConstraints })
assert(
  archivistContextPack.userText.includes('Relevant Evidence Retrieved For Current Brief'),
  'Archivist ContextPack missed retrieval section.'
)
assert(
  archivistContextPack.userText.includes('ArchivistAuditContext'),
  'Archivist ContextPack missed fact-card audit section.'
)
assert(
  archivistContextPack.userText.includes('Source:'),
  'Archivist ContextPack should preserve source labels.'
)
assert(!archivistContextPack.userText.includes('No focus-specific evidence found.'), 'Expected focus-specific evidence retrieval.')

const operationPackage: OperationPackage = {
  id: 'smoke_operation_package',
  type: 'OperationPackage',
  created_at: new Date().toISOString(),
  confirmed_brief: confirmedBrief,
  current_story_position: {
    chapter_id: 'CH059',
    time: '崇祯四年三月，殿试之后',
    location: '京师',
    previous_chapter_state: '殿试策题已被皇帝转向富国，胡维实的实务路线进入帝王视野。'
  },
  must_obey_canon: [
    {
      canon_id: 'smoke_canon_recent_exam',
      content: '胡维实已在殿试前后以盐、海贸、富国实务触动朱由检。',
      evidence_refs: ['retrieved_context']
    }
  ],
  character_states: [
    {
      character: '胡维实',
      weight: 'S',
      current_state: '贡士身份，已被皇帝注意。',
      relationship_to_scene: '压力中心。',
      voice_or_behavior_notes: '冷静、行政理性、避免情绪失控。'
    }
  ],
  relationship_map: ['朱由检需要胡维实这把刀，但不会真正放下猜疑。', '杨一鹏既保护胡维实，也利用胡维实。'],
  relevant_evidence: [
    {
      chunk_id: 'smoke_retrieval_excerpt',
      excerpt: archivistContextPack.userText.slice(0, 1200),
      usage_note: '证明本地检索已经为作战包提供前文证据。'
    }
  ],
  historical_constraints: [
    {
      ym: '崇祯五年八月',
      event: '明军解莱州围，登莱之乱进入官军反攻、善后问责和余部未靖阶段。',
      certainty: 'high',
      source: '《明史》卷23《庄烈帝本纪一》崇祯五年八月条；《崇祯长编》相关月日',
      source_urls: ['https://zh.wikisource.org/zh-hans/明史/卷23'],
      use: '可作远处军报和朝堂问责压力。'
    }
  ],
  open_threads: ['殿试名次', '富国策后续', '周温党争', '胡维实入仕去向'],
  constraints_and_taboos: ['不得让胡维实情绪化失控。', '不得让朱由检突然稳定英明。', '不得使用现代网络腔。'],
  reusable_details: ['殿试富国题', '杨一鹏私邸屏风后的皇帝', '商道与盐政的利益再分配逻辑'],
  archivist_audit: {
    fact_card_refs: ['CH058'],
    continuity_risks: ['朱由检不能突然稳定英明', '周延儒不能低级反派化'],
    open_pressure: ['胡维实入仕去向', '富国策后续'],
    material_ledger: ['账册', '盐政', '商税'],
    institution_ledger: ['皇帝', '内阁', '殿试', '部院名分']
  },
  genre_execution: {
    chapter_payoff: '能力被看见，代价也被看见。',
    reader_satisfaction_beat: '胡维实的制度判断压过空谈。',
    chapter_hook: '传召落下。下一章必须进更深的权力场。',
    implementation_costs: ['权力信任成本', '党争误伤成本', '政策落地成本']
  },
  style_and_output_requirements: {
    target_length: '4000-6000 Chinese characters',
    output_mode: 'prose_only',
    style_notes: ['冷峻', '政治算计', '晚明末世感', '对白承载信息']
  }
}

const packagePath = await workspace.saveOperationPackage(operationPackage)
assert(operationPackage.archivist_audit?.material_ledger.length, 'Operation package smoke fixture missed material ledger.')
assert(operationPackage.historical_constraints?.length, 'Operation package smoke fixture missed historical constraints.')
assert(
  operationPackage.archivist_audit?.material_ledger.some((item) => confirmedBrief.brief_constraints?.material_constraints.join('\n').includes(item) || item.includes('账') || item.includes('盐')),
  'Brief material constraints were not represented in operation package audit.'
)
assert(
  operationPackage.archivist_audit?.institution_ledger.some((item) => item.includes('皇') || item.includes('阁') || item.includes('殿试')),
  'Brief institutional constraints were not represented in operation package audit.'
)
assert(
  operationPackage.historical_constraints?.some((item) => confirmedBrief.brief_constraints?.historical_anchors.join('\n').includes(item.ym)),
  'Brief historical anchors were not represented in operation package historical constraints.'
)
await workspace.saveConflictReports('smoke_operation_package', [
  {
    type: 'ConflictReport',
    conflict_type: 'material',
    severity: 'warning',
    summary: 'Smoke warning for conflict status.',
    old_canon_evidence: ['smoke'],
    new_input: 'smoke',
    minimal_fix: 'smoke',
    requires_user_decision: false
  }
])
const conflictStatus = await workspace.getDossierStatus()
assert(conflictStatus.conflictReportCount === 1, 'Conflict report status did not count the latest report.')
assert(conflictStatus.latestConflictSeverity === 'warning', 'Conflict report status did not expose warning severity.')
const draft: DraftChapter = {
  id: 'smoke_draft',
  type: 'DraftChapter',
  created_at: new Date().toISOString(),
  chapter_label: briefDraft.chapter_label,
  version: 1,
  body: [
    '第五十九章 烟尘未定',
    '',
    '这是墨塔AI本地闭环烟测正文，不作为《文定书院》正式内容。',
    '胡维实立在阶下，听见宫门内传来一声短促的传呼。他没有抬头，只把袖中的手慢慢收紧。',
    '杨一鹏看着他，声音压得极低：“本立，皇上看见你了。这是你的机会，也是你的枷锁。”',
    '远处钟声沉沉落下，像一枚钉子，钉进崇祯四年的春寒里。'
  ].join('\n')
}

const draftPath = await workspace.saveDraft(draft)
const approved = await workspace.approveChapter({
  chapterText: draft.body,
  sourceTitle: briefDraft.chapter_label || '第五十九章 烟尘未定',
  briefId: confirmedBrief.id,
  operationPackageId: operationPackage.id,
  draftVersion: String(draft.version)
})

const status = await workspace.getDossierStatus()
assert(status.approvedChapterCount === importResult.chapterCount + 1, 'Approved chapter count did not increase.')
assert(status.evidenceChapterCount === importResult.chapterCount + 1, 'Evidence chapter count did not increase.')
assert(status.indexedChapterCount === importResult.chapterCount + 1, 'Indexed chapter count did not increase.')
assert(status.factCardCount === importResult.chapterCount + 1, 'Fact card count did not increase.')
assert(status.factCardQuality.latestChapterId === 'CH059', 'Fact card quality should describe the latest chapter.')
assert(status.factCardQuality.completeness > 0, 'Fact card quality completeness should be non-zero.')
assert(status.latestFactCardPreview?.chapterId === 'CH059', 'Dossier status should expose latest fact-card preview.')
assert(status.latestConflictReports.length === 1, 'Dossier status should expose latest conflict-report preview.')
assert(status.lastChapterId === 'CH059', `Expected last chapter CH059, got ${status.lastChapterId}.`)

const updatedStrategistOutline = await readFile(
  path.join(workspace.projectRoot, 'dossier/indexes/strategist-outline.md'),
  'utf8'
)
assert(updatedStrategistOutline.includes('CH059'), 'Strategist outline was not updated after approval.')
assert(
  updatedStrategistOutline.includes('Evidence ref: dossier/fact-cards/CH059.json'),
  'Strategist outline missed new chapter fact-card ref.'
)

const approvedFactCard = await readFile(path.join(workspace.projectRoot, 'dossier/fact-cards/CH059.json'), 'utf8')
assert(approvedFactCard.includes('"type": "ChapterFactCard"'), 'Approved chapter fact card was not written.')
assert(approvedFactCard.includes('"chapter_id": "CH059"'), 'Approved chapter fact card has wrong chapter id.')
assert(approvedFactCard.includes('胡维实'), 'Approved chapter fact card missed character signals.')

const strategistContextAfterApproval = await buildStrategistContextPack(workspace, {
  seedText: '殿试 富国 胡维实',
  messages: []
})
assert(
  strategistContextAfterApproval.userText.includes('### CH059.md'),
  'Strategist context should include only the newly approved latest full chapter after approval.'
)
assert(
  !strategistContextAfterApproval.userText.includes('### CH058.md'),
  'Strategist context should not include the previous full chapter after a newer approval.'
)

const currentDrafts = await readdir(path.join(workspace.projectRoot, 'chapters/drafts/current'))
const currentPackages = await readdir(path.join(workspace.projectRoot, 'packages/operation-packages/current'))
assert(currentDrafts.length === 0, 'FinalizationCleanup did not clear current drafts.')
assert(currentPackages.length === 0, 'FinalizationCleanup did not clear current operation packages.')

console.log('Workflow smoke test passed.')
console.log(`Workspace: ${workspace.projectRoot}`)
console.log(`Brief draft: ${savedBriefPath}`)
console.log(`Operation package before cleanup: ${packagePath}`)
console.log(`Draft before cleanup: ${draftPath}`)
console.log(`Approved chapter: ${approved.file_path}`)
console.log(
  `Dossier after approval: ${status.approvedChapterCount} approved, ${status.evidenceChapterCount} evidence, ${status.indexedChapterCount} indexed.`
)

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
