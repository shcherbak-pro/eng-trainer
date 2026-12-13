<script lang="ts">
  import { onDestroy } from 'svelte';
  import Button from '../../../shared/ui/Button.svelte';
  import Disclosure from '../Disclosure.svelte';
  import ReferenceControls from '../ReferenceControls.svelte';
  import type { ReferenceSpeech, ReferenceState } from '../referenceSpeech';
  import { normalizeTargetText } from '../spokenTarget.js';
  import { CONNECTED_LESSONS, markedPhrase, sources, type ConnectedLesson, type ConnectedMode } from './lessons';

  export let lesson: ConnectedLesson;
  export let mode: ConnectedMode;
  export let phrase: string;
  export let translation: string;
  export let checking: boolean;
  export let restriction: string | undefined;
  export let reference: ReferenceSpeech;
  export let referenceState: ReferenceState;
  export let busy: boolean;
  export let onSelect: (lesson: ConnectedLesson, mode: ConnectedMode) => void;
  export let onRecordingControls: () => void;

  const modes: { id: ConnectedMode; label: string }[] = [
    { id: 'learn', label: 'Learn' }, { id: 'practise', label: 'Practise' },
    { id: 'echo', label: 'Listen and Echo' }, { id: 'speak', label: 'Speak' }
  ];
  let selector: HTMLSelectElement;
  let steps: HTMLElement;
  let playButton: HTMLButtonElement;
  let answer: number | null = null;
  let message = '';
  let played = false;
  let generation = 0;
  let round = 1;
  let canRepeat = false;
  $: correct = answer === lesson.answer;
  $: showGuide = mode !== 'practise' || correct;
  $: canPlay = Boolean(phrase && !restriction && referenceState.availability === 'ready');
  $: context = JSON.stringify([lesson.id, mode, normalizeTargetText(phrase)]);
  $: reset(context);
  $: if (!canPlay && referenceState.speaking) reference.stop();

  function reset(_context: string) {
    generation++;
    reference.stop();
    answer = null;
    played = false;
    message = '';
    round = 1;
    canRepeat = false;
  }

  export function nextLesson(continueSpeaking = false) {
    const index = (CONNECTED_LESSONS.indexOf(lesson) + 1) % CONNECTED_LESSONS.length;
    onSelect(CONNECTED_LESSONS[index], continueSpeaking ? 'speak' : 'learn');
    selector.focus();
  }

  function advance(next: ConnectedMode) {
    onSelect(lesson, next);
    steps.querySelector<HTMLButtonElement>('[data-mode="' + next + '"]')?.focus();
  }

  function play(nextRound = false) {
    if (busy || !canPlay) return;
    const ticket = ++generation;
    if (nextRound) {
      round++;
      playButton.focus();
    }
    canRepeat = false;
    played = true;
    message = 'Listening to the complete phrase.';
    const started = reference.speak(phrase, result => {
      if (ticket !== generation) return;
      canRepeat = result === 'ended' && mode === 'echo';
      if (result === 'ended') message = canRepeat ? 'Your turn. Repeat the whole phrase, then start the next round when ready.' : 'Reference finished.';
      else message = result === 'cancelled' ? 'Playback stopped.' : 'Playback failed. Replay or practise from the text.';
    });
    if (!started) message = 'Could not play the reference. Check your local voice or try again.';
  }

  onDestroy(() => { generation++; reference.stop(); });
</script>

