/**
 * Judges an answer in Reverse Practice. Pure: it reads nothing and stores nothing.
 *
 * A text becomes words and the marks between them. Words have to be equal, one by one and in order. Marks decide
 * too: a mark may be left out only where the rules say so, and it is never added or replaced.
 */
export type AnswerResult = 'EMPTY' | 'CORRECT' | 'PARTIAL' | 'INCORRECT';

export type AnswerForm = {
  text: string;
  /**
   * Which marks inside the text have to be typed. Missing: none, for a reviewed text. A list: these words with their
   * mark, as in "rules,". `all`: the text is taken literally, for an imported text that nobody has reviewed.
   */
  marks?: readonly string[] | 'all';
};

/** `marks[i]` stands before word `i`. The last one stands after the last word. */
type Parsed = { words: string[]; marks: string[] };

/** One spelling for what a keyboard, a phone and the content write differently. */
function plain(text: string): string {
  return text
    .replace(/[\u00AD\u200B\u2060]/g, '')
    .normalize('NFC')
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[“”„«»]/g, '"')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/\.{3}/g, '…')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** An ellipsis stands between words, also without spaces. Another mark belongs to the word that it is written to. */
function parse(normalized: string): Parsed {
  const parsed: Parsed = { words: [], marks: [''] };
  for (const token of normalized.split(/(…)| /).filter(Boolean)) {
    let end = token.length;
    while (end && '.,;:!?…'.includes(token[end - 1])) end--;
    const marks = token.slice(end);
    const word = token.slice(0, end);
    if (word) {
      parsed.words.push(word);
      parsed.marks.push(marks);
    } else parsed.marks[parsed.marks.length - 1] += marks;
  }
  return parsed;
}

/** Marks before or between words. */
function inside(typed: string, form: Parsed, at: number, required: AnswerForm['marks']): boolean {
  const expected = form.marks[at];
  if (typed === expected) return true;
  if (required === 'all') return false;
  // Optional marks can be omitted, never inserted or reordered (for example "…,").
  let next = 0;
  for (const mark of expected) {
    if (typed[next] === mark) next++;
    else if (mark !== '…' && required?.some((word) => plain(word) === form.words[at - 1] + mark)) return false;
  }
  return next === typed.length;
}

/** Marks after the last typed word. Only a question mark can change what an answer says. */
function after(typed: string, form: Parsed, at: number, required: AnswerForm['marks']): boolean {
  const asked = typed.includes('?');
  const question = form.marks[at].includes('?');
  if (required !== 'all') return !asked || question;
  return at === form.words.length ? asked === question : typed === '' || typed === form.marks[at];
}

/** Whether the typed words stand in the form from word `start` on, with marks that the form allows. */
function standsAt(typed: Parsed, form: Parsed, start: number, required: AnswerForm['marks']): boolean {
  const { words, marks } = typed;
  return words.every((word, index) => word === form.words[start + index])
    // What stands before a part belongs to the words that were left out.
    && (inside(marks[0], form, start, required) || (words.length < form.words.length && marks[0] === ''))
    && marks.slice(1, -1).every((mark, index) => inside(mark, form, start + index + 1, required))
    && after(marks[words.length], form, start + words.length, required);
}

export function checkAnswer(forms: readonly AnswerForm[], answer: string): AnswerResult {
  const normalized = plain(answer);
  if (/^[ .,;:!?…"'-]*$/.test(normalized)) {
    // An imported text can consist of marks alone. It is answered by exactly these marks.
    return normalized && forms.some((form) => form.marks === 'all' && plain(form.text) === normalized) ? 'CORRECT' : 'EMPTY';
  }
  const typed = parse(normalized);
  const accepted = forms.map((form) => ({ form: parse(plain(form.text)), required: form.marks }));
  // Every complete form is tried before any part: a short accepted answer can be a part of a longer one.
  if (accepted.some(({ form, required }) => form.words.length === typed.words.length && standsAt(typed, form, 0, required))) return 'CORRECT';
  const isPart = ({ form, required }: (typeof accepted)[number]): boolean =>
    typed.words.length < form.words.length && form.words.some((_, start) => start + typed.words.length <= form.words.length && standsAt(typed, form, start, required));
  return accepted.some(isPart) ? 'PARTIAL' : 'INCORRECT';
}
