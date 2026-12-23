import { describe, expect, it } from 'vitest';
import { createCatalog } from '../../content/catalog';
import { realMaterials } from '../../test/content';
import { describeExperimental } from '../../test/product';
import { ACCEPTED_ALTERNATIVES, acceptedForms, REQUIRED_MARKS } from './acceptedAlternatives';
import { checkAnswer, type AnswerForm, type AnswerResult } from './answerCheck';
import { EMPTY_INPUTS, KINDS } from './answerCheck.corpus';
import frozen from './answerCheck.expected.json';

/** One text, its marks, and what each typed answer has to give. */
type Case = [text: string, marks: AnswerForm['marks'], typed: Record<string, AnswerResult>];

const CASES: Case[] = [
  // Reviewed texts: a mark may be missing, and is never added, moved or replaced.
  ['Stop now', undefined, {
    'stop now': 'CORRECT', 'STOP  NOW!': 'CORRECT', 'Stop now…': 'CORRECT', 'Stop now .': 'CORRECT',
    '? Stop now': 'INCORRECT', '… Stop now': 'INCORRECT', '- Stop now': 'INCORRECT', 'Stop now -': 'INCORRECT', 'Stop now?': 'INCORRECT',
    'Stop...now': 'INCORRECT', 'Stop… now': 'INCORRECT', 'Stop, now': 'INCORRECT', 'Stop - now': 'INCORRECT', 'Stopnow': 'INCORRECT', 'Stop.now': 'INCORRECT',
    stop: 'PARTIAL', 'now.': 'PARTIAL', 'now?': 'INCORRECT', '? now': 'INCORRECT', 'now -': 'INCORRECT', 'sto': 'INCORRECT', 'now stop': 'INCORRECT'
  }],
  ['Have we met before?', undefined, { 'have we met before': 'CORRECT', 'have we met before?': 'CORRECT', 'have we met before?!': 'CORRECT', 'met before?': 'PARTIAL', 'have we?': 'INCORRECT' }],
  ['First, check. Then go.', undefined, { 'first check then go': 'CORRECT', 'first. check then go': 'INCORRECT', 'first, check, then go': 'INCORRECT', 'first, check.': 'PARTIAL' }],
  // The gap of a template.
  ['The idea is not to..., but to...', undefined, {
    'the idea is not to but to': 'CORRECT', 'the idea is not to…, but to…': 'CORRECT', 'the idea is not to...but to': 'CORRECT', 'the idea is not to, but to': 'CORRECT',
    'the idea is…not to but to': 'INCORRECT', 'the idea is not tobut to': 'INCORRECT', 'not to… but': 'PARTIAL', 'not… to but': 'INCORRECT',
    'the idea is not to,… but to': 'INCORRECT', 'the idea is not to…… but to': 'INCORRECT'
  }],
  ['While …, …', undefined, { while: 'CORRECT', 'while …, …': 'CORRECT', 'while,': 'CORRECT' }],
  // Marks that have to be typed.
  ['Control rules, validation, and review.', ['rules,'], {
    'control rules, validation, and review': 'CORRECT', 'control rules, validation and review': 'CORRECT', 'control rules validation, and review': 'INCORRECT', 'control rules; validation, and review': 'INCORRECT',
    'rules validation': 'INCORRECT', 'rules, validation': 'PARTIAL', 'validation and review': 'PARTIAL', 'control rules': 'PARTIAL'
  }],
  ['Use .NET, Angular', ['.NET,'], { 'use .net, angular': 'CORRECT', 'use .net angular': 'INCORRECT', 'use net, angular': 'INCORRECT' }],
  // Words that hold a mark.
  ['may have + V3', undefined, { 'may have V3': 'INCORRECT', 'may have + v3': 'CORRECT', 'have + V3': 'PARTIAL' }],
  ['We finish at 5 p.m. on Monday', undefined, { 'we finish at 5 p.m on monday': 'CORRECT', 'we finish at 5 pm on monday': 'INCORRECT' }],
  ['It costs 3.5 euros', undefined, { 'it costs 35 euros': 'INCORRECT', 'it costs 3 5 euros': 'INCORRECT' }],
  ['a well-known [name]', undefined, { 'a well–known [name]': 'CORRECT', 'a well known [name]': 'INCORRECT', 'a well-known name': 'INCORRECT' }],
  ['re-sign', undefined, { resign: 'INCORRECT', 're-sign': 'CORRECT' }],
  ['C#', undefined, { c: 'INCORRECT', 'c#': 'CORRECT', 'C++': 'INCORRECT' }],
  ['C++', undefined, { c: 'INCORRECT', 'c++': 'CORRECT', 'c+': 'INCORRECT' }],
  ['request/response contract', undefined, { request: 'INCORRECT', 'response contract': 'INCORRECT', 'request/response': 'PARTIAL' }],
  ['I’d say', undefined, { "i'd say": 'CORRECT', 'I`d say': 'CORRECT', 'id say': 'INCORRECT', 'I would say': 'INCORRECT' }],
  ['café', undefined, { 'café': 'CORRECT', cafe: 'INCORRECT' }],
  ['a', undefined, { a: 'CORRECT', b: 'INCORRECT' }],
  // Imported texts: taken literally, only the end of a complete answer is free.
  ["Let's eat, grandma.", 'all', { 'LET’S EAT, GRANDMA': 'CORRECT', "let's eat, grandma!": 'CORRECT', "let's eat grandma": 'INCORRECT', "let's eat,": 'PARTIAL', "let's eat": 'PARTIAL', "let's eat.": 'INCORRECT' }],
  ['You agree?', 'all', { 'you agree?': 'CORRECT', 'you agree': 'INCORRECT', you: 'PARTIAL', 'you?': 'INCORRECT' }],
  ['You agree.', 'all', { 'you agree': 'CORRECT', 'you agree?': 'INCORRECT' }],
  ['Wait… here', 'all', { 'wait... here': 'CORRECT', 'wait…here': 'CORRECT', 'wait here': 'INCORRECT', 'wait, here': 'INCORRECT', 'wait…': 'PARTIAL', here: 'PARTIAL' }],
  ['Stop now', 'all', { 'stop...now': 'INCORRECT', '? stop now': 'INCORRECT', 'stop now -': 'INCORRECT' }],
  ['- Stop now', 'all', { '- stop now': 'CORRECT', '— stop now': 'CORRECT', 'stop now': 'PARTIAL' }],
  // A text of marks alone is answered by exactly these marks.
  ['?!', 'all', { '?!': 'CORRECT', ' ?! ': 'CORRECT', '?': 'EMPTY', '!?': 'EMPTY', '? !': 'EMPTY', '': 'EMPTY', what: 'INCORRECT' }],
  ['…', 'all', { '...': 'CORRECT', '.': 'EMPTY', '....': 'EMPTY' }]
];

