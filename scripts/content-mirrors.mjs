// Build-time checks only. Shared IDs link records; text similarity never joins them.
import { isDeepStrictEqual } from 'node:util';

export function validateContentMirrors(packs, exceptions = []) {
  const phrases = new Map(packs.flatMap(pack => (pack.content.phrases ?? []).map(row => [row.id, row])));
  const used = new Set();
  let checked = 0;
  const fail = (id, field) => { throw new Error(`Invalid content mirror: ${id}: ${field} differs from its linked phrase`); };
  for (const pack of packs) for (const word of pack.content.wordIndex ?? []) {
    if (!word.sourcePhraseId) continue;
    const phrase = phrases.get(word.sourcePhraseId);
    if (!phrase) fail(word.id, 'sourcePhraseId');
    checked++;
    if (word.meaning !== phrase.translation) fail(word.id, 'meaning');
    // Plain stress hints are not IPA. Compare every supplied delimited IPA field.
    const ipa = word.transcription || (word.pronunciation?.startsWith('/') ? word.pronunciation : '');
    if (ipa !== (phrase.transcription ?? '')) fail(word.id, 'transcription');
    if (word.transcription && word.pronunciation?.startsWith('/') && word.transcription !== word.pronunciation) fail(word.id, 'pronunciation');
    const left = phrase.examples ?? [], right = word.examples ?? [];
    if (isDeepStrictEqual(left, right)) continue;
    const exception = exceptions.find(e => e.pack === pack.id && e.wordId === word.id && e.phraseId === phrase.id);
    // Named foundation pairs only: one identical bilingual first example, one
    // pre-existing extra vocabulary example. Pin both English strings as well.
    if (!exception || left.length !== 1 || right.length !== 2 ||
        !isDeepStrictEqual(left[0], right[0]) || !isDeepStrictEqual(right.map(e => e.en), exception.english) ||
        !right.every(e => e.ua?.trim()) || !exception.reason?.trim()) fail(word.id, 'examples');
    if (used.has(exception)) fail(word.id, 'duplicate exception');
    used.add(exception);
  }
  if (used.size !== exceptions.length) throw new Error('Invalid content mirror: unused or duplicate example exception');
  return { checked, intentionalExampleDifferences: used.size };
}
