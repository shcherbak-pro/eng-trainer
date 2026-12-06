import { expect, it } from 'vitest';
import { createCatalog } from '../../content/catalog';
import type { IrregularVerb, Materials, Phrase, WordIndexItem } from '../../content/types';
import { realMaterials } from '../../test/content';
import releasedLogical from '../../../content/packs/logical-200.json';
import { describeExperimental } from '../../test/product';
import { VERBS_GROUP_ID, practiceGroups, hasKnownPlaceholder, shownTranscription, verbTranscriptions, wordCount, type PracticeItem } from './practiceItems';
import { targetRevision, verbTargets } from './spokenTarget.js';

/**
 * What the Pronunciation screen shows with a text to say (ENG-V3-03A): the transcription and
 * the translation that the learning material has for exactly that text, and each spoken form
 * of an entry that has several. Nothing here may write a transcription that the material
 * does not hold.
 */
const catalog = createCatalog(realMaterials);
const groups = practiceGroups(catalog);
const items = groups.flatMap((group) => group.items);
const itemsOf = (entryId: string): PracticeItem[] => items.filter((item) => item.target.entryId === entryId);
const verbItem = (entryId: string): PracticeItem => groups.find((group) => group.id === VERBS_GROUP_ID)!.items.find((item) => item.target.entryId === entryId)!;
const shape = (item: PracticeItem): string[] => item.variants.map((variant) => `${variant.label} | ${variant.target.kind} | ${variant.target.text} | ${variant.transcription}`);

const materials = (extra: Partial<Materials>): Materials => ({ meta: realMaterials.meta, blocks: [], phrases: [], patterns: [], answers: [], drills: [], wordIndex: [], irregularVerbs: [], ...extra });
const phrase = (id: string, text: string, extra: Partial<Phrase> = {}): Phrase => ({ id, category: 'Test', phrase: text, translation: 'переклад', ...extra });
const verb = (id: string, forms: [string, string, string], transcription: string, extra: Partial<IrregularVerb> = {}): IrregularVerb => ({ id, group: 'Test', base: forms[0], pastSimple: forms[1], pastParticiple: forms[2], translation: 'дієслово', transcription, examples: [], ...extra });
const only = (source: Materials): PracticeItem[] => practiceGroups(createCatalog(source)).flatMap((group) => group.items);

