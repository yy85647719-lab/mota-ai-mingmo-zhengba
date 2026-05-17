import assert from 'node:assert/strict'
import type { App } from 'electron'
import { rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { WorkspaceService } from '../src/main/workspace'
import type { ChapterBriefDraft, ConfirmedChapterBrief, DraftChapter, OperationPackage } from '../src/shared/types'

const smokeRoot = path.join(os.tmpdir(), 'mota-ai-workspace-state-smoke')
process.env.MOTA_AI_WORKSPACE = smokeRoot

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

const briefDraft: ChapterBriefDraft = {
  id: 'brief_draft_smoke',
  type: 'ChapterBriefDraft',
  created_at: new Date().toISOString(),
  chapter_label: '第六十章 烟尘未定',
  one_sentence_goal: '让当前章节恢复链路有一个可读 brief。',
  core_content: '胡维实在朝局压力下重新判断自己的位置。',
  characters: {
    s_core: ['胡维实'],
    a_major: ['朱由检'],
    b_supporting: ['周延儒'],
    c_background: []
  },
  required_changes: {
    protagonist: '胡维实意识到被看见也是风险。',
    other_characters: '朱由检保持试探。',
    politics_or_society: '朝局压力进入制度层。'
  },
  ending_requirement: '以一道召见作结。',
  genre_requirements: {
    chapter_payoff: '压力升级。',
    reader_satisfaction_beat: '理性拆局。',
    chapter_hook: '入宫召见。'
  },
  strategist_assessment: {
    chapter_function: 'pressure',
    risks: ['不能把人物写成低级反派'],
    suggested_additions: []
  },
  pending_user_action: ['push']
}

await workspace.saveBriefDraft(briefDraft)

const confirmedBrief: ConfirmedChapterBrief = {
  id: 'confirmed_brief_smoke',
  type: 'ConfirmedChapterBrief',
  created_at: new Date().toISOString(),
  chapter_label: briefDraft.chapter_label,
  user_intent: briefDraft.core_content,
  one_sentence_goal: briefDraft.one_sentence_goal,
  core_content: briefDraft.core_content,
  characters: briefDraft.characters,
  required_changes: ['胡维实意识到被看见也是风险。'],
  ending_requirement: briefDraft.ending_requirement,
  genre_requirements: briefDraft.genre_requirements,
  retrieval_focus: {
    characters: ['胡维实', '朱由检'],
    plot_threads: ['朝局试探'],
    world_rules: ['late_ming_politics'],
    style_requirements: ['冷峻']
  },
  risk_flags: ['不能把人物写成低级反派']
}

await workspace.saveConfirmedBrief(confirmedBrief)

const operationPackage: OperationPackage = {
  id: 'operation_package_smoke',
  type: 'OperationPackage',
  created_at: new Date().toISOString(),
  confirmed_brief: confirmedBrief,
  current_story_position: {
    chapter_id: null,
    time: '崇祯五年八月',
    location: '文华殿东阁',
    previous_chapter_state: '上一章已形成朝局压力。'
  },
  must_obey_canon: [],
  character_states: [],
  relationship_map: [],
  relevant_evidence: [],
  open_threads: ['朝局试探'],
  constraints_and_taboos: ['不能现代网文腔'],
  reusable_details: [],
  genre_execution: {
    chapter_payoff: '压力升级。',
    reader_satisfaction_beat: '理性拆局。',
    chapter_hook: '入宫召见。',
    implementation_costs: ['付出政治风险']
  },
  style_and_output_requirements: {
    target_length: '4000-6000 Chinese characters',
    output_mode: 'prose_only',
    style_notes: ['冷峻']
  }
}

await workspace.saveOperationPackage(operationPackage)

const draft: DraftChapter = {
  id: 'draft_smoke',
  type: 'DraftChapter',
  created_at: new Date().toISOString(),
  chapter_label: briefDraft.chapter_label,
  version: 1,
  body: '崇祯五年，八月初三。\n\n文华殿东阁。\n\n胡维实垂手而立，知道今日不是得赏，是被推到更亮处。'
}

await workspace.saveDraft(draft)

const snapshot = await workspace.getCurrentWorkspaceSnapshot()
assert.equal(snapshot.canResume, true)
assert.equal(snapshot.confirmedBrief?.id, confirmedBrief.id)
assert.equal(snapshot.operationPackage?.id, operationPackage.id)
assert.equal(snapshot.draft?.id, draft.id)
assert.equal(snapshot.draftText, draft.body)

const activeRecords = await workspace.listDecisionLedger('active')
assert(activeRecords.length > 0, 'Expected confirmed brief to create decision ledger records.')
const firstDecision = activeRecords[0]
const afterSupersede = await workspace.updateDecisionLedgerStatus(firstDecision.id, 'superseded')
assert.equal(afterSupersede.find((record) => record.id === firstDecision.id)?.status, 'superseded')
const afterRestore = await workspace.updateDecisionLedgerStatus(firstDecision.id, 'active')
assert.equal(afterRestore.find((record) => record.id === firstDecision.id)?.status, 'active')

console.log('Workspace state smoke test passed.')
console.log(`Workspace: ${workspace.projectRoot}`)