<section class="panel connected" aria-labelledby="connected-title" data-connected>
  <h2 id="connected-title" class="panel__title">Connected Speech</h2>
  <label>Lesson
    <select bind:this={selector} value={lesson.id} on:change={e => onSelect(CONNECTED_LESSONS[e.currentTarget.selectedIndex], 'learn')}>
      {#each CONNECTED_LESSONS as item, i}<option value={item.id}>{i + 1} · {item.title}</option>{/each}
    </select>
  </label>
  <div class="row" role="group" aria-label="Exercise step" bind:this={steps}>
    {#each modes as step}
      <Button size="sm" data-mode={step.id} pressed={mode === step.id} onClick={() => onSelect(lesson, step.id)}>{step.label}</Button>
    {/each}
  </div>
  {#if !phrase}
    <p role="status">{checking ? 'Checking the lesson reference…' : 'This lesson is unavailable for the current catalog revision. Choose another lesson.'}</p>
  {:else}
    <div class="prompt">
      <p class="phrase" lang="en" translate="no" data-connected-phrase>{#if showGuide}{#each markedPhrase(lesson, phrase) as part}{#if part.marked}<strong>{part.text}</strong>{:else}{part.text}{/if}{/each}{:else}{phrase}{/if}</p>
      <p lang="uk">{translation}</p>
      {#if mode !== 'practise'}
        <p data-connected-guide><b>{lesson.category}</b> · {lesson.cue}</p>
      {/if}
    </div>

    {#if mode === 'practise'}
      <div class="question" role="group" aria-labelledby="connected-question">
        <p id="connected-question">{lesson.question}</p>
        <div class="row">
          {#each lesson.choices as option, i}
            <Button size="sm" pressed={answer === i} onClick={() => { answer = i; }}>{option}</Button>
          {/each}
        </div>
        <p role="status">{#if correct}Yes. {lesson.cue}{:else if answer !== null}Try again. Read the phrase and the question.{/if}</p>
      </div>
      {#if correct}<div><Button onClick={() => advance('echo')}>Continue to Listen and Echo</Button></div>{/if}
    {:else if mode === 'learn'}
      <p>{lesson.technique}</p>
      <div><Button variant="primary" onClick={() => advance('practise')}>Try the written exercise</Button></div>
    {:else}
      <div class="row">
        {#if mode === 'echo'}<strong>Round {round}</strong>{/if}
        <Button size="sm" icon="listen" bind:element={playButton} disabled={busy || !canPlay} onClick={() => play()} data-action="connected-play">{played ? 'Replay phrase' : 'Play phrase'}</Button>
        {#if referenceState.speaking && !busy}
          <Button size="sm" onClick={() => { playButton.focus(); reference.stop(); }}>Stop listening</Button>
        {:else if canRepeat}
          <Button size="sm" disabled={!canPlay} onClick={() => play(true)}>Next round</Button>
        {/if}
      </div>
      {#if !canPlay}<p>{restriction ?? 'Local English playback is unavailable. Check the voice settings or repeat from the text.'}</p>{/if}
      <p role="status" data-connected-playback>{message}</p>
      <p>The local voice reads the ordinary phrase. It may use a different accent or skip the sound pattern shown here.</p>
      {#if mode === 'echo'}
        <div><Button onClick={() => advance('speak')}>Continue to Speak</Button></div>
      {:else}
        <p>Repeat the whole phrase in Echo or speak along in Shadowing. Neither checks how the sounds joined.</p>
        <div><Button onClick={onRecordingControls}>Go to recording controls</Button></div>
      {/if}
      <ReferenceControls {referenceState} {busy} />
    {/if}

    {#if showGuide}
      <Disclosure panel="guide" label="How the sounds connect">
        <p>{lesson.note}</p>
        {#if mode !== 'learn'}<p>{lesson.technique}</p>{/if}
        <p>This guide uses General American examples. Speakers vary with accent, speed and formality. A clearer, fuller reading is fine too.</p>
      </Disclosure>
      <Disclosure panel="sources" label="Lesson sources">
        {#each lesson.references as source}<p>{sources[source]}</p>{/each}
        <p>Eng Trainer wrote the guide and questions. References retain their rights. The phrase and translation follow the existing catalog notices.</p>
      </Disclosure>
    {/if}
  {/if}
</section>

<style>
  .connected, .prompt, .question, label { display: grid; min-width: 0; gap: var(--space-2); }
  .connected { gap: var(--space-3); grid-template-columns: minmax(0, 1fr); }
  label { max-width: 28rem; }
  select { width: 100%; min-width: 0; min-height: 44px; font: inherit; }
  .row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); }
  .prompt { padding: var(--space-3); border: 1px solid var(--color-divider); border-radius: var(--radius-md); }
  p { margin: 0; overflow-wrap: anywhere; }
  .phrase { font: var(--text-title); }
  .phrase strong { text-decoration: underline; text-underline-offset: .16em; background: var(--color-surface-sunk); }
</style>
