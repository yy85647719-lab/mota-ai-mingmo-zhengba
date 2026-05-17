# Contributor Notes

This repository contains a local-first Electron writing application. Keep changes focused, reproducible, and safe for public source control.

## Development

- Use `npm install` to install dependencies.
- Use `npm run dev` for local desktop development.
- Use `npm run build` before publishing code changes.
- Use `npm run verify` for broader smoke and model-client checks when touching workflow logic.

## Secrets And Local Data

- Never commit API keys, `.env` files, generated workspaces, user manuscripts, or packaged release artifacts.
- Runtime API keys must come from the app settings or the user's environment, such as `OPENAI_API_KEY`.
- Generated directories such as `node_modules/`, `out/`, `dist/`, and `release/` must stay ignored.

## Product Principles

- The app is local-first. Do not introduce hosted SaaS assumptions unless the product direction changes.
- Preserve the three-role workflow: 诸葛军师 organizes intent, 蒋长史 handles context and continuity, 关将军 writes and revises prose.
- 关将军 should support real creative iteration: discussion, trial writing, rewriting, expansion, polishing, and replacement output after the author is satisfied.
- 蒋长史 should remain mostly automatic and expose simple work status instead of requiring users to manage internal ledgers.

## Code Style

- Prefer existing local patterns over new abstractions.
- Keep UI changes consistent with the current desktop workbench design.
- Keep model provider code compatible with OpenAI-compatible endpoints unless a provider-specific branch already exists.
