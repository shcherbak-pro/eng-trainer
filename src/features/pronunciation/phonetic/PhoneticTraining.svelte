<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import Button from '../../../shared/ui/Button.svelte';
  import ReferenceControls from '../ReferenceControls.svelte';
  import type { ReferenceSpeech, ReferenceState } from '../referenceSpeech';
  import { PHONETIC_EXERCISES, type PhoneticWord } from './exercises';
  import { createListeningDeck, type Alternative } from './listening';

  export let reference: ReferenceSpeech;
  export let referenceState: ReferenceState;
  export let busy = false;
  export let onChange: (mode: 'learn' | 'listen' | 'speak', word: PhoneticWord) => void;
  export let nextExercise: (() => void) | undefined = undefined;
  let mode: 'learn' | 'listen' | 'speak' = 'learn';
  let lessonIndex = 0;
  let selected: Alternative = 0;
  $: lesson = PHONETIC_EXERCISES[lessonIndex];
  const deck = createListeningDeck();
  let intended: Alternative | null = null;
  let answer: Alternative | null = null;
  let played = false;
  let unclear = false;
  let playbackMessage = '';
  let generation = 0;
  let voiceKey = '';
  let playButton: HTMLButtonElement | undefined;
  $: updateVoice(JSON.stringify([referenceState.selectedId, referenceState.rate, referenceState.availability]));
  function updateVoice(key: string): void {
    if (key === voiceKey) return;
    voiceKey = key;
    resetTrial();
  }
  function resetTrial(): void {
    generation++;
    intended = null;
    answer = null;
    played = false;
    unclear = false;
    playbackMessage = '';
    reference.stop();
  }
  function change(nextMode = mode, nextLesson = lessonIndex, nextWord: Alternative = selected): void {
    resetTrial();
    mode = nextMode;
    lessonIndex = nextLesson;
    selected = nextWord;
    onChange(mode, PHONETIC_EXERCISES[lessonIndex].words[selected]);
  }
  nextExercise = () => change(mode, (lessonIndex + 1) % PHONETIC_EXERCISES.length, 0);
  function play(text: string, listening = false): void {
    if (busy || referenceState.availability !== 'ready') return;
    const token = ++generation;
    if (listening) played = false;
    playbackMessage = 'Playing reference…';
    const started = reference.speak(text, (result) => {
      if (token !== generation) return;
      played = listening && result === 'ended';
      playbackMessage = result === 'ended' || (!listening && result === 'cancelled')
        ? '' : 'The reference did not finish. Replay or choose another local voice.';
    });
    if (!started) playbackMessage = 'The reference could not start. Choose an available local English voice.';
  }
  function playQuestion(): void {
    if (intended === null) intended = deck.draw(lesson.id);
    play(lesson.words[intended].text, true);
  }
  function selectAnswer(index: Alternative): void {
    if (!played || answer !== null || unclear || referenceState.availability !== 'ready') return;
    answer = index;
    reference.stop();
  }
  function skipUnclear(): void {
    generation++;
    reference.stop();
    answer = null;
    played = false;
    unclear = true;
    playbackMessage = '';
  }
  async function retry(): Promise<void> {
    resetTrial();
    await tick();
    playButton?.focus();
  }
  function hide(): void { if (document.visibilityState === 'hidden') resetTrial(); }
  onMount(() => document.addEventListener('visibilitychange', hide));
  onDestroy(() => {
    generation++;
    reference.stop();
    document.removeEventListener('visibilitychange', hide);
  });
</script>

