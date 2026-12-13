<script lang="ts">
  import { CENTRE_SECONDS, STEP_SECONDS, type PitchContour } from './pitch';

  export let contour: PitchContour;
  export let seconds: number;

  const time = (index: number) => CENTRE_SECONDS + index * STEP_SECONDS;
  let index = 0;
  $: voiced = contour.filter((hz): hz is number => hz !== null);
  $: low = Math.max(0, Math.floor(Math.min(...voiced) / 50) * 50 - 50);
  $: high = Math.ceil(Math.max(...voiced) / 50) * 50 + 50;
  $: reading = time(index).toFixed(3) + ' s · ' +
    (contour[index] === null ? 'no estimate' : Math.round(contour[index]!) + ' Hz');

  function trace(values: PitchContour, duration: number, bottom: number, top: number) {
    let path = '';
    for (let i = 0; i < values.length; i++) {
      const hz = values[i];
      if (hz === null) continue;
      const x = (1000 * time(i) / duration).toFixed(2);
      const y = (200 * (top - hz) / (top - bottom)).toFixed(2);
      // Start a new subpath after every gap. A zero-length line with a round
      // cap makes even a single isolated estimate visible.
      path += i && values[i - 1] !== null ? `L${x} ${y}` : `M${x} ${y}l0 0`;
    }
    return path;
  }
</script>

{#if voiced.length}
  <figure data-pitch-chart>
    <figcaption>Estimated pitch (F0) · your recording in Hz</figcaption>
    <div class="plot">
      <div class="ticks" aria-hidden="true">
        <span>{high}</span><span>{(high + low) / 2}</span><span>{low}</span>
      </div>
      <svg viewBox="0 0 1000 200" preserveAspectRatio="none" role="img"
        aria-label={`Estimated fundamental frequency from ${Math.round(Math.min(...voiced))} to ${Math.round(Math.max(...voiced))} Hz over ${seconds.toFixed(2)} seconds. Explore each estimate below.`}>
        <path class="grid" d="M0 100H1000M500 0V200" />
        <path class="curve" d={trace(contour, seconds, low, high)} />
        <line x1={1000 * time(index) / seconds} x2={1000 * time(index) / seconds} y1="0" y2="200" />
      </svg>
      <div class="time"><span>0 s</span><span>{(seconds / 2).toFixed(2)} s</span><span>{seconds.toFixed(2)} s</span></div>
    </div>
    <label>Explore estimates <strong>{reading}</strong>
      <input type="range" autocomplete="off" min="0" max={contour.length - 1} step="1" bind:value={index}
        aria-label="Recording time" aria-valuetext={reading} />
    </label>
  </figure>
  <p>Gaps mark times without a reliable estimate, including quiet or unvoiced sounds. Other voices, noise and harmonics can mislead the estimate or shift it by an octave.</p>
{:else}
  <p data-pitch-empty>No clear pitch was found in the 70–450 Hz range. Listen back or try another recording.</p>
{/if}

<style>
  figure, p { margin: 0; min-width: 0; }
  figure, label { display: grid; gap: var(--space-2); }
  figcaption { font-weight: 600; }
  .plot { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .4rem; margin-block: .4rem; font-size: .875rem; font-variant-numeric: tabular-nums; }
  .ticks, .time { display: flex; justify-content: space-between; color: var(--color-text-secondary); }
  .ticks { flex-direction: column; align-items: end; line-height: 1; margin-block: -.4rem; }
  .time { grid-column: 2; }
  svg { width: 100%; height: 9rem; background: var(--color-surface); border: 1px solid var(--color-divider); }
  path, line { fill: none; vector-effect: non-scaling-stroke; }
  .curve { stroke: var(--color-known); stroke-width: 2.5; stroke-linecap: round; }
  .grid { stroke: var(--color-divider); }
  line { stroke: var(--color-text-muted); stroke-dasharray: 3 4; }
  label { grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr)); }
  strong { font-variant-numeric: tabular-nums; }
  input { grid-column: 1 / -1; width: 100%; min-width: 0; margin: 0; min-height: 2rem; }
</style>
