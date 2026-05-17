# App Layout Specification

This document defines the primary workspace layout for 墨塔AI, the future local writing app for 《文定书院》.

## 1. Primary Layout

Stable name: `ThreePaneWorkspace`.

Panel order:

```text
Left:   诸葛军师 / StrategistPanel
Center: 关将军 / WriterPanel
Right:  蒋长史 / ArchivistPanel
```

Rationale:

- The left panel owns intent normalization and brief confirmation.
- The center panel owns prose drafting and revision, so it gets the main visual focus.
- The right panel owns dossier context, retrieval, operation-package handling, conflicts, and ingestion. It is a processing/status panel, not a chat panel.

## 2. Panel Responsibilities

### StrategistPanel

Owner: 诸葛军师 (`StrategistAgent`)

Interaction model: chat-style information stream.

Primary user tasks:

- enter natural chapter intent,
- view `ChapterBriefDraft`,
- edit or confirm the brief,
- trigger `push` to 蒋长史,
- answer high-impact clarification questions.

Recommended controls:

- intent input editor,
- brief draft card,
- action buttons: `push`, `edit`, `ask`, `regenerate`, `cancel`,
- chapter function selector: `pressure`, `breakthrough`, `turn`, `conceal`, `resolve`, `setup`, `mixed`.

### WriterPanel

Owner: 关将军 (`WriterAgent`)

Interaction model: chat-style writing room focused on prose drafts, craft discussion, trial writing, and revision instructions.

Primary user tasks:

- view generated prose,
- ask 关将军 to discuss craft or diagnose supplied text,
- request trial prose, expansion, polishing, or local rewrites,
- request current-chapter revision,
- compare draft versions,
- approve final draft,
- inspect only necessary writer exceptions.

Recommended controls:

- draft editor / reader,
- revision instruction input,
- draft version selector,
- approve final button,
- word/character count,
- current lifecycle state indicator.

Default focus:

- `WriterPanel` is the visual center of the app.
- The app should not force the user to inspect context logs during normal drafting.

### ArchivistPanel

Owner: 蒋长史 (`ArchivistAgent`)

Interaction model: non-chat processing panel.

Primary user tasks:

- view generated `OperationPackage` when needed,
- view `ConflictReport`,
- inspect retrieval summaries,
- view ingestion status after approval,
- manually review dossier items only when requested.
- send `OperationPackage` to `WriterPanel`.

Recommended controls:

- package summary,
- conflict alerts,
- retrieval source list,
- canon state summary,
- ingestion status,
- send package button,
- hidden/debug detail toggle.

Default visibility:

- Show concise status and blocking conflicts.
- Hide raw retrieval logs, embeddings, and long canon extraction notes unless requested.
- Do not render as a conversational assistant unless the user opens a diagnostic/debug view.

## 3. Suggested Dimensions

Desktop default:

```text
StrategistPanel: 38-42% of main workspace
WriterPanel:     42-46% of main workspace
ArchivistPanel:  14-20% of main workspace
```

All panels should be horizontally resizable.

Minimum usable widths:

- `StrategistPanel`: 320 px
- `WriterPanel`: 560 px
- `ArchivistPanel`: 280 px

If screen width is insufficient:

- keep `WriterPanel` visible,
- collapse `ArchivistPanel` first,
- collapse `StrategistPanel` second,
- provide keyboard shortcuts or tabs to restore panels.

## 3.1 Archivist Collapse Control

`ArchivistPanel` must have a top-right collapse control.

Behavior:

- The collapse control hides `ArchivistPanel`.
- Collapsing `ArchivistPanel` gives the freed width to `WriterPanel` first.
- `StrategistPanel` width should remain stable when possible.
- A restore control must remain visible at the right edge.
- Restore returns `ArchivistPanel` to its previous width.
- Collapse state should persist per workspace session.

Recommended states:

```text
archivist_visible
archivist_collapsed
```

Recommended interactions:

- click collapse button,
- keyboard shortcut,
- draggable divider double-click.

## 4. Workflow Mapping

```text
StrategistPanel
  User intent -> ChapterBriefDraft -> ConfirmedChapterBrief

ArchivistPanel
  ConfirmedChapterBrief -> OperationPackage -> ConflictReport if needed

WriterPanel
  OperationPackage / user-supplied material -> DraftChapter or trial prose -> revision or approval

ArchivistPanel
  ApprovedChapter -> IngestionRecord -> FinalizationCleanup
```

## 5. Interaction Rules

- `StrategistPanel` can dispatch `ConfirmedChapterBrief` to `ArchivistPanel`.
- `ArchivistPanel` can dispatch `OperationPackage` to `WriterPanel`.
- `WriterPanel` can send `DraftChapter` to `ArchivistPanel` for validation or ingestion.
- User-issued instructions are accepted only in `StrategistPanel` and `WriterPanel` during normal operation.
- `ArchivistPanel` runs automatically after `StrategistPanel` dispatches a confirmed brief.
- After `OperationPackage` is generated, `ArchivistPanel` automatically sends it to `WriterPanel`.
- `WriterPanel` starts official mainline drafting after receiving `OperationPackage`; no user instruction to `ArchivistPanel` is required.
- `WriterPanel` may also answer, trial-write, rewrite, expand, polish, or repair from user-supplied/current material without waiting for a new `OperationPackage`.
- `WriterPanel` must not directly query `DossierStore`.
- `StrategistPanel` must not directly query full manuscript context.
- `ArchivistPanel` must not rewrite prose.
- `ArchivistPanel` must not accept normal free-form chat as its primary interaction mode.

## 6. State Indicators

The app should show one current chapter lifecycle state:

- `idea`
- `brief_draft`
- `brief_confirmed`
- `operation_packaged`
- `drafting`
- `draft_review`
- `approved`
- `ingested`
- `cleanup_complete`

The state indicator should be visible near the center panel because the prose workflow is the user's main focus.

## 7. Draft Version Handling

During draft phase:

- `WriterPanel` may keep multiple failed drafts for current-chapter revision.
- failed drafts may be visible in a local version selector.
- failed drafts may inform current-chapter revision.
- user and `WriterAgent` can discuss revisions, trial write, rewrite, expand, and polish in `WriterPanel`.

After approval:

- only the approved draft is sent to `DossierStore`,
- failed drafts are removed from next-chapter context,
- temporary package and revision discussion are cleared according to `FinalizationCleanup`.

## 7.1 Chapter Upload And Cache

The user finalizes a chapter by issuing an upload action from `WriterPanel`.

Recommended display label: `上传全章节`.

Behavior:

- The current complete chapter text becomes `ApprovedChapter`.
- The app writes the full chapter to a cache folder as Markdown or plain text.
- The app then sends `ApprovedChapter` metadata to `ArchivistPanel` for ingestion.
- `ArchivistPanel` updates `DossierStore` from the saved approved chapter.
- `FinalizationCleanup` runs after successful save and ingestion.

Recommended cache path:

```text
墨塔AI/
  projects/
    wending-shuyuan/
      chapters/
        approved/
          CH057.md
```

Minimum saved file metadata:

```yaml
chapter_id: string
source_title: string
approved_at: string
brief_id: string | null
operation_package_id: string | null
draft_version: string | null
```

File format rules:

- Use Markdown by default.
- Plain text is acceptable if the user chooses.
- Preserve the exact approved chapter body.
- Do not save failed drafts into `approved-chapters`.

## 8. User Experience Priority

The workspace should optimize for daily writing flow:

1. easy intent entry,
2. low-friction brief confirmation,
3. prose-first reading and revision,
4. conflict visibility only when necessary,
5. strict cleanup after finalization.
