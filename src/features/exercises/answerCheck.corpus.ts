/**
 * Ways to change a built-in text, for the tests of the answer check. Each kind names the state that its inputs have
 * to get and how many texts it applies to. Exceptions are in answerCheck.expected.json, by the identifier of the
 * phrase. Nothing here uses the checker.
 */
import type { AnswerResult } from './answerCheck';

type Kind = { name: string; state: AnswerResult; tried: number; make: (text: string) => string | null };

/** The words of a text with the marks that are written to them. The "+" of "may have + V3" is one. */
const words = (text: string): string[] => text.split(/\s+/).filter((token) => /[a-z0-9+]/i.test(token));
const onlyIf = (test: RegExp, change: (text: string) => string) => (text: string): string | null => (test.test(text) ? change(text) : null);
const fromWords = (least: number, change: (list: string[]) => string[]) => (text: string): string | null => {
  const list = words(text);
  return list.length < least ? null : change(list).join(' ');
};
const withoutEnd = (text: string): string => text.replace(/[\s.!?…,;:]+$/, '');

export const KINDS: Kind[] = [
  // Complete answers.
  { name: 'own text', state: 'CORRECT', tried: 1204, make: (text) => text },
  { name: 'capitals', state: 'CORRECT', tried: 1204, make: (text) => text.toUpperCase() },
  { name: 'every space doubled, and spaces around', state: 'CORRECT', tried: 1204, make: (text) => `  ${text.replace(/ /g, '  ')}\n` },
  { name: 'no-break spaces', state: 'CORRECT', tried: 1096, make: onlyIf(/ /, (text) => text.replace(/ /g, ' ')) },
  { name: 'soft hyphen and zero-width space inside', state: 'CORRECT', tried: 1204, make: (text) => `${text[0]}­​${text.slice(1)}` },
  { name: 'final mark removed', state: 'CORRECT', tried: 648, make: onlyIf(/[.?!]$/, (text) => text.replace(/[.?!]+$/, '')) },
  { name: 'final ! added to a text without ? or !', state: 'CORRECT', tried: 1167, make: onlyIf(/[^?!]$/, (text) => `${text}!`) },
  { name: 'commas, semicolons and colons removed', state: 'CORRECT', tried: 298, make: onlyIf(/[,;:]/, (text) => text.replace(/[,;:]/g, '')) },
  { name: 'straight apostrophes', state: 'CORRECT', tried: 62, make: onlyIf(/’/, (text) => text.replace(/’/g, "'")) },
  { name: 'curly apostrophes', state: 'CORRECT', tried: 17, make: onlyIf(/'/, (text) => text.replace(/'/g, '’')) },
  { name: 'hyphens as en dashes', state: 'CORRECT', tried: 99, make: onlyIf(/[a-z]-[a-z]/i, (text) => text.replace(/-/g, '–')) },
  { name: 'template gaps left out', state: 'CORRECT', tried: 185, make: onlyIf(/…|\.\.\./, (text) => text.replace(/…|\.\.\./g, ' ')) },
  // Marks that are added or replaced.
  { name: 'final ? added to a text without one', state: 'INCORRECT', tried: 1167, make: (text) => (text.includes('?') ? null : `${withoutEnd(text)}?`) },
  { name: 'a question mark before the text', state: 'INCORRECT', tried: 1204, make: (text) => `? ${text}` },
  { name: 'an ellipsis before the text', state: 'INCORRECT', tried: 1204, make: (text) => `… ${text}` },
  { name: 'a dash after the text', state: 'INCORRECT', tried: 1204, make: (text) => `${withoutEnd(text)} -` },
  { name: 'quotation marks around the text', state: 'INCORRECT', tried: 1204, make: (text) => `"${withoutEnd(text)}"` },
  { name: 'a comma added after the first word', state: 'INCORRECT', tried: 1060, make: onlyIf(/^\S*[a-z\]] +[a-z[]/i, (text) => text.replace(' ', ', ')) },
  { name: 'an ellipsis between the first two words', state: 'INCORRECT', tried: 1060, make: onlyIf(/^\S*[a-z\]] +[a-z[]/i, (text) => text.replace(' ', '...')) },
  { name: 'a dash between the first two words', state: 'INCORRECT', tried: 1060, make: onlyIf(/^\S*[a-z\]] +[a-z[]/i, (text) => text.replace(' ', ' - ')) },
  // Other words.
  { name: 'apostrophes removed', state: 'INCORRECT', tried: 79, make: onlyIf(/['’]/, (text) => text.replace(/['’]/g, '')) },
  { name: 'hyphens removed', state: 'INCORRECT', tried: 99, make: onlyIf(/[a-z]-[a-z]/i, (text) => text.replace(/-/g, '')) },
  { name: 'hyphens as spaces', state: 'INCORRECT', tried: 99, make: onlyIf(/[a-z]-[a-z]/i, (text) => text.replace(/-/g, ' ')) },
  { name: 'brackets of placeholders removed', state: 'INCORRECT', tried: 19, make: onlyIf(/\[/, (text) => text.replace(/[[\]]/g, '')) },
  { name: 'slashes as spaces', state: 'INCORRECT', tried: 4, make: onlyIf(/\//, (text) => text.replace(/\//g, ' ')) },
  { name: 'all spaces removed', state: 'INCORRECT', tried: 1078, make: (text) => (words(text).length < 2 ? null : words(text).join('')) },
  { name: 'first two words swapped', state: 'INCORRECT', tried: 1078, make: fromWords(2, ([first, second, ...rest]) => [second, first, ...rest]) },
  { name: 'a word added at the end', state: 'INCORRECT', tried: 1204, make: (text) => `${withoutEnd(text)} indeed` },
  { name: 'the last word replaced', state: 'INCORRECT', tried: 1204, make: fromWords(1, (list) => [...list.slice(0, -1), 'banana']) },
  { name: 'first word without its last letter', state: 'INCORRECT', tried: 666, make: onlyIf(/^[a-z]{4,}(?![a-z])/i, (text) => text.replace(/^([a-z]+)[a-z]/i, '$1')) },
  { name: 'without a middle word', state: 'INCORRECT', tried: 838, make: fromWords(3, (list) => list.filter((_, index) => index !== Math.floor(list.length / 2))) },
  // Parts.
  { name: 'without the last word', state: 'PARTIAL', tried: 1078, make: fromWords(2, (list) => list.slice(0, -1)) },
  { name: 'without the first word', state: 'PARTIAL', tried: 1078, make: fromWords(2, (list) => list.slice(1)) },
  { name: 'without the last word, with a full stop', state: 'PARTIAL', tried: 1078, make: fromWords(2, (list) => [withoutEnd(list.slice(0, -1).join(' ')) + '.']) },
  { name: 'without the last word, with a question mark', state: 'INCORRECT', tried: 1078, make: fromWords(2, (list) => [withoutEnd(list.slice(0, -1).join(' ')) + '?']) },
  { name: 'without the last word, after a question mark', state: 'INCORRECT', tried: 1078, make: fromWords(2, (list) => ['?', ...list.slice(0, -1)]) }
];

/** Nothing that could be an answer. Every entry gives EMPTY. */
export const EMPTY_INPUTS = ['', '   ', '\n', ' ', '…', '...', '?', '!', ' . , ! ', '"', '«»', '—', '- -', "'"];