describe('the rules of the answer check', () => {
  for (const [text, marks, typed] of CASES) {
    it(`${JSON.stringify(text)}, marks ${JSON.stringify(marks ?? 'free')}`, () => {
      expect(Object.fromEntries(Object.keys(typed).map((answer) => [answer, checkAnswer([{ text, marks }], answer)]))).toEqual(typed);
    });
  }

  it('tries every complete answer before any part, whatever the order', () => {
    const forms = [{ text: 'a business outcome owner' }, { text: 'outcome owner' }];
    expect(checkAnswer(forms, 'outcome owner')).toBe('CORRECT');
    expect(checkAnswer([...forms].reverse(), 'outcome owner')).toBe('CORRECT');
    expect(checkAnswer(forms, 'outcome')).toBe('PARTIAL');
  });

  it('judges without any form', () => {
    expect(checkAnswer([], 'x')).toBe('INCORRECT');
    expect(checkAnswer([], '?')).toBe('EMPTY');
  });
});

const catalog = createCatalog(realMaterials);
const entries = [
  ...catalog.phrases.map((item) => ({ id: item.id, phraseId: item.id, text: item.phrase, prompt: item.translation })),
  ...catalog.wordIndex.map((item) => ({ id: item.id, phraseId: item.sourcePhraseId!, text: item.term, prompt: item.meaning }))
];
const phrases = new Map(catalog.phrases.map((item) => [item.id, item]));
type States = Partial<Record<AnswerResult, string[]>>;
const alternatives = frozen.alternatives as Record<string, States>;
const letters = frozen.letters as Record<string, string>;
const exceptions = frozen.exceptions as Record<string, Record<string, string>>;

/** The differences between the checker and the frozen states, by the identifier of the entry. */
function differences(inputs: (entry: (typeof entries)[number]) => [typed: string, state: string][]): string[] {
  return entries.flatMap((entry) => inputs(entry).flatMap(([typed, state]) => {
    const result = checkAnswer(acceptedForms(entry.text, entry.phraseId), typed);
    return result === state ? [] : [`${entry.id}: ${JSON.stringify(typed)} is ${result}, expected ${state}`];
  }));
}

