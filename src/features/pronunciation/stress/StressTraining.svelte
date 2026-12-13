<script lang="ts">
  import Disclosure from '../Disclosure.svelte';
  import { onDestroy } from 'svelte';
  import Button from '../../../shared/ui/Button.svelte';
  import { normalizeTargetText } from '../spokenTarget.js';
  import ReferenceControls from '../ReferenceControls.svelte';
  import type { ReferenceSpeech, ReferenceState } from '../referenceSpeech';
  import { STRESS_LESSONS, sentenceParts, writtenChoices, correctChoice, type StressLesson, type StressMode } from './lessons';

  export let lesson: StressLesson;
  export let situation: number;
  export let mode: StressMode;
  export let sentence: string;
  export let translation: string;
  export let checking: boolean;
  export let restriction: string | undefined;
  export let reference: ReferenceSpeech;
  export let referenceState: ReferenceState;
  export let busy: boolean;
  export let onSelect: (lesson: StressLesson, situation: number, mode: StressMode) => void;
  export let onRecordingControls: () => void;
  const modes: {id: StressMode; label: string}[] = [
    {id:'learn',label:'Learn'}, {id:'practise',label:'Practise'}, {id:'echo',label:'Listen and Echo'}, {id:'speak',label:'Speak'}
  ];
  let selector: HTMLSelectElement;
  let stepControls: HTMLElement;
  let answer: number | null = null;
  let message = '';
  let played = false;
  let generation = 0;
  $: lessons = STRESS_LESSONS.filter(item => item.section === lesson.section);
  $: focus = lesson.section === 'sentence' ? lesson.situations[situation] : undefined;
  $: choices = writtenChoices(lesson);
  $: key = correctChoice(lesson, situation);
  $: canPlay = Boolean(sentence && !restriction && referenceState.availability === 'ready');
  $: context = JSON.stringify([lesson.id, situation, mode, normalizeTargetText(sentence)]);
  $: reset(context);
  $: if (!canPlay && referenceState.speaking) reference.stop();

  function reset(_context: string) {
    generation++;
    reference.stop();
    answer = null;
    played = false;
    message = '';
  }
  export function nextLesson(continueSpeaking = false) {
    const index = (lessons.indexOf(lesson) + 1) % lessons.length;
    onSelect(lessons[index], 0, continueSpeaking ? 'speak' : 'learn');
    selector.focus();
  }
  function section(next: StressLesson['section']) {
    if (lesson.section !== next) onSelect(STRESS_LESSONS.find(item => item.section === next)!, 0, 'learn');
  }
  function advance(next: StressMode) {
    onSelect(lesson, situation, next);
    stepControls.querySelector<HTMLButtonElement>('[data-mode="' + next + '"]')?.focus();
  }
  function play() {
    if (busy || !canPlay) return;
    const ticket = ++generation;
    played = true;
    message = 'Listening to the complete sentence.';
    if (!reference.speak(sentence, result => {
      if (ticket !== generation) return;
      message = result === 'ended' ? (lesson.section === 'word' ? 'Your turn. Repeat the sentence with the indicated syllable stress.' : 'Your turn. Repeat the sentence with the suggested focus.') :
        result === 'cancelled' ? 'Playback stopped.' : 'Playback failed. You can replay or practise from the text.';
    })) message = 'Reference playback is unavailable.';
  }
  onDestroy(() => { generation++; reference.stop(); });
</script>

