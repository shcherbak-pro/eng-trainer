<script lang="ts">
  import Disclosure from './Disclosure.svelte';
  import { setReferencePreferences } from '../../state/settings';
  import { MIN_REFERENCE_RATE, MAX_REFERENCE_RATE, readVoiceIdentity } from '../../state/referencePreferences';
  import type { ReferenceState } from './referenceSpeech';
  export let referenceState: ReferenceState;
  export let busy = false;
  $: savedVoice = readVoiceIdentity(referenceState.preferredId);
</script>
<Disclosure panel="voice" label="Reference voice and speed">
  <div class="reference-settings">
    <label class="group-choice">
      <span>Reference voice</span>
      <select value={referenceState.preferredId} on:change={(event) => setReferencePreferences({ referenceVoice: event.currentTarget.value })} disabled={busy || referenceState.availability === 'unsupported'} data-control="reference-voice">
        <option value="">Default local English voice</option>
        {#each referenceState.voices as voice (voice.id)}
          <option value={voice.id}>{voice.name} ({voice.lang})</option>
        {/each}
        {#if savedVoice && referenceState.availability === 'unavailable-voice'}
          <option value={referenceState.preferredId} disabled>{savedVoice.name} ({savedVoice.lang}) — unavailable</option>
        {/if}
      </select>
    </label>
    <label class="group-choice">
      <span>Reference speed: <span data-reference-rate>{referenceState.rate.toFixed(2)}×</span></span>
      <input type="range" min={MIN_REFERENCE_RATE} max={MAX_REFERENCE_RATE} step="0.01" value={referenceState.rate} aria-valuetext={`${referenceState.rate.toFixed(2)} times normal speed`} on:input={(event) => setReferencePreferences({ referenceRate: Number(event.currentTarget.value) })} disabled={busy} data-control="reference-rate" />
    </label>
  </div>
</Disclosure>

<style>
  .reference-settings { display: grid; gap: var(--space-3); }
  .group-choice { display: grid; gap: var(--space-1); max-width: 28rem; min-width: 0; }
  select { min-height: 44px; font: inherit; width: 100%; }
  input { width: 100%; }
</style>
