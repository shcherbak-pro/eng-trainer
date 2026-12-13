<script lang="ts">
  import { getContext } from 'svelte';
  import Button from '../../shared/ui/Button.svelte';
  import Disclosure from './Disclosure.svelte';
  import { expanded, layoutContext, layouts, type ActivityStore } from './layoutPreferences';
  import type { SelfListening } from './selfListening';

  export let listening: SelfListening;
  export let text: string;
  export let intonation: boolean;
  export let canRead: boolean;
  export let busy: boolean;
  export let canRecord: boolean;
  export let recordAgain: (event: MouseEvent) => void;

  const activity = getContext<ActivityStore>(layoutContext);
  let replay: HTMLButtonElement;
  let panel: HTMLDivElement;
  $: open = expanded($layouts[$activity], 'self-listening');
  $: if (!open) listening.stop();
  $: available = $listening.seconds !== null && !busy;
  function discard() {
    listening.discard();
    panel.querySelector('summary')?.focus();
  }
</script>

<div bind:this={panel}>
  <Disclosure panel="self-listening" label="Your recording"
    summary={(available ? `${$listening.seconds?.toFixed(2)} s` : 'Listen and compare') + (intonation ? ' · Intonation' : '')}>
    {#if available}
      <p>To compare, listen to the reference first, then your recording.</p>
      <div class="actions">
        <Button size="sm" icon="listen" disabled={!canRead}
          onClick={() => listening.play('reference', text)} data-action="play-reference">Play reference</Button>
        <Button size="sm" icon="listen" bind:element={replay} onClick={() => listening.play('recording', text)}
          data-action="play-recording">Play your recording</Button>
        <Button size="sm" disabled={!canRead} onClick={() => listening.play('compare', text)}
          data-action="compare-recording">Compare by listening</Button>
        <Button size="sm" icon="stop" disabled={!$listening.playing}
          onClick={() => { listening.stop(); replay.focus(); }} data-action="stop-playback">Stop playback</Button>
      </div>
      {#if !canRead}
        <p class="muted">A local English reference is unavailable for this exercise.</p>
      {/if}
      <div role="status" data-playback={$listening.playing ?? 'idle'}>
        {#if $listening.error}{$listening.error}
        {:else if $listening.playing === 'reference'}Playing the reference…
        {:else if $listening.playing === 'recording'}Playing your recording…{/if}
      </div>
      <div class="actions">
        {#if open}
          <Button size="sm" onClick={recordAgain} disabled={!canRecord} data-action="record-again">Record again</Button>
        {/if}
        <Button size="sm" variant="quiet" icon="trash" onClick={discard} data-action="discard-recording">Discard recording</Button>
      </div>
    {:else}
      <p>Finish a recording to hear it here.</p>
    {/if}
    {#if open && intonation}<slot />{/if}
  </Disclosure>
</div>

<style>
  .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  p { margin: 0; }
  [role="status"]:empty { display: none; }
</style>
