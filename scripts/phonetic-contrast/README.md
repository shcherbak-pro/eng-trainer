# Phonetic contrast assessment: research tools (ENG-V3-03C-02)

Research code only. Nothing here is imported by the application, and nothing here is built or deployed.
The method, the protocol and the results are in `docs/architecture/PHONETIC-CONTRAST-ASSESSMENT.md`.

Models, datasets, caches and scores live in `.local/phonetic-contrast/`; evidence is written to
`docs/evidence/eng-v3-03c-02/`. Both are ignored by Git.

## Requirements

- Node 24 (the machine used: 24.18.0) and `npm ci` in this folder (one dependency: `onnxruntime-node` 1.23.2).
- About 12 GB of free disk space and a download allowance of about 3.3 GB.
- Only for the reference filterbank: Python 3 with `torch` and `numpy` in a virtual environment at
  `.local/phonetic-contrast/pyref`.

## What each file does

| File | Purpose |
|---|---|
| `model-lock.json`, `setup-models.mjs` | The two pinned model arms; places and verifies their files |
| `data/speech-commands.mjs`, `data/speechocean.mjs` | Retrieval of the two public datasets, split into development and held-out parts |
| `audit.mjs` | What human evidence the data holds for each candidate contrast |
| `manifests.mjs` | Which recordings are used and in which role; generated control signals |
| `infer.mjs`, `run-shards.ps1` | Acoustic inference: audio in, label log-probabilities out. Knows no word, phone or contrast |
| `lib/ctc.mjs` | CTC likelihood of a hypothesis summed over all alignments |
| `lib/phones.mjs`, `lib/hypotheses.mjs`, `references.mjs` | Label tables, the three hypotheses, the declared contrasts and the rules for judged positions |
| `lib/decide.mjs` | Three measures and the three outcomes |
| `score.mjs` | Likelihoods of every attempt (no thresholds) |
| `lib/fitting.mjs`, `fit.mjs` | The limits of the decision rule, from the fit part of the development data |
| `lib/gates.mjs`, `lib/stats.mjs`, `evaluate.mjs` | Acceptance criteria A1 to A8, intervals, verdicts, the stop rule |
| `freeze.mjs` | Freezes the protocol by digest; only then can held-out material be opened |
| `frontend-check.mjs`, `lib/fbank.mjs`, `lib/fbank.reference.py` | Arm B input features against the publisher's layer; numerical sensitivity of both arms |
| `stability.mjs` | Whether outcomes survive thread count and sub-step noise |
| `report.mjs` | Markdown tables from the result files. Reads results only |
| `free-decoding.mjs` | What each model's free decoding hears in the minimal-pair recordings. Description only; no decision uses it |
| `timing.mjs` | Native cost of each arm, one thread. Not the browser measurement of R2 to R5 |
| `verify-preservation.mjs` | Compares the ENG-V3-03C-01 worktree with its reviewed inventory |
| `ledger.mjs` | Download ledger against the 5 GB budget |
| `*.test.mjs` | `node --test` |

## Reproduction

All commands run from this folder.

```text
npm ci
node setup-models.mjs                     # arm A is copied from the ENG-V3-03C-01 worktree, arm B is downloaded
# download the Speech Commands archive named in data/speech-commands.mjs to .local/phonetic-contrast/downloads/speech-commands/
node data/speech-commands.mjs lists       # digests, licence, split lists
node data/speech-commands.mjs dev         # everything that is not on the published testing list
node data/speechocean.mjs meta
node data/speechocean.mjs dev
node audit.mjs
node manifests.mjs dev
node --test

pwsh run-shards.ps1 -Arm A -Stage dev -Shards 8
pwsh run-shards.ps1 -Arm B -Stage dev -Shards 4
pwsh run-shards.ps1 -Arm A -Stage dev -Shards 6 -Script score      # and the same for arm B
node fit.mjs A                            # limits, from the fit part
node evaluate.mjs A check                 # development check part
node fit.mjs A --stop-rule
node evaluate.mjs A check --stop-rule     # answers the development stop rule
node frontend-check.mjs
node stability.mjs A

node freeze.mjs --arms A,B                # refuses an arm that did not reach the stop-rule level
node data/speech-commands.mjs heldout
node data/speechocean.mjs heldout
node manifests.mjs heldout
pwsh run-shards.ps1 -Arm A -Stage heldout -Shards 8
pwsh run-shards.ps1 -Arm A -Stage heldout -Shards 6 -Script score
node evaluate.mjs A heldout               # once: it refuses to run again
node report.mjs heldout                   # tables; `node report.mjs check` for the development check part
node free-decoding.mjs
node timing.mjs
node ledger.mjs
node verify-preservation.mjs end
```

Arm B is run the same way, with `-Shards 4` for inference and `-Shards 6` for scoring. The number of shards does
not change a result; a stage needs one complete set of shards.

Inference uses one thread per process: with these INT8 models the thread count changes the numbers slightly
(`frontend-check.mjs` measures it), and one thread is repeatable. A shard writes a log and an exit code under
`.local/phonetic-contrast/logs/`.

## Rules that the code enforces

- Held-out audio, ratings and scores cannot be opened before `freeze/FROZEN.json` exists, and afterwards only by
  code whose digests match the freeze (`requireFrozen` in `paths.mjs`).
- `fit.mjs` refuses to run after the freeze. `evaluate.mjs <arm> heldout` refuses to run twice.
- `infer.mjs` reads a clip id and a file path and nothing else (`infer.test.mjs` checks its imports).
- A hypothesis is refused when one label sequence could fit two hypotheses, or fit one hypothesis in two ways
  (`lib/hypotheses.mjs`, `lib/ctc.mjs`).
