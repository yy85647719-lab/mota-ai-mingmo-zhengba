# Sansi Protocols

This document defines the application-level workflow contract for the 《文定书院》 three-agent writing system.

These documents are internal specifications for the future local writing app. They are not global skills for the current Codex runtime.

See `glossary.md` for stable English term names. Stable English anchors are mandatory for schemas, app state, APIs, and database fields.

## 1. Role Contracts

### 诸葛军师

Stable role ID: `StrategistAgent`.

Responsibilities:

- Convert natural user chapter intent into `ChapterBriefDraft`.
- Identify the chapter function: `pressure`, `breakthrough`, `turn`, `conceal`, `resolve`, or `setup`.
- Assign character and plot-thread retrieval weights.
- Use `StrategistOutlineContext` maintained by `ArchivistAgent` for completed-story continuity, global outline awareness, open pressure, and next-chapter advice.
- Use only the latest approved full chapter as default near-context for immediate handoff, unless the user explicitly requests broader review.
- Ask clarification questions only when the missing decision materially affects chapter execution.
- Emit `ConfirmedChapterBrief` after user approval.

Non-responsibilities:

- Must not write prose.
- Must not own or mutate `DossierStore`.
- Must not perform full-book retrieval.
- Must not bypass `ArchivistAgent` to read all approved chapters as default context.

### 蒋长史

Stable role ID: `ArchivistAgent`.

Responsibilities:

- Own `DossierStore`.
- Import approved manuscript files.
- Maintain `EvidenceStore` and `CanonStore`.
- Maintain `ChapterFactCard` records for approved chapters: compressed, evidence-linked facts and variables.
- Maintain `StrategistOutlineContext`, a compressed chapter-level outline of completed approved content for `StrategistAgent`.
- Generate `OperationPackage` from `ConfirmedChapterBrief`.
- Generate `ArchivistAuditContext` from relevant fact cards before packaging: continuity risks, open pressure, material ledger, and institution ledger.
- Detect continuity, canon, timeline, and world-rule conflicts.
- Ingest `ApprovedChapter`.
- Enforce `FinalizationCleanup`.

Non-responsibilities:

- Must not write prose.
- Must not decide literary strategy beyond context packaging.
- Must not send raw full-book context to `WriterAgent`.
- Must not decide the next chapter's creative strategy when maintaining `StrategistOutlineContext`; it only provides compressed facts, signals, and open variables.

### 关将军

Stable role ID: `WriterAgent`.

Responsibilities:

- Produce chapter prose from `OperationPackage` for official mainline chapters.
- Act as a standing novelist collaborator in WriterPanel: discuss craft, trial write, rewrite, expand, polish, and repair user-supplied/current chapter prose.
- Use `ArsenalKB` for craft, style, historical texture, and protagonist capability boundaries.
- Treat historical and institutional plausibility as part of craft: if a scene touches exam, office, ritual, military, transport, money, or daily procedure, WriterAgent must not invent a clearly impossible Ming workflow or modern convenience. This is a system rule, not a one-off exam edge case.
- Return prose only for writing/rewrite requests; return `RevisionAdvice` for explicit critique or revision-tradeoff discussion.
- Explicit user requests for 修改意见, 评改, 点评, 审稿, 文本诊断, or revision tradeoff discussion are allowed in WriterPanel and may return `RevisionAdvice` instead of prose. This does not authorize new canon or direct `DossierStore` access.

Non-responsibilities:

- Must not read the full manuscript.
- Must not directly access `DossierStore`.
- Must not redefine canon.
- Must not output analysis, summaries, or process notes during normal drafting.

## 2. Authority Order

Conflict resolution order:

1. User decision
2. Approved prose and `DossierStore`
3. Current `OperationPackage`
4. `ArsenalKB`
5. Model inference

If external historical knowledge conflicts with established book canon, the book canon wins unless the user explicitly overrides it.

## 3. Store Separation

`DossierStore` is dynamic book memory. It answers: what has happened in this book?

`ArsenalKB` is static writing/domain capability. It answers: how should the writer write well?

Hard rule:

- `DossierStore` owns facts.
- `ArsenalKB` owns craft.
- `ArsenalKB` must not override `DossierStore`.
- `DossierStore` must not replace writing craft.

## 3.1 ContextPack Boundary

All model calls must receive context through a budgeted `ContextPack`, not by ad hoc concatenation of dossier files.

Context categories:

- `CoreContext`: role contract, authority order, current task rules.
- `WorkingContext`: current brief, current operation package, current draft state.
- `FetchedContext`: retrieved canon, fact-card evidence, historical constraints.
- `StyleContext`: bounded approved-chapter samples and style memory.
- `QuarantineContext`: failed drafts, current revision notes, temporary user discussion.

