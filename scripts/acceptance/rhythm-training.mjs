import { writeFileSync } from 'node:fs';
import { waitForCapture } from './synthetic-capture.mjs';
import { checkPreparedPcm } from './speech-timing.mjs';

const action = (page, name) => page.locator('[data-action="' + name + '"]');
const activity = (page, name) => page.locator('[data-activity="' + name + '"]').click();
const guide = page => page.locator('[data-rhythm-guide]');
const lessonChoice = page => page.getByRole('combobox', { name: 'Lesson', exact: true });
const finish = page => page.evaluate(() => {
  window.__speaking = false;
  window.__utterance.onend();
});

async function whole(page) {
  await action(page, 'rhythm-groups').click();
  while (await action(page, 'rhythm-next').count()) await action(page, 'rhythm-next').click();
  await action(page, 'rhythm-whole').click();
}

export async function rhythmBeforeModel({page, check, requests, out}) {
  await activity(page, 'rhythm');
  await guide(page).waitFor();
  check('rhythm-ten-lessons', await lessonChoice(page).locator('option').count() === 10);
  await lessonChoice(page).selectOption('balance');
  await page.getByText('For me, balance is about sustainability, not avoiding hard work.', {exact:true}).waitFor();
  const play = action(page, 'rhythm-play');
  await play.focus();
  await page.keyboard.press('Enter');
  check('rhythm-keyboard-whole-local', await page.evaluate(() => window.__spoken.at(-1).local && window.__spoken.at(-1).text === 'For me, balance is about sustainability, not avoiding hard work.'));
  await finish(page);
  check('rhythm-explicit-phrase-replay', await play.innerText() === 'Replay complete phrase');
  await action(page, 'rhythm-groups').click();
  await action(page, 'rhythm-sequence').click();
  const spoken = () => page.evaluate(() => window.__spoken.at(-1).text);
  const heard = [await spoken()];
  await finish(page); heard.push(await spoken()); await finish(page); heard.push(await spoken()); await finish(page);
  check('rhythm-ordered-completion-driven-preview', heard.join(' ') === 'For me, balance is about sustainability, not avoiding hard work.' && (await page.locator('[data-rhythm-status]').innerText()).includes('preview finished'), heard);
  await action(page, 'rhythm-prev').click(); await play.click();
  await action(page, 'rhythm-stop').click(); await finish(page);
  check('rhythm-stopped-callback-stays-stopped', await page.locator('[data-rhythm-status]').innerText() === 'Playback stopped.');
  await play.click(); await finish(page);
  check('rhythm-explicit-group-replay', await play.innerText() === 'Replay selected group');
  check('rhythm-repeat-cue-after-end', (await page.locator('[data-rhythm-status]').innerText()).includes('Your turn'));
  await page.setViewportSize({width:1280,height:900});
  const panel = page.locator('[data-rhythm]');
  await panel.screenshot({path:out+'.rhythm-desktop.png'});
  await page.setViewportSize({width:320,height:850});
  check('rhythm-320-no-overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await panel.getByRole('heading',{name:'Echo the thought groups'}).evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().top-65));
  await page.screenshot({path:out+'.rhythm-mobile-viewport.png'});
  await page.setViewportSize({width:320,height:1950});
  await panel.evaluate(el=>el.scrollIntoView({block:'center'}));
  await panel.screenshot({path:out+'.rhythm-mobile.png'});
  await panel.getByRole('checkbox').check();
  const tree = await panel.ariaSnapshot();
  writeFileSync(out+'.rhythm-hidden.aria.yml', tree, {flag:'wx'});
  check('rhythm-hidden-accessible-groups', tree.includes('Group 2 · selected') && !tree.includes('sustainability') &&
    await panel.locator('[data-rhythm-phrase], [data-rhythm-translation], [lang="en"], [lang="uk"]').count() === 0);
  await action(page, 'rhythm-next').click(); await action(page, 'rhythm-whole').click();
  await action(page, 'rhythm-controls').click();
  check('rhythm-no-model-goes-to-model-controls', await page.evaluate(()=>document.activeElement.id === 'speech-model'));
  check('rhythm-model-free-no-mic-or-model-download', await page.evaluate(()=>window.__requests.length === 0) &&
    !requests.some(url=>url.includes('/models/')) && await action(page,'record').count() === 0);
  await action(page, 'rhythm-restart').click();
  check('rhythm-restart-restores-guidance', await guide(page).getAttribute('data-stage') === 'listen' && !await panel.getByRole('checkbox').isChecked());
  await action(page,'rhythm-groups').click();
  await action(page,'rhythm-sequence').click();
  const plays = await page.evaluate(()=>window.__spoken.length);
  await page.evaluate(()=>{location.hash='#index';});
  await panel.waitFor({state:'detached'});
  await finish(page);
  check('rhythm-navigation-cancels-sequence',await page.evaluate(n=>!window.__speaking && window.__spoken.length===n,plays));
  await page.evaluate(()=>{location.hash='#pronunciation';});
  await page.locator('[data-phase="no-model"]').waitFor();
  check('rhythm-navigation-reopens-practice',await page.locator('[data-activity="practice"]').getAttribute('aria-pressed')==='true');
  await page.setViewportSize({width:1280,height:900});
}

export async function rhythmAfterModel({page, check, phase, facts, out}) {
  const rhythm = {};
  facts.rhythm = rhythm;
  await activity(page, 'rhythm');
  await whole(page);
  await action(page,'rhythm-play').click();
  await action(page,'rhythm-controls').click();
  check('rhythm-record-focus',await action(page,'record').evaluate(el=>el===document.activeElement));
  async function record(reply) {
    await page.evaluate(value=>{window.__reply=value;},reply);
    await action(page,'record').click(); await phase('recording');
    check('rhythm-interlock-'+reply.mode, await action(page,'rhythm-play').isDisabled() && await page.evaluate(()=>window.__requests.at(-1).referencePlaying === false));
    await waitForCapture(page); await action(page,'stop').click(); await phase('ready');
  }
  await record({mode:'real'});
  await checkPreparedPcm(page,(id,pass,detail)=>check('rhythm-'+id,pass,detail),rhythm);
  rhythm.realTranscript=await page.locator('[data-heard-text]').innerText();
  check('rhythm-real-worker-and-timing', /clarify the requirements/i.test(rhythm.realTranscript) && await page.locator('[data-comparison], [data-pace]').count()===2 && await page.locator('[data-attempt-comparison]').count()===0,rhythm.realTranscript);
  await record({mode:'text',text:'good morning everyone thank you for joining'});
  check('rhythm-second-eligible-comparison',await page.locator('[data-attempt-comparison]').isVisible());
  await page.locator('[data-speech-timing]').screenshot({path:out+'.rhythm-timing.png'});
  await lessonChoice(page).selectOption('walk'); await whole(page);
  check('rhythm-change-clears-result',await page.locator('[data-outcome]').getAttribute('data-outcome')==='none');
  // Start Next lesson from the real Worker's result with a previous eligible attempt.
  await record({mode:'text', text:'if I finish work early'});
  await record({mode:'real'});
  const next = page.getByRole('button', {name:'Next lesson', exact:true});
  const focus = () => page.evaluate(() => {
    const el = document.activeElement;
    return {tag:el.tagName, action:el.getAttribute('data-action'), control:el.getAttribute('data-control'),
      label:el.tagName === 'INPUT' ? el.labels?.[0]?.innerText.trim() : null};
  });
  const keyboard = rhythm.nextLesson = {from:await lessonChoice(page).inputValue(),
    transcript:await page.locator('[data-heard-text]').innerText()};
  check('rhythm-next-lesson-starts-with-comparison', keyboard.from === 'walk' &&
    /clarify the requirements/i.test(keyboard.transcript) && await page.locator('[data-attempt-comparison]').isVisible());
  await next.focus();
  keyboard.beforeEnter = await focus();
  await page.keyboard.press('Enter');
  keyboard.afterEnter = await focus();
  keyboard.to = await lessonChoice(page).inputValue();
  check('rhythm-next-lesson-enter-focus', keyboard.beforeEnter.action === 'next-after-result' &&
    keyboard.afterEnter.control === 'rhythm-lesson' && keyboard.to === 'contrast', keyboard);
  await page.getByText('The goal is measurable improvement, not perfect automation.', {exact:true}).waitFor();
  await page.keyboard.press('Tab');
  keyboard.afterTab = await focus();
  const hide = page.getByRole('checkbox', {name:'Hide phrase, translation and group text', exact:true});
  check('rhythm-next-lesson-tab-focus', await hide.evaluate(el=>el===document.activeElement), keyboard.afterTab);
  await whole(page);
  check('rhythm-next-lesson-clears-result', await page.locator('[data-outcome]').getAttribute('data-outcome') === 'none' &&
    await page.locator('[data-heard-text], [data-speech-timing], [data-attempt-comparison]').count() === 0);
  await lessonChoice(page).selectOption('welcome'); await whole(page);
  await record({mode:'text',text:'good morning everyone'});
  check('rhythm-revisited-starts-fresh',await page.locator('[data-pace]').isVisible() && await page.locator('[data-attempt-comparison]').count()===0);
  await page.evaluate(()=>{window.__holdMic=true;window.__releaseMic=undefined;});
  await action(page,'record').click(); await page.waitForFunction(()=>typeof window.__releaseMic==='function');
  const count=await page.evaluate(()=>window.__streams.length);
  await activity(page,'practice'); await phase('ready');
  await page.evaluate(()=>{window.__holdMic=false;window.__releaseMic();});
  await page.waitForFunction(n=>window.__streams.length===n+1 && window.__streams.at(-1).getTracks().every(t=>t.readyState==='ended'),count);
  check('rhythm-late-grant-released-in-practice',await page.locator('[data-outcome]').getAttribute('data-outcome')==='none');
  await activity(page,'rhythm'); await whole(page);
  await page.evaluate(()=>{window.__reply={mode:'deferred',text:'stale echo'}; window.__releaseReply=undefined;});
  await action(page,'record').click(); await phase('recording'); await waitForCapture(page);
  await action(page,'stop').click(); await page.waitForFunction(()=>typeof window.__releaseReply==='function');
  await page.evaluate(()=>{window.__oldRhythmReply=window.__releaseReply;});
  await lessonChoice(page).selectOption('walk'); await whole(page);
  await page.evaluate(()=>{window.__reply={mode:'deferred',text:'fresh complete phrase'};window.__releaseReply=undefined;});
  await action(page,'record').click(); await phase('recording'); await waitForCapture(page);
  await action(page,'stop').click(); await page.waitForFunction(()=>typeof window.__releaseReply==='function');
  await page.evaluate(()=>window.__oldRhythmReply());
  check('rhythm-late-reply-ignored-during-new-run',await page.locator('[data-phase]').getAttribute('data-phase')==='recognizing' && !await page.locator('[data-heard-text]').count());
  await page.evaluate(()=>window.__releaseReply()); await phase('ready');
  check('rhythm-new-generation-publishes-own-text',await page.locator('[data-heard-text]').innerText()==='fresh complete phrase');
  await action(page,'record').click(); await phase('recording');
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
  await phase('ready');
  check('rhythm-page-hide-clears-and-releases',await page.locator('[data-outcome]').getAttribute('data-outcome')==='none' && await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))));
  await page.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
  await activity(page,'practice');
  check('rhythm-practice-isolated',await page.locator('[data-outcome]').getAttribute('data-outcome')==='none');
}

