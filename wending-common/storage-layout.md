# Storage Layout Specification

This document defines the local file storage layout for 墨塔AI.

All cache files, generated files, dossier files, logs, and app-managed chapter files must live under the 墨塔AI application workspace folder. The app should not scatter generated state outside this folder.

## 1. Root Folder

Stable name: `MotaAIWorkspace`.

Recommended default:

```text
墨塔AI/
```

The exact installation path can be user-selected, but all app-managed project state should remain under this root.

## 2. Project Folder

Each book project gets its own subfolder:

```text
墨塔AI/
  projects/
    wending-shuyuan/
```

`wending-shuyuan` is the stable project folder for 《文定书院》.

## 3. Recommended Directory Tree

```text
墨塔AI/
  projects/
    wending-shuyuan/
      briefs/
        drafts/
        confirmed/
      packages/
        operation-packages/
      chapters/
        drafts/
        approved/
      dossier/
        evidence/
        canon/
        fact-cards/
        indexes/
        style-memory/
      cache/
        embeddings/
        retrieval/
        model-responses/
      logs/
        app/
        agent/
        ingestion/
      exports/
```

## 4. Directory Responsibilities

### `briefs/`

Stores `ChapterBriefDraft` and `ConfirmedChapterBrief`.

- `drafts/`: brief drafts produced by 诸葛军师.
- `confirmed/`: user-approved briefs sent to 蒋长史.

### `packages/operation-packages/`

Stores `OperationPackage` files produced by 蒋长史.

These are transient per-chapter package artifacts but may be kept for debugging until finalization cleanup.

### `chapters/`

Stores chapter prose.

- `drafts/`: current-chapter draft versions and failed drafts.
- `approved/`: user-uploaded final chapters only.

Hard rule:

- Failed drafts must not be saved under `chapters/approved/`.
- Only user-approved full chapters may enter `chapters/approved/`.

### `dossier/`

Stores `DossierStore`.

- `evidence/`: source text chunks and evidence metadata.
- `canon/`: confirmed canon records.
- `fact-cards/`: one compressed `ChapterFactCard` per approved chapter.
- `indexes/`: retrieval and lookup indexes.
- `indexes/chapter-fact-cards.json`: compact index of all chapter fact cards.
- `indexes/strategist-outline.md`: Archivist-maintained completed-story outline consumed by StrategistAgent.
- `style-memory/`: durable style samples and taboo patterns.

### `reports/`

Stores generated review reports.

- `conflicts/`: latest `ConflictReport` batches from package generation. These warn about canon, timeline, material, institution, technology, or historical thin spots without deleting durable data.

### `cache/`

Stores generated cache data.

- `embeddings/`: embedding vectors or embedding cache metadata.
- `retrieval/`: retrieval results and temporary ranking cache.
- `model-responses/`: temporary model response cache when useful.

### `logs/`

Stores operational logs.

- `app/`: UI and application logs.
- `agent/`: agent dispatch and response metadata.
- `ingestion/`: ingestion and cleanup logs.

### `exports/`

Stores user-exported files. Exports are not the canonical source of truth unless explicitly re-imported.

## 5. Approved Chapter Save Rule

The `UploadApprovedChapter` action writes the complete approved chapter body to:

```text
墨塔AI/projects/wending-shuyuan/chapters/approved/CH057.md
```

Markdown is the default format. Plain text may be supported as a user option.

Minimum front matter:

```yaml
chapter_id: CH057
source_title: ""
approved_at: ""
brief_id: ""
operation_package_id: ""
draft_version: ""
```

## 6. Cleanup Rule

After approved chapter save and successful ingestion:

- keep the approved chapter file,
- keep the resulting dossier records,
- update the strategist outline context,
- remove or archive failed drafts from next-chapter context,
- remove transient operation packages from active context,
- clear temporary revision discussion state.

Cleanup should not delete durable logs unless the user explicitly configures log retention.
