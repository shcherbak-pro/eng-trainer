# ENG-CONTENT-QUALITY-01 — content review report

The v3 correction ledger changes **2,766 fields in 1,159 existing records**. All 14 packs and 1,580 content records were inventoried, with 42 navigation blocks checked separately. No pack, entry, association or English spoken target was added, removed or renamed. This is a content review candidate, not independent linguistic certification.

Baseline: merged main `8f1184c4d3620e5ca95c0efad9a4d9f9d32c9ae5`, following PR #15 (approved head `c6982b850d14a26f3995585db1282c2905c2264c`). V3 derives corrected assets from the frozen released packs; v1/v2 keep their released bytes. See [architecture](../architecture/CONTENT-QUALITY.md).

## Inventory and schemas

| Pack | Phrases | Linked vocabulary | Verb records | Other records |
| --- | ---: | ---: | ---: | --- |
| speaking-foundations | 89 | 89 | 0 | — |
| presentations | 90 | 90 | 0 | — |
| agent-framework | 81 | 81 | 0 | — |
| hedging-and-linking | 24 | 24 | 0 | — |
| personal-topics | 45 | 45 | 0 | — |
| workplace-topics | 120 | 120 | 0 | — |
| ai-certification | 117 | 117 | 0 | — |
| essential-100 | 0 | 0 | 100 | — |
| logical-200 | 0 | 0 | 200 | — |
| ai-certification-verbs-contextual | 0 | 0 | 39 | — |
| speaking-practice | 0 | 0 | 0 | 7 patterns, 6 answers, 15 drills |
| conditionals | 18 | 0 | 0 | 1 topic |
| small-talk | 36 | 0 | 0 | 1 topic |
| interview-english | 18 | 0 | 0 | 6 answers, 1 topic |
| **Total** | **638** | **566** | **339** | **37** |

The actual shared schema includes both legacy single `example` and bilingual `examples[]`, separate vocabulary `transcription`/`pronunciation` fields, three labelled verb forms, seven ID-less patterns and six ID-less model answers. Drills are strings; topic metadata and navigation blocks are not pronunciation entries. The existing parser validates pack versions, required types, global identities and links before the new audit runs. Per-pack and per-type defect counts are in [metrics.json](metrics.json), both before and after; categories overlap and must not be summed as unique entries.

## Before and after

“Admissible” below means correctly formatted and **not marked by a known invalid-transcription finding**. It does not prove linguistic correctness. In particular, remaining legacy phrase IPA has no new connected-speech source verification.

| Type | Records | Admissible before → after | Missing before → after | Known invalid before → after |
| --- | ---: | ---: | ---: | ---: |
| Phrases | 638 | 173 → 179 | 295 → 459 | 170 → 0 |
| Vocabulary | 566 | 173 → 179 | 223 → 387 | 170 → 0 |
| Verb sets | 339 | 100 → 333 | 39 → 6 | 200 → 0 |
| Patterns | 7 | 6 → 6 | 0 → 1 | 1 → 0 |
| Answers | 12 | 0 → 0 | 12 → 12 | 0 → 0 |
| **Total** | **1,562** | **452 → 697** | **569 → 865** | **541 → 0** |

Missing phrase IPA increases because invalid content is made explicitly missing. All 200 logical-200 placeholder sets were investigated: 195 receive checked IPA and five are withheld. Of 39 contextual verbs, 38 receive checked IPA and one is withheld. Six isolated words receive source-checked IPA, displayed consistently in their phrase and vocabulary records. Thus **233 verb sets and six distinct words** have new source verification; 100 established essential verb sets retain their IPA. Valid same-letter forms such as `/bet/`, `/pen/` and `/test/` are accepted.

The original investigation leads were confirmed or refined: 295 missing phrase fields, 39 missing contextual verb fields, 200 logical template fields, two ordinary-spelling phrase fields (four records with their vocabulary mirrors), and **170 invalid/mixed phrase fields** including those two. This last count includes 165 topic sentences and five hedging/linking expressions. The five include ordinary `choose`, `importantly`, `am`, `said` and `as a` segments; the latter word-level contradictions were checked against the pinned CMU source. The incomplete PREP formula IPA is also removed. No full phrase IPA was constructed from dictionary words.

| Other measure | Before | After |
| --- | ---: | ---: |
| Known placeholder transcription records | 204 | 0 |
| Definite findings (overlapping field occurrences) | 2,265 | 0 |
| Missing example translation occurrences | 753 | 0 |
| Whole English examples/opening targets copied into Ukrainian (thresholded rule) | 1,060 | 0 |
| Misfiled instructional labels shown as lexical alternatives | 300 | 0 |
| Phrase translation attached to the example rather than the term | 89 | 0 |
| Grammatical form spelling changes | — | 0 |

