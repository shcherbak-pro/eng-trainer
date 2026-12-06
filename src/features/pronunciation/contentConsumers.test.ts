import { expect, it } from 'vitest';
import descriptor from '../../../content/catalog.json';
import policy from '../../../docs/content-quality/reference-ambiguities.json';
import { assembleMaterials, parseDescriptor, parsePack } from '../../content/packFormat.js';
import { createCatalog } from '../../content/catalog';
import type { Materials } from '../../content/types';
import { realMaterials } from '../../test/content';
import { describeExperimental } from '../../test/product';
import { buildFlashcards } from '../flashcards/flashcards';
import { practiceGroups } from './practiceItems';
import { spokenText, phraseTargets, targetRevision } from './spokenTarget.js';

const files = import.meta.glob('../../../content/packs/*.json', { eager: true, import: 'default' });
const released = assembleMaterials(parseDescriptor(descriptor), Object.values(files).map(parsePack).sort((a, b) => a.order - b.order));
const variants = (materials: Materials) => practiceGroups(createCatalog(materials)).flatMap(group => group.items.flatMap(item => item.variants));
const key = (variant: ReturnType<typeof variants>[number]) => `${variant.target.entryId}|${variant.target.kind}|${variant.target.text}`;
function ambiguous(materials: Materials) {
  const readings = new Map<string, Set<string>>();
  for (const v of variants(materials)) {
    const words = spokenText(v.target.text).match(/[\p{L}\p{N}]+(?:['’\-‐‑][\p{L}\p{N}]+)*/gu) ?? [];
    if (words.length !== 1 || !v.transcription) continue;
    const spelling = words[0].toLowerCase(), values = readings.get(spelling) ?? new Set<string>();
    values.add(v.transcription); readings.set(spelling, values);
  }
  return Object.fromEntries([...readings].filter(([, values]) => values.size > 1).sort().map(([spelling, values]) => [spelling, [...values].sort()]));
}

describeExperimental('RC1 real catalog consumers', () => {
  it('allows only individually justified ambiguous spellings across the whole catalog', () => {
    expect(policy.allowed.every(entry => entry.reason.trim())).toBe(true);
    const allowed = Object.fromEntries(policy.allowed.map(entry => [entry.spelling, entry.transcriptions]));
    expect(ambiguous(released)).toEqual(allowed);
    expect(ambiguous(realMaterials)).toEqual(allowed);
    const drift = structuredClone(realMaterials);
    drift.phrases.find(p => p.id === 'agent-vocab-036')!.transcription = '/ˈɔːtəmeɪt/';
    expect(ambiguous(drift)).not.toEqual(allowed);
    expect(variants(drift).find(v => v.target.entryId === 'agent-vocab-036')!.referenceUnavailable).toBeTruthy();
  });

  it('restores all 19 reviewed references while preserving genuine read restrictions', () => {
    const before = variants(released), after = variants(realMaterials);
    expect(policy.rc1RestoredReferences).toHaveLength(19);
    for (const reference of policy.rc1RestoredReferences) {
      expect(before.find(v => key(v) === reference), reference).toBeDefined();
      expect(before.find(v => key(v) === reference)?.referenceUnavailable, reference).toBeUndefined();
      expect(after.find(v => key(v) === reference), reference).toBeDefined();
      expect(after.find(v => key(v) === reference)?.referenceUnavailable, reference).toBeUndefined();
    }
    expect(before.filter(v => v.referenceUnavailable)).toHaveLength(6);
    expect(after.filter(v => v.referenceUnavailable)).toHaveLength(7);
    for (const v of after.filter(v => v.referenceUnavailable)) expect(spokenText(v.target.text)).toMatch(/\bread\b/i);
    expect(after.filter(v => v.target.entryId === 'iv-016-read').every(v => v.referenceUnavailable)).toBe(true);
    expect(after.filter(v => v.target.entryId === 'iv-016-read').map(v => v.transcription)).toContain('/riːd/');
    expect(after.filter(v => v.target.entryId === 'iv-016-read').map(v => v.transcription)).toContain('/red/');
  });

  it('preserves all 638 card identities/order, every English example and the selected first example', async () => {
    const before = buildFlashcards(createCatalog(released)), after = buildFlashcards(createCatalog(realMaterials));
    expect(after.map(card => card.id)).toEqual(before.map(card => card.id));
    expect(after).toHaveLength(638);
    for (const [index, card] of before.entries()) {
      const updated = after[index];
      expect(updated.examples.length, card.id).toBeGreaterThanOrEqual(card.examples.length);
      expect(updated.examples.map(e => e.en), card.id).toEqual(card.examples.map(e => e.en));
      expect(updated.examples[0]?.en, card.id).toEqual(card.examples[0]?.en);
      expect(new Set(updated.examples.map(e => e.en)).size, card.id).toBe(new Set(card.examples.map(e => e.en)).size);
    }
    const oldTargets = released.phrases.flatMap(p => phraseTargets(p));
    const newTargets = realMaterials.phrases.flatMap(p => phraseTargets(p));
    expect(newTargets).toEqual(oldTargets);
    expect(await Promise.all(newTargets.map(targetRevision))).toEqual(await Promise.all(oldTargets.map(targetRevision)));
    const foundation = after.find(card => card.id === 'phrase-040')!;
    expect(foundation.examples).toHaveLength(2);
    expect(foundation.translation).toBe('доволі простий / зрозумілий');
  });

  it('does not merge unrelated examples or discard a corrected first-example translation', () => {
    const phrase = { ...realMaterials.phrases.find(p => p.id === 'phrase-040')!, examples: [{ en: 'An existing example.', ua: 'Виправлений переклад.' }] };
    const word = { ...realMaterials.wordIndex.find(w => w.sourcePhraseId === phrase.id)!, examples: [{ en: 'An existing example.', ua: 'Старий переклад.' }, { en: 'Another existing example.', ua: 'Другий переклад.' }] };
    expect(buildFlashcards({ phrases: [phrase], wordIndex: [word] })[0].examples).toEqual([phrase.examples[0], word.examples[1]]);
    word.examples[0].en = 'Unrelated example.';
    expect(buildFlashcards({ phrases: [phrase], wordIndex: [word] })[0].examples).toEqual(phrase.examples);
  });
});
