import type { CatalogReference } from '../lessonReference';
type Reference = CatalogReference | { text: string };
type Base = { id: string; title: string; source: Reference };
type WordLesson = Base & {
  section: 'word'; word: string; sense: string; uk: string; syllables: string[];
  primary: number; ipa: string; cue: string;
};
type Situation = { word: string; context: string; uk: string };
type SentenceLesson = Base & { section: 'sentence'; situations: Situation[] };
export type StressLesson = WordLesson | SentenceLesson;
export type StressMode = 'learn' | 'practise' | 'echo' | 'speak';

const agenda = { entryId: 'presentation-phrase-011', revision: '873bb9044df9' };
const meeting = { entryId: 'topic-communication-in-distributed-t-002-a-short-written-update-can-s', revision: '933219f5b649' };

export const STRESS_LESSONS: StressLesson[] = [
  { section: 'word', id: 'record-noun', title: 'Record · noun', word: 'record', sense: 'a saved account of something', uk: 'запис',
    syllables: ['rec','ord'], primary: 0, ipa: '/ˈrɛkɚd/', source: { text: 'We kept a record of the call.' },
    cue: 'Give the first syllable prominence. The second has a reduced, r-colored vowel.' },
  { section: 'word', id: 'record-verb', title: 'Record · verb', word: 'record', sense: 'to capture sound for later', uk: 'записувати',
    syllables: ['re','cord'], primary: 1, ipa: '/rɪˈkɔrd/', source: { text: 'May I record our conversation?' },
    cue: 'Start lightly and bring out the second syllable as you say what you want to do.' },
  { section: 'word', id: 'present-noun', title: 'Present · noun', word: 'present', sense: 'a gift', uk: 'подарунок',
    syllables: ['pres','ent'], primary: 0, ipa: '/ˈprɛzənt/', source: { text: 'We wrapped the present for our neighbor.' },
    cue: 'Bring out the first vowel. Keep the ending light as you name the gift.' },
  { section: 'word', id: 'present-verb', title: 'Present · verb', word: 'present', sense: 'to show or explain something to an audience', uk: 'представляти',
    syllables: ['pre','sent'], primary: 1, ipa: '/prɪˈzɛnt/', source: { text: 'I will present our findings on Friday.' },
    cue: 'Move quickly through the opening syllable and give the second vowel more prominence.' },
  { section: 'word', id: 'object-noun', title: 'Object · noun', word: 'object', sense: 'a physical thing', uk: 'предмет',
    syllables: ['ob','ject'], primary: 0, ipa: '/ˈɑbdʒɛkt/', source: { text: 'A metal object fell out of the bag.' },
    cue: 'Start with the prominent vowel. The second syllable can still have a clear vowel.' },
  { section: 'word', id: 'object-verb', title: 'Object · verb', word: 'object', sense: 'to voice opposition', uk: 'заперечувати',
    syllables: ['ob','ject'], primary: 1, ipa: '/əbˈdʒɛkt/', source: { text: 'I object to the proposed delay.' },
    cue: 'Use a light opening vowel and bring out the second syllable when you voice disagreement.' },
  { section: 'word', id: 'agenda', title: 'Agenda', word: 'agenda', sense: 'the plan of topics for a meeting', uk: 'порядок денний',
    syllables: ['a','gen','da'], primary: 1, ipa: '/əˈdʒɛndə/', source: agenda,
    cue: 'Give the middle syllable prominence. The vowels on either side can be short and reduced.' },
  { section: 'word', id: 'meeting', title: 'Meeting', word: 'meeting', sense: 'a gathering to discuss something', uk: 'зустріч, нарада',
    syllables: ['meet','ing'], primary: 0, ipa: '/ˈmitɪŋ/', source: meeting,
    cue: 'Keep the first syllable prominent as you add the unstressed ending.' },
  { section: 'sentence', id: 'report', title: 'Requesting a report', source: { text: 'I need the report today.' }, situations: [
    { word: 'I', context: 'Your colleague thinks the director needs it. Clarify who needs it.', uk: 'Звіт потрібен саме мені.' },
    { word: 'need', context: 'Someone assumes the report would just be nice to have. Explain how necessary it is.', uk: 'Звіт справді необхідний.' },
    { word: 'report', context: 'A colleague offers the slides. Specify which document you need.', uk: 'Мені потрібен саме звіт.' },
    { word: 'today', context: 'A colleague offers to send it tomorrow. Clarify the deadline.', uk: 'Звіт потрібен уже сьогодні.' }] },
  { section: 'sentence', id: 'agenda-focus', title: 'Opening a meeting', source: agenda, situations: [
    { word: 'agenda', context: 'Someone expects the minutes. Identify what you are handing out.', uk: 'Це саме порядок денний, а не протокол.' },
    { word: 'today', context: 'Everyone has yesterday’s agenda. Specify which day this one covers.', uk: 'Це порядок денний на сьогодні.' }] },
  { section: 'sentence', id: 'coffee', title: 'Inviting someone', source: { entryId: 'small-talk-coffee-01', revision: 'd65967e6c723' }, situations: [
    { word: 'you', context: 'Your friend thinks the invitation is for someone else. Clarify whom you are inviting.', uk: 'Запрошення адресоване саме тобі.' },
    { word: 'coffee', context: 'You have already talked about tea. Suggest a different drink.', uk: 'Цього разу пропоную каву.' }] },
  { section: 'sentence', id: 'work-update', title: 'Choosing an update', source: meeting, situations: [
    { word: 'written', context: 'The team expects a spoken update. Specify the format you have in mind.', uk: 'Пропоную письмове повідомлення.' },
    { word: 'long', context: 'The team is happy with short meetings. Specify which meetings take too much time.', uk: 'Йдеться про тривалі наради.' }] },
  { section: 'sentence', id: 'evening-walk', title: 'Making evening plans', source: { entryId: 'conditionals-first-01', revision: '8e2dbd1c8fc2' }, situations: [
    { word: 'early', context: 'Finishing at your usual time leaves no time outdoors. Specify the condition.', uk: 'Для прогулянки важливо закінчити роботу раніше.' },
    { word: 'walk', context: 'A friend expects you to go for a run. Clarify the activity you plan.', uk: 'Я планую саме прогулянку.' }] }
];

