# Challenges rollback and forward recovery

The release owner must accept temporary loss of access to Challenges under this procedure before rollout, or defer rollout for backward compatibility work. No authorization is implied here. The operator needs a separately authorized whole-site artifact for each direction.

## Prepare both artifacts

1. Retain the approved PR #29 assembly from `a5c642fa1dc4e0756d0f3ac2ef154cc9ae871b6a`. Verify the SHA-256 of `scripts/locks/releases/eng-v3-final-03.files.json` is `745f860853f6fc52b77f6e14d162763131a37d27d17e327a889cd2e5e84f279b`. Compare every path, size and SHA-256 with its 150 rows. The compact JSON file array hashes to `2ee28d507a02a0ce04fd72f1cd239f03503d029cef0ff0c3fb5078a088b21dfa`.
2. Keep the complete compatible assembly, its exact source inventory, approved record, active v3 inventory and CI receipts together outside the serving directory. The RC1 rehearsal uses the local handoff's pinned forward copy. At release, replace those provisional identifiers with the independently accepted release identifiers. Reject missing, extra or different files. Do not rebuild an old reader from the new sources.
3. Require access to the same HTTPS origin, including the same port, and the same `/eng-trainer/` base, for the return. Test switching both directions in disposable profiles. Stop if either artifact or the route back cannot be verified.

## Protect profiles before reversal

- Ask learners to finish pending saves, resolve any save errors and close duplicate or older tabs. Keep the original browser profile, device and storage. Use the compatible Backup screen to save a **complete** private file outside the browser. A shared challenge JSON file carries a plan only. The full file also keeps local source bindings, imported material, positions and completions.
- Reopen the file with the compatible reader. Check all expected sections, the v3 count and integrity. Verify recovery in an empty disposable compatible profile. Check representative positions and bindings. A file omitting a version is incomplete. If export exceeds 32 MiB or verification fails, retain the original storage and compatible build. Do not proceed on the assumption a usable snapshot exists.
- Record the backup time. Future edits and unsaved drafts are outside the snapshot. Never reset, clear storage, delete plans or uninstall a profile to make a downgrade work.

## During an authorized reversal

Restore the exact PR #29 site as a unit through the approved release process. Verify the served entry and inventory, including v2, v1, retained URLs and the v3 compatibility entry. Close stale tabs. Ordinary saves in PR #29 preserve the library. This reader cannot continue Challenges, export a complete file with them or restore a file containing them. Its empty-profile hint can miss a library-only profile. Its confirmed all-progress reset can erase that library. Do not confirm it. Keep recovery files private and retain storage even if a screen appears empty.

## Return to a compatible reader

After separate authorization, restore the verified compatible assembly at the same origin and base. Verify the entry, assets and routes against the approved inventory. Close old tabs, reopen in the original profile and inspect saved plans, positions, completions, bindings and separate v2/v1 histories. Use intact storage first. Retain a fresh verified backup of later edits.

If storage is unavailable, preserve the original profile for investigation. Open a distinct empty compatible profile, check the off-browser file and explicitly recover each required section into its eligible destination. Verify readback, reopen Challenges and compare with the snapshot. Do not overwrite or merge occupied data. A missing catalogue item can be preserved and exported again even when it cannot run. Recreate it only as a deliberate new plan. Stop on any verification mismatch and retain both the source and the snapshot. There is no separate public recovery route.
