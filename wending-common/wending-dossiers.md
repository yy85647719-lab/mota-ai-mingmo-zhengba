# DossierStore Specification

`DossierStore` is the dynamic memory system for 《文定书院》. It is owned by 蒋长史 (`ArchivistAgent`).

It stores book-specific canon. It does not store general writing craft.

## 1. Authority

- User decisions override all stored data.
- Approved prose overrides model inference.
- Only user-approved final prose can be ingested as canon.
- Failed drafts, abandoned ideas, and temporary revision discussion must not be ingested.
- Every durable canon claim should reference source evidence when possible.

## 2. Store Architecture

`DossierStore` contains two primary stores:

- `EvidenceStore`: source manuscript chunks and retrieval metadata.
- `CanonStore`: extracted and approved continuity state.

Runtime model calls must not read these stores by ad hoc concatenation. They must receive a budgeted `ContextPack`:

- `StrategistContextPack`: compact story outline, latest one approved chapter, current working state, optional historical window.
- `ArchivistContextPack`: confirmed brief, relevant fact cards, evidence excerpts, canon state digest, historical constraints, style memory.
- `WriterContextPack`: operation package, ArsenalKB, bounded style samples from the latest one to three approved chapters, current-chapter quarantine state.

Each pack records source paths, character budgets, clipping warnings, and section categories in `logs/context-packs/`.

## 3. EvidenceStore

Purpose: retrieve source wording, scene details, dialogue texture, character behavior, and prior context.

Recommended chunking:

- 800-1500 Chinese characters per chunk.
- Preserve chapter boundaries.
- Prefer scene boundaries.
- Do not split a compact power confrontation or long dialogue if it harms reuse.

`EvidenceChunk` schema:

```json
{
  "chunk_id": "CH001-003",
  "chapter_id": "CH001",
  "source_title": "第一章 贡院里的市委书记",
  "source_file": "E:/文定书院/文定书院1-20.txt",
  "text": "...",
  "time_label": "崇祯三年八月十五",
  "locations": ["武昌贡院"],
  "characters": ["胡维实"],
  "plot_threads": ["乡试翻盘", "经世致用"],
  "keywords": ["贡院", "科举", "洗心", "退藏于密"],
  "embedding_id": null
}
```

## 4. CanonStore

Purpose: track confirmed book state.

Recommended collections:

- `chapters`
- `characters`
- `relationships`
- `plot_threads`
- `timeline`
- `world_rules`
- `style_memory`
- `chapter_fact_cards`
- `strategist_outline`

Common `CanonRecord` schema:

```json
{
  "id": "canon_character_huweishi_state_0001",
  "record_type": "character_state",
  "content": "...",
  "status": "confirmed",
  "source_chapters": ["CH056"],
  "evidence_chunk_ids": ["CH056-004"],
  "last_updated": "YYYY-MM-DD",
  "notes": ""
}
```

Allowed `status` values:

- `confirmed`: derived from approved prose or explicit user decision.
- `inferred`: model inference that should not override confirmed data.
- `needs_review`: requires user or Strategist review.
- `deprecated`: replaced by later user decision or revised canon.

## 4.1 ChapterFactCard

`ChapterFactCard` is the compressed, evidence-linked fact layer maintained by 蒋长史 for every approved chapter.

Default artifact:

```text
dossier/fact-cards/CH001.json
dossier/indexes/chapter-fact-cards.json
```

Purpose:

- preserve chapter-level facts without sending raw full chapters,
- give 诸葛军师 stable global continuity signals,
- give 蒋长史 a lightweight audit layer before `OperationPackage`,
- keep material and institutional variables visible across chapters.

Schema:

```yaml
type: ChapterFactCard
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
quality_status:
  completeness: number
  missing: string[]
  status: ok | needs_review
```

Rules:

- Derive only from approved prose or approved import artifacts.
- Keep signals short and traceable to `evidence_ref`.
- Treat rule-extracted signals as audit aids, not higher authority than approved prose.
- Do not store general writing craft here.
- Rebuild after import and after approved chapter ingestion.
- If time, location, or core event is missing, mark the card `needs_review`.
- `needs_review` cards can still be retrieved as evidence hints, but lower priority than complete cards.
- The UI may expose compact quality metadata for the latest fact card: count, completeness percentage, and missing signal classes. It must not expose raw full-chapter text as a workaround.
- Old imported chapters may be improved later with `npm run enhance:fact-cards`, which model-refines existing fact cards from approved chapter text and then rebuilds indexes. If the model is unavailable, existing rule cards remain valid.