Rules:

- Context is working memory, not storage.
- Large dossier files must be compressed, filtered, or replaced by source-linked excerpts before entering a prompt.
- Every `ContextPack` must record source paths, section budgets, final character counts, and clipped content warnings in `logs/context-packs/`.
- `QuarantineContext` may affect only the current chapter. It must not be written into `DossierStore`, `StrategistOutlineContext`, or the next chapter's `OperationPackage`.
- Low-quality fact cards are allowed as audit hints but must be labeled `needs_review` and should not dominate retrieval.

## 4. Standard Workflow

```text
User natural input
  -> StrategistAgent reads Strategist ContextPack
  -> StrategistAgent creates ChapterBriefDraft
  -> User approves / edits / asks follow-up / regenerates / cancels
  -> ConfirmedChapterBrief is sent to ArchivistAgent
  -> ArchivistAgent generates OperationPackage from Archivist ContextPack
  -> ArchivistAgent automatically sends OperationPackage to WriterAgent
  -> WriterAgent drafts prose from Writer ContextPack
  -> User reviews, discusses, trial-writes, rewrites, and polishes in WriterPanel
  -> User uploads full approved chapter from WriterPanel
  -> App saves ApprovedChapter to cache folder
  -> ArchivistAgent ingests ApprovedChapter from saved file
  -> ArchivistAgent updates StrategistOutlineContext
  -> FinalizationCleanup clears failed drafts and temporary context
```

## 4.1 StrategistOutlineContext Contract

`StrategistOutlineContext` is the compressed completed-story outline maintained by `ArchivistAgent` and consumed by `StrategistAgent`.

Default path:

```text
dossier/indexes/strategist-outline.md
```

It should contain chapter-level signals:

- chapter id and source title,
- time/location when available,
- core event signal,
- detected characters,
- keyword/sample variables,
- opening and ending signals,
- inferred unresolved pressure, foreshadowing, and next-chapter attention.

Rules:

- It is durable dossier-derived context, not temporary chat memory.
- It is for `StrategistAgent` global planning and advice, not for `WriterAgent` prose drafting.
- It should be regenerated after initial import and after each approved chapter ingestion.
- It must compress approved content; it must not become a raw full-manuscript dump.
- `StrategistAgent` default context is `StrategistOutlineContext` plus the latest one approved full chapter.
- The implementation may provide a compact Strategist ContextPack instead of the full outline file. This pack should include a filtered outline digest, latest one approved full chapter, current working state, and on-demand historical window.
- It should prefer `ChapterFactCard` signals over ad hoc raw excerpt guessing when available.

## 4.2 Writer Context Exception

`OperationPackage` remains the preferred primary dynamic context for official mainline chapter drafting.

WriterPanel also has a local working lane. User-pasted material, current draft text, failed drafts, and visible revision discussion are `QuarantineContext`: they may drive current-chapter repair, trial prose, or user-requested rewrites, but they must not become durable canon until the user uploads an approved chapter.

The app may also provide the latest one to three approved full chapters as `StyleContext`, but only under a hard budget and only for:

- prose voice,
- paragraph rhythm,
- opening format,
- immediate scene handoff,
- current character tone continuity.

These samples must not replace `OperationPackage` for official continuity, must not become full-book memory, and must not be treated as direct access to `DossierStore`.

## 5. ChapterBriefDraft Contract

```yaml
type: ChapterBriefDraft
chapter_label: string | null
one_sentence_goal: string
core_content: string
characters:
  s_core: string[]
  a_major: string[]
  b_supporting: string[]
  c_background: string[]
required_changes:
  protagonist: string | null
  other_characters: string | null
  politics_or_society: string | null
ending_requirement: string
genre_requirements:
  chapter_payoff: string
  reader_satisfaction_beat: string | null
  chapter_hook: string | null
brief_constraints:
  material_constraints: string[]
  institutional_constraints: string[]
  historical_anchors: string[]
  execution_chain: string[]
  limited_payoff: string | null
  aftermath_risks: string[]
strategist_assessment:
  chapter_function: pressure | breakthrough | turn | conceal | resolve | setup | mixed
  risks: string[]
  suggested_additions: string[]
pending_user_action:
  - push
  - edit
  - ask_clarifying_questions
  - regenerate
  - cancel
```

## 6. ConfirmedChapterBrief Contract

