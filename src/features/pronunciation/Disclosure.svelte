<script lang="ts">
  import { beforeUpdate, getContext } from 'svelte';
  import { expanded, layoutContext, layouts, type ActivityStore, type Panel } from './layoutPreferences';

  export let panel: Panel;
  export let label: string;
  export let summary = '';
  const activity = getContext<ActivityStore>(layoutContext);
  let details: HTMLDetailsElement;
  let control: HTMLElement;
  $: open = expanded($layouts[$activity], panel);

  beforeUpdate(() => {
    if (!open && details?.open && details.contains(document.activeElement)) control.focus();
  });
</script>

<details bind:this={details} {open} data-layout-panel={panel} {...$$restProps}>
  <summary bind:this={control} on:click|preventDefault={() => layouts.change($activity, panel, !open)}>
    <span>{label}</span>{#if summary}<small>{summary}</small>{/if}
  </summary>
  <div class="contents"><slot /></div>
</details>

<style>
  details { min-width: 0; border-top: 1px solid var(--color-divider); }
  summary { padding: .65rem .25rem; min-height: 44px; box-sizing: border-box; font-weight: 600; cursor: pointer; overflow-wrap: anywhere; }
  summary::marker { color: var(--color-text-secondary); }
  small { margin-inline-start: .5rem; font-size: .875rem; font-weight: 400; color: var(--color-text-secondary); }
  .contents { display: grid; min-width: 0; gap: var(--space-3); padding-block: .25rem var(--space-3); overflow-wrap: anywhere; }
</style>
