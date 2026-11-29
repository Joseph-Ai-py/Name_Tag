# V1 workspace integration — draft QA gates

Base: 6b13db6. Use a separate branch. Do not merge until CI and UAT are recorded.

1. /generate: create brand, generate and partially answer interview; reload. Confirm brand, current step and answers survive. Confirm saved page IDs and values persist.
2. Edit a string field, generate a candidate without applying it, verify unchanged original, then apply. Check other fields and dependent-page review marks.
3. Add an actual source URL, publisher, excerpt, and revised claim; approve. Confirm ID and claim in the exported JSON and PDF appendix. This is manually supplied evidence, not automated web research.
4. Export ZIP; verify SHA-256 values from manifest and normalized pages in JSON. Inspect PDF pages including 09, check clipping, missing content, and reference appendix.
5. Negative tests: mismatch cover brand, stale approved claim, missing required keys, missing calculated values, corrupt storage, quota, stale tabs, different brands. Record failures. These are release blockers, not claimed solved.

Scope limitations: browser-local single workspace only; no account/brand list, cross-tab conflict protection, draft import, nested fields, true field-specific AI request, automatic external retrieval, or complete page-level citation renderer. No claim of production readiness.