<section class="panel stress" aria-labelledby="stress-title" data-stress>
  <h2 id="stress-title" class="panel__title">Stress Training</h2>
  <div class="row" role="group" aria-label="Stress section">
    <Button pressed={lesson.section === 'word'} onClick={() => section('word')}>Word Stress</Button>
    <Button pressed={lesson.section === 'sentence'} onClick={() => section('sentence')}>Sentence Stress</Button>
  </div>
  <label>Lesson
    <select bind:this={selector} value={lesson.id} on:change={e => onSelect(lessons.find(item => item.id === e.currentTarget.value)!, 0, 'learn')}>
      {#each lessons as item}<option value={item.id}>{item.title}</option>{/each}
    </select>
  </label>
  {#if lesson.section === 'sentence'}
    <label>Situation
      <select value={situation} on:change={e => onSelect(lesson, Number(e.currentTarget.value), mode)}>
        {#each lesson.situations as _, i}<option value={i}>Situation {i + 1}</option>{/each}
      </select>
    </label>
  {/if}
  <div class="row" role="group" aria-label="Exercise step" bind:this={stepControls}>
    {#each modes as step}
      <Button size="sm" data-mode={step.id} pressed={mode === step.id} onClick={() => onSelect(lesson, situation, step.id)}>{step.label}</Button>
    {/each}
  </div>
  {#if !sentence}
    <p role="status">{checking ? 'Checking the lesson reference…' : 'This lesson is unavailable for the current reference. Choose another lesson.'}</p>
  {:else}
    <div class="prompt">
      {#if focus}<p>{focus.context}</p>{/if}
      <p class="phrase" lang="en" translate="no" data-stress-sentence>{#each sentenceParts(sentence) as part}{#if mode !== 'practise' && focus && part === focus.word}<strong class="emphasis">{part}</strong>{:else}{part}{/if}{/each}</p>
      {#if translation}<p lang="uk">{translation}</p>{/if}
      {#if lesson.section === 'word'}
        <p>{lesson.sense} · <span lang="uk">{lesson.uk}</span></p>
        <p id="stress-spelling-cues">Letter groups are spelling cues for stress. Exact sound boundaries can fall elsewhere.</p>
        {#if mode !== 'practise'}
          <div class="row syllables" aria-hidden="true">{#each lesson.syllables as syllable, i}<span class:emphasis={i === lesson.primary}>{syllable}</span>{/each}</div>
          <p data-stress-guide>Primary stress falls on syllable {lesson.primary + 1} of {lesson.syllables.length}. Its spelling cue is “{lesson.syllables[lesson.primary]}”.
            For unstressed syllables in this reading, use {lesson.syllables.filter((_, i) => i !== lesson.primary).join(' and ')}.</p>
          <Disclosure panel="explanation" label="Pronunciation notes">
            <p>General American <span translate="no">{lesson.ipa}</span></p>
            <p>{lesson.cue}</p>
          </Disclosure>
        {/if}
      {:else if focus && mode !== 'practise'}
        <p data-stress-guide>Suggested emphasis for this situation: <strong>{focus.word}</strong>.</p>
        <Disclosure panel="explanation" label="Situation meaning"><p lang="uk">{focus.uk}</p></Disclosure>
      {/if}
    </div>
    {#if mode === 'practise'}
      <div class="question" role="group" aria-label="Written exercise" aria-describedby={lesson.section === 'word' ? 'stress-spelling-cues' : undefined}>
        <p>{lesson.section === 'word' ? 'Which spelling cue represents the syllable with primary stress in this use?' : 'Which word would bring out the distinction in this situation?'}</p>
        <div class="row">
          {#each choices as option, i}
            <Button size="sm" pressed={answer === i} onClick={() => { answer = i; }}>{lesson.section === 'word' ? (i + 1) + ' · ' : ''}{option}</Button>
          {/each}
        </div>
        <p role="status">{#if answer !== null}{#if answer === key}Yes. {#if focus}<span lang="uk">{focus.uk}</span>{:else}Primary stress falls on syllable {key + 1}. Its spelling cue is “{choices[key]}”.{/if}{:else}Try again. Read the sentence and its context.{/if}{/if}</p>
        {#if answer === key}<Button onClick={() => advance('echo')}>Continue to Listen and Echo</Button>{/if}
      </div>
    {:else if mode === 'echo' || mode === 'speak'}
      <ReferenceControls {referenceState} {busy} />
      <p>The local voice reads the ordinary sentence. Context can help with a word’s reading. The voice may use a different stress pattern from the guide.</p>
      <div class="row">
        <Button size="sm" icon="listen" disabled={busy || !canPlay} onClick={play} data-action="stress-play">{played ? 'Replay sentence' : 'Play sentence'}</Button>
        {#if referenceState.speaking && !busy}<Button size="sm" onClick={() => reference.stop()}>Stop listening</Button>{/if}
      </div>
      {#if !canPlay}<p>{restriction ?? 'Local English reference playback is unavailable. You can repeat from the written guide.'}</p>{/if}
      <p role="status" data-stress-playback>{message}</p>
      {#if mode === 'echo'}
        <Button onClick={() => advance('speak')}>Continue to Speak</Button>
      {:else}
        <p>Repeat the complete sentence in Echo or speak along in Shadowing. Neither measures your stress placement.</p>
        <Button onClick={onRecordingControls}>Go to recording controls</Button>
      {/if}
    {:else if focus}
      <p>Try the other situation with the same words. A different context can suggest a different focus.</p>
    {/if}
    <Disclosure panel="sources" label="Lesson sources">
      {#if lesson.section === 'word'}<p>Pronunciation and sense checked against the US entry for “{lesson.word}” in Cambridge Dictionary (Cambridge University Press). The dictionary retains its copyright. This guide uses original explanations and broad American IPA.</p>{/if}
      <p>Contexts and teaching cues by Eng Trainer. Catalog references retain their existing content notices. Playback uses your device’s local English voice.</p>
    </Disclosure>
  {/if}
</section>

<style>
  .stress, .prompt, .question, label { display: grid; gap: var(--space-2); min-width: 0; }
  .stress { gap: var(--space-3); }
  .row { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  label { max-width: 28rem; }
  select { min-width: 0; width: 100%; min-height: 44px; font: inherit; }
  .prompt { padding: var(--space-3); border: 1px solid var(--color-divider); border-radius: var(--radius-md); }
  p { margin: 0; overflow-wrap: anywhere; }
  .phrase { font: var(--text-title); }
  .syllables span { border: 1px solid var(--color-divider); padding: var(--space-2); border-radius: var(--radius-md); }
  .emphasis { font-weight: 700; text-decoration: underline; text-underline-offset: .15em; background: var(--color-surface-sunk); }
</style>
