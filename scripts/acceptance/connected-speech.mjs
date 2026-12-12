import { writeFileSync } from 'node:fs';
import { waitForCapture } from './synthetic-capture.mjs';
import { checkPreparedPcm } from './speech-timing.mjs';

const walk = "If I finish work early, I'll go for a walk.";
const activity = (page, name = 'connected-speech') => page.locator('[data-activity="' + name + '"]').click();
const panel = page => page.locator('[data-connected]');
const button = (page, name) => panel(page).getByRole('button', { name, exact: true });
const select = page => panel(page).getByRole('combobox', { name: 'Lesson', exact: true });
const action = (page, name) => page.locator('[data-action="' + name + '"]');
const focused = locator => locator.evaluate(el => el === document.activeElement);
const tracksEnded = () => window.__streams.every(s => s.getTracks().every(t => t.readyState === 'ended'));
const noResults = page => page.locator('[data-heard-text], [data-speech-timing], [data-attempt-comparison]').count().then(n => n === 0);

export async function connectedBeforeModel({ page, check, requests, out }) {
  await activity(page);
  await page.locator('[data-connected-phrase]').waitFor();
  const tree = await panel(page).ariaSnapshot();
  check('connected-ten-lessons-and-text-cue', await select(page).locator('option').count() === 10 &&
    tree.includes('The final /k/') && tree.includes('Якщо я закінчу') &&
    await page.locator('[data-connected-phrase] strong').innerText() === 'work early');
  await button(page, 'Try the written exercise').press('Enter');
  check('connected-keyboard-practise', await focused(button(page, 'Practise')));
  await page.locator('[data-layout-actions]').selectOption('expand');
  const question = await panel(page).ariaSnapshot();
  writeFileSync(out + '.connected-question.yml', question, { flag: 'wx' });
  check('connected-expanded-withholds-answer', !question.includes('The final /k/') &&
    !await panel(page).locator('details, [data-connected-phrase] strong, [aria-labelledby="connected-question"] [aria-pressed="true"]').count());
  const wrong = button(page, 'finish work');
  await wrong.press('Enter');
  const retry = await panel(page).ariaSnapshot();
  writeFileSync(out + '.connected-retry.yml', retry, { flag: 'wx' });
  check('connected-context-feedback', await focused(wrong) &&
    await panel(page).getByRole('status').innerText() === 'Try again. Read the phrase and the question.' &&
    !retry.includes('The final /k/') && !retry.includes('Continue to Listen and Echo') &&
    !await panel(page).locator('details, [data-connected-phrase] strong').count());
  await button(page, 'work early').press('Enter');
  check('connected-answer', (await panel(page).getByRole('status').innerText()).startsWith('Yes. The final /k/') &&
    await page.locator('[data-connected-phrase] strong').innerText() === 'work early' &&
    await panel(page).locator('details[open]').count() === 2);
  await button(page, 'Continue to Listen and Echo').press('Enter');
  check('connected-keyboard-echo', await focused(button(page, 'Listen and Echo')));
  const play = action(page, 'connected-play');
  const message = page.locator('[data-connected-playback]');
  await play.click();
  check('connected-full-local-phrase', await page.evaluate(text => window.__utterance.text === text &&
    window.__utterance.voice.localService && window.__utterance.rate === 0.88, walk) &&
    (await panel(page).innerText()).includes('skip the sound pattern'));
  await page.evaluate(() => { window.__old = window.__utterance; });
  await play.click();
  await page.evaluate(() => window.__old.onend());
  check('connected-replaced-callback-ignored', await message.innerText() === 'Listening to the complete phrase.');
  await page.evaluate(() => { window.__speaking = false; window.__utterance.onend(); });
  await button(page, 'Next round').press('Enter');
  check('connected-controlled-second-round', await focused(play) && (await panel(page).innerText()).includes('Round 2') &&
    await page.evaluate(text => window.__utterance.text === text && !window.__requests.length, walk));
  await button(page, 'Stop listening').press('Space');
  await page.evaluate(() => window.__utterance.onend());
  check('connected-stopped-callback-ignored', await message.innerText() === 'Playback stopped.' && await focused(play) &&
    !await button(page, 'Next round').count());
  await play.click();
  await select(page).selectOption('coffee');
  await page.locator('[data-connected-guide]').waitFor();
  await page.evaluate(() => window.__utterance.onend());
  check('connected-lesson-interrupts', !await message.count() && await page.evaluate(() => !window.__speaking));
  await button(page, 'Listen and Echo').click();
  await play.click();
  check('connected-combined-ordinary-text', await page.evaluate(() => window.__utterance.text === 'Would you like to grab a coffee?') &&
    await page.locator('[data-connected-phrase] strong').count() === 2);
  await button(page, 'Continue to Speak').press('Enter');
  check('connected-keyboard-speak', await focused(button(page, 'Speak')) && await page.evaluate(() => !window.__speaking));
  await button(page, 'Go to recording controls').press('Enter');
  check('connected-model-free', !requests.some(url => url.includes('/models/')) && !await action(page, 'record').count() &&
    await page.evaluate(() => !window.__requests.length && document.activeElement.id === 'speech-model'));
  await activity(page, 'practice');
}

