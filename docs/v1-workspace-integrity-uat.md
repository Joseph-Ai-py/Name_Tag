# V1 workspace integration — draft QA gates

Base: 6b13db6. Use a separate branch. Do not merge until CI and UAT are recorded.

1. /generate: create brand, generate and partially answer interview; reload. Confirm brand, current step and answers survive. Confirm saved page IDs and values persist.
2. Edit a string field, generate a candidate without applying it, verify unchanged original, then apply. Check other fields and dependent-page review marks.
3. Add an actual source URL, publisher, excerpt, and revised claim; approve. Confirm ID and claim in the exported JSON and PDF appendix. This is manually supplied evidence, not automated web research.
4. Export ZIP; verify SHA-256 values from manifest and normalized pages in JSON. Inspect PDF pages including 09, check clipping, missing content, and reference appendix.
5. Negative tests: mismatch cover brand, stale approved claim, missing required keys, missing calculated values, corrupt storage, quota, stale tabs, different brands. Record failures. These are release blockers, not claimed solved.

Scope limitations: browser-local single workspace only; no account/brand list, cross-tab conflict protection, draft import, nested fields, true field-specific AI request, automatic external retrieval, or complete page-level citation renderer. No claim of production readiness.

## NT-V1-IMPORT-01 — 2026-11-30 KST
Plan: safe local snapshots before restore; preserve active state on invalid file/changed storage; accept draft and bundle JSON step keys. Chosen over a server database to avoid authentication changes. Rollback: revert this commit on the feature branch. Acceptance: distinct archived brands, explicit confirmation, restore backup, reject malformed JSON and changed storage; browser UAT still required.
Implementation: workspaceLibrary.ts, WorkspaceLibrary.tsx, Generate.tsx, workspaceExport.ts and five unit tests. Manual snapshots, not full automatic per-brand autosave; concurrent storage check is best-effort, not atomic multi-tab protection. CI and UAT pending at commit time; no new PDF produced. Notion Main-scoped search returned no results; sync this log when project access is confirmed. Next: CI, browser restore/UAT, quota and ongoing multi-tab write protection; then nested field API.