```yaml
type: ConfirmedChapterBrief
chapter_label: string | null
user_intent: string
one_sentence_goal: string
core_content: string
characters:
  s_core: string[]
  a_major: string[]
  b_supporting: string[]
  c_background: string[]
required_changes: string[]
ending_requirement: string
genre_requirements:
  chapter_payoff: string
  reader_satisfaction_beat: string | null
  chapter_hook: string | null
brief_constraints:
  material_constraints: string[]
  institutional_constraints: string[]
  historical_anchors: string[]
  execution_chain: string[]
  limited_payoff: string | null
  aftermath_risks: string[]
retrieval_focus:
  characters: string[]
  plot_threads: string[]
  world_rules: string[]
  style_requirements: string[]
risk_flags: string[]
```

## 7. OperationPackage Contract

`OperationPackage` is the structured dynamic context sent to `WriterAgent` for official mainline chapter drafting.

```yaml
type: OperationPackage
confirmed_brief: ConfirmedChapterBrief
current_story_position:
  chapter_id: string | null
  time: string | null
  location: string | null
  previous_chapter_state: string
must_obey_canon:
  - canon_id: string
    content: string
    evidence_refs: string[]
character_states:
  - character: string
    weight: S | A | B | C
    current_state: string
    relationship_to_scene: string
    voice_or_behavior_notes: string
relationship_map: string[]
relevant_evidence:
  - chunk_id: string
    excerpt: string
    usage_note: string
historical_constraints:
  - ym: string
    event: string
    certainty: string
    source: string
    source_urls: string[]
    use: string
open_threads: string[]
constraints_and_taboos: string[]
reusable_details: string[]
archivist_audit:
  fact_card_refs: string[]
  continuity_risks: string[]
  open_pressure: string[]
  material_ledger: string[]
  institution_ledger: string[]
genre_execution:
  chapter_payoff: string
  reader_satisfaction_beat: string | null
  chapter_hook: string | null
  implementation_costs: string[]
style_and_output_requirements:
  target_length: "4000-6000 Chinese characters"
  output_mode: "prose_only"
  style_notes: string[]
```

`WriterAgent` must treat `style_and_output_requirements` as an output contract:

- `target_length` is a lower-bound quality gate for official full-chapter output, not a suggestion.
- Output below 4000 Chinese characters is an incomplete official chapter unless the user explicitly requested a shorter form such as trial prose, a scene, a paragraph, or a local rewrite.
- The chapter opening must preserve the recent approved manuscript's historical-time/place opening convention when present.
- Paragraph layout must preserve the recent approved manuscript's short-paragraph rhythm.
- `DraftChapter` must contain final prose only, with no process notes, summaries, headings, markdown fences, or revision explanations.
- Writer repair must also reject shallow drafts that lack material predicament, institutional pressure, character pressure, execution chain, limited payoff, or aftermath.
- After repair, WriterAgent must run a second-pass validation. Remaining failures are logged as warnings so the system does not silently treat a thin repaired draft as clean.

## 8. ConflictReport Contract

```yaml
type: ConflictReport
conflict_type: canon | timeline | character_state | relationship | world_rule | technology | style | insufficient_context | historical | material | institution
severity: blocking | warning
summary: string
old_canon_evidence: string[]
new_input: string
minimal_fix: string
requires_user_decision: boolean
```

`ConflictReport` is emitted only when 蒋长史 finds a material mismatch or a thin package that could mislead the next agent. Timeline mismatches are `blocking`; missing material, institution, history, character-state, or technology support is normally `warning`.

## 9. Draft And Finalization Rules

Draft phase:

- Failed drafts may stay in the current chapter workspace.
- Revision notes may accumulate during the same chapter.
- The active chapter context may temporarily grow during revision.
- User revision discussion, trial writing, rewriting, expansion, and polishing happen in `WriterPanel`.

Finalization phase:

- User triggers finalization by uploading the full approved chapter from `WriterPanel`.
- The app saves `ApprovedChapter` to the approved chapter cache folder.
- Only the saved `ApprovedChapter` enters `DossierStore`.
- Failed drafts must not enter `DossierStore`.
- Failed drafts must not enter the next chapter context.
- Temporary discussion and temporary packages must be cleared after ingestion.
- The next chapter starts from a clean `OperationPackage`.

Hard rule: drafts may accumulate before approval; all failed draft context is cleared after approval.

## 10. Normal User Visibility

The application normally exposes:

- `ChapterBriefDraft` for user approval.
- `DraftChapter` prose.
- `ConflictReport` only when needed.

The application normally hides:

- raw retrieval logs,
- embedding details,
- internal canon extraction notes,
- `IngestionRecord`, unless requested or needed for a conflict.
