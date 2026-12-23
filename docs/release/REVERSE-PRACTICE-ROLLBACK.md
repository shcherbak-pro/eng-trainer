# ENG-V3-RELEASE-01 maintenance and rollback

The root continues to serve v3. The v3/ bookmark keeps its query and fragment. v2/ and v1/ keep their original routes and bytes. No storage or content migration is involved.

## Verify before publication

Run the build and deployment workflow through a PR to main. Verify the exact PR and publication commits with `node scripts/verify-maintenance-source.mjs <full-SHA>` and retain both receipts. Only the selected record is excluded from the source tree. The active record is `scripts/locks/releases/eng-v3-release-01.files.json`. Require all 163 paths, sizes and hashes, the complete 47-file standalone v3 build and the pinned model. Run `node --test scripts/challenge-locks.test.mjs scripts/maintenance-locks.test.mjs` as well as the workflow checks.

Keep the complete previous site from commit `2abc7d7b1352bd66d94dde14417d2a8b2bafec2f` outside the checkout. Its 157 rows are pinned by `eng-v3-challenges-01.files.json` with record SHA-256 `9fe3a49ec12436f1fd615ee0e8a711bd17efd81bdcdef6a2ba373ebf680e31df`. The new assembly retains every previous path except the replaced root HTML. Six old JS files remain public for old tabs. The compressed previous HTML is a rehearsal fixture only.

## Recovery

1. Require separate rollback authorization. Preserve learner storage and let pending saves finish. Close stale tabs before switching versions. Both releases use the same v3 database and support Challenges.
2. Verify the previous whole-site artifact against all 157 rows. The promotion rehearsal reconstructs this exact inventory and its standalone v3 build, then checks the earlier releases separately. Stop if any path, size, hash or gate differs.
3. Restore the previous release through a reviewed revert of this maintenance release on a new branch and the normal protected PR and Pages workflow. Require the previous inventory before merging. Never deploy the fixtures themselves or disable the active checks.
4. Verify the served root, v3/ forwarding, v1/, v2/, speech model and every live file against the previous inventory. The previous answer checker again accepts fragments. Any return to the fixed version requires its own reviewed deployment. Retain the workflow, deployment ID, published revision, ZIP, TAR and full hash inventory for each direction.
