import { writeFileSync } from 'node:fs';
import { waitForCapture } from './synthetic-capture.mjs';
import { checkPreparedPcm } from './speech-timing.mjs';

const panel = page => page.locator('[data-stress]');
const button = (page, name) => panel(page).getByRole('button', {name,exact:true});
const choice = (page,name) => panel(page).getByRole('combobox',{name,exact:true});
const action = (page,id) => page.locator('[data-action="'+id+'"]');
const activity = (page,id) => page.locator('[data-activity="'+id+'"]').click();
const focused = locator => locator.evaluate(el=>el===document.activeElement);

export async function stressBeforeModel({page,check,out,requests}) {
  await activity(page,'stress');
  check('stress-eight-word-lessons',await choice(page,'Lesson').locator('option').count()===8);
  await choice(page,'Lesson').selectOption('record-verb');
  const cueNote = 'Letter groups are spelling cues for stress. Exact sound boundaries can fall elsewhere.';
  const learnTree = await panel(page).ariaSnapshot();
  check('stress-accessible-spelling-cues', learnTree.includes(cueNote) && learnTree.includes('syllable 2 of 2. Its spelling cue is “cord”.'));
  await button(page,'Practise').click();
  const question = panel(page).getByRole('group',{name:'Written exercise'});
  const beforeAnswer = await panel(page).ariaSnapshot();
  check('stress-written-cue-description', await question.getAttribute('aria-describedby') === 'stress-spelling-cues' && beforeAnswer.includes(cueNote));
  check('stress-neutral-spelling-choices', beforeAnswer.includes('1 · re') && beforeAnswer.includes('2 · cord') &&
    !beforeAnswer.includes('/rɪˈkɔrd/') && !beforeAnswer.includes('Its spelling cue is') &&
    !beforeAnswer.includes('Start lightly') && await question.locator('[aria-pressed="true"]').count() === 0);
  await button(page,'1 · re').click();
  check('stress-written-retry',await panel(page).getByRole('status').innerText()==='Try again. Read the sentence and its context.');
  await button(page,'2 · cord').click();
  const advance=button(page,'Continue to Listen and Echo');
  await advance.focus(); await page.keyboard.press('Enter');
  check('stress-completion-focus',await focused(button(page,'Listen and Echo')));
  await action(page,'stress-play').click();
  check('stress-context-only-local-reference',await page.evaluate(()=>window.__utterance.text==='May I record our conversation?' && window.__utterance.voice.localService));
  await page.evaluate(()=>{window.__earlierStress=window.__utterance;});
  await action(page,'stress-play').click();
  await page.evaluate(()=>window.__earlierStress.onend());
  check('stress-stale-replay-callback',await page.locator('[data-stress-playback]').innerText()==='Listening to the complete sentence.');
  await button(page,'Stop listening').click();
  await page.evaluate(()=>window.__utterance.onend());
  check('stress-stopped-before-echo',await page.locator('[data-stress-playback]').innerText()==='Playback stopped.');
  await button(page,'Sentence Stress').click();
  check('stress-five-sentence-lessons',await choice(page,'Lesson').locator('option').count()===5);
  await choice(page,'Lesson').selectOption('agenda-focus');
  const agendaInterpretation = 'Це саме порядок денний, а не протокол.';
  await panel(page).getByText(agendaInterpretation,{exact:true}).waitFor();
  check('stress-agenda-interpretation-in-learn', (await panel(page).ariaSnapshot()).includes(agendaInterpretation) &&
    await panel(page).locator('[data-stress-sentence] strong').innerText() === 'agenda');
  await button(page,'Practise').click();
  check('stress-agenda-interpretation-before-answer', !(await panel(page).ariaSnapshot()).includes(agendaInterpretation));
  await button(page,'agenda').focus();
  await page.keyboard.press('Enter');
  check('stress-agenda-interpretation-feedback', await panel(page).getByRole('status').innerText() === 'Yes. ' + agendaInterpretation);
  await choice(page,'Lesson').selectOption('report');
  await choice(page,'Situation').selectOption('3');
  check('stress-explicit-focus-text',await page.locator('[data-stress-guide]').innerText()==='Suggested emphasis for this situation: today.');
  await page.setViewportSize({width:1280,height:900});
  await panel(page).screenshot({path:out+'.stress-desktop.png'});
  await page.setViewportSize({width:320,height:850});
  check('stress-320-no-overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('[data-stress-sentence]').scrollIntoViewIfNeeded();
  await page.screenshot({path:out+'.stress-mobile-viewport.png'});
  await page.setViewportSize({width:320,height:1600});
  await panel(page).screenshot({path:out+'.stress-mobile.png'});
  const tree=await panel(page).ariaSnapshot();
  writeFileSync(out+'.stress.aria.yml',tree,{flag:'wx'});
  check('stress-accessible-suggestion',tree.includes('Suggested emphasis for this situation') && tree.includes('today'));
  await button(page,'Practise').click();
  check('stress-practise-withholds-key',await page.locator('[data-stress-guide], [data-stress-sentence] strong').count()===0);
  await button(page,'today').click();
  check('stress-context-answer', (await panel(page).getByRole('status').innerText()).includes('Звіт потрібен уже сьогодні.'));
  await button(page,'Listen and Echo').click();
  await action(page,'stress-play').click();
  check('stress-neutral-synthesis',await page.evaluate(()=>window.__utterance.text==='I need the report today.') &&
    (await panel(page).innerText()).includes('voice may use a different stress pattern'));
  await choice(page,'Situation').selectOption('0');
  await page.evaluate(()=>window.__utterance.onend());
  check('stress-situation-interrupts',await page.locator('[data-stress-playback]').innerText()==='' && await page.evaluate(()=>!window.__speaking));
  await button(page,'Speak').click();
  await button(page,'Go to recording controls').click();
  check('stress-model-free-learning',await page.evaluate(()=>!window.__requests.length && document.activeElement.id==='speech-model') &&
    !requests.some(url=>url.includes('/models/')) && !await action(page,'record').count());
  await page.setViewportSize({width:1280,height:900});
  await activity(page,'practice');
}

export async function stressAfterModel({page,check,phase,facts}) {
  const result=facts.stress={};
  await activity(page,'stress'); await button(page,'Sentence Stress').click(); await button(page,'Speak').click();
  await action(page,'stress-play').click(); await button(page,'Go to recording controls').click();
  check('stress-record-focus',await focused(action(page,'record')));
  async function start(reply) {
    await page.evaluate(r=>{window.__reply=r;},reply);
    await action(page,'record').click(); await phase('recording');
    check('stress-capture-interlock-'+reply.mode,await action(page,'stress-play').isDisabled() &&
      await page.evaluate(()=>!window.__requests.at(-1).referencePlaying));
    await waitForCapture(page); await action(page,'stop').click();
  }
  async function heard(){await phase('ready'); await page.locator('[data-pace]').waitFor();}
  const text={mode:'text',text:'I need the report today'};
  await start({mode:'real'}); await heard();
  await checkPreparedPcm(page,(id,pass,detail)=>check('stress-'+id,pass,detail),result);
  result.transcript=await page.locator('[data-heard-text]').innerText();
  check('stress-worker-and-shared-feedback',/clarify the requirements/i.test(result.transcript) &&
    await page.locator('[data-comparison], [data-speech-timing]').count()===2);
  check('stress-stable-focus-after-stop',await page.evaluate(()=>document.activeElement.id==='say-this'));
  await start(text); await heard();
  check('stress-equivalent-attempt-comparison',await page.locator('[data-attempt-comparison]').isVisible());
  await choice(page,'Situation').selectOption('1');
  check('stress-same-words-clear-outcome',await page.locator('[data-outcome]').getAttribute('data-outcome')==='none' &&
    await page.locator('[data-stress-sentence]').innerText()==='I need the report today.');
  await start(text); await heard();
  check('stress-new-focus-has-own-comparison',!await page.locator('[data-attempt-comparison]').count());
  await choice(page,'Situation').selectOption('0'); await start(text); await heard();
  check('stress-revisited-focus-starts-fresh',!await page.locator('[data-attempt-comparison]').count());

  // Hold only this catalog revision, after the real recording has finished.
  await page.evaluate(()=>{
    const digest=crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest=async (algorithm,data)=>{
      if(new TextDecoder().decode(data).includes('presentation-phrase-011')){
        crypto.subtle.digest=digest;
        await new Promise(done=>{window.__releaseStressDigest=done;});
      }
      return digest(algorithm,data);
    };
  });
  await action(page,'next-after-result').focus(); await page.keyboard.press('Enter');
  await page.waitForFunction(()=>typeof window.__releaseStressDigest==='function');
  check('stress-next-lesson-focus',await focused(choice(page,'Lesson')) && await choice(page,'Lesson').inputValue()==='agenda-focus' &&
    !await page.locator('[data-heard-text], [data-speech-timing]').count());
  await page.keyboard.press('Shift+Tab'); await page.evaluate(()=>window.__releaseStressDigest());
  await page.getByText('Here is the agenda for today.',{exact:true}).waitFor();
  check('stress-digest-preserves-new-focus',await focused(button(page,'Sentence Stress')));
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  check('stress-next-tab-in-guide',await focused(choice(page,'Situation')));

  await button(page,'Speak').click();
  await page.evaluate(()=>{window.__holdMic=true;window.__releaseMic=undefined;});
  await action(page,'record').click(); await page.waitForFunction(()=>typeof window.__releaseMic==='function');
  const count=await page.evaluate(()=>window.__streams.length);
  await choice(page,'Situation').selectOption('1');
  await page.evaluate(()=>{window.__holdMic=false;window.__releaseMic();});
  await page.waitForFunction(n=>window.__streams.length===n+1 && window.__streams.at(-1).getTracks().every(t=>t.readyState==='ended'),count);
  check('stress-late-grant-released',await page.locator('[data-outcome]').getAttribute('data-outcome')==='none');
  await page.evaluate(()=>{window.__releaseReply=undefined;});
  await start({mode:'deferred',text:'old stress context'}); await page.waitForFunction(()=>typeof window.__releaseReply==='function');
  await page.evaluate(()=>{window.__oldStress=window.__releaseReply;window.__releaseReply=undefined;});
  await choice(page,'Situation').selectOption('0');
  await start({mode:'deferred',text:'new stress context'}); await page.waitForFunction(()=>typeof window.__releaseReply==='function');
  check('stress-recognition-interlock',await action(page,'stress-play').isDisabled());
  await page.evaluate(()=>window.__oldStress());
  check('stress-old-worker-rejected',await page.locator('[data-phase]').getAttribute('data-phase')==='recognizing' && !await page.locator('[data-heard-text]').count());
  await page.evaluate(()=>window.__releaseReply()); await phase('ready');
  check('stress-new-worker-result',await page.locator('[data-heard-text]').innerText()==='new stress context');
  await action(page,'record').click(); await phase('recording');
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
  await phase('ready');
  check('stress-hidden-clears-and-releases',await page.locator('[data-outcome]').getAttribute('data-outcome')==='none' &&
    await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))));
  await page.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
  await activity(page,'practice');
  check('stress-practice-isolated',await page.locator('[data-outcome]').getAttribute('data-outcome')==='none');
}
