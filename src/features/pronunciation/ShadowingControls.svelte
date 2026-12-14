<script lang="ts">
  import { beforeUpdate, tick } from 'svelte';
  import Button from '../../shared/ui/Button.svelte';
  import { MAX_SECONDS } from './capture/levels';
  import type { createShadowing } from './shadowing';

  export let shadow: ReturnType<typeof createShadowing>;
  export let start: (event: MouseEvent) => void;
  export let ready: boolean;
  export let hasRecording: boolean;
  export let seconds: number;
  export let preview: boolean;
  let controls: HTMLDivElement;
  let cancelButton: HTMLButtonElement;
  let startButton: HTMLButtonElement;
  let status: HTMLDivElement;
  $: phase = $shadow.phase;
  $: pending = phase === 'permission';
  $: on = phase === 'input' || phase === 'starting' || phase === 'speaking' || phase === 'tail';
  $: microphone = on && shadow.microphone();

  async function begin(event: MouseEvent) {
    start(event);
    await tick();
    if ($shadow.busy && controls?.isConnected && document.visibilityState !== 'hidden' &&
        (document.activeElement === document.body || controls.contains(document.activeElement))) {
      cancelButton?.focus();
      controls?.scrollIntoView?.({ block: 'nearest' });
    }
  }

  // Inspect the outgoing buttons before Svelte removes them. A learner may
  // have moved elsewhere while waiting for permission, input or a Stop.
  beforeUpdate(() => {
    if (!$shadow.busy && cancelButton && controls?.contains(document.activeElement) &&
        document.visibilityState !== 'hidden') void restoreFocus();
  });

  async function restoreFocus() {
    await tick();
    if (document.visibilityState === 'hidden' || document.activeElement !== document.body) return;
    if (startButton?.disabled) return status?.focus();
    if (!$shadow.busy && controls?.isConnected) startButton?.focus();
  }

  function end(keep: boolean) {
    if (keep) void shadow.stop();
    else shadow.cancel();
  }
</script>

<svelte:window on:keydown={event => { if ($shadow.busy && event.key === 'Escape') void end(false); }} />
<div bind:this={controls} class="shadow-controls" data-shadow-state={phase}>
  <div class="actions">
    {#if $shadow.busy}
      <Button variant="primary" icon="stop" onClick={() => void end(true)} disabled={phase === 'stopping'} data-action="stop">Stop</Button>
      <Button bind:element={cancelButton} onClick={() => void end(false)} data-action="cancel">Cancel</Button>
    {:else if phase === 'unavailable'}
      <Button onClick={() => void shadow.prepare()} data-action="retry-recorder">Retry recorder</Button>
    {:else}
      <Button variant="primary" size="lg" bind:element={startButton} onClick={begin}
        describedby="shadow-guide recording-privacy" disabled={!ready || phase !== 'ready'}
        data-action="start-shadowing">Start Shadowing</Button>
    {/if}
    <span class="muted" data-shadow-limit>{on ? Math.max(0, MAX_SECONDS - Math.floor(seconds)) + ' s left' : MAX_SECONDS + ' s limit'}</span>
  </div>
  <div role="status" bind:this={status} tabindex="-1" data-record-status>
    {#if pending}
      Waiting for microphone permission. Reference waiting.
    {:else if on}
      <span class="live" aria-hidden="true"></span>Recording.
      {#if phase === 'input'}Waiting for input before playing the reference.
      {:else if phase === 'starting'}Starting the reference…
      {:else if phase === 'speaking'}Reference playing. Speak along.
      {:else}Reference finished. Press Stop when you finish.{/if}
      {#if microphone}<div class="muted">Input <strong translate="no">{microphone}</strong></div>{/if}
    {:else}
      Microphone off.
      {#if phase === 'preparing'}Preparing recorder…
      {:else if phase === 'stopping'}Finishing recording…
      {:else if preview}Reference playing.
      {:else if hasRecording}Ready to play in Your recording.
      {:else if phase === 'ready' && ready && !$shadow.error}The reference starts when microphone input arrives.{/if}
    {/if}
  </div>
  {#if $shadow.error}<p role="alert" data-shadow-error>{$shadow.error}</p>{/if}
</div>

<style>
  .shadow-controls { display: grid; gap: var(--space-2); overflow-wrap: anywhere; scroll-margin-block: 5rem 9rem; }
  .actions { display: flex; gap: var(--space-2); flex-wrap: wrap; align-items: center; }
  .live { display: inline-block; width: .65rem; height: .65rem; border-radius: 50%; background: var(--color-danger, #c33939); margin-right: .3rem; }
  p { margin: 0; font-weight: 600; }
</style>
