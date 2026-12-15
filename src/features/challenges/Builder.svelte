<script lang="ts">
  import { tick } from 'svelte';
  import Button from '../../shared/ui/Button.svelte';
  import { activities, LIMITS, validText } from './format';
  import { canListen, type DraftStep, type Item, type Material } from './material';
  import { candidates, identity, propose, type Preference } from './assembly';

  export let pool: Material;
  export let focusSource: boolean;
  export let editing: boolean;
  export let draft: DraftStep[];
  export let title: string;
  export let busy: boolean;
  export let topic: string;
  export let onPreview: () => void;
  export let onCancel: () => void;

  let preference: Preference = 'recall';
  let size = 5;
  let manual = false;
  let initialTitle = title;
  let query = '';
  let excluded: string[] = [];
  let notice = '';
  let order: HTMLElement;
  let chooser: HTMLElement;
  let list: HTMLElement;
  let replacing: number | null = null;
  $: source = focusSource ? pool.focus : pool.byTopic(topic);
  $: visible = candidates(source);
  $: subset = visible.filter(item => !focusSource || !excluded.includes(item.id));
  $: choices = candidates(subset, preference);
  $: matching = choices.filter(item => (item.english + ' ' + item.translation).toLowerCase().includes(query.toLowerCase().trim()));
  $: picked = draft.map(d => identity(d.item));
  $: unavailable = source.length - visible.length;
  $: validTitle = validText(title.trim(), LIMITS.title);
  $: lesson = draft.some(d => d.action === 'listen');

  function chooseSource() {
    query = notice = '';
    void tick().then(updateTitle);
    replacing = null;
  }

  function updateTitle() {
    if (!editing && title === initialTitle) {
      title = initialTitle = focusSource ? 'My Focus practice' : topic && topic.length <= LIMITS.title ? topic : 'Topic practice';
    }
  }

  function assemble(surprise: boolean) {
    let options = choices;
    if (surprise && !focusSource && !topic) {
      const possible = pool.topics.filter(name => candidates(pool.byTopic(name), preference).length);
      if (!possible.length) { notice = 'No eligible topics. Try Recall English.'; return; }
      const enough = possible.filter(name => candidates(pool.byTopic(name), preference).length >= size);
      const topics = enough.length ? enough : possible;
      topic = topics[Math.floor(Math.random() * topics.length)];
      updateTitle();
      options = candidates(pool.byTopic(topic), preference);
    }
    const next = propose(options, size, preference, surprise);
    if (!next.length) return;
    draft = next;
    manual = false;
    replacing = null;
    notice = next.length < size ? 'Only ' + next.length + ' suitable items. Here is a smaller proposal for you to review.' :
      'Your proposal is ready. Check the order and activities.';
    void tick().then(() => order.focus());
  }

  function openList(index: number | null) {
    replacing = index;
    manual = true;
    query = notice = '';
    void tick().then(() => chooser.focus());
  }

  function select(item: Item, checked: boolean) {
    const entry: DraftStep = { item, action: preference === 'listen' ? 'listen' : 'recall' };
    if (replacing !== null) {
      const at = replacing;
      if (draft[at].action === 'listen' && canListen(item)) entry.action = 'listen';
      draft[at] = entry;
      replacing = null;
      manual = false;
      focusStep(at);
    } else if (checked && draft.length < LIMITS.steps) draft = [...draft, entry];
    else if (!checked) draft = draft.filter(d => identity(d.item) !== identity(item));
    notice = '';
  }

  function focusStep(i: number) {
    void tick().then(() => (list?.querySelectorAll<HTMLElement>('[data-step]')[i] ?? order).focus());
  }

  function move(i: number, by: number) {
    const next = [...draft];
    const [entry] = next.splice(i, 1);
    if (by) next.splice(i + by, 0, entry);
    draft = next;
    replacing = null;
    notice = by ? 'Moved to step ' + (i + by + 1) + '.' : 'Step removed.';
    focusStep(Math.min(i + by, next.length - 1));
  }
</script>

