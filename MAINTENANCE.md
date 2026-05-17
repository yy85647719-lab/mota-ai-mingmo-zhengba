# Maintenance Notes

Last reviewed: 2026-05-17

## Pruned Surface Area

The renderer preload API intentionally exposes only the calls used by the desktop workflow:

- app status and model connection settings
- streamed strategist/writer chat
- brief confirmation
- operation package generation
- streamed draft generation
- chapter approval
- workspace opening

Removed renderer-facing APIs that had no caller in the app:

- non-streaming agent chat
- non-streaming draft generation
- one-shot brief generation
- manuscript import
- context visualization
- manual decision ledger mutation
- maintenance actions for index rebuild and fact-card enhancement

Maintenance and import behavior remains available through scripts and `WorkspaceService`; it is not exposed to the renderer until there is product UI for it.

## Provider Configuration

Provider labels, default base URLs, default models, and UI hints live in `src/shared/modelProviders.ts`.
The Electron main process, renderer settings dialog, and model client all read from this registry so provider defaults do not drift.

## Local Packaging

The product direction is local desktop distribution. Windows zipped directory packaging is configured through `electron-builder` plus `scripts/package-windows-zip.ps1`:

```powershell
npm run dist
```

Build artifacts are written to `release/` and are intentionally ignored by git. The default artifact is `MotaAI-Wending-<version>-x64.zip`, containing `win-unpacked/墨塔AI.exe`.

The optional `npm run dist:portable` target builds a single-file portable executable, but it may download Electron Builder's Windows resource/signing helper from GitHub on first use. Use `npm run dist` for restricted networks.

The package includes `wending-common/` and the three `wending-*` agent spec folders as extra resources so packaged builds can still construct ContextPacks without relying on the source tree.

The launcher scripts first look for the newest `release/MotaAI-Wending-*.exe`, then for `release/win-unpacked/墨塔AI.exe`. If neither exists, they fall back to `npm run dev`.

The model client has a no-network behavior test for URL construction, request payload shape, model alias parsing, reasoning effort parsing, and stream delta extraction:

```powershell
npm run test:model-client
```

The workspace state smoke test verifies current-chapter recovery data and decision-ledger status changes through `WorkspaceService`:

```powershell
npm run smoke:state
```

API keys saved from the settings dialog are encrypted with Electron `safeStorage` when available. If the host cannot encrypt, the app falls back to the previous plain local file format and marks the storage mode in the settings dialog. The dialog also exposes a clear action for saved local keys; environment keys from `OPENAI_API_KEY` are never removed by the app.

When the renderer is opened in a plain browser without the Electron preload API, it shows a read-only desktop-app fallback instead of calling IPC. Narrow viewports switch from the three-column workbench to a stacked layout so localhost previews do not horizontally overflow.

Manuscript import can use either default local paths or explicit CLI arguments:

```powershell
npm run import:manuscript
npm run import:manuscript -- "E:\path\part-1.txt" "E:\path\part-2.txt"
```

## Verified Cleanup

Cleared generated runtime files that are safe to rebuild:

- `MotaAIWorkspace/projects/wending-shuyuan/cache/retrieval/*`
- `MotaAIWorkspace/projects/wending-shuyuan/logs/context-packs/*`

Preserved durable writing data:

- approved chapters
- dossier canon and indexes
- chapter fact cards
- imported manuscript source files
- ingestion and agent logs

## Verification Commands

```powershell
npm run verify
```

`npm run verify` expands to:

```powershell
npm run typecheck
npx tsc --noEmit --noUnusedLocals --noUnusedParameters --pretty false
npm run test:model-client
npm run smoke:writer-intent
npm run smoke:state
npm run smoke:context
npm run smoke:workflow
npm run build
npm audit --omit=dev
```

## Remaining Known Risk

Full `npm audit` still reports dev-only advisories for Electron/Vite tooling that require breaking major upgrades. Production dependency audit is clean.
