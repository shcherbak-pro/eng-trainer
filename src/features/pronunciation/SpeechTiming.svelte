<script lang="ts">
  import type { Outcome } from './session';

  export let result: Outcome;
  $: timing = result.speechTiming;
  $: energy = timing?.energy;
  $: duration = energy?.seconds ?? ('recordedSeconds' in result ? result.recordedSeconds : null);
  const seconds = (value: number) => `${value.toFixed(2)} s`;
</script>

<section class="timing" aria-labelledby="speech-timing-title" data-speech-timing>
  <h3 id="speech-timing-title">Speech Timing</h3>
  {#if duration !== null && Number.isFinite(duration) && duration > 0}
    <dl>
      <div><dt>Recording duration</dt><dd data-duration>{seconds(duration)}</dd></div>
      {#if timing && energy}
        <div><dt>Estimated pace</dt>
          <dd>{#if 'wpm' in timing.pace}<span data-pace>{Math.round(timing.pace.wpm)} words/min</span>
            <small>{timing.pace.words} recognized words over {seconds(energy.span)}, including internal gaps.</small>
          {:else}Unavailable <small>{timing.pace.reason}</small>{/if}</dd>
        </div>
        <div><dt>Estimated internal pauses</dt>
          <dd>{#if energy.span}{energy.pauseCount} <small>{seconds(energy.pauseSeconds)} total in low-energy gaps of 0.20 s or longer.</small>
            {:else}Unavailable <small>The whole recording was below the energy threshold.</small>{/if}</dd>
        </div>
      {/if}
    </dl>
  {/if}
  {#if energy && timing}
    <div class="timeline">
      <h4>Activity timeline</h4>
      <p>Filled segments show higher energy. Quiet speech can fall below the threshold, and breath or background noise can rise above it.</p>
      <div class="track" aria-hidden="true">{#each energy.runs as run}<span class:higher={run.higher} style:flex-grow={run.end - run.start}></span>{/each}</div>
      <div class="axis" aria-hidden="true"><span>0 s</span><span>{seconds(energy.seconds)}</span></div>
      {#if energy.leading !== null && energy.trailing !== null}
        <p>Low energy at the start {seconds(energy.leading)} · at the end {seconds(energy.trailing)}</p>
      {/if}
      <details><summary>Read interval times</summary>
        <ol>{#each energy.runs as run}<li>{seconds(run.start / energy.sampleRate)} to {seconds(run.end / energy.sampleRate)} · {run.higher ? 'Higher energy' : 'Low energy'}</li>{/each}</ol>
      </details>
    </div>
    {#if timing.previous && 'wpm' in timing.pace}
      <table data-attempt-comparison>
        <caption>Latest two eligible attempts for this phrase</caption>
        <thead><tr><th scope="col">Measure</th><th scope="col">Previous</th><th scope="col">Latest</th></tr></thead>
        <tbody>
          <tr><th scope="row">Duration</th><td>{seconds(timing.previous.seconds)}</td><td>{seconds(energy.seconds)}</td></tr>
          <tr><th scope="row">Words/min</th><td>{Math.round(timing.previous.wpm)}</td><td>{Math.round(timing.pace.wpm)}</td></tr>
          <tr><th scope="row">Internal gaps</th><td>{timing.previous.pauseCount}</td><td>{energy.pauseCount}</td></tr>
          <tr><th scope="row">Gap time</th><td>{seconds(timing.previous.pauseSeconds)}</td><td>{seconds(energy.pauseSeconds)}</td></tr>
        </tbody>
      </table>
    {/if}
  {:else}
    <p>Interval and pace estimates are unavailable because this attempt has no usable timing data.</p>
  {/if}
</section>

<style>
  .timing { display: grid; gap: var(--space-4); padding: var(--space-4); border: 1px solid var(--color-divider); border-radius: var(--radius-lg); min-width: 0; }
  h3, h4, dl, dd, p { margin: 0; }
  dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); gap: var(--space-3); }
  dt, small, .axis, p, li { color: var(--color-text-secondary); }
  dd { font-weight: 650; font-variant-numeric: tabular-nums; }
  small { display: block; font-size: 0.875rem; font-weight: 400; }
  .timeline { display: grid; gap: var(--space-2); }
  .track { display: flex; overflow: hidden; height: 1rem; border: 1px solid var(--color-border-control); background: var(--color-surface-sunk); }
  .higher { background: var(--color-text); }
  .axis { display: flex; justify-content: space-between; font-size: 0.875rem; }
  summary { cursor: pointer; }
  ol { margin-block: var(--space-2); padding-inline-start: 1.6rem; }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  caption { text-align: start; font-weight: 650; padding-bottom: var(--space-2); }
  th, td { text-align: start; border-bottom: 1px solid var(--color-divider); padding: var(--space-1); }
</style>
