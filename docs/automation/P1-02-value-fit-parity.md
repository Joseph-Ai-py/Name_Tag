# P1-02 — Section 10 publication parity (PL specification)
Date: 2026-12-06 KST. Base: 830d4fba2fe808370a7bf29ffed6f999fdf7be9c.
Target branch (DEV creates): feature/p1-02-value-fit-parity. Lookup returned HTTP 422 (no commit); operations HEAD 3c62c0381d58a0cc3fbc949fbe0d716d5767de8a.

## Evidence and scope
- frontend/src/components/ResultDisplays/SectionBResult.tsx delegates page 10 to ReportPageCards.tsx; DataValue recursively renders raw page.data, including both coordinate copies, null placeholder and numeric zero. No dedicated chart or recalculation here.
- backend/prompts/nametag_prompts_v2.py apply_backend_calculations replaces the top-level coordinate map and clears/replaces each VPC coordinate; insufficient_data with null skips that persona.
- backend/pdf/report_v2_pdf.py build_10_value_proposition_page uses per-VPC coordinates for _coordinate_svg, omits coordinates from cards; chart labels identify persona, not exact numeric values. No explicit per-persona missing-coordinate label in mixed chart.
- backend/routers/pdf.py normalizes before publication; frontend/src/utils/workspaceExport.ts submits a cloned workspace and removes unapproved marketResearchRuns. Draft JSON is not publication JSON.
- work/nametag_25_report.json page 10 has all 32 scores null, empty coordinate map; cannot prove numeric parity without synthetic measured cases.
- backend/tests/test_workspace_bundle.py already verifies measured zero vs null and stale removal at calculator level, plus populated bundle hashes and section 09 text. frontend/src/components/ResultDisplays/__tests__/ReportPageCards.test.tsx tests section 09 and emphasis. Extend these tests rather than duplicate.
- Static coverage gap confirmed; stale UI divergence is a candidate, not runtime-proven. No tests executed in PL.

## Contract and bounded implementation
Keep approved formula X=.35S+.25F+.25I+.15A, Y=.35P+.30G+.20D+.15C, existing two-decimal rounding and quadrant rule (>=50 high). Preserve P1–P4, score reasoning, evidence, status, conditional sections 17/21 and manifest. No new AI calls or schema changes.
Use a shared synthetic test fixture derived from existing demo (test-only, never publish as evidence). P1 all zero => (0,0); P2 S=100 F=80 I=60 A=40 P=20 G=40 D=60 C=80 => (76,45), high_problem_low_fit; P3 all 50 => (50,50), high_problem_high_fit; P4 one null, other factors zero => no coordinates. Set page status insufficient_data and inject stale (99,99) for P4 and P2 in both copies. Preserve source IDs, use test-only reasoning. Do not modify original demo.
First reproduce raw UI vs normalized bundle using same fixture. If UI exposes stale coordinates, implement narrowly scoped page-10 presentation normalization in ReportPageCards.tsx (or small pure helper), using canonical inputs and identical rounding/quadrant rules; do not mutate workspace or silently repair invalid factors. If exact parity cannot be ensured, show explicit stale/unverified state rather than misleading numbers; document and return to PL if contract changes needed. Prefer backend-normalized values when available and consistent. PDF: add compact per-persona coordinate text (or explicit unmeasured label) in build_10_value_proposition_page only if existing output cannot be verified numerically; keep chart and VPC cards. No global SVG changes.

## Regression and acceptance
1. Extend existing backend bundle test using production workspace_bundle with full 25-page synthetic demo; verify both coordinate copies, expected numeric values/quadrants, P4 absence, raw null and measured zero, original input unchanged, both SHA-256 hashes and page IDs. Preserve existing section 09 test.
2. Inspect section 10 PDF text between Value Proposition and next logical section; assert per-persona exact values or explicit unmeasured label; assert stale 99,99 not plotted (HTML SVG point count/positions: P1 48,236; P2 401.4,143.8; P3 280.5,133.5; no P4). Verify physical PDF render visually separately, including clipping and continuation pages.
3. Extend ReportPageCards.test.tsx with same fixture; scope assertions to persona and coordinate fields, not generic global zero text; verify null distinct from zero, no stale displayed coordinates, source and reasoning preserved. Test valid existing page and invalid factor handling.
4. Run python -m pytest backend/tests/test_workspace_bundle.py backend/tests/test_report_v2_integration.py; cd frontend && npm test -- --run && npm run build; full backend suite where possible. Record exact SHA, exit codes and logs. Baseline red if possible; no runner means unverified, not pass. Physical PDF visual QA and user UAT remain separate.
5. Rollback: revert only feature commits, no force push, no main merge; existing data/schema unaffected. Stop if main changed in relevant files and rebase plan requires review.

DEV next: create branch from base after rechecking main, add regression first, make smallest confirmed product changes, commit non-forcibly and hand off QA with exact SHA.