## 4.2 CharacterState, PlotThread, Timeline

These canon layers are regenerated from approved chapters and fact cards. They are not creative suggestions.

`character-states.json` tracks the latest known state per important character:

```yaml
record_type: character_state
character: string
current_state: string
source_chapters: string[]
evidence_refs: string[]
status: confirmed | needs_review
```

`plot-threads.json` tracks open long-running pressures:

```yaml
record_type: plot_thread
title: string
status: open | resolved | needs_review
source_chapters: string[]
evidence_refs: string[]
last_signal: string
```

`timeline.json` tracks chapter order, time, place, and core event:

```yaml
record_type: timeline
chapter_id: string
time_signal: string | null
location_signal: string | null
core_event: string
evidence_refs: string[]
status: confirmed | needs_review
```

## 5. Initial Import

Default source files:

- `E:/文定书院/文定书院1-20.txt`
- `E:/文定书院/文定书院20-40.txt`
- `E:/文定书院/文定书院40-54.txt`

Import rules:

- Read as UTF-8.
- Detect chapter headings automatically.
- Assign internal sequential IDs: `CH001`, `CH002`, `CH003`, etc.
- Preserve original heading as `source_title`.
- Preserve file path as `source_file`.
- Do not modify source manuscripts.
- Handle duplicate headings, continuation headings, and numbering inconsistencies through internal IDs.

Initial extraction targets:

- chapter summary,
- time and location,
- appearing characters,
- major events,
- irreversible state changes,
- character status,
- relationship changes,
- open plot threads,
- world rules and constraints,
- style samples and taboo patterns.

## 6. Retrieval Weighting

Character weights:

- `S`: core chapter character. Retrieve current state, recent appearance, major decisions, active goals, relationship state, constraints, and source evidence.
- `A`: major character. Retrieve role, stance, relationship to `S` characters, recent relevant events, and behavior notes.
- `B`: supporting character. Retrieve identity, relationship, behavior notes, and any explicit prior facts.
- `C`: background person or group. Retrieve social function, institutional position, and atmosphere only.

Plot thread weights:

- `S`: directly advanced in the chapter.
- `A`: touched or pressured but not resolved.
- `B`: background context only.

Default retrieval budget:

- `S` character: 3-5 canon records, 2-4 evidence chunks.
- `A` character: 2-3 canon records, 1-2 evidence chunks.
- `B` character: 1 canon record, optional evidence chunk.
- `S` plot thread: 3-5 records.
- `A` plot thread: 1-3 records.
- `B` plot thread: mention only.
- style samples: 2-3 chunks.
- world constraints: chapter-relevant only.

Implementation note:

- retrieval is hybrid and local: chapter summaries, `ChapterFactCard` signals, recency, known character names, and small semantic term groups all contribute to score;
- it should not become default full-manuscript retrieval for 诸葛军师;
- expanded term groups may connect nearby concepts such as `崇祯/朱由检/皇帝`, `登莱/孔有德/孙元化`, `银/饷/户部`, or `火器/工匠/试炮`.

## 7. OperationPackage Generation

Input: `ConfirmedChapterBrief`.

Process:

1. Parse character weights and plot-thread weights.
2. Query `CanonStore` for current state.
3. Query `EvidenceStore` for relevant source chunks.
4. Add keyword retrieval for names, places, institutions, and historical terms.
5. Deduplicate and compress.
6. Emit `OperationPackage`.

The package must be sufficient for `WriterAgent` to draft without direct access to `DossierStore`.

`OperationPackage` must carry source-linked evidence. If a package uses old information, the source should be visible through `chapter_id`, `fact_card_refs`, `evidence_ref`, or excerpt metadata such as `chapters/approved/CH059.md`.

The writer may receive recent chapter samples as style context, but these are separate from the package and must remain bounded.

## 7.1 StrategistOutlineContext Maintenance

`StrategistOutlineContext` is a durable, compressed outline maintained by 蒋长史 for 诸葛军师.