export function sentenceParts(sentence: string): string[] {
  return sentence.split(/([A-Za-z]+(?:['’][A-Za-z]+)*)/u);
}

export function validLesson(lesson: StressLesson, sentence: string): boolean {
  const words = sentenceParts(sentence).filter((_, i) => i % 2 === 1);
  if (!lesson.id.trim() || !lesson.title.trim() || words.length < 3) return false;
  if (lesson.section === 'word') {
    return words.some(word => word.toLowerCase() === lesson.word) &&
      lesson.syllables.length >= 2 && [...lesson.syllables].every(s => typeof s === 'string' && /^[a-z]+$/u.test(s)) &&
      lesson.syllables.join('') === lesson.word && Number.isInteger(lesson.primary) &&
      lesson.primary >= 0 && lesson.primary < lesson.syllables.length &&
      /^\/[^/ˈ]*ˈ[^/ˈ]+\/$/u.test(lesson.ipa) && Boolean(lesson.sense.trim() && lesson.uk.trim() && lesson.cue.trim());
  }
  return lesson.situations.length >= 2 && [...lesson.situations].every(s => s && words.filter(w => w === s.word).length === 1 && s.context.trim() && s.uk.trim()) &&
    new Set(lesson.situations.map(s => s.word)).size === lesson.situations.length;
}

export function writtenChoices(lesson: StressLesson): string[] {
  return lesson.section === 'word' ? lesson.syllables : lesson.situations.map(s => s.word);
}

export function correctChoice(lesson: StressLesson, situation: number): number {
  return lesson.section === 'word' ? lesson.primary : situation;
}
