/** Inventory of retained topic templates, not an automatic linguistic verdict. */
export function topicExampleInventory(packs) {
  const entries = [];
  for (const pack of packs.filter(p => ['personal-topics', 'workplace-topics'].includes(p.id))) {
    for (const phrase of pack.content.phrases ?? []) for (const [index, example] of (phrase.examples ?? []).entries()) {
      const prefix = `${phrase.phrase} `;
      if (!example.en.startsWith(prefix)) continue;
      const continuation = example.en.slice(prefix.length);
      entries.push({ pack: pack.id, phraseId: phrase.id, wordIds: (pack.content.wordIndex ?? []).filter(w => w.sourcePhraseId === phrase.id).map(w => w.id), exampleIndex: index, english: example.en, continuation,
        reviewCategories: [
          'stock-continuation/context-fit',
          ...(/^(They|It|This)\b/.test(continuation) ? ['referent/antecedent-review'] : ['non-sequitur-review']),
          ...(phrase.phrase === 'Clear written communication is essential in remote teams.' && /requires clear written communication/.test(continuation) ? ['circular-explanation'] : [])
        ] });
    }
  }
  return { phraseExamples: entries.length, phraseRecords: new Set(entries.map(e => e.phraseId)).size,
    vocabularyMirrorExamples: entries.reduce((n, e) => n + e.wordIds.length, 0),
    distinctContinuations: new Set(entries.map(e => e.continuation)).size,
    continuations: [...new Set(entries.map(e => e.continuation))].sort().map(text => ({ text, occurrences: entries.filter(e => e.continuation === text).length })),
    classification: 'Review risks, except the explicitly identified circular example; not 330 independently established grammatical errors.', entries };
}