Default artifact:

```text
dossier/indexes/strategist-outline.md
```

Purpose:

- give 诸葛军师 global awareness of completed chapters,
- preserve chapter-level continuity, open pressure, foreshadowing, and next-chapter attention,
- replace the old default habit of sending the latest three full chapters to 诸葛军师.

Default generation:

- rebuild after initial manuscript import,
- rebuild after every `ApprovedChapter` ingestion,
- derive first version from `chapter-fact-cards.json`, `chapter-summaries.json`, approved chapter metadata, opening/ending signals, detected characters, and keyword samples,
- do not call an additional model in the MVP.

Hard boundaries:

- 蒋长史 maintains compressed facts and signals, not creative strategy.
- 诸葛军师 uses this outline for advice and `ChapterBriefDraft`.
- 关将军 should not use this outline as prose context unless a future explicit workflow says so.

## 7.1.1 ArchivistAuditContext

`ArchivistAuditContext` is generated by 蒋长史 from relevant `ChapterFactCard` records before an `OperationPackage` is created.

It should contain:

- `fact_card_refs`
- `continuity_risks`
- `open_pressure`
- `material_ledger`
- `institution_ledger`

It is not creative strategy. It is a packaging audit: what the writer must not contradict, what pressures remain open, what money/grain/people/material constraints exist, and what institutional permissions or limits matter.

## 7.1.2 Package Quality Gate

Before emitting `OperationPackage`, 蒋长史 must check the brief against the audit layer:

- if the brief touches court, office, imperial command, exam, gentry, or bureaucracy, the package must contain institutional constraints or an insufficiency warning;
- if the brief touches money, grain, salt, tax, ship, firearms, craftsmen, technology, agriculture, or logistics, the package must contain material constraints or an insufficiency warning;
- if the brief touches clearly historical institutions or procedures such as 科举, 官场, 礼制, 军制, 驿站, 钱粮, or local governance, the package must also contain historical constraints or an insufficiency warning; do not let the writer improvise obviously impossible Ming workflows;
- if the brief contains a 崇祯年月 or explicit historical event, the package must contain `historical_constraints` or warn that no historical row was found and no event may be invented;
- warnings go into `constraints_and_taboos`, not into visible prose.

The gate does not block drafting in MVP; it makes thin packaging explicit.

## 7.2 HistoricalWindowContext

`HistoricalWindowContext` is a small, on-demand Ming-history window provided by 蒋长史 to 诸葛军师.

Static source:

```text
wending-common/history/chongzhen-timeline.jsonl
wending-common/history/SOURCES.md
```

Rules:

- Do not load the whole timeline into the default spec bundle.
- When current discussion, brief, or chapter context contains a 崇祯 year/month signal, retrieve only the matched month and nearby records.
- Keep the injected window small, normally under 5 records.
- Each record should include time, event, actors, places, certainty, source, source URL when available, `source_grade`, `needs_review`, optional `conflict_note`, and usable chapter variable.
- 诸葛军师 may use it for historically grounded suggestions, but must not force history into the chapter.
- If 诸葛军师 adopts a historical anchor into the brief, 蒋长史 should copy the matched records into `OperationPackage.historical_constraints`.
- If it conflicts with approved canon or user intent, canon and user decision win.
- If no matching record is provided, 诸葛军师 must not invent a Ming-history event.
- 崇祯朝资料 must be cited carefully: standard `明实录` does not cover 崇祯 as a normal official reign record, so rows should prefer `崇祯长编` / `崇祯实录` supplements, `明史`本纪/列传, and cross-checked late-Ming records with explicit source notes.
- `source_grade` values are `primary`, `official_history`, `cross_checked`, or `secondary`. Medium-certainty or source-disputed rows should set `needs_review: true` and explain the caution in `conflict_note`.

## 8. Ingestion

Only ingest after user approval.

`IngestionRecord` schema:

```yaml
type: IngestionRecord
chapter_id: string
source_title: string
summary: string
new_canon: string[]
character_state_updates: string[]
relationship_updates: string[]
plot_thread_updates:
  new: string[]
  advanced: string[]
  resolved: string[]
timeline_updates: string[]
style_memory_updates: string[]
future_attention: string[]
```

Default visibility: hidden. Show only on user request or conflict.
