import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createCatalog } from '../../content/catalog';
import { realMaterials } from '../../test/content';
import { resetDatabase } from '../../test/database';
import { describeExperimental, describeStable } from '../../test/product';

/** Reverse Practice on its page, with one entry at a time, so that nothing is random. */
const catalog = createCatalog(realMaterials);
const cleanups: (() => void)[] = [];
const phrase = (id: string) => catalog.phrases.find((item) => item.id === id)!;
const word = (id: string) => catalog.wordIndex.find((item) => item.id === id)!;

const CORRECT = 'Correct. Good job.';
const PARTIAL = 'That is part of the answer. Try the whole text.';
const INCORRECT = 'Not exact yet. Show the answer and repeat it aloud.';
const EMPTY = 'Type the English answer first, or show it.';

async function open(entries: { phrases?: unknown[]; wordIndex?: unknown[] }, hide: string[] = []) {
  vi.resetModules();
  const svelte = await import('svelte');
  const state = await import('../../state');
  await state.initState();
  for (const id of hide) state.progress.hideItem('phrase', id);
  const { default: Page } = await import('./ReversePracticePage.svelte');
  const root = document.createElement('main');
  document.body.appendChild(root);
  const component = svelte.mount(Page, { target: root, props: { catalog: { ...catalog, phrases: [], wordIndex: [], ...entries } as typeof catalog } });
  svelte.flushSync();
  cleanups.push(() => { svelte.unmount(component); root.remove(); });
  const press = (label: string) => { [...root.querySelectorAll('button')].find((button) => button.textContent!.includes(label))!.click(); svelte.flushSync(); };
  const status = () => root.querySelector('[role="status"]')!.textContent;
  const answer = async (typed: string) => {
    const field = root.querySelector('textarea')!;
    field.value = typed;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    svelte.flushSync();
    press('Check answer');
    // The line is emptied first, then written.
    await svelte.tick();
    await svelte.tick();
    return status();
  };
  return { root, press, status, answer };
}

beforeEach(() => resetDatabase());
afterEach(() => cleanups.splice(0).forEach((close) => close()));