The final RC1 ledger contains **2,766 field corrections across 1,159 records**, including 460 translation/meaning field changes and 1,004 example-array changes (1,851 replaced or newly associated bilingual example slots). These are calculated against released content, not counts of RC1-only edits. The 89 legacy single examples retain exactly the same English and gain an explicit Ukrainian association; v3 Flashcards also retains their linked second examples. New Ukrainian text and verb examples are original editorial work, subject to independent review.

The copied-English rule counts an entire English example longer than 15 characters, or an entire opening target longer than 20 characters, found inside Ukrainian. Zero means no matches to that rule; it does not mean no English word, technical term or grammatical label remains. Grammatical-form spelling changes (0), retained essential-100 IPA (100) and all other numeric results in `metrics.json` are calculated from the catalogs. The ledger's prohibition on editing form fields is an additional enforced guarantee.

## Reviewable corrections and provenance

Every old/new value, absence state, reason and provenance is in [the field ledger](../../content/v3/overlay.json). The small [pronunciation review inventory](pronunciation-review.json) records each source word/form, source phones or IPA, selected reading, accent and withheld decision. [Attribution and licences](ATTRIBUTION.md) identify CMUdict's pinned revision and Wiktionary's permanent entry revisions, their notices and the adaptations. Full downloaded source snapshots and preliminary generated candidates are local evidence only; candidates are not loaded by the application.

The audit is complete as an inventory and deterministic examination of every record. Editorial passes covered the pack families, translations, verb examples, principal forms, mixed notation, sentence frames and model answers. A field with no reported defect is not a guarantee that every nuance is correct. Regional variation, naturalness and connected-speech verification remain appropriate subjects for independent linguistic review.

## Remaining work, explicitly retained

- **Six verb sets lack a reliable complete transcription:** awake, beget, retell, alight, backbite and remediate. Individual reasons are in the source inventory. No partial set is presented as fully verified.
- **865 displayed records lack verified IPA**, including phrase/vocabulary mirrors, six verb sets, one pattern and 12 answers. Well-defined, auditability and exploitability are among the unresolved isolated terms. Remaining legacy IPA is retained, with no new source-certification claim.
- **Five English wording proposals** are recorded in [target-proposals.json](target-proposals.json), with old/new wording and current target-revision consequences. They are not applied. These cover clear/clean communication, prompts/pushes action and three presentation examples.
- **24 expression examples (48 mirrored records)** repeat the frame instead of illustrating a contextual sentence. Their translations are supplied, but the English is preserved. Adding contextual examples can create a new example target and needs a separate reviewed revision.
- **330 topic phrase examples across 165 entries use 22 stock continuations**; the vocabulary mirrors add 330 display copies. Contextual fit, circular explanations and unclear antecedents remain concerns. [The generated entry inventory](contextual-example-inventory.json) identifies every affected example and its review categories; [the separate remediation proposal](CONTEXTUAL-EXAMPLES-FOLLOWUP.md) requires a spoken-target compatibility decision before editing English.
- **103 duplicate-text groups affect 206 records**; 114 records carry differing-meaning warnings. Context and senses can legitimately differ. No identities were merged or removed.
- **39 regular contextual verbs** remain in the historical `irregularVerbs` collection to preserve IDs and learning associations. The archaic abode/abidden forms of abide are retained with a register/sense clarification; a modern abided target is a separate proposal.
- **18 heteronym findings** remain on read, tear, wind/wound, estimate and reuse records. Correct displayed IPA does not guarantee sense-aware browser synthesis. Existing ambiguous-playback guards remain intact.
- **Nine mixed-language translation warnings** concern retained technical/proper names or explanatory English form labels, including the four may have/might have mirror records. They are not automatically treated as errors.
- **Seven foundation vocabulary arrays already repeat English examples** (phrase-045, 049, 061, 069, 070, 085 and 088). RC1 restores the original slots without adding duplicates or silently deleting them; their future editing belongs with the contextual-example follow-up.
- **U1 remains a teaching-convention question:** essential-100 keeps weak-form was /wəz/ next to were /wɜːr/. No silent change to a strong citation form is made.
- The existing shared Word Card can hide same-letter IPA through its display filter. This milestone corrects validation and real practice data without changing that released component; a separate v3 UI decision is needed if imported same-letter IPA must also be displayed there.

