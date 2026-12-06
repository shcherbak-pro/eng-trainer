import { expect, it } from 'vitest';
import { describeExperimental } from '../../test/product';
import { compareWords, MAX_COMPARISON_WORDS } from './wordAlignment';

const sequence = (a: string, b: string) => {
  const result = compareWords(a, b);
  if (result.kind !== 'compared') throw new Error(result.reason);
  return result.words.map(word => [word.relation, word.reference, word.recognized]);
};
describeExperimental('deterministic word sequence comparison', () => {
  it('keeps original tokens while ignoring case and surrounding punctuation', () => {
    expect(sequence('Hello, WORLD!', 'hello world.')).toEqual([['matching', 'Hello', 'hello'], ['matching', 'WORLD', 'world']]);
    expect(sequence('yes/no one,two', 'YES NO one two')).toHaveLength(4);
  });
  it('distinguishes substitution, missing and additional words', () => {
    expect(sequence('we like tea', 'we love hot tea')).toEqual([
      ['matching', 'we', 'we'], ['substituted', 'like', 'love'], ['additional', null, 'hot'], ['matching', 'tea', 'tea']
    ]);
    expect(sequence('we like hot tea', 'we like tea')).toEqual([
      ['matching', 'we', 'we'], ['matching', 'like', 'like'], ['missing', 'hot', null], ['matching', 'tea', 'tea']
    ]);
    expect(sequence('tea', 'coffee')).toEqual([['substituted', 'tea', 'coffee']]);
  });
  it('retains earliest equal repeated words and resolves equal-cost crossing words consistently', () => {
    expect(sequence('go go home', 'go home')).toEqual([['matching', 'go', 'go'], ['missing', 'go', null], ['matching', 'home', 'home']]);
    expect(sequence('go home', 'go go home')).toEqual([['matching', 'go', 'go'], ['additional', null, 'go'], ['matching', 'home', 'home']]);
    expect(sequence('a b', 'b a')).toEqual([['missing', 'a', null], ['matching', 'b', 'b'], ['additional', null, 'a']]);
    expect(sequence('a x b', 'a y b')).toEqual([['matching', 'a', 'a'], ['substituted', 'x', 'y'], ['matching', 'b', 'b']]);
  });
  it('keeps contractions and genuine hyphenated words without inventing expansions', () => {
    expect(sequence('Don’t re‑enter', "don't re-enter")).toEqual([['matching', 'Don’t', "don't"], ['matching', 're‑enter', 're-enter']]);
    expect(sequence("can't", 'can not')).toEqual([['substituted', "can't", 'can'], ['additional', null, 'not']]);
    expect(sequence('well-known', 'well known')).toEqual([['substituted', 'well-known', 'well'], ['additional', null, 'known']]);
    expect(sequence('one—two', 'one two').every(row => row[0] === 'matching')).toBe(true);
    expect(sequence('Café', 'CAFE\u0301')).toEqual([['matching', 'Café', 'CAFE\u0301']]);
  });
  it('never turns an empty or punctuation-only transcript into missing words', () => {
    for (const transcript of ['', '   ', '...!?']) expect(compareWords('say this', transcript)).toEqual({ kind: 'unavailable', reason: 'no-transcript-words' });
    expect(compareWords('', 'heard')).toEqual({ kind: 'unavailable', reason: 'no-reference-words' });
  });
  it('bounds work without truncating a comparison or presenting a partial verdict', () => {
    const long = 'word '.repeat(MAX_COMPARISON_WORDS + 1);
    expect(compareWords(long, 'word')).toEqual({ kind: 'unavailable', reason: 'too-long' });
    expect(compareWords('word', long)).toEqual({ kind: 'unavailable', reason: 'too-long' });
    expect(sequence('a '.repeat(MAX_COMPARISON_WORDS), 'a '.repeat(MAX_COMPARISON_WORDS))).toHaveLength(MAX_COMPARISON_WORDS);
  });
});
