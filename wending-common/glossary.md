# Glossary

This file defines canonical terms for the app specification. Chinese role names are temporary product names and can be replaced with English names later.

## Term Migration Policy

- Every persistent product concept must have one stable English anchor.
- Use stable English anchors in schemas, filenames, APIs, database fields, and app state.
- Chinese names may be used as display labels during prototyping.
- Do not create multiple English aliases for the same concept.
- When finalizing the app in English, replace display labels only; keep stable anchors unchanged.

## Roles

| Current Name | Stable Role ID | Responsibility |
| --- | --- | --- |
| 诸葛军师 | `StrategistAgent` | Normalize user intent into `ChapterBrief`; ask only high-impact clarification questions. |
| 蒋长史 | `ArchivistAgent` | Own `DossierStore`; retrieve context; validate canon; produce `OperationPackage`; ingest approved chapters. |
| 关将军 | `WriterAgent` | Produce chapter prose from `OperationPackage` using `ArsenalKB`. |

## Data Stores

| Term | Stable Name | Owner | Purpose |
| --- | --- | --- | --- |
| 文定案牍 | `DossierStore` | `ArchivistAgent` | Dynamic book memory and canon. |
| 证据库 | `EvidenceStore` | `ArchivistAgent` | Source text chunks and retrieval metadata. |
| Canon 库 | `CanonStore` | `ArchivistAgent` | Confirmed facts and continuity state. |
| 关将军武库 | `ArsenalKB` | `WriterAgent` | Static craft, domain, style, and protagonist capability knowledge. |

## Application And Storage

| Term | Stable Name | Meaning |
| --- | --- | --- |
| 墨塔AI | `MotaAI` | The local writing application. |
| 墨塔AI应用文件夹 | `MotaAIWorkspace` | Root folder containing all app-managed project data, caches, dossiers, logs, and exports. |
| 文定书院项目文件夹 | `WendingProjectWorkspace` | Project folder for 《文定书院》 under `MotaAIWorkspace`. |

## Workflow Objects

| Term | Stable Name | Producer | Consumer |
| --- | --- | --- | --- |
| 单章 brief | `ChapterBrief` | `StrategistAgent` | Workflow umbrella term for draft and confirmed chapter intent. |
| 单章 brief 草案 | `ChapterBriefDraft` | `StrategistAgent` | User |
| 确认版 brief | `ConfirmedChapterBrief` | User / `StrategistAgent` | `ArchivistAgent` |
| 关将军作战包 | `OperationPackage` | `ArchivistAgent` | `WriterAgent` |
| 正文草稿 | `DraftChapter` | `WriterAgent` | User / `ArchivistAgent` |
| 定稿正文 | `ApprovedChapter` | User | `ArchivistAgent` |
| 上传全章节 | `UploadApprovedChapter` | User / `WriterPanel` | App storage / `ArchivistAgent` |
| 写后入库记录 | `IngestionRecord` | `ArchivistAgent` | `DossierStore` |
| 冲突提示 | `ConflictReport` | `ArchivistAgent` | User / `StrategistAgent` |

## Writing And Genre Concepts

| Term | Stable Name | Meaning |
| --- | --- | --- |
| 网文章节回报 | `ChapterPayoff` | The concrete reward a reader receives in a chapter: new pressure, new relationship, new information, new reversal, or new consequence. |
| 爽点 | `ReaderSatisfactionBeat` | A satisfying beat produced by competence, reversal, exposure, pressure release, or strategic victory. It must carry cost and consequence. |
| 钩子 | `ChapterHook` | A chapter-end or scene-end reason for the reader to continue. |
| 压迫感 | `PressureField` | Sustained narrative pressure from institution, scarcity, hierarchy, danger, or irreversible consequence. |
| 暗线 | `HiddenThread` | A plot thread not fully visible to all characters or readers yet. |
| 伏笔 | `SetupAndPayoff` | A planted detail or promise that must later be advanced or resolved. |
| 历史穿越网文 | `HistoricalTransmigrationWebNovel` | Serial web fiction combining historical setting, protagonist displacement, modern competence, reader payoff, and long-form continuity. |
| 主角能力边界 | `ProtagonistCapabilityBoundary` | The hard limit on what the protagonist can plausibly know or do. |
| 技术落地成本 | `ImplementationCost` | Materials, craftsmen, capital, authority, trial error, secrecy, scaling, and political consequence needed to implement a modern idea. |

## Lifecycle States

| State | Meaning |
| --- | --- |
| `idea` | User has provided natural chapter intent. |
| `brief_draft` | `StrategistAgent` has generated a draft brief. |
| `brief_confirmed` | User approved or edited the brief for dispatch. |
| `operation_packaged` | `ArchivistAgent` produced an `OperationPackage`. |
| `drafting` | `WriterAgent` is producing or revising prose. |
| `draft_review` | User is reviewing a chapter draft. |
| `approved` | User accepted a draft as final. |
| `ingested` | `ApprovedChapter` has been written into `DossierStore`. |
| `cleanup_complete` | Temporary draft context has been cleared. |