describeExperimental('Reverse Practice judges the whole answer', () => {
  it('announces one of four results in the status line, and a retry replaces it', async () => {
    const page = await open({ phrases: [phrase('phrase-028')] });
    expect(page.status()).toBe('');
    expect(await page.answer('')).toBe(EMPTY);
    expect(await page.answer(' … ')).toBe(EMPTY);
    expect(await page.answer('e')).toBe(INCORRECT);
    expect(await page.answer('combine')).toBe(PARTIAL);
    expect(await page.answer(phrase('phrase-028').phrase.toUpperCase())).toBe(CORRECT);
  });

  it('accepts a verified alternative, also for the word of the phrase, and no label', async () => {
    const certification = await open({ phrases: [phrase('ai-certification-phrase-025')] });
    expect(await certification.answer('outcome owner')).toBe(PARTIAL);
    const metric = await open({ phrases: [phrase('ai-certification-phrase-117')] });
    expect(await metric.answer('time to reviewed decision')).toBe(CORRECT);
    const asWord = await open({ wordIndex: [word('ai-certification-word-117')] });
    expect(await asWord.answer('Time to reviewed decision.')).toBe(CORRECT);
    const label = await open({ phrases: [phrase('agent-vocab-024')] });
    expect(await label.answer('Three forms: reduce — reduced — reduced')).toBe(INCORRECT);
  });

  it('accepts each answer of two entries that show the same prompt', async () => {
    for (const [id, other] of [['advanced-linking-002-nevertheless', 'Nonetheless'], ['advanced-linking-005-nonetheless', 'Nevertheless, …'], ['phrase-009', 'what is more'], ['advanced-linking-007-furthermore', 'In addition'], ['phrase-005', 'As I see it'], ['presentation-phrase-085', 'Therefore'], ['phrase-051', 'provided that'], ['phrase-081', 'Assuming that']]) {
      expect(await (await open({ phrases: [phrase(id)] })).answer(other)).toBe(CORRECT);
    }
  });

  it('needs a comma that separates two items of a list', async () => {
    const page = await open({ phrases: [phrase('agent-vocab-075')] });
    expect(await page.answer('The framework controls risk through memory rules validation, and human-in-the-loop review.')).toBe(INCORRECT);
    expect(await page.answer('The framework controls risk through memory rules, validation and human-in-the-loop review')).toBe(CORRECT);
  });

  it('writes the result into the status line again when it is the same as before', async () => {
    const page = await open({ phrases: [phrase('phrase-028')] });
    const check = [...page.root.querySelectorAll('button')].find((button) => button.textContent?.includes('Check answer'))!;
    check.focus();
    await page.answer('combine');
    expect(document.activeElement).toBe(check);
    const shown: string[] = [];
    const line = page.root.querySelector('[role="status"]')!;
    const observer = new MutationObserver(() => { shown.push(line.textContent!); });
    observer.observe(line, { childList: true, characterData: true, subtree: true });
    expect(await page.answer('combine')).toBe(PARTIAL);
    await Promise.resolve();
    observer.disconnect();
    // Empty in between, and the same element: a screen reader gets a change of a line that it already knows.
    expect(shown).toEqual(['', PARTIAL]);
    expect(page.root.querySelector('[role="status"]')).toBe(line);
    expect(document.activeElement).toBe(check);
  });

  it('keeps the line empty when the next entry comes before the result', async () => {
    const page = await open({ phrases: [phrase('phrase-028')] });
    const pending = page.answer('combine');
    page.press('Next phrase');
    expect(await pending).toBe('');
  });

  it('answers an imported text of marks alone by exactly these marks', async () => {
    const page = await open({ phrases: [{ ...phrase('phrase-028'), collectionId: 'user:00000000-0000-4000-8000-000000000001', phrase: '?!', commonAlternatives: undefined }] });
    expect(await page.answer('?')).toBe(EMPTY);
    expect(await page.answer('?!')).toBe(CORRECT);
  });

  it('stores nothing and asks for nothing when an answer is checked', async () => {
    const page = await open({ phrases: [phrase('phrase-028')] });
    const request = vi.spyOn(globalThis, 'fetch');
    const transactions = vi.spyOn(IDBDatabase.prototype, 'transaction');
    const stored = vi.spyOn(Storage.prototype, 'setItem');
    await page.answer('combine');
    expect([request.mock.calls.length, transactions.mock.calls.length, stored.mock.calls.length]).toEqual([0, 0, 0]);
    vi.restoreAllMocks();
  });

  it('judges an imported entry by its own text only, with its inner punctuation', async () => {
    const collectionId = 'user:00000000-0000-4000-8000-000000000001';
    const imported = { ...phrase('ai-certification-phrase-025'), collectionId, phrase: "Let's eat, grandma.", commonAlternatives: undefined };
    const page = await open({ phrases: [imported] });
    expect(await page.answer('outcome owner')).toBe(INCORRECT);
    expect(await page.answer("Let's eat grandma")).toBe(INCORRECT);
    expect(await page.answer('LET’S EAT, GRANDMA')).toBe(CORRECT);
  });

  it('takes an imported word literally even when it links to a phrase', async () => {
    const collectionId = 'user:00000000-0000-4000-8000-000000000001';
    const imported = { ...word('ai-certification-word-117'), collectionId, term: 'Wait… here' };
    const page = await open({ wordIndex: [imported] });
    expect(await page.answer('time to reviewed decision')).toBe(INCORRECT);
    expect(await page.answer('wait here')).toBe(INCORRECT);
    expect(await page.answer('wait...here')).toBe(CORRECT);
  });

  it('needs the final question mark of an imported question, and not the one of a built-in question', async () => {
    const collectionId = 'user:00000000-0000-4000-8000-000000000001';
    const imported = await open({ phrases: [{ ...phrase('ai-certification-phrase-025'), collectionId, phrase: 'You agree?', commonAlternatives: undefined }] });
    expect(await imported.answer('you agree')).toBe(INCORRECT);
    expect(await imported.answer('you agree?')).toBe(CORRECT);
    expect(await (await open({ phrases: [phrase('small-talk-meet-04')] })).answer('have we met before')).toBe(CORRECT);
  });

  it('keeps the visible label, the language marks and the one status line', async () => {
    const page = await open({ phrases: [phrase('phrase-028')] });
    await page.answer('combine');
    const field = page.root.querySelector('textarea')!;
    expect(field.closest('label')!.textContent).toContain('Your answer in English');
    expect(field.lang).toBe('en');
    expect(page.root.querySelector('.reverse-card__prompt')!.getAttribute('lang')).toBe('uk');
    expect(page.root.querySelector('.reverse-card__prompt')!.getAttribute('translate')).toBe('no');
    expect(page.root.querySelectorAll('[role="status"]')).toHaveLength(1);
  });

  it('clears the answer, the result and the shown text with the next entry, and changes no judgement when the answer is shown', async () => {
    const page = await open({ phrases: [phrase('phrase-028')] });
    await page.answer('combine');
    page.press('Show answer');
    expect(page.status()).toBe(PARTIAL);
    expect(page.root.querySelector('.practice-answer__english')!.textContent).toBe(phrase('phrase-028').phrase);
    page.press('Next phrase');
    expect(page.status()).toBe('');
    expect(page.root.querySelector('textarea')!.value).toBe('');
    expect(page.root.querySelector('.practice-answer__english')).toBeNull();
  });

  it('shows no exercise when every entry is hidden', async () => {
    const page = await open({ phrases: [phrase('phrase-028')] }, ['phrase-028']);
    expect(page.root.querySelector('textarea')).toBeNull();
  });
});

describeStable('Reverse Practice of the released version stays as it is', () => {
  it('keeps its two messages and its check', async () => {
    const page = await open({ phrases: [phrase('phrase-028')] });
    expect(await page.answer('e')).toBe('Looks close. Good job.');
    expect(await page.answer('')).toBe(INCORRECT);
    expect(await page.answer(`${phrase('phrase-028').phrase.replace(/\.$/, '')}!`)).toBe(INCORRECT);
    expect(await page.answer(phrase('phrase-028').phrase)).toBe('Looks close. Good job.');
  });
});