describeExperimental('every built-in entry gets the frozen states', () => {
  it('has the phrases and words that the states were frozen for, and each word has the text of its phrase', () => {
    expect([catalog.phrases.length, catalog.wordIndex.length]).toEqual([638, 566]);
    expect(entries.filter((entry) => phrases.get(entry.phraseId)?.phrase !== entry.text)).toEqual([]);
  });

  for (const { name, state, tried, make } of KINDS) {
    it(name, () => {
      expect(entries.filter((entry) => make(entry.text) !== null)).toHaveLength(tried);
      expect(differences((entry) => {
        const typed = make(entry.text);
        return typed === null ? [] : [[typed, exceptions[name]?.[entry.phraseId] ?? state]];
      })).toEqual([]);
    });
  }

  it('nothing that could be an answer', () => {
    expect(differences(() => EMPTY_INPUTS.map((typed) => [typed, 'EMPTY']))).toEqual([]);
  });

  it('single letters', () => {
    expect(differences((entry) => [...'abcdefghijklmnopqrstuvwxyz'].map((letter) => [letter, letters[entry.phraseId]?.includes(letter) ? 'PARTIAL' : 'INCORRECT']))).toEqual([]);
  });

  it('every alternative of the content and every accepted text', () => {
    expect(differences((entry) => Object.entries(alternatives[entry.phraseId] ?? {}).flatMap(([state, texts]) => texts!.map((text): [string, string] => [text, state])))).toEqual([]);
  });

  it('each mark that has to be typed, left out alone', () => {
    expect(Object.entries(REQUIRED_MARKS).filter(([id, marks]) => marks.some((mark) => phrases.get(id)?.phrase.split(/\s+/).filter((word) => word === mark).length !== 1))).toEqual([]);
    expect(differences((entry) => (REQUIRED_MARKS[entry.phraseId] ?? []).map((mark) => [entry.text.replace(mark, mark.slice(0, -1)), 'INCORRECT']))).toEqual([]);
  });
});

describeExperimental('the accepted texts belong to the content', () => {
  const split = (value: unknown): string[] => (Array.isArray(value) ? value : String(value ?? '').split(';')).map((text) => String(text).trim()).filter(Boolean);
  const promptOf = (prompt: string): string => prompt.toLowerCase().replace(/…|\.{3,}/g, '').replace(/[\s.,;:!?]+$/, '').replace(/\s+/g, ' ').trim();

  it('has a frozen state for every alternative of the content, and no state for a text that is gone', () => {
    const problems: string[] = [];
    for (const [id, phrase] of phrases) {
      const taught = split(phrase.commonAlternatives);
      const known = Object.values(alternatives[id] ?? {}).flat();
      const accepted = ACCEPTED_ALTERNATIVES[id] ?? [];
      for (const text of taught) if (!known.includes(text)) problems.push(`${id}: no state for "${text}"`);
      for (const text of known) if (!taught.includes(text) && !accepted.includes(text)) problems.push(`${id}: "${text}" is gone`);
    }
    expect(problems).toEqual([]);
  });

  it('accepts only an alternative of the entry itself or an answer to the same prompt', () => {
    const peers = new Map(frozen.samePrompt.flatMap(({ phraseIds, forms }) => phraseIds.map((id) => [id, forms])));
    const problems = Object.entries(ACCEPTED_ALTERNATIVES).flatMap(([id, texts]) => texts.filter((text) => !split(phrases.get(id)?.commonAlternatives).includes(text) && !peers.get(id)?.includes(text)).map((text) => `${id}: ${text}`));
    expect(problems).toEqual([]);
  });

  it('gives phrases that show the same prompt, and their words, the same answers', () => {
    const groups = new Map<string, Set<string>>();
    for (const entry of entries) groups.set(promptOf(entry.prompt), (groups.get(promptOf(entry.prompt)) ?? new Set()).add(entry.phraseId));
    const shared = [...groups.values()].filter((ids) => ids.size > 1).map((ids) => [...ids].sort());
    const listed = frozen.samePrompt.map(({ phraseIds }) => [...phraseIds].sort());
    expect(shared.sort()).toEqual(listed.sort());
    expect(differences((entry) => frozen.samePrompt.filter(({ phraseIds }) => phraseIds.includes(entry.phraseId)).flatMap(({ forms }) => forms.map((text): [string, string] => [text, 'CORRECT'])))).toEqual([]);
  });

  it('gives an imported entry its own text only, taken literally', () => {
    expect(acceptedForms('From my perspective, I agree', null)).toEqual([{ text: 'From my perspective, I agree', marks: 'all' }]);
    expect(entries.filter((entry) => checkAnswer(acceptedForms(entry.text, null), entry.text) !== 'CORRECT')).toEqual([]);
  });
});