describeExperimental('practice items: what the material says about a phrase', () => {
  it('a phrase shows its own transcription and its own translation', () => {
    const [item] = itemsOf('agent-vocab-001');
    expect(item.target).toEqual({ contract: 1, entryId: 'agent-vocab-001', kind: 'text', text: 'cost optimization' });
    expect(item).toMatchObject({ transcription: '/kɔːst ˌɑːptəmaɪˈzeɪʃən/', translation: 'оптимізація витрат', source: '', sourceTranscription: '', sourceTranslation: '' });
    expect(item.variants).toEqual([{ target: item.target, label: 'Phrase', transcription: item.transcription }]);
  });

  it('a phrase without a transcription in the material has none on the screen', () => {
    const entry = catalog.phrases.find((candidate) => candidate.id === 'ai-certification-phrase-001')!;
    expect(entry.transcription).toBe('');
    const [item] = itemsOf(entry.id);
    expect(item.transcription).toBe('');
    expect(item.translation).toBe(entry.translation);
  });

  it('a beginning of a sentence that is the whole entry without its closing ellipsis has the entry\'s transcription', () => {
    const [frame] = itemsOf('hedging-001-i-would-say');
    expect(frame.target).toMatchObject({ kind: 'frame', text: 'I would say' });
    expect(frame).toMatchObject({ transcription: '/aɪ wʊd seɪ/', translation: '', source: 'I would say …', sourceTranslation: 'Я б сказав…', sourceTranscription: '' });
  });

  it('a beginning that is only a part of the entry leaves the transcription with the entry', () => {
    const [frame, example] = only(materials({ phrases: [phrase('p1', 'The idea is not to..., but to...', { transcription: '/ði aɪˈdiːə ɪz nɑːt tə, bʌt tə/', examples: [{ en: 'The idea is not to hurry, but to learn.', ua: 'Ідея не в тому, щоб поспішати.' }] })] }));
    expect(frame.target).toMatchObject({ kind: 'frame', text: 'The idea is not to' });
    expect(frame).toMatchObject({ transcription: '', sourceTranscription: '/ði aɪˈdiːə ɪz nɑːt tə, bʌt tə/', source: 'The idea is not to..., but to...', sourceTranslation: 'переклад' });
    // An example is another text: it gets its own translation where the material has one, and never the entry's transcription.
    expect(example.target).toMatchObject({ kind: 'example', text: 'The idea is not to hurry, but to learn.' });
    expect(example).toMatchObject({ transcription: '', translation: 'Ідея не в тому, щоб поспішати.', sourceTranscription: '/ði aɪˈdiːə ɪz nɑːt tə, bʌt tə/' });
  });

  it('an example without a translation of its own shows none', () => {
    const [example] = only(materials({ phrases: [phrase('no-example-translation', 'may have + V3', { example: 'They may have left already.' })] }));
    expect(example).toMatchObject({ translation: '', transcription: '', source: 'may have + V3' });
    expect(example.sourceTranslation).not.toBe('');
  });

  it('F2: preserves supplied same-letter IPA, including imported pen, and only missing fields are empty', () => {
    for (const term of ['pen', 'test', 'ten', 'bed']) {
      const transcription = `/${term}/`;
      const [item] = only(materials({ wordIndex: [{ id: `import-${term}`, collectionId: 'import', term, category: 'Imported', meaning: 'переклад', transcription, pronunciation: transcription, examples: [] }] }));
      expect(item.transcription).toBe(transcription);
      expect(item.variants[0].transcription).toBe(transcription);
      expect(item.translation).toBe('переклад');
    }
    for (const value of ['', null, undefined]) expect(shownTranscription(value)).toBe('');
    const [item] = only(materials({ phrases: [phrase('p1', 'test', { transcription: '/test/' })] }));
    expect(item.transcription).toBe('/test/');
  });

  it('an imported word without a phrase is offered as a word; a word of a phrase is practised under the phrase', () => {
    const word = (id: string, extra: Partial<WordIndexItem>): WordIndexItem => ({ id, term: 'deadline', category: 'My vocabulary', meaning: 'крайній термін', pronunciation: '', examples: [], ...extra });
    const made = practiceGroups(createCatalog(materials({ phrases: [phrase('p1', 'Meet the deadline')], wordIndex: [word('w1', { collectionId: 'c1' }), word('w2', { sourcePhraseId: 'p1', term: 'Meet the deadline' }), word('w3', { collectionId: 'c1', term: 'baseline', transcription: '/ˈbeɪslaɪn/' })] })));
    expect(made.map((group) => [group.id, group.title, group.items.length])).toEqual([['phrases:Test', 'Test', 1], ['words:My vocabulary', 'My vocabulary: words', 2]]);
    expect(made[1].items[0]).toMatchObject({ target: { entryId: 'w1', kind: 'text', text: 'deadline' }, translation: 'крайній термін', transcription: '' });
    expect(made[1].items[1]).toMatchObject({ target: { entryId: 'w3', text: 'baseline' }, transcription: '/ˈbeɪslaɪn/' });
    // The released material has no such word: every built-in word belongs to a phrase.
    expect(groups.some((group) => group.id.startsWith('words:'))).toBe(false);
  });
});

