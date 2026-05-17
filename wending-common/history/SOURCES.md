# Chongzhen History Source Policy

This folder supports `HistoricalWindowContext`, the small Ming-history window that 蒋长史 gives 诸葛军师 only when a chapter discussion mentions a 崇祯 year or month.

## Source Hierarchy

1. **Chronicle / primary-adjacent records**: `明实录` where available, and for 崇祯朝 especially `崇祯长编` / `崇祯实录`.
   - Note: the standard official `明实录` sequence effectively ends before 崇祯朝; 崇祯 material must be handled as supplement/long compilation, not silently treated as the same official layer.
   - Public references:
     - Wikisource `明实录`: https://zh.wikisource.org/zh-hans/明實錄
     - CText `崇祯长编`: https://ctext.org/wiki.pl?chapter=511975&if=gb
2. **Official dynastic history**: `明史`, especially `庄烈帝本纪` and relevant biographies.
   - Public references:
     - `明史`卷23《庄烈帝本纪一》: https://zh.wikisource.org/zh-hans/明史/卷23
     - `明史`卷24《庄烈帝本纪二》: https://zh.wikisource.org/zh-hans/明史/卷24
3. **Late Ming / early Qing narrative histories**: `国榷`, `明季北略`, `烈皇小识`, local gazetteers, and biographies.
   - Use these for texture, motive, local sequence, and atmosphere.
   - Mark as `medium` unless cross-checked against chronicle or official-history records.

## Timeline Row Rules

- Every row must cite title, volume or section, and a stable URL when available.
- Every row must carry `source_grade`:
  - `primary`: chronicle / primary-adjacent record such as `崇祯长编` or `崇祯实录` when used directly.
  - `official_history`: `明史` 本纪/列传 without an additional chronicle witness.
  - `cross_checked`: two source layers agree, such as `明史` + `崇祯长编`, or Ming/Qing records cross-check a border event.
  - `secondary`: narrative history, gazetteer, or later synthesis not yet cross-checked.
- Medium-certainty rows must set `needs_review: true`. Use `conflict_note` for date ambiguity, source disagreement, or “pressure-only” yearly/monthly summaries.
- Prefer month-level pressure over fake precision. If only the year is certain, use `崇祯X年` rather than inventing a month.
- Keep `event` short enough for prompt use. Put writing application in `use`, not in the fact field.
- If sources disagree, write the cautious shared fact and put the disagreement in `source_note`.
- Approved novel canon and explicit user decision override external history, but the strategist should name the divergence when useful.