The final audit has **1,195 warnings**, not a claim of perfect content. The separately calculated topic-template inventory is an additional pedagogical limitation, not silently folded into that audit count. Missing IPA, duplicate meanings and English-edit proposals remain visible. C15 remains unresolved.

## RC1 finding disposition

| Finding | Correction / disposition | Focused verification |
| --- | --- | --- |
| F1 | Consistent secondary stress for automate, classify, escalate, summarize and consequently, including mirrors/frame. Safeguard unchanged. | Actual `practiceGroups`: only read remains ambiguous; all 19 falsely disabled references restored; catalog-wide justified-reading regression. |
| F2 | V3 consumer reuses linked examples; first translation, order and existing repeated slots retained. | Actual `buildFlashcards` for all 638 cards: no lost English/example slots; identities and first selection preserved. |
| F3 | Accessible offline content-licence index from v3 banner and Pronunciation licence section. | Build validates copied attribution/inventory/licence targets; Chromium/Firefox follow deployment-subpath links. |
| F4 | Overtake/overtaken use source-supported American verb stress on the root. | Two direct inflection checks; literal source/previous readings and editorial IPA kept separately. |
| F5 | Befallen uses /bɪˈfɔːlən/ under the documented unmerged convention. | Permanent English Wiktionary attestation, form/section/hash and explicit length-mark adaptation. |
| F6 | Generate/summarize stress marks precede the /r/ onset. | Six displayed forms checked against inventory; original CMU phone sequences retained. |
| F7 | Select attested matching variants for recover, retrieve and generated; document legitimate retained variants individually. | `rc1NotationPolicy` lists withdraw, undo, synthesize, -ed, seven compound/prefix sets and abidden decisions; no blanket loss of pronunciation information. |
| F8 | Correct befell, project delivery/delivering, sit/make-sure calques, figurative torn apart, leadership terminology and abide's misplaced usage note. | Exact old/new ledger and RC1 deltas; required examples asserted, English preserved. |
| F9 | Translate unnecessary English in reviewed verb examples; standardize проєкт and the identified topic-example calques. | Ukrainian-only scan and exact delta review; technical/proper names remain contextual exceptions. |
| F10 | Explain overlapping past possibility plus context-dependent unrealized might have; no fixed probability hierarchy. | Both phrase/word mirrors checked; English examples unchanged; grammar references in attribution. |
| F11 | Document 330 stock topic examples/22 continuations and all affected entries. | Calculated inventory and separate unimplemented English-remediation proposal. |
| F12 | Replace constants with catalog measurements; specify copied-English scope. | Regenerated before/after audits, metrics and topic inventory; reproducibility comparison. |
| F13 | Reject empty and whitespace-only meaning/translation during build. | Four actual `buildProductContent` negative cases, asserting the specific error. |
| F14 | Validate 566 linked meanings/IPA and example consistency with 89 narrowly pinned exceptions. | Drift regressions for meaning, IPA and both example languages; invalid mirrors fail the build. |

Source-checked means inspected attestation and editorial selection, not independent phonetic certification. Retained legitimate variants in F7 are explicit decisions rather than unresolved defects silently normalized away. The six withheld sets, other missing IPA, U1, contextual English rewrites, and C15 remain deferred. No English target changed in RC1.

## Preservation and verification interpretation

Tests compare all entry IDs/order, pack IDs, blocks, topics, links and **2,682 spoken-target occurrences and revisions** before and after. Existing progress, imported collections, Learn Passes, flashcard state and reference preferences are round-tripped through backup/recovery. Content stays in product assets and is not copied into learner backups.

The local handoff records exact commands, artifact hashes and Chromium/Firefox results. It also preserves the standard local `npm test` failure: the unchanged default-worker stable suite timed out in `App.test.ts:185`; it must not be described as green. No historical speech-recognition or mutation campaign was repeated. A later PR still needs standard Linux CI on its exact head.

The ENG-V3-03B rollback policy remains binding: prefer roll-forward; any rollback release must support persisted referenceVoice/referenceRate records through backup, recovery and reset. Do not deploy an incompatible plain revert or delete learner data for compatibility. This milestone adds no rollback mechanism.

Reproduce with `npm run content:audit -- --product stable-v2 --out <new-file>`, the equivalent `experimental-v3` command, `npm run content:validate`, and `node scripts/content-quality-report.mjs --out <new-file>`. Reports never rewrite learning content or overwrite earlier evidence. Handoffs, reviews, raw evidence, source snapshots, model files and recordings stay outside Git; this report and the compact source/metrics inventories are intended documentation, not substitutes for local evidence.