{#if editing}
  <p>Changes create a separate plan. Existing links and saved runs keep their original steps.</p>
  <div class="actions">
    <Button size="sm" pressed={!focusSource} onClick={() => { focusSource = false; chooseSource(); }}>Add from a topic</Button>
    <Button size="sm" pressed={focusSource} onClick={() => { focusSource = true; chooseSource(); }}>Add from Focus</Button>
  </div>
{/if}
{#if focusSource}
  <p>Choose visible words, phrases and irregular verbs. Learning blocks are unavailable. Linked words share their phrase card.</p>
  {#if visible.length}
    <details>
      <summary>Focus selection · {subset.length} of {visible.length} included</summary>
      <div class="actions">
        <Button size="sm" onClick={() => excluded = []}>Select all</Button>
        <Button size="sm" onClick={() => excluded = visible.map(item => item.id)}>Clear selection</Button>
      </div>
      <div class="choices">
        {#each visible as item}
          <label class="choice"><input type="checkbox" checked={!excluded.includes(item.id)}
            on:change={(e) => excluded = e.currentTarget.checked ? excluded.filter(id => id !== item.id) : [...excluded, item.id]} />
            {item.english} · {item.translation}</label>
        {/each}
      </div>
    </details>
  {:else}
    <p class="warning">No eligible Focus items. Add a visible word, phrase or verb to Focus first. <a href="#wordIndex">Open Words</a> or <a href="#collections">import a collection</a>.</p>
    <Button onClick={() => { focusSource = false; chooseSource(); }}>Create by topic</Button>
  {/if}
{:else}
  <label>Topic
    <select bind:value={topic} on:change={chooseSource}>
      <option value="">Choose for me with Surprise me</option>
      {#each pool.topics as name}<option>{name}</option>{/each}
    </select>
  </label>
{/if}

{#if visible.length || !focusSource}
  <div class="fields">
    <label>Proposal size
      <select bind:value={size}>{#each Array(LIMITS.steps) as _, i}<option value={i + 1}>{i + 1}</option>{/each}</select>
    </label>
    <label>Activity
      <select bind:value={preference}>
        <option value="recall">Recall English</option>
        <option value="listen">Listen and repeat</option>
        <option value="mixed">Mixed practice</option>
      </select>
    </label>
  </div>
  {#if preference !== 'recall' || lesson}<p class="muted">Listening uses an installed English voice. Only unambiguous whole references are offered. No recording.</p>{/if}
  {#if topic || focusSource}
    <p class:warning={choices.length < size} role="status">
      {choices.length} eligible {choices.length === 1 ? 'item' : 'items'}.
      {#if unavailable}{unavailable} hidden, unsupported or duplicate.{/if}
      {#if subset.length > choices.length}{subset.length - choices.length} without this activity.{/if}
      {#if !choices.length}Change the selection or activity.
      {:else if choices.length < size}Generate a smaller {choices.length}-step plan from this selection.{/if}
    </p>
  {/if}
  <div class="actions">
    <Button variant="primary" disabled={busy || !choices.length} onClick={() => assemble(false)}>Generate</Button>
    <Button disabled={busy || !choices.length} pressed={manual} onClick={() => openList(null)}>Build manually</Button>
    <Button disabled={busy || (!choices.length && (focusSource || !!topic))} onClick={() => assemble(true)}>Surprise me</Button>
  </div>
  {#if draft.length}<p class="muted">Generate and Surprise me replace the draft steps. Building manually keeps them.</p>{/if}
  {#if replacing !== null && !choices.length}
    <Button onClick={() => { replacing = null; manual = false; }}>Cancel replacement</Button>
  {/if}
  {#if manual && choices.length}
    <div class="picker">
      <h3 tabindex="-1" bind:this={chooser}>{replacing === null ? 'Choose material' : 'Replace step ' + (replacing + 1)}</h3>
      <label>Find an item <input type="search" bind:value={query} placeholder="English or Ukrainian" /></label>
      <div class="choices">
        {#each matching as item}
          {@const included = picked.includes(identity(item))}
          <label class="choice">
            <input type="checkbox" checked={included} disabled={busy || (replacing !== null ? included : !included && draft.length >= LIMITS.steps)}
              on:change={(e) => select(item, e.currentTarget.checked)} />
            <span>{item.english} · <span lang="uk">{item.translation}</span>{item.learned ? ' · Review' : ''}</span>
          </label>
        {:else}<p>No matches in this selection.</p>{/each}
      </div>
      {#if replacing !== null}<Button onClick={() => { replacing = null; manual = false; }}>Cancel replacement</Button>{/if}
    </div>
  {/if}
{:else if unavailable}
  <p class="muted">{unavailable} hidden, unsupported or duplicate items excluded.</p>
{/if}

<div class="draft-heading">
  <h3 tabindex="-1" bind:this={order}>Your steps · {draft.length} of {LIMITS.steps}</h3>
  <p role="status">{notice}</p>
</div>
{#if draft.length}
  <label>Challenge title <input bind:value={title} maxlength={LIMITS.title} /></label>
  {#if !validTitle}<p role="alert">Use a visible plain-text title without angle brackets.</p>{/if}
  <ol class="steps" bind:this={list}>
    {#each draft as step, i}
      <li data-step tabindex="-1">
        <p class="line">{step.item.english}</p>
        <p lang="uk">{step.item.translation}</p>
        <div class="edit-row">
          <select aria-label={'Activity for step ' + (i+1)} bind:value={step.action}>
            <option value="recall">{activities.recall}</option>
            {#if canListen(step.item)}<option value="listen">{activities.listen}</option>{/if}
          </select>
          <div class="actions">
            <Button size="sm" label={'Move step ' + (i+1) + ' up'} disabled={busy || i === 0} onClick={() => move(i, -1)}>Up</Button>
            <Button size="sm" label={'Move step ' + (i+1) + ' down'} disabled={busy || i === draft.length-1} onClick={() => move(i, 1)}>Down</Button>
            <Button size="sm" label={'Replace step ' + (i+1)} disabled={busy || !choices.some(item => !picked.includes(identity(item)))} onClick={() => openList(i)}>Replace</Button>
            <Button size="sm" variant="quiet" label={'Remove step ' + (i+1)} disabled={busy} onClick={() => move(i, 0)}>Remove</Button>
          </div>
        </div>
        {#if !canListen(step.item)}<p class="muted">Recall only. No supported whole reference for this text.</p>{/if}
      </li>
    {/each}
  </ol>
{/if}
<div class="actions">
  <Button variant="primary" disabled={busy || !draft.length || !validTitle || replacing !== null} onClick={onPreview}>Preview challenge</Button>
  <Button disabled={busy} onClick={onCancel}>{editing ? 'Discard copy' : 'Cancel'}</Button>
</div>
