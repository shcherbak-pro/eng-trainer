import type { CatalogReference } from '../lessonReference';
import { normalizeTargetText } from '../spokenTarget.js';

export const sources = {
  linking: 'Guskaroska and colleagues, Teaching Pronunciation with Confidence, chapter 10 (Iowa State University)',
  weak: 'University of Michigan, English Language Institute, Reductions, p. 52',
  casual: 'Cambridge Dictionary, US entry for “wanna” (Cambridge University Press)',
  place: 'Broeders and Gussenhoven, An Introduction to American English Phonetics, §13.3.1',
  blend: 'University of Nevada, Las Vegas, Phonological Change – Consonants, Palatalization',
  loss: 'Broeders and Gussenhoven, An Introduction to American English Phonetics, §13.8.2'
};

export type ConnectedMode = 'learn' | 'practise' | 'echo' | 'speak';
export type ConnectedLesson = {
  id: string;
  title: string;
  source: CatalogReference;
  category: 'Linking' | 'Weak forms' | 'Reduction' | 'Assimilation' | 'Elision' | 'Combined';
  boundaries: string[];
  cue: string;
  note: string;
  technique: string;
  references: (keyof typeof sources)[];
  question: string;
  choices: [string, string, string];
  answer: number;
};

// Titles describe situations. No cue, notation or exercise choice is a playback target.
export const CONNECTED_LESSONS: ConnectedLesson[] = [
  {
    id: 'walk', title: 'An evening walk', category: 'Linking',
    source: { entryId: 'conditionals-first-01', revision: '8e2dbd1c8fc2' },
    boundaries: ['work early'], references: ['linking'],
    cue: 'The final /k/ in “work” can lead straight into the first vowel of “early”.',
    note: 'The two words can sound like one continuous stretch. Hearing the /k/ close to “early” can make “work” harder to spot.',
    technique: 'Say “work”, then release the /k/ into “early”. Keep the same smooth join in the full sentence.',
    question: 'Where can a final /k/ lead into a vowel?',
    choices: ['finish work', 'work early', 'a walk'], answer: 1
  },
  {
    id: 'first-step', title: 'Resolving a disagreement', category: 'Linking',
    source: { entryId: 'topic-conflict-resolution-team-probl-002-the-first-step-is-to-underst', revision: '809c00e88d02' },
    boundaries: ['step is'], references: ['linking'],
    cue: 'In “step is”, the lips can open from /p/ directly into the vowel in “is”.',
    note: 'A listener may hear the /p/ as if it starts the next word. It still belongs to “step” in writing.',
    technique: 'Close your lips for the end of “step”. Open them into “is” without adding an extra vowel.',
    question: 'Where can the lips open from /p/ straight into a vowel?',
    choices: ['step is', 'first step', 'is to'], answer: 0
  },
  {
    id: 'plan', title: 'Starting small', category: 'Weak forms',
    source: { entryId: 'presentation-phrase-075', revision: '14a40727bf53' },
    boundaries: ['can start'], references: ['weak'],
    cue: 'When the action matters most, “can” before “start” may sound like /kən/.',
    note: 'The symbol /ə/ stands for schwa, a relaxed vowel. A fuller /kæn/ can draw attention to what is possible.',
    technique: 'Say the sentence with a light “can”. Then stress “can” as if someone doubted the plan.',
    question: 'Which change illustrates a weak form of “can” when you emphasize “start”?',
    choices: ['Switch from /kən/ to /kæn/', 'Keep /kæn/ and lengthen the vowel', 'Switch from /kæn/ to /kən/'], answer: 2
  },
  {
    id: 'agenda', title: 'Introducing an agenda', category: 'Weak forms',
    source: { entryId: 'presentation-phrase-011', revision: '873bb9044df9' },
    boundaries: ['for today'], references: ['weak'],
    cue: 'In “for today”, an unstressed “for” can be brief, with a relaxed vowel and an American r sound, /fər/.',
    note: 'A short “for” leaves more room for the day you are announcing. Accents differ in the vowel and in whether the r is audible before /t/.',
    technique: 'Say “today” clearly. Add a light “for” in front, then put the phrase back into the announcement.',
    question: 'In “for today”, which reading of “for” reduces the vowel and keeps the American r sound?',
    choices: ['The vowel of “four” with r', 'A relaxed /ə/ with r', 'A relaxed /ə/ without r'], answer: 1
  },
  {
    id: 'practical', title: 'Setting a goal', category: 'Reduction',
    source: { entryId: 'presentation-phrase-007', revision: '150ef42b2453' },
    boundaries: ['want to'], references: ['linking', 'casual'],
    cue: 'Before the verb “keep”, “want to” can compress into two quick syllables with no clear t sound.',
    note: 'This informal reduction can make “to” hard to hear. In a deliberate presentation you may prefer a clearer “want to”. Both express the same intention here.',
    technique: 'Start with a clear “want to keep”. Try it again conversationally, letting “to” become lighter.',
    question: 'In “want to keep”, a speaker moves straight from /n/ to a weak vowel. How would the two t’s sound in this casual reading?',
    choices: ['Neither t is heard clearly', 'They make one clear t sound', 'Each t has a separate release'], answer: 0
  },
  {
    id: 'meeting', title: 'Meeting face to face', category: 'Assimilation',
    source: { entryId: 'small-talk-meet-06', revision: '7120709c7444' },
    boundaries: ['in person'], references: ['place'],
    cue: 'In “in person”, the lips may close early for /p/, making the end of “in” sound more like [m].',
    note: 'The nasal sound can shift toward the lip position of the next consonant. An ordinary [n] is also possible.',
    technique: 'Say “in person” slowly. Repeat it smoothly, noticing when your lips meet for “person”.',
    question: 'Which pair puts a final /n/ just before a sound made with both lips?',
    choices: ['meet you', 'in person', 'you in'], answer: 1
  },
  {
    id: 'lunch', title: 'Asking about lunch', category: 'Assimilation',
    source: { entryId: 'small-talk-coffee-04', revision: '18f07447eec7' },
    boundaries: ['did you'], references: ['blend', 'linking'],
    cue: 'In “did you”, the last /d/ and the y sound /j/ can blend into [dʒ], like the start of “job”.',
    note: 'Even when you hear a single blended sound, the question still has two words here. A more distinct /d/ and /j/ is also possible.',
    technique: 'Keep the pause between the two sentences. In the question, compare a clear “did you” with a smoother join.',
    question: 'Which pair in the question puts /d/ next to the y sound?',
    choices: ['you order', 'What did', 'did you'], answer: 2
  },
  {
    id: 'closing', title: 'Closing a presentation', category: 'Elision',
    source: { entryId: 'presentation-phrase-016', revision: '14ab602d36b0' },
    boundaries: ['next steps'], references: ['loss'],
    cue: 'In “next steps”, the last /t/ of “next” may drop out between two s sounds.',
    note: 'There are several consonants together. You may still hear a clear /t/ in careful speech. A hard-to-hear release alone cannot prove that a sound was omitted.',
    technique: 'Say “next steps” slowly with the /t/. Try a quicker version without forcing a separate release.',
    question: 'In “next steps”, which sound could drop out between the s in “next” and the first s in “steps”?',
    choices: ['The /t/ at the end of “next”', 'The /k/ in “next”', 'The /t/ in “steps”'], answer: 0
  },
  {
    id: 'teamwork', title: 'Building trust', category: 'Elision',
    source: { entryId: 'topic-teamwork-001-good-teamwork-starts-with-tr', revision: 'ed5da8ef0419' },
    boundaries: ['and clear'], references: ['loss', 'weak'],
    cue: 'In “and clear”, the /d/ in “and” may be left out between the nasal sound and /k/.',
    note: 'Even when the ending is light, “and” connects two things the team needs. A distinct /d/ is also possible.',
    technique: 'Say “trust and clear communication” with a clear “and”, then try a lighter join while keeping both ideas audible.',
    question: 'Which change in “and clear” would illustrate elision between /n/ and /k/?',
    choices: ['The /n/ shifts toward the back of the mouth', 'The vowel in “and” relaxes to /ə/', 'The final /d/ in “and” drops out'], answer: 2
  },
  {
    id: 'coffee', title: 'A coffee invitation', category: 'Combined',
    source: { entryId: 'small-talk-coffee-01', revision: 'd65967e6c723' },
    boundaries: ['Would you', 'grab a'], references: ['linking', 'blend'],
    cue: '“Would you” may blend /d/ and /j/ into [dʒ]. In “grab a”, the /b/ can link straight into the vowel.',
    note: 'One join can change the sound you hear. The other can keep the same consonant and simply carry it forward. You may hear either, both or neither.',
    technique: 'Try the opening question slowly. Then link “grab a” and repeat the whole invitation in one comfortable breath.',
    question: 'Which pair can blend /d/ and the y sound, and which can link /b/ to a vowel?',
    choices: ['like to · Would you', 'Would you · grab a', 'grab a · a coffee'], answer: 1
  }
];

// Return exact display slices only for distinct, ordered whole-word pairs.
// Preserve punctuation and whitespace even for equivalent catalog replacements.
export function markedPhrase(lesson: ConnectedLesson, phrase: string) {
  const words = [...phrase.matchAll(/[\p{L}’']+/gu)];
  const parts: { text: string; marked: boolean }[] = [];
  let start = 0;
  for (const pair of lesson.boundaries) {
    const matches = words.flatMap((word, index) => {
      const next = words[index + 1];
      if (!next) return [];
      const end = next.index + next[0].length;
      return normalizeTargetText(phrase.slice(word.index, end)) === pair ? [{ from: word.index, end }] : [];
    });
    if (matches.length !== 1 || matches[0].from < start) return [];
    const { from, end } = matches[0];
    parts.push({ text: phrase.slice(start, from), marked: false }, { text: phrase.slice(from, end), marked: true });
    start = end;
  }
  if (!parts.length) return [];
  parts.push({ text: phrase.slice(start), marked: false });
  return parts;
}
