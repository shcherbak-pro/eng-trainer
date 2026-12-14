# Archive verification helpers

**Historical only (ENG-V2-03).** The stable comparisons in `capture-live-status.mjs`,
`verify-artifacts.mjs`, `../phonetic-assessment/research-snapshot.mjs` and
`../phonetic-assessment/verify-boundaries.mjs` use the original 33 files.
Later releases will differ. Keep the hash-frozen instruments intact. For current
release checks use `npm run check:products` from the repository root.

These new helpers are separate from the hash-frozen research instruments. None is imported by the application or invoked by its build/deployment. They use Node built-ins and Git only. See `docs/research/phonetic-assessment/REPRODUCTION.md` for prerequisites and scope.

| Helper | Effect |
|---|---|
| `verify-archive.mjs` | Read-only source/freeze/production-boundary and unstaged candidate checks |
| `prepare-local-tests.mjs [preserved-root]` | Copies only existing local vocabulary/filterbank fixtures to ignored archive paths; verifies existing destinations; no model, network or inference |
| `verify-artifacts.mjs` | Reads built outputs, compares the unchanged 33-file lock/canonical source inputs and scans for research leakage |
| `preserve-local.mjs before\|after` | Reads all files in both original worktrees; writes exclusive local-only summary/compressed inventories and compares paths/bytes/hashes |
| `inventory-candidate.mjs [--check]` | Creates once, or verifies, the exact review inventory and local envelope; no Git index mutation |
| `capture-live-status.mjs` | Explicit read-only network observation of GitHub deployment/main metadata, stable public assets and v3 entry; stores hashes/status only; no model/data download |

Preservation/live receipts refuse overwrite. The full preservation scan includes large local caches and may take several minutes. Read the already completed receipts when reviewing. The preserved originals, their historical tools and earlier failed attempts are never cleaned up. No helper stages, commits, pushes, merges, deploys, trains or runs acoustic evaluation.
