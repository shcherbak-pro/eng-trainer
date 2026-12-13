<script lang="ts">
  import { getContext } from 'svelte';
  import Button from '../../../shared/ui/Button.svelte';
  import Disclosure from '../Disclosure.svelte';
  import { expanded, layoutContext, layouts, type ActivityStore } from '../layoutPreferences';
  import type { PracticeGroup, PracticeItem } from '../practiceItems';
  import type { SelfListening } from '../selfListening';
  import { verifiedExamples } from './examples';
  import PitchChart from './PitchChart.svelte';

  export let listening: SelfListening;
  export let groups: PracticeGroup[];
  export let current: PracticeItem | undefined;
  export let choose: (groupId: string, position: number) => void;
  export let busy: boolean;
  const activity = getContext<ActivityStore>(layoutContext);
  $: open = expanded($layouts[$activity], 'intonation');
  // Written exercises and concealed lessons never receive a shortcut to the guides.
  $: showExamples = open && current !== undefined;
  $: options = showExamples ? verifiedExamples(groups) : null;
  $: pitch = $listening.pitch;
</script>

<Disclosure panel="intonation" label="Intonation" summary="Pitch over time">
  {#if open}
    <p>Listen for where your voice rises or falls. Try a different intention and listen again. The same words can follow many patterns.</p>
    {#if options}
      {#await options then choices}
        {@const selected = choices.find(choice => choice.item === current)}
        {#if choices.length}
          <label>Guided example
            {#if $listening.seconds}<small>Choosing another phrase discards this recording.</small>{/if}
            <select disabled={busy} value={selected?.example.entryId ?? ''} data-control="intonation-example"
              on:change={event => {
                const next = choices.find(choice => choice.example.entryId === event.currentTarget.value);
                if (next && next !== selected && !busy) choose(next.groupId, next.position);
              }}>
              <option value="" disabled>Choose a phrase</option>
              {#each choices as choice}
                <option value={choice.example.entryId}>{choice.example.name}</option>
              {/each}
            </select>
          </label>
          {#if selected}
            <div class="guide" data-intonation-guide>
              <strong lang="en" translate="no">{selected.item.target.text}</strong>
              <span lang="uk">{selected.item.translation}</span>
              <div class="shape">
                <svg viewBox="0 0 120 40" aria-hidden="true">
                  <polyline points={selected.example.points} />
                </svg>
                <strong>{selected.example.name} · illustration</strong>
              </div>
              <p>{selected.example.cue}</p>
              <small>The sketch shows one possibility. The device voice can sound different. Its pitch isn’t measured.</small>
            </div>
          {/if}
        {/if}
      {/await}
    {/if}

    {#if !pitch || busy}
      <p class="muted">Finish an Echo recording of the phrase to explore its pitch here.</p>
    {:else}
      <div>
        <Button size="sm" variant={pitch === 'ready' ? 'secondary' : 'quiet'}
          aria-disabled={pitch !== 'ready'} busy={pitch === 'estimating'}
          onClick={listening.analyzePitch} data-action="estimate-pitch">
          {pitch === 'ready' ? 'Estimate pitch' : pitch === 'estimating' ? 'Estimating pitch…' : 'Analysis complete'}
        </Button>
      </div>
      <div role="status" data-pitch-status>
        {#if pitch === 'ready'}Uses this temporary recording on your device.
        {:else if pitch === 'estimating'}Calculating local estimates…
        {:else if pitch === 'unavailable'}Pitch is unavailable for this recording.
        {:else if pitch.some(hz => hz !== null)}Explore the curve or use the slider for individual estimates.{/if}
      </div>
      {#if typeof pitch !== 'string' && $listening.seconds}
        <PitchChart contour={pitch} seconds={$listening.seconds} />
      {/if}
    {/if}
  {/if}
</Disclosure>

<style>
  label, .guide { display: grid; gap: var(--space-2); min-width: 0; }
  select { max-width: 100%; min-width: 0; width: min(100%, 22rem); }
  [role="status"]:empty { display: none; }
  p { margin: 0; }
  .guide { background: var(--color-info-soft); border-radius: .65rem; padding: var(--space-3); }
  .shape { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); }
  svg { width: 7rem; max-width: 100%; }
  polyline { stroke: currentColor; fill: none; stroke-width: 3; stroke-dasharray: 6 3; stroke-linejoin: round; }
  small, [role="status"] { font-size: .9rem; color: var(--color-text-secondary); }
</style>