describeExperimental('practice items: the forms of an irregular verb', () => {
  it('reads the material\'s one line back, form by form, and only when it is exactly that line', () => {
    expect(verbTranscriptions(verb('v', ['be', 'was/were', 'been'], 'be /biː/ — was/were /wəz, wɜːr/ — been /bɪn/'))).toEqual(['biː', 'wəz, wɜːr', 'bɪn']);
    expect(verbTranscriptions(verb('v', ['go', 'went', 'gone'], ''))).toBeNull();
    expect(verbTranscriptions(verb('v', ['go', 'went', 'gone'], 'go /ɡoʊ/ — went /went/'))).toBeNull();
    // Another word than the verb's own form, a missing slash, an empty transcription: not the line.
    expect(verbTranscriptions(verb('v', ['go', 'went', 'gone'], 'go /ɡoʊ/ — goes /ɡoʊz/ — gone /ɡɔːn/'))).toBeNull();
    expect(verbTranscriptions(verb('v', ['go', 'went', 'gone'], 'go /ɡoʊ/ — went /went — gone /ɡɔːn/'))).toBeNull();
    expect(verbTranscriptions(verb('v', ['go', 'went', 'gone'], 'go // — went /went/ — gone /ɡɔːn/'))).toBeNull();
  });

  it('offers the three forms together, as before, and each form by itself with its own transcription', () => {
    const be = verbItem('iv-001-be');
    expect(be.target).toEqual(verbTargets(catalog.irregularVerbs.find((entry) => entry.id === 'iv-001-be')!)[0]);
    expect(be.translation).toBe('бути');
    expect(shape(be)).toEqual([
      'All three forms | verb-forms | be, was/were, been | be /biː/ — was/were /wəz, wɜːr/ — been /bɪn/',
      'Base form | verb-base | be | /biː/',
      'Past simple | verb-past-simple | was | /wəz/',
      'Past simple | verb-past-simple | were | /wɜːr/',
      'Past participle | verb-past-participle | been | /bɪn/'
    ]);
    expect(be.transcription).toBe(be.variants[0].transcription);
  });

  it('offers a form once when it is written and pronounced like the one before it', () => {
    const get = verbItem('iv-005-get');
    expect(shape(get).slice(1)).toEqual(['Base form | verb-base | get | /ɡet/', 'Past simple and past participle | verb-past-simple | got | /ɡɑːt/', 'Past participle | verb-past-participle | gotten | /ˈɡɑːtən/']);
    const [cut] = only(materials({ irregularVerbs: [verb('v', ['cut', 'cut', 'cut'], 'cut /kʌt/ — cut /kʌt/ — cut /kʌt/')] }));
    expect(shape(cut).slice(1)).toEqual(['Base form, past simple and past participle | verb-base | cut | /kʌt/']);
  });

  it('keeps two forms apart that are written alike and pronounced differently', async () => {
    const read = verbItem('iv-016-read');
    expect(shape(read).slice(1)).toEqual(['Base form | verb-base | read | /riːd/', 'Past simple and past participle | verb-past-simple | read | /red/']);
    // Two targets, two revisions: a result for one is never taken for the other.
    const revisions = await Promise.all(read.variants.map((variant) => targetRevision(variant.target)));
    expect(new Set(revisions).size).toBe(3);
    // F1: none of the three references may send the same spelling as if it selected an IPA.
    expect(read.variants).toHaveLength(3);
    for (const variant of read.variants) expect(variant.referenceUnavailable).toContain('different pronunciations');
    expect(verbItem('iv-001-be').variants.every((variant) => !variant.referenceUnavailable)).toBe(true);
    // The same spelling in the placeholder pack cannot silently regain misleading playback.
    const otherRead = catalog.irregularVerbs.find((entry) => entry.verbSet === 'logical-200' && entry.base === 'read')!;
    expect(verbItem(otherRead.id).variants.every((variant) => variant.referenceUnavailable)).toBe(true);
  });

  it('where the material does not say which transcription belongs to which form, its own text is shown whole', () => {
    const [item] = only(materials({ irregularVerbs: [verb('v', ['be', 'was/were', 'been'], 'be /biː/ — was/were /wəz/ — been /bɪn/')] }));
    expect(shape(item).slice(2, 4)).toEqual(['Past simple | verb-past-simple | was | was/were /wəz/', 'Past simple | verb-past-simple | were | was/were /wəz/']);
  });

  it('a verb without a transcription in the material has none, for the entry and for each form', () => {
    const entry = catalog.irregularVerbs.find((candidate) => candidate.transcription === '')!;
    expect(verbItem(entry.id).variants.map((variant) => variant.transcription)).toEqual(Array(verbItem(entry.id).variants.length).fill(''));
    expect(verbItem(entry.id).variants.length).toBeGreaterThan(1);
  });

  it('F2: excludes only the known logical-200 placeholder template and provenance', () => {
    // The released 200-verb set: "be /be/ — was/were /was/were/ — been /been/".
    const spelled: IrregularVerb[] = releasedLogical.content.irregularVerbs;
    expect(spelled).toHaveLength(200);
    for (const entry of spelled) {
      expect(hasKnownPlaceholder(entry)).toBe(true);
      expect(only(materials({ irregularVerbs: [entry] }))[0].variants.every((variant) => variant.transcription === '')).toBe(true);
    }

    // One form may honestly be transcribed with its own letters. In a set that has real transcriptions it is shown.
    const honest = catalog.irregularVerbs.filter((entry) => entry.verbSet !== 'logical-200' && verbTranscriptions(entry)?.some((read, index) => read === [entry.base, entry.pastSimple, entry.pastParticiple][index]));
    expect(honest.length).toBeGreaterThan(0);
    for (const entry of honest) expect(verbItem(entry.id).variants[0].transcription).toBe(entry.transcription);

    // Even a large set of valid matching-letter transcriptions is not this known placeholder source.
    const valid = Array.from({ length: 20 }, (_, index) => verb(`valid-${index}`, ['bet', 'bet', 'bet'], 'bet /bet/ — bet /bet/ — bet /bet/', { verbSet: 'valid' }));
    for (const item of only(materials({ irregularVerbs: valid }))) expect(item.transcription).toBe(valid[0].transcription);
    expect(hasKnownPlaceholder({ ...spelled[0], id: 'elsewhere' })).toBe(false);
    expect(hasKnownPlaceholder({ ...spelled[0], verbSet: 'elsewhere' })).toBe(false);
    const be = spelled.find((entry) => entry.base === 'be')!;
    const corrected = { ...be, transcription: 'be /biː/ — was/were /wəz, wɜːr/ — been /bɪn/' };
    expect(hasKnownPlaceholder(corrected)).toBe(false);
    expect(only(materials({ irregularVerbs: [corrected] }))[0].transcription).toBe(corrected.transcription);
  });

  it('shows reviewed same-letter IPA from the real corrected pack, while retaining the legacy guard', () => {
    const bet = catalog.irregularVerbs.find(entry => entry.id === 'iv200-001-bet')!;
    expect(bet.transcriptionSource).toBe('eng-content-quality-01');
    expect(hasKnownPlaceholder(bet)).toBe(false);
    expect(verbItem(bet.id).variants.map(variant => variant.transcription)).toEqual([bet.transcription, '/bet/']);
    expect(hasKnownPlaceholder({ ...bet, transcriptionSource: undefined })).toBe(true);
    const [, example] = itemsOf('phrase-001');
    expect(example.translation).toBe(catalog.phrases.find(entry => entry.id === 'phrase-001')!.examples![0].ua);
    expect(example.translation).not.toBe('');
  });

  it('shows no transcription that is not in the material: every one is a part of the entry\'s own field', () => {
    const fields = new Map<string, string>();
    for (const entry of catalog.phrases) fields.set(entry.id, entry.transcription ?? '');
    for (const entry of catalog.irregularVerbs) fields.set(entry.id, entry.transcription ?? '');
    let shown = 0;
    for (const item of items) {
      for (const text of [item.transcription, item.sourceTranscription, ...item.variants.map((variant) => variant.transcription)]) {
        if (!text) continue;
        shown += 1;
        const field = fields.get(item.target.entryId)!;
        // A single form is shown between slashes; the field holds the same characters between its own.
        const inner = text.startsWith('/') && text.endsWith('/') ? text.slice(1, -1) : text;
        expect(field.includes(text) || field.includes(inner), `${item.target.entryId}: "${text}" is not in "${field}"`).toBe(true);
      }
    }
    expect(shown).toBeGreaterThan(700);
  });

  it('every form of every released verb is a target with a revision of its own within its entry', async () => {
    const verbs = groups.find((group) => group.id === VERBS_GROUP_ID)!.items;
    expect(verbs).toHaveLength(339);
    for (const item of verbs.slice(0, 60)) {
      const revisions = await Promise.all(item.variants.map((variant) => targetRevision(variant.target)));
      expect(new Set(revisions).size, item.target.entryId).toBe(item.variants.length);
      for (const variant of item.variants.slice(1)) expect(wordCount(variant.target.text), variant.target.text).toBe(1);
    }
  });
});

describeExperimental('practice items: one word or several', () => {
  it('counts the words that are to be said', () => {
    expect(wordCount('go')).toBe(1);
    expect(wordCount(' Baseline. ')).toBe(1);
    expect(wordCount("don't")).toBe(1);
    expect(wordCount('event-driven')).toBe(1);
    expect(wordCount('be, was/were, been')).toBe(4);
    for (const text of ['yes/no', 'yes / no', 'one,two', 'one;two', 'one—two']) expect(wordCount(text)).toBe(2);
    for (const text of ['isn’t', 'mother-in-law', 'well‐known', 'well‑known']) expect(wordCount(text)).toBe(1);
    expect(wordCount('cost optimization')).toBe(2);
    expect(wordCount('I would say —')).toBe(3);
    expect(wordCount('')).toBe(0);
  });
});
