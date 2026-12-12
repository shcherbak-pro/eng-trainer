// Called by feedback.mjs --phonetic. Uses its synthetic microphone and controlled
// Worker messages, ordinary install consent, and final real Moonshine smoke.
// No recordings or audio bytes are written to evidence.
import { writeFileSync } from 'node:fs';
import { waitForCapture } from './synthetic-capture.mjs';

export async function phoneticBeforeModel({ page, check, requests, out }) {
  const action = name => page.locator(`[data-action="${name}"]`);
  const mode = name => page.locator(`[data-phonetic-mode="${name}"]`).click();
  await page.evaluate(() => {
    const speak = speechSynthesis.speak;
    speechSynthesis.speak = utterance => { window.__utterance = utterance; speak(utterance); };
    window.__finish = (failed = false) => {
      window.__speaking = false;
      if (failed) window.__utterance.onerror?.(); else window.__utterance.onend?.();
    };
  });
  await page.locator('[data-activity="phonetic"]').click();
  check('phonetic-six-lessons', await page.getByRole('combobox', { name: 'Sound contrast' }).locator('option').count() === 6);
  check('phonetic-learn-ipa-translation', (await page.locator('[data-phonetic]').innerText()).includes('/ʃɪp/') && (await page.locator('[data-phonetic]').innerText()).includes('корабель'));
  await page.getByRole('button', { name: 'Play ship', exact: true }).focus(); await page.keyboard.press('Enter');
  check('phonetic-keyboard-reference', await page.evaluate(() => window.__spoken.at(-1).text === 'ship' && window.__spoken.at(-1).local));
  await action('phonetic-stop').click();
  check('phonetic-learn-stop-copy', await page.locator('[data-phonetic-playback]').innerText() === 'Playback stopped.');
  await page.evaluate(() => window.__finish());
  await page.setViewportSize({width:1280,height:900});
  await page.locator('[data-phonetic]').screenshot({path:`${out}.phonetic-learn.png`});
  await page.setViewportSize({width:360,height:800});
  check('phonetic-mobile-reflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator('[data-phonetic]').screenshot({path:`${out}.phonetic-mobile.png`});
  await page.setViewportSize({width:320,height:800});
  check('phonetic-320-reflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const pairs = [['ship','sheep'],['thin','sin'],['bad','bed'],['right','light'],['three','tree'],['vest','west']];
  const split = ['sin','bed','right','light','three'];
  for (const [index, words] of pairs.entries()) {
    await page.locator('[data-control="phonetic-lesson"]').selectOption(String(index));
    const expected = ['https://creativecommons.org/licenses/by-sa/4.0/', ...words.flatMap(word => [
      `https://en.wiktionary.org/wiki/${word}#English`, `https://en.wiktionary.org/wiki/${word}?action=history`,
      ...(split.includes(word) ? [`https://en.wiktionary.org/wiki/${word}/translations`, `https://en.wiktionary.org/wiki/${word}/translations?action=history`] : [])
    ])];
    const anchors = await page.locator('[data-phonetic-attribution] a').evaluateAll(nodes => nodes.map(a => ({href:a.href, rel:a.rel, target:a.target})));
    check(`phonetic-exact-attribution-${index}`, JSON.stringify(anchors.map(a=>a.href)) === JSON.stringify(expected) && anchors.every(a=>a.rel==='noopener noreferrer' && a.target==='_blank'),anchors);
  }
  await page.locator('[data-control="phonetic-lesson"]').selectOption('1');
  const attribution = page.locator('[data-phonetic-attribution]');
  if (!await attribution.evaluate(el => el.open)) await attribution.locator('summary').click();
  check('phonetic-attribution-mobile-reflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator('[data-phonetic-attribution]').screenshot({path:`${out}.phonetic-attribution.png`});
  writeFileSync(`${out}.phonetic-attribution.aria.yml`,await page.locator('[data-phonetic-attribution]').ariaSnapshot(),{flag:'wx'});
  await page.locator('[data-control="phonetic-lesson"]').selectOption('0');
  await page.getByRole('button', {name:'Listen',exact:true}).focus(); await page.keyboard.press('Enter');
  check('phonetic-keyboard-mode', await page.getByRole('button', {name:'Listen',exact:true}).getAttribute('aria-pressed')==='true');
  writeFileSync(`${out}.phonetic-concealed.aria.yml`, await page.locator('[data-phonetic]').ariaSnapshot(), {flag:'wx'});
  check('phonetic-concealed-before-play', await page.locator('[data-listening-result], [data-contrast-guidance]').count() === 0 && await page.locator('[data-answer="0"]').isDisabled());
  const intended = [];
  for (let round=0; round<4; round++) {
    await action('phonetic-play').click();
    check(`phonetic-waits-for-audio-${round}`, await page.locator('[data-answer="0"]').isDisabled());
    const word = await page.evaluate(() => window.__spoken.at(-1).text); intended.push(word);
    await page.evaluate(() => window.__finish());
    await action('phonetic-play').click();
    check(`phonetic-replay-${round}`, await page.evaluate(word => window.__spoken.at(-1).text === word,word));
    await page.evaluate(() => window.__finish());
    const correct = word === 'ship' ? 0 : 1;
    await page.locator(`[data-answer="${round % 2 ? correct : 1-correct}"]`).click();
    const result = await page.locator('[data-listening-result]').innerText();
    check(`phonetic-result-${round}`, result.includes(`Intended reference: ${word}`) && result.includes(round % 2 ? 'Correct identification' : 'Different selection'));
    if (round===0) await page.locator('[data-phonetic]').screenshot({path:`${out}.phonetic-listen.png`});
    await action('phonetic-retry').click();
    check(`phonetic-retry-conceals-${round}`, await page.locator('[data-listening-result]').count() === 0 && await page.locator('[data-answer="0"]').isDisabled());
    check(`phonetic-retry-focus-${round}`, await action('phonetic-play').evaluate(el=>el===document.activeElement));
  }
  check('phonetic-balanced-block', intended.filter(w=>w==='ship').length===2 && intended.filter(w=>w==='sheep').length===2, intended);
  await action('phonetic-play').click(); await page.evaluate(()=>window.__finish(true));
  check('phonetic-synthesis-error', await page.locator('[data-answer="0"]').isDisabled() && (await page.locator('[data-phonetic-playback]').innerText()).includes('did not finish'));
  await action('phonetic-unclear').click();
  check('phonetic-ambiguous-no-result', await page.locator('[data-listening-unclear]').count()===1 && await page.locator('[data-listening-result]').count()===0);
  await action('phonetic-retry').click(); await action('phonetic-play').click();
  await page.locator('[data-control="reference-rate"]').fill('0.73');
  await page.evaluate(()=>window.__finish());
  check('phonetic-rate-cancels-stale-playback', await page.locator('[data-answer="0"]').isDisabled());
  await action('phonetic-play').click(); await page.evaluate(()=>window.__finish());
  check('phonetic-reuses-rate', await page.evaluate(()=>window.__spoken.at(-1).rate===0.73));
  const voices = await page.evaluate(()=>window.__voices);
  const gb = voices.find(v=>v.lang==='en-GB');
  await page.locator('[data-control="reference-voice"]').selectOption(JSON.stringify([gb.voiceURI,gb.name,gb.lang]));
  await page.evaluate(list=>window.__changeVoices(list),voices.filter(v=>v.lang!=='en-GB'));
  check('phonetic-missing-saved-voice', await action('phonetic-play').isDisabled() && await page.locator('[data-phonetic-voice]').getAttribute('data-phonetic-voice')==='unavailable-voice');
  await page.locator('[data-control="reference-voice"]').selectOption('');
  await page.evaluate(list=>window.__changeVoices(list),voices.filter(v=>!v.localService));
  check('phonetic-remote-voice-refused', await action('phonetic-play').isDisabled() && await page.locator('[data-phonetic-voice]').getAttribute('data-phonetic-voice')==='no-voice');
  await page.evaluate(list=>window.__changeVoices(list),voices);
  await action('phonetic-next').click();
  check('phonetic-next-conceals', await page.locator('[data-answer="0"]').innerText()==='thin' && await page.locator('[data-answer="0"]').isDisabled());
  await mode('speak');
  check('phonetic-record-gated', await action('record').count()===0);
  check('phonetic-model-free', !requests.some(u=>u.includes('/models/')) && await page.evaluate(()=>window.__requests.length===0));
  await page.locator('[data-activity="practice"]').click();
  check('phonetic-preferences-shared', await page.locator('[data-control="reference-rate"]').inputValue()==='0.73');
  await page.locator('[data-control="reference-rate"]').fill('0.88');
  await page.setViewportSize({width:1280,height:900});
}

export async function phoneticAfterModel({page, check, phase, out, samples}) {
  const action=name=>page.locator(`[data-action="${name}"]`);
  const mode=name=>page.locator(`[data-phonetic-mode="${name}"]`).click();
  await page.locator('[data-activity="phonetic"]').click(); await mode('speak');
  await page.locator('[data-speak-word="1"]').click();
  check('phonetic-speak-selected-reference', await page.locator('[data-target-text]').innerText()==='sheep');
  await action('phonetic-reference').click(); await action('phonetic-stop').click();
  check('phonetic-speak-stop-copy', await page.locator('[data-phonetic-playback]').innerText()==='Playback stopped.');
  for (const [id,text] of [['matching','sheep'],['substituted','ship'],['empty','']]) {
    await page.evaluate(text=>{window.__reply={mode:'text',text};},text);
    await action('phonetic-reference').click(); await action('record').click(); await phase('recording');
    await waitForCapture(page);
    await action('stop').click(); await phase('ready');
    check(`phonetic-speak-${id}`, id==='empty' ? await page.locator('[data-empty-meaning]').count()===1 && await page.locator('[data-comparison]').count()===0 : await page.locator(`[data-relation="${id}"]`).count()===1);
    if(id==='empty')check('phonetic-empty-word-copy',(await page.locator('[data-empty-meaning]').innerText()).includes('how you said the word'));
    check(`phonetic-stop-before-mic-${id}`, await page.evaluate(()=>!window.__requests.at(-1).referencePlaying));
    if(id==='substituted') await page.locator('section[aria-labelledby="say-this"]').screenshot({path:`${out}.phonetic-speak.png`});
  }
  await page.evaluate(()=>{window.__holdMic=true;}); await action('record').click(); await phase('starting');
  await mode('learn'); await page.evaluate(()=>{window.__releaseMic();window.__holdMic=false;}); await phase('ready');
  await page.waitForFunction(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==='ended')));
  check('phonetic-mode-cancels-permission', await page.locator('[data-heard-text]').count()===0);
  await mode('speak');
  await page.evaluate(()=>{window.__reply={mode:'text',text:'late result',delay:1000};});
  await action('record').click(); await phase('recording');
  await waitForCapture(page);
  await action('stop').click(); await phase('recognizing'); await action('phonetic-next').click(); await phase('ready');
  await page.waitForTimeout(1100);
  check('phonetic-next-drops-late-recognition', await page.locator('[data-heard-text]').count()===0 && await page.locator('[data-target-text]').innerText()==='thin');
  await action('record').click(); await phase('recording');
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
  await phase('ready');
  check('phonetic-hidden-stops-capture', await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))));
  await page.evaluate(()=>{delete document.visibilityState;});
  await action('record').click(); await phase('recording');
  await waitForCapture(page);
  await action('stop').click(); await phase('recognizing');
  await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
  await phase('ready'); await page.waitForTimeout(1100);
  check('phonetic-hidden-drops-recognition', await page.locator('[data-heard-text]').count()===0);
  await page.evaluate(()=>{delete document.visibilityState;});
  await page.locator('[data-activity="practice"]').click();
  check('phonetic-return-to-practice-clears', await page.locator('[data-heard-text]').count()===0 && await page.locator('[data-control="group"]').count()===1);
}
