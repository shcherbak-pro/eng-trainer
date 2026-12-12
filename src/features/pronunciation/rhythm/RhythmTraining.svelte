<script lang="ts">
  import Disclosure from '../Disclosure.svelte';
  import { onDestroy, tick } from 'svelte';
  import Button from '../../../shared/ui/Button.svelte';
  import ReferenceControls from '../ReferenceControls.svelte';
  import type { ReferenceSpeech, ReferenceState } from '../referenceSpeech';
  import type { PracticeItem } from '../practiceItems';
  import type { RhythmLesson } from './lessons';

  export let lesson: RhythmLesson;
  export let item: PracticeItem;
  export let parts: string[];
  export let reference: ReferenceSpeech;
  export let referenceState: ReferenceState;
  export let busy: boolean;
  export let stage: 'listen' | 'groups' | 'whole' = 'listen';
  export let hidden = false;
  export let onRestart: () => void;
  export let onRecordingControls: () => void;
  let heading: HTMLElement;
  let group = 0;
  let playId = 0;
  let message = '';
  let played = false;
  $: canPlay = referenceState.availability === 'ready' && !item.variants[0].referenceUnavailable;

  $: if (!canPlay && referenceState.speaking) reference.stop();

  function stop() {
    playId++;
    reference.stop();
  }

  // Advancing through a preview depends only on this utterance's completion.
  // Echo practice itself waits for a learner action between groups.
  function play(sequence = false) {
    if (busy || !canPlay) return;
    stop();
    const id = playId;
    played = true;
    if (sequence) group = 0;
    function read() {
      if (id !== playId || busy || !canPlay) return;
      const grouped = stage === 'groups';
      message = grouped ? `Listening to group ${group + 1} of ${parts.length}.` : 'Listening to the complete phrase.';
      const started = reference.speak(grouped ? parts[group].trim() : item.target.text, result => {
        if (id !== playId) return;
        if (result !== 'ended') {
          message = result === 'cancelled' ? 'Playback stopped.' : 'Playback failed. Replay when ready.';
        } else if (sequence && group + 1 < parts.length) {
          group++;
          read();
        } else {
          message = sequence ? 'Group preview finished. Choose a group to echo.' : stage === 'listen'
            ? 'Phrase finished. Continue to the thought groups.' : grouped
            ? 'Your turn. Repeat this group, then move on when ready.' : 'Your turn. Repeat the complete phrase.';
        }
      });
      if (!started && id === playId) message = 'Playback unavailable. You can continue using the text.';
    }
    read();
  }

  function select(next: typeof stage, index = 0) {
    if (busy) return;
    stop();
    stage = next;
    group = index;
    played = false;
    message = '';
    void tick().then(() => heading?.focus());
  }

  function restart() {
    playId++;
    onRestart();
    stage = 'listen';
    group = 0;
    played = false;
    hidden = false;
    message = '';
  }

  onDestroy(stop);
</script>

<div class="echo" data-rhythm-guide data-stage={stage}>
  <div class="row">
    <label><input type="checkbox" bind:checked={hidden} /> Hide phrase, translation and group text</label>
    <Button size="sm" onClick={restart} data-action="rhythm-restart">Restart exercise</Button>
  </div>

  {#if !hidden}
    <div class="prompt">
      <p class="phrase" lang="en" translate="no" data-rhythm-phrase>{item.target.text}</p>
      <p lang="uk" data-rhythm-translation>{item.translation}</p>
      <Disclosure panel="guide" label="Phrase guidance"><p>{lesson.guidance}</p></Disclosure>
    </div>
  {/if}

  <ReferenceControls {referenceState} {busy} />
  {#if !canPlay}
    <p class="muted">{item.variants[0].referenceUnavailable ?? 'Local English playback is unavailable. Check the reference voice or practise from the text.'}</p>
  {/if}

  <h3 bind:this={heading} tabindex="-1">{stage === 'listen' ? 'Listen to the phrase' : stage === 'groups' ? 'Echo the thought groups' : 'Echo the complete phrase'}</h3>
  {#if stage === 'groups'}
    <p>Listen to one group. When playback ends, repeat it aloud at your own pace. These suggested groups are one way to organize the meaning.</p>
    <ol class="groups" aria-label="Suggested thought groups">
      {#each parts as part, index}
        <li aria-current={group === index ? 'step' : undefined}>
          <span class="group-label">Group {index + 1}{group === index ? ' · selected' : ''}</span>
          {#if !hidden}<span lang="en" translate="no">{part.trim()}</span>{/if}
        </li>
      {/each}
    </ol>
    <p class="muted">The voice reads each group separately. Its phrasing can differ from the complete reference.</p>
  {:else if stage === 'whole'}
    <p>Listen again, then repeat the whole phrase. You can record it to review the transcript and timing. The timing describes your recording and does not check the suggested grouping.</p>
  {:else}
    <p>Hear the whole idea before trying it in shorter groups. Listening and echoing work without the speech model.</p>
  {/if}

  <div class="row">
    <Button size="sm" icon="listen" disabled={busy || !canPlay} onClick={() => play()} data-action="rhythm-play">{played ? 'Replay' : 'Play'} {stage === 'groups' ? 'selected group' : 'complete phrase'}</Button>
    {#if stage === 'groups'}
      <Button size="sm" disabled={busy || !canPlay} onClick={() => play(true)} data-action="rhythm-sequence">Listen to all groups</Button>
    {/if}
    {#if referenceState.speaking}
      <Button size="sm" onClick={() => reference.stop()} data-action="rhythm-stop">Stop listening</Button>
    {/if}
  </div>
  <p role="status" data-rhythm-status>{message}</p>
  <div class="row">
    {#if stage === 'listen'}
      <Button onClick={() => select('groups')} data-action="rhythm-groups">Practise groups</Button>
    {:else if stage === 'groups'}
      <Button disabled={busy || group === 0} onClick={() => select('groups', group - 1)} data-action="rhythm-prev">Previous group</Button>
      {#if group + 1 < parts.length}
        <Button disabled={busy} onClick={() => select('groups', group + 1)} data-action="rhythm-next">Next group</Button>
      {:else}
        <Button onClick={() => select('whole')} data-action="rhythm-whole">Practise complete phrase</Button>
      {/if}
    {:else}
      <Button disabled={busy} onClick={() => select('groups', parts.length - 1)} data-action="rhythm-back">Return to groups</Button>
      <Button onClick={onRecordingControls} data-action="rhythm-controls">Go to recording controls</Button>
    {/if}
  </div>
</div>

<style>
  .echo, .prompt, .groups li { display: grid; gap: var(--space-2); min-width: 0; }
  .echo { gap: var(--space-3); }
  .row, .groups { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
  .groups { list-style: none; padding: 0; margin: 0; align-items: stretch; }
  .groups li, .prompt { padding: var(--space-3); border: 1px solid var(--color-divider); border-radius: var(--radius-md); }
  .groups li[aria-current] { border-color: var(--color-border-control); background: var(--color-surface-sunk); }
  .group-label { font-weight: 600; }
  .phrase { font: var(--text-title); }
  p, h3 { margin: 0; overflow-wrap: anywhere; }
  [role="status"]:empty { margin: 0; }
</style>
