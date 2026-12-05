# P1-01 — Guard restore against unsaved live workspace
PL specification, 2026-12-06 KST. Baseline 830d4fba2fe808370a7bf29ffed6f999fdf7be9c. Static finding, runtime reproduction pending.

## Evidence
WorkspaceLibrary.tsx prepare captures only localStorage ACTIVE_KEY; confirmation calls restore then reload. workspaceLibrary.ts restore locks, compares expected persisted bytes, archives persisted snapshot and replaces active key. brandStore.ts persists reportV2/currentStep/interviewSnapshots; workspaceStorage.ts reports quota/conflict/unavailable/unreadable independently of store and queues writes under the same lock. A failed write can leave live Zustand state newer than persisted state. Existing frontend/src/utils/workspaceLibrary.test.ts covers normal backup/restore, changed persisted bytes, duplicate archive and invalid JSON, not live divergence. workspaceLock.ts uses Web Locks or synchronous fallback.

## Contract and minimal change
Fail closed rather than automatically overwrite or archive unsaved state. No schema change. Extend restore with a required live snapshot reader for UI restore (or a dedicated guarded wrapper with all UI callers routed through it). Inside the existing lock, immediately before any archive/write, compare normalized persistedValue(activeSnapshot(reader())) with normalized persistedValue(parsePersistedSnapshot(expectedActive)). Reject mismatch, unreadable state or non-null save failure with actionable Korean message; do not reload. Read live state and save status at lock execution, not selection or click only. For absent persisted value, allow only a demonstrably pristine initial live workspace, otherwise reject and offer manual snapshot/export. Preserve existing raw byte conflict checks and backup verification. Do not nest locks. Recheck live state before replacement if any asynchronous boundary is introduced. Disable duplicate confirmation while pending; do not clear pending on failure. Manual snapshot export remains available; never claim it succeeded unless verified. Unapplied component-local inputs remain outside this contract and existing warning remains.

## Files
frontend/src/components/WorkspaceLibrary.tsx, frontend/src/utils/workspaceLibrary.ts, frontend/src/utils/workspaceLibrary.test.ts; inspect existing storage tests and add UI regression in actual test convention. workspaceStorage.ts only if needed to expose safe read-only status; no unrelated persistence refactor.

## Reproduction and acceptance
1. Persist brand A, inject quota failure for ACTIVE_KEY writes only, mutate live brand/answers/step to B, select valid archive C, confirm restore. Baseline candidate: A archived and C installed despite B in memory. New behavior: reject, no archive/write/reload, B retained, A unchanged. Restore storage mock afterward.
2. Repeat with interviewSnapshots-only and currentStep-only divergence, same revision, and absent active key with nonempty live state.
3. Queue restore behind a controlled Web Lock; mutate live state after click before lock callback; reject if divergent. Test synchronous fallback too.
4. Cross-tab raw value changes, corrupt persisted JSON, backup quota failure, duplicate ID: no overwrite/reload. Normal synchronized A to C restore archives A and reloads once. Legacy normalized persisted values and pristine empty state must remain compatible.
5. UI message tells user to save/export current work and retry; no false success. Existing import and storage tests remain green.
6. Run targeted Vitest, full frontend suite and build. Record exact SHA, commands, counts, red/green evidence. Browser/Web Locks and actual UAT separate. No API calls needed.

## Rollback
Revert only feature commits on separate feature/p1-01-restore-live-guard branch. No data migration, no deletion of archives, no main merge. If baseline reproduction disproves candidate, retain regression-only change with evidence. P0 holds unaffected.