<section class="panel phonetic" aria-labelledby="phonetic-title" data-phonetic data-mode={mode}>
  <h2 id="phonetic-title" class="panel__title">Phonetic Training</h2>
  <p>Explore a sound contrast, identify a reference word, then practise saying it. These exercises do not assess your pronunciation.</p>
  <label class="lesson-choice">Sound contrast
    <select value={lessonIndex} on:change={(event) => change(mode, Number(event.currentTarget.value), 0)} data-control="phonetic-lesson">
      {#each PHONETIC_EXERCISES as option, index (option.id)}<option value={index}>{option.words[0].text} / {option.words[1].text}</option>{/each}
    </select>
  </label>
  <div class="segmented" role="group" aria-label="Phonetic training mode">
    {#each ['learn', 'listen', 'speak'] as option}
      <button type="button" aria-pressed={mode === option} on:click={() => change(option as typeof mode)} data-phonetic-mode={option}>{option === 'learn' ? 'Learn' : option === 'listen' ? 'Listen' : 'Speak'}</button>
    {/each}
  </div>

  <ReferenceControls {referenceState} {busy} />
  <p class="muted" data-phonetic-voice={referenceState.availability}>
    {#if referenceState.availability === 'ready'}
      Reference: {referenceState.voice}, a local synthetic English voice. Its accent may differ from the IPA convention below. Synthetic speech may blur a contrast; use “Audio unclear” to skip it.
    {:else if referenceState.availability === 'unavailable-voice'}
      Your saved voice is unavailable as a local English voice. Enable it or choose another local voice. No substitute is played.
    {:else if referenceState.availability === 'no-voice'}
      This browser offers no local English voice. Learn and Speak remain available; listening needs an eligible local voice. Remote voices are never used.
    {:else}
      Reference playback is unsupported in this browser. You can still read the lesson and use Speak when recording is ready.
    {/if}
  </p>

  {#if mode === 'learn'}
    <div class="word-pair">
      {#each lesson.words as word (word.text)}
        <article class="prompt-card">
          <h3 lang="en" translate="no">{word.text}</h3>
          <p class="ipa" translate="no">{word.ipa}</p>
          <p lang="uk">{word.translation}</p>
          <p lang="en">{word.example}</p>
          <Button onClick={() => play(word.text)} disabled={busy || referenceState.availability !== 'ready'} label={`Play ${word.text}`} data-play-word={word.text}>Play {word.text}</Button>
        </article>
      {/each}
    </div>
  {:else if mode === 'listen'}
    <h3>Which word is intended?</h3>
    <p>Play the reference, then choose a word. The result checks identification of the intended reference word, not your pronunciation.</p>
    <div class="actions">
      <Button bind:element={playButton} onClick={playQuestion} disabled={referenceState.availability !== 'ready' || unclear} data-action="phonetic-play">{intended === null ? 'Play reference' : 'Replay'}</Button>
      {#each lesson.words as word, index}
        <Button onClick={() => selectAnswer(index as Alternative)} disabled={!played || answer !== null || unclear || referenceState.availability !== 'ready'} data-answer={index}>{word.text}</Button>
      {/each}
      <Button onClick={skipUnclear} disabled={intended === null || unclear} data-action="phonetic-unclear">Audio unclear — skip</Button>
    </div>
    <div role="status">
      {#if unclear}
        <p data-listening-unclear>No result for this audio. Try another local voice or speed, revisit Learn, or move to the next exercise.</p>
      {:else if answer !== null && intended !== null}
        <p data-listening-result>{answer === intended ? 'Correct identification.' : 'Different selection.'} Intended reference: <strong lang="en">{lesson.words[intended].text}</strong>. You selected {lesson.words[answer].text}.</p>
      {/if}
    </div>
    {#if answer !== null || unclear}<Button onClick={() => void retry()} data-action="phonetic-retry">Try another round</Button>{/if}
  {:else}
    <p>Choose the word to say, then use Record below. Recording needs the existing speech model and microphone permission. A text match is not proof of phonetic correctness; an empty or different result does not prove a sound was wrong.</p>
    <div class="segmented" role="group" aria-label="Word to pronounce">
      {#each lesson.words as word, index}
        <button type="button" aria-pressed={selected === index} on:click={() => change(mode, lessonIndex, index as Alternative)} data-speak-word={index}>{word.text}</button>
      {/each}
    </div>
    <Button onClick={() => play(lesson.words[selected].text)} disabled={busy || referenceState.availability !== 'ready'} data-action="phonetic-reference">Play selected word</Button>
  {/if}

  <p role="status" data-phonetic-playback>{playbackMessage}</p>
  {#if referenceState.speaking}<Button onClick={() => { generation++; reference.stop(); played = false; playbackMessage = mode === 'listen' ? 'Playback stopped. Replay to choose an answer.' : 'Playback stopped.'; }} data-action="phonetic-stop">Stop playback</Button>{/if}
  {#if mode !== 'listen' || answer !== null || unclear}
    <div data-contrast-guidance>
      <h3>{lesson.contrast}</h3>
      <p>{lesson.guidance}</p>
      <p>{lesson.note}</p>
      <p class="muted">{lesson.accent}</p>
      <details class="lesson-attribution" data-phonetic-attribution>
        <summary>Sources and lesson licence</summary>
        <p>The phonetic lesson text, including adapted IPA and Ukrainian meanings, guidance and examples, is shared under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>. Attribution: Wiktionary contributors and Eng Trainer lesson authors. This notice applies to these lessons.</p>
        <ul>
          {#each lesson.words as word}
            <li><a href={word.source} target="_blank" rel="noopener noreferrer">{word.text} English entry</a> · <a href={word.history} target="_blank" rel="noopener noreferrer">{word.text} contributors and history</a>
              {#if word.translationSource && word.translationHistory}
                <br /><a href={word.translationSource} target="_blank" rel="noopener noreferrer">{word.text} Ukrainian translation source</a> · <a href={word.translationHistory} target="_blank" rel="noopener noreferrer">{word.text} translation contributors and history</a>
              {/if}
            </li>
          {/each}
        </ul>
        <p>Adaptations: IPA normalized to broad General American; one Ukrainian sense selected and stress marks omitted. Guidance, contrast notes and examples were written for these lessons. No dictionary audio is included.</p>
      </details>
    </div>
  {/if}
  <div class="actions">
    <Button onClick={() => change(mode, (lessonIndex + PHONETIC_EXERCISES.length - 1) % PHONETIC_EXERCISES.length, 0)} data-action="phonetic-previous">Previous exercise</Button>
    <Button onClick={() => nextExercise?.()} data-action="phonetic-next">Next exercise</Button>
  </div>
</section>

<style>
  .phonetic { display: grid; gap: var(--space-3); min-width: 0; }
  .phonetic p { margin: 0; }
  .lesson-choice { display: grid; gap: var(--space-1); max-width: 28rem; }
  select { min-height: 44px; font: inherit; width: 100%; }
  .word-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
  .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  @media (max-width: 36rem) { .word-pair { grid-template-columns: 1fr; } }
</style>