export async function rhythmCatalogChanges(page, check) {
  const phrase = 'Good morning everyone, thank you for joining.';
  const revise = text => page.evaluate(text => {
    window.reviseCatalog(text, false, 'presentation-phrase-001', 'Тестовий переклад');
    return {
      stage: document.querySelector('[data-rhythm-guide]')?.dataset.stage,
      phase: document.querySelector('[data-phase]')?.dataset.phase,
      visibleOutcome: !!document.querySelector('[data-heard-text], [data-speech-timing], [data-attempt-comparison]')
    };
  }, text);
  await revise(phrase);
  await activity(page, 'rhythm'); await whole(page);
  await page.evaluate(()=>{window.__reply={mode:'text',text:'good morning everyone'};});
  await action(page,'record').click();
  await page.locator('[data-phase="recording"]').waitFor();
  const equivalent = await revise(phrase.replace(' ', '  '));
  check('rhythm-equivalent-catalog-keeps-live-stream', equivalent.phase==='recording' && equivalent.stage==='whole' &&
    await page.evaluate(()=>window.__streams.at(-1).getTracks().some(t=>t.readyState==='live')), equivalent);
  await waitForCapture(page); await action(page,'stop').click(); await page.locator('[data-pace]').waitFor();
  await action(page,'record').click(); await page.locator('[data-phase="recording"]').waitFor();
  const stale = await revise('Hello everyone, thank you for joining.');
  check('rhythm-revised-catalog-invalidates-before-render', stale.phase==='ready' && !stale.stage && !stale.visibleOutcome &&
    await page.evaluate(()=>window.__streams.at(-1).getTracks().every(t=>t.readyState==='ended')),stale);
  await page.getByText(/unavailable for the current catalog revision/).waitFor();
  await revise(phrase); await whole(page);
  await action(page,'record').click(); await page.locator('[data-phase="recording"]').waitFor();
  await waitForCapture(page); await action(page,'stop').click(); await page.locator('[data-pace]').waitFor();
  check('rhythm-restored-revision-has-no-history', !await page.locator('[data-attempt-comparison]').count());
  await activity(page,'practice');
  check('rhythm-same-target-practice-clears-outcome',await page.locator('[data-target-text]').innerText()===phrase &&
    await page.locator('[data-outcome]').getAttribute('data-outcome')==='none');
  await action(page,'record').click(); await page.locator('[data-phase="recording"]').waitFor();
  await waitForCapture(page); await action(page,'stop').click(); await page.locator('[data-pace]').waitFor();
  check('rhythm-same-target-practice-independent-comparison',!await page.locator('[data-attempt-comparison]').count());
  await page.evaluate(()=>window.reviseCatalog('Hello.'));
}
