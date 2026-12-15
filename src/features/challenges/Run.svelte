<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import Button from '../../shared/ui/Button.svelte';
  import { settings } from '../../state';
  import { DEFAULT_REFERENCE_RATE } from '../../state/referencePreferences';
  import { createReferenceSpeech } from '../pronunciation/referenceSpeech';
  import { createSelfListening } from '../pronunciation/selfListening';
  import { activities } from './format';
  import type { DraftStep } from './material';

  export let step: DraftStep;
  export let last: boolean;
  export let busy: boolean;
  export let onDone: () => void;
  export let onAdapt: () => void;
  let ready = false;
  let answer: HTMLElement;
  let problem = '';

  const listening = step.action === 'listen';
  const reference = listening ? createSelfListening(createReferenceSpeech(),
    () => document.visibilityState !== 'hidden').reference : undefined;
  let speaking = false;
  let voice: string | null = null;
  const forget = reference?.subscribe(state => {
    speaking = state.speaking;
    voice = state.voice;
  });
  $: reference?.configure({ referenceVoice: $settings.referenceVoice ?? '', referenceRate: $settings.referenceRate ?? DEFAULT_REFERENCE_RATE });

  function reveal() {
    ready = true;
    void tick().then(() => answer?.focus());
  }

  function listen() {
    if (!reference || !step.item.voice || step.item.voice.referenceUnavailable || speaking || busy) return;
    ready = false;
    problem = '';
    const failed = 'Could not play the local voice. Check your settings or make a recall copy.';
    if (!reference.speak(step.item.voice.target.text, result => {
      if (result === 'ended' && document.visibilityState !== 'hidden') ready = true;
      else if (result === 'failed') problem = failed;
    })) problem = failed;
  }

  function stop() { reference?.stop(); }
  onDestroy(() => { forget?.(); reference?.dispose(); });
</script>

<svelte:document on:visibilitychange={() => { if (document.visibilityState === 'hidden') stop(); }} />
<svelte:window on:pagehide={stop} />

<div class="stage">
  <p class="eyebrow">{activities[step.action]}</p>
  <p class="prompt" lang="uk">{step.item.translation}</p>
  {#if listening}
    <p class="line">{step.item.english}</p>
    {#if step.item.voice?.transcription}<p>{step.item.voice.transcription}</p>{/if}
    {#if speaking}
      <Button onClick={stop}>Stop listening</Button>
    {:else}
      {#if !voice}<p role="status">No local English voice available. Check <a href="#pronunciation">Pronunciation settings</a> or adapt the plan.</p>
      {:else}<p class="muted">{voice} · On this device</p>{/if}
      <Button variant="primary" disabled={busy} onClick={listen}>{ready ? 'Listen again' : 'Listen'}</Button>
      <Button disabled={busy} onClick={onAdapt}>Make a recall copy</Button>
    {/if}
    {#if problem}<p role="alert">{problem}</p>{/if}
  {:else if ready}
    <p class="line" tabindex="-1" bind:this={answer}>{step.item.english}</p>
  {:else}
    <Button variant="primary" onClick={reveal}>Reveal answer</Button>
  {/if}
</div>
{#if ready && !speaking}
  <p role="status">{listening ? 'Playback finished. Confirm you repeated the words aloud. No recording or assessment.' : 'Confirm that you tried to recall the English and checked the answer.'}</p>
  <Button variant="primary" disabled={busy} onClick={onDone}>{last ? 'Confirm and finish' : 'Confirm and continue'}</Button>
{/if}