export async function connectedAfterModel({ page, check, phase, facts }) {
  const result = facts.connected = {};
  const record = action(page, 'record');
  const play = action(page, 'connected-play');
  const speak = async () => {
    await page.locator('[data-connected-phrase]').waitFor();
    await button(page, 'Speak').click();
  };
  await activity(page);
  await speak();
  await play.click();
  await button(page, 'Go to recording controls').press('Enter');
  check('connected-record-focus-and-shared-settings', await focused(record) &&
    await page.evaluate(() => window.__utterance.lang === 'en-GB' && window.__utterance.rate === 0.88));
  async function capture(id, mode, text = walk) {
    await page.evaluate(reply => { window.__reply = reply; window.__releaseReply = undefined; }, { mode, text });
    await record.click();
    await phase('recording');
    check('connected-interlock-' + id, await play.isDisabled() && await page.evaluate(() => !window.__requests.at(-1).referencePlaying));
    await waitForCapture(page);
    await action(page, 'stop').press('Enter');
    if (mode === 'deferred') await page.waitForFunction(() => typeof window.__releaseReply === 'function');
    else await phase('ready');
  }
  await capture('first', 'real');
  await checkPreparedPcm(page, (id, pass, details) => check('connected-' + id, pass, details), result);
  result.transcript = await page.locator('[data-heard-text]').innerText();
  check('connected-real-worker-and-timing', /clarify the requirements/i.test(result.transcript) &&
    await page.locator('[data-comparison], [data-pace]').count() === 2 && !await page.locator('[data-attempt-comparison]').count());
  check('connected-stable-stop-focus', await page.evaluate(() => document.activeElement.id === 'say-this'));
  await capture('second', 'text');
  check('connected-same-context-comparison', await page.locator('[data-attempt-comparison]').isVisible());

  await action(page, 'next-after-result').press('Enter');
  check('connected-next-focus', await focused(select(page)) && await select(page).inputValue() === 'first-step' && await noResults(page));
  await select(page).selectOption('walk');
  await speak();
  check('connected-no-restored-outcome', await noResults(page));
  await page.evaluate(() => { window.__holdMic = true; window.__releaseMic = undefined; });
  await record.click();
  await page.waitForFunction(() => typeof window.__releaseMic === 'function');
  const count = await page.evaluate(() => window.__streams.length);
  check('connected-pending-cancel-and-interlock', await action(page, 'cancel').isVisible() && await play.isDisabled());
  await select(page).selectOption('lunch');
  await page.evaluate(() => { window.__holdMic = false; window.__releaseMic(); });
  await page.waitForFunction(n => window.__streams.length === n + 1 && window.__streams.at(-1).getTracks().every(t => t.readyState === 'ended'), count);
  check('connected-released-late-microphone', await noResults(page) && await page.evaluate(tracksEnded));
  await speak();
  await capture('stale', 'deferred', 'old lunch reply');
  await page.evaluate(() => { window.__oldConnected = window.__releaseReply; });
  await activity(page, 'practice');
  check('connected-leaving-clears-results', await noResults(page));
  await activity(page);
  await speak();
  await capture('revisit', 'deferred', 'new complete phrase');
  await page.evaluate(() => window.__oldConnected());
  check('connected-stale-worker-rejected', await page.locator('[data-phase="recognizing"]').count() === 1 &&
    await play.isDisabled() && await action(page, 'cancel').isVisible() && await noResults(page));
  await page.evaluate(() => window.__releaseReply());
  await phase('ready');
  check('connected-revisited-fresh-attempt', await page.locator('[data-heard-text]').innerText() === 'new complete phrase' &&
    !await page.locator('[data-attempt-comparison]').count());
  await record.click();
  await phase('recording');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await phase('ready');
  check('connected-hidden-releases', await noResults(page) && await page.evaluate(tracksEnded));
  await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  await play.click();
  await activity(page, 'practice');
  check('connected-navigation-stops-playback', await page.evaluate(() => !window.__speaking) && await noResults(page));
}

// The replaceable-catalog fixture ends in Speak so the caller's disposal test
// also tears down a live Connected Speech recording.
export async function connectedCatalogChanges(page, check) {
  const revise = text => page.evaluate(text => window.reviseCatalog(text, false, 'conditionals-first-01', 'Тестовий переклад'), text);
  const record = action(page, 'record');
  const recording = page.locator('[data-phase="recording"]');
  const finish = async () => {
    await waitForCapture(page);
    await action(page, 'stop').click();
    await page.locator('[data-pace]').waitFor();
  };
  await revise(walk);
  await activity(page);
  await button(page, 'Speak').click();
  await page.evaluate(() => { window.__reply = { mode: 'text', text: 'a complete phrase' }; });
  await record.click();
  await recording.waitFor();
  await revise(walk.replace('work early', 'work  early'));
  check('connected-equivalent-catalog-keeps-capture', await recording.count() === 1 && !await page.evaluate(tracksEnded));
  await finish();
  await revise(walk);
  check('connected-equivalent-catalog-keeps-result', await page.locator('[data-pace]').isVisible());
  await record.click();
  await recording.waitFor();
  await finish();
  check('connected-equivalent-comparison', await page.locator('[data-attempt-comparison]').isVisible());
  await revise(walk.replace('walk.', 'run.'));
  check('connected-changed-revision-clears', !await record.count() && await noResults(page));
  await page.getByText(/unavailable for the current catalog revision/).waitFor();
  await revise(walk);
  await record.click();
  await recording.waitFor();
  await finish();
  check('connected-restored-target-starts-fresh', !await page.locator('[data-attempt-comparison]').count());
  await activity(page, 'practice');
  check('connected-same-phrase-practice-isolated', await page.locator('[data-target-text]').innerText() === walk && await noResults(page));
  await activity(page);
  await button(page, 'Speak').click();
  await record.waitFor();
}
