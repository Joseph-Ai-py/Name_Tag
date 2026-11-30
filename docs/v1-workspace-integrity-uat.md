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

## NT-V1-QUOTA-01 · 2026-11-30 09:28 KST

Plan: protect ordinary V1 autosaves from a full localStorage. Input is the existing Zustand persist payload. Preserve the last successful write, keep current edits in memory, expose draft JSON recovery on every wizard step, and clear the warning only after a successful write. Roll back by reverting this change on PR #6.

Implementation: store/workspaceStorage.ts handles QuotaExceededError, brandStore.ts uses the adapter, pages/Generate.tsx exposes save status and download, and store/brandStore.test.ts exercises the actual store action, disk state, memory state and subsequent save. Frontend paths start at frontend/src/. Regression uses a simulated quota error.

Verification: parent 0b064d5ef16cfb3bb3c923c66d37ed9f6fba29ad, feature/v1-workspace-integrity, [PR #6](https://github.com/Joseph-Ai-py/Name_Tag/pull/6). [Parent CI](https://github.com/Joseph-Ai-py/Name_Tag/actions/runs/46328732532) logs: 46 backend and 12 frontend tests passed, frontend built. Work Node 24.22.3: npm test -- --run passed 13/13, npm run build passed. Additional --threads=false run had 12 pass and one duplicate-button failure in InterviewSnapshot; normal isolated run passed. No local backend run, PDF, manifest, browser quota UAT or user acceptance in this change.

Next: verify this commit's CI, then protect ordinary writes from stale tabs, including recovery of unsaved edits. UAT: fill browser storage, edit a brand, download and import the draft in a separate profile, compare edits and interview drafts. The Notion project found by title belongs to Joseph · Personal OS outside the specified Main ancestry; sync NT-V1-IMPORT-01 and NT-V1-QUOTA-01 once an in-scope project location is confirmed. Keep the PR draft.

## NT-V1-TABS-01 · 2026-11-30 09:33 KST

Plan: compare each ordinary write with the exact persisted value the tab last hydrated or saved. A stale tab must preserve the newer stored value and offer a JSON download of its own edits. Scope: sequential edits in different tabs. Simultaneous check/write interleaving still needs serialization. Revert this change to roll back.

Parent 22a3ce1, [PR #6](https://github.com/Joseph-Ai-py/Name_Tag/pull/6), [parent CI passed](https://github.com/Joseph-Ai-py/Name_Tag/actions/runs/46329153942). workspaceStorage.ts now checks storage and reports conflict separately from quota; Generate.tsx explains both recovery paths. The store regression failed before the fix. Vitest passed 14/14, production build passed, pytest passed 46/46. Chromium Playwright passed 1/1 with two tabs, a real JSON download and reload; only metadata and plan HTTP calls used fixtures. Test setup now hydrates after clearing storage. No user UAT. Next: preserve interview drafts on round-trip bundle export and serialize simultaneous writes. Scope-limited Notion sync remains pending per previous entry.

## NT-V1-BUNDLE-DRAFT-01 · 2026-11-30 09:36 KST

Parent 8c9622c, PR #6. Goal: restore an in-progress interview without automatically publishing unfinished answers. The review step offers an unchecked opt-in to add workspace-draft.json to the ZIP locally. workspaceExport captures draft answers before awaiting the server, then copies the normalized report snapshot and adds the drafts. The server payload, report.json, report.pdf and manifest stay on the existing publication contract. Restore by selecting the extracted workspace-draft.json. Rollback: revert this change including the pinned fflate dependency. No live AI calls or user acceptance.

Work tests: Vitest 15/15 (new test imports the draft and compares every original publication file byte-for-byte), production build passed. On the unchanged backend pytest passed 46/46. Called the actual workspace bundle renderer with the existing synthetic/demo 25-section 살뜰마을 fixture, adapting brand string fields to the current workspace schema. NAME-TAG-25-page-QA.zip contains report.pdf, report.json and manifest.json. Both SHA-256 values verified. All 29 physical pages rasterized and inspected as thumbnails, including section 09 on physical pages 12–13. Sections 07, 08 and 09 flow onto continuation pages. Detailed field-by-field and legibility review, external research and user UAT remain pending. Next: verify this SHA’s CI, atomic simultaneous writes and nested-field editing. Notion scope restriction remains as recorded above.

## NT-V1-TABS-02 · 2026-11-30 09:38 KST

Parent fe52dfc, PR #6. Plan: serialize compare-and-write across tabs and restore on browsers with Web Locks. Revert this commit to return to the pre-write comparison. workspaceLock.ts coordinates ordinary saves, removals and restore under the same origin lock. WorkspaceLibrary waits for restore before reload. Pending asynchronous saves install a beforeunload warning until settled. Browsers without Web Locks retain best-effort comparisons. Legacy tabs already open on older application versions cannot participate in the lock.

Work: Vitest 15/15, production build passed, Chromium E2E 2/2. The new test holds the lock, queues two conflicting writes from two tabs, confirms disk is unchanged while locked, then releases and verifies only the first edit persisted. [CI for 8c9622c](https://github.com/Joseph-Ai-py/Name_Tag/actions/runs/46329607385) passed. User UAT pending; no new PDF for this synchronization change. Next: verify latest CI, protect unreadable stored data on hydration, then field candidate API. Notion sync remains pending within the designated Main.

## NT-V1-RECOVERY-02 · 2026-11-30 09:39 KST

Parent 0a1b45f, PR #6. Three regressions reproduced overwrites after loading malformed JSON, a future version, or invalid workspace data. Hydration now reuses the restore validator, hydrates only recognized state fields and blocks all persisted writes/deletes when validation fails. Generate exposes both original raw download and recovery JSON for current edits. Roll back by reverting this change. Work Vitest 18/18, build passed. Chromium regression covers original Unicode data download. Existing user UAT and scoped Notion sync remain pending. Next: field-specific AI candidates and nested edits.

## NT-V1-FIELD-01 · 2026-11-30 09:41 KST

Parent 00296ac, PR #6. Plan: replace full-page regeneration in the review editor with a bounded single-field request. The request contains only brand name, field name, current text and proposed edit. A sync FastAPI endpoint validates page/protected fields, calls the existing provider with zero retries and returns a validated single value. WorkspaceTools only applies it on user confirmation with the existing revision check. No new provider, credentials or live invocation. Roll back by reverting API and client together.

Work: three backend regressions first failed before implementation; full pytest 49/49, Vitest 19/19 including candidate preview/selection, production build passed. Provider was mocked; live result quality and user UAT remain unverified. [Previous lock CI](https://github.com/Joseph-Ai-py/Name_Tag/actions/runs/46330065169) passed. Next: nested strings in arrays and objects, citation matching and stale path tests. Sync scoped Notion logs when destination becomes available.

## NT-V1-FIELD-02 · 2026-11-30 09:43 KST

Parent d3bab96, PR #6. Goal: allow individual nested text edits and bind an approved source to the exact array/object field. reportFields.ts enumerates editable text leaves, preserves identifiers and numeric values, and clones only the changed path. WorkspaceTools uses that path for manual and AI edits, draft changes dismiss the prior candidate, and existing top-level research remains readable. The PDF export resolves typed paths and checks both the approved claim and its visible field label. Revert client/server together to roll back.

Work validation: pytest 50/50, Vitest 20/20, production build passed, existing Chromium recovery 3/3. Coverage includes dotted literal keys, sibling preservation, array bounds, incorrect index types, stale citations and mismatched display labels. No live AI or user UAT. Next: real-source discovery through an explicit user search and Finding approval; ensure retrieval never automatically approves a claim. Notion synchronization pending.

## NT-V1-RESEARCH-01 · 2026-11-30 11:16 KST
Parent 1864ed9a6b3616e109f9fdc4d4cf7d23d8a237e0, PR #6. Parent CI run 46330577006 reports success (job logs not independently read this run). Plan: explicit scholarly metadata discovery via fixed Crossref endpoint; no AI-generated sources, no arbitrary URL fetching, no automatic approval. Implemented backend endpoint and three mocked regression tests; live retrieval, UI, evidence excerpts, Finding approval and citation UAT remain pending. Query is sent to Crossref only when endpoint is called; UI must disclose this before search. Rollback: revert this commit. New CI pending; no local test execution or PDF this run. Notion scoped search returned no results; retain log here. Next: verify new CI, add explicit search UI and user-selected metadata with manual excerpt verification, then PDF citation QA.

## NT-V1-RESEARCH-02 · 2026-11-30 11:52 KST
Parent 8a4cdcb127798e9a4da0fd9d847b08b9ca058fde, PR #6. [Parent CI](https://github.com/Joseph-Ai-py/Name_Tag/actions/runs/46339950882) job logs verified: backend 53 passed (1 warning), frontend 20 passed, build succeeded; frontend emitted a localStorage recovery warning in Node. Plan: explicit query only, disclosure before transfer to Crossref, metadata-only results, user source selection and manual excerpt/claim review before approval; preserve existing exact field citation and invalidate review on edits. Implemented frontend API and WorkspaceTools UI with two mocked UI regressions. Rollback: revert this commit on feature branch. Acceptance: no automatic search or approval, empty excerpt and unreviewed claims blocked, edit invalidates consent, network failure does not fabricate sources. New CI pending, no live Crossref/browser UAT or fresh PDF produced. Next: verify CI, live retrieval when possible, persist independent discovery sources and verify page-level PDF citations including section 09. Prior scoped Notion sync remains pending; do not create an out-of-scope project.

## NT-V1-PDF-CITATION-01 · 2026-11-30 13:09 KST
Plan: close missing page-level citation display in compact exports and detailed cover, using existing page source_ids without changing evidence approval or data. Acceptance: cover and section 09 show only their own escaped IDs in both renderers; empty IDs do not invent references. Rollback: revert feature commit. Implementation: shared citation markup, compact sections and detailed cover, one regression test covering both renderers. Parent 978cf1450b3f41fe5bb418200d3cbd1648512abd; prior CI reported 75 passes, not independently re-read in this run. New CI and physical PDF pagination/visual QA pending; no new artifacts or UAT. Notion sync remains pending. Next: verify new CI and render full fixture PDF/JSON/manifest, inspect all pages including 09 and citation overflow.
