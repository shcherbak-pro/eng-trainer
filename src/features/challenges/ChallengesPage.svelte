<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { ContentCatalog } from '../../content/catalog';
  import type { TrainingBlock } from '../../content/types';
  import { progress as learning } from '../../state';
  import { challengeSession, CHALLENGE_RELOAD, saveStatus } from '../../state/persistence';
  import Button from '../../shared/ui/Button.svelte';
  import { activities, LIMITS, samePlan, type Library, type Plan, type Saved } from './format';
  import { finalize, material, resolvePlan, type DraftStep } from './material';
  import { currentLibrary, saveChange, type Action } from './library';
  import { receiveHash, receiveFile, route } from './transport';
  import Builder from './Builder.svelte';
  import Share from './Share.svelte';
  import Run from './Run.svelte';
  import './challenges.css';

  export let catalog: ContentCatalog;
  export let blocks: TrainingBlock[];
  type Screen = 'home' | 'build' | 'preview' | 'received' | 'run' | 'complete' | 'problem';
  let screen: Screen = 'home';
  let library: Library = { version: 1, items: [] };
  let damaged = false;
  let selected: Saved;
  let steps: DraftStep[] = [];
  let draft: DraftStep[] = [];
  let title = '';
  let focusSource = false;
  let topic = '';
  let checking = false;
  let busy = false;
  let problem = '';
  let message = '';
  let generation = 0;
  let heading: HTMLElement;
  let alert: HTMLElement;
  let removing: Saved | undefined;
  let editing = false;
  $: pool = material(catalog, $learning, blocks);
  $: canSave = !damaged && !$challengeSession.conflict && $saveStatus.state !== 'disabled';
  $: saved = selected && library.items.find(item => samePlan(selected.plan, item.plan));

  function status(item: Saved) {
    if (item.position === null) return 'Saved for later';
    return item.position === item.plan.steps.length ? 'Completed' : 'Step ' + (item.position + 1) + ' of ' + item.plan.steps.length;
  }

  function show(next: Screen) {
    screen = next;
    message = problem = '';
    removing = undefined;
    void tick().then(() => heading?.focus());
  }

  function home() {
    generation++;
    checking = busy = false;
    if (location.hash.startsWith(route)) history.replaceState(history.state, '', '#challenges');
    show('home');
  }

  function adapt() {
    build(focusSource, true);
    draft = draft.map(step => ({ ...step, action: 'recall' }));
    title = selected.plan.title;
  }

  function fail(error: unknown) {
    problem = error instanceof Error ? error.message : 'Unable to continue. Try again.';
    void tick().then(() => alert?.focus());
  }

  function build(focus: boolean, edit = false) {
    focusSource = focus;
    if (!edit || !topic) {
      const firstTopic = catalog.topics.find(t => pool.topics.includes(t.title));
      topic = firstTopic?.title ?? pool.topics[0] ?? '';
    }
    editing = edit;
    draft = edit ? steps.map(step => ({ ...step })) : [];
    title = edit ? selected.plan.title : focus ? 'My Focus practice' : topic.length <= LIMITS.title && topic || 'Topic practice';
    show('build');
  }

  async function preview(load: () => Promise<Saved>, receiving = false) {
    const ticket = ++generation;
    busy = true;
    try {
      const candidate = await load();
      const record = library.items.find(item => samePlan(item.plan, candidate.plan)) ?? candidate;
      const resolved = await resolvePlan(record, pool);
      if (ticket !== generation) return;
      selected = record;
      steps = resolved;
      show(receiving ? 'received' : 'preview');
    } catch (error) {
      if (ticket !== generation) return;
      if (receiving) show('problem');
      fail(error);
    } finally {
      if (ticket === generation) checking = busy = false;
    }
  }

  function incoming(load: () => Promise<Plan>) {
    checking = true;
    show('received');
    return preview(async () => {
      const plan = await load();
      return { plan, sources: plan.steps.map(() => null), position: null, completions: 0 };
    }, true);
  }

  function routeChanged() {
    if ($challengeSession.conflict) return;
    const hash = location.hash;
    if (hash.startsWith(route)) void incoming(async () => receiveHash(hash));
    else if (screen === 'received' || screen === 'problem') home();
  }

  function fileChosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void incoming(() => receiveFile(file));
  }

  onMount(() => {
    // Discard confirmations, pending previews and the running activity on
    // conflict or rehydration, including when the page remains mounted.
    const unsubscribe = challengeSession.subscribe(({ conflict }) => {
      generation++;
      checking = busy = damaged = false;
      show('home');
      if (conflict) {
        void tick().then(() => alert?.focus());
        return;
      }
      try { library = currentLibrary(); }
      catch { damaged = true; }
      routeChanged();
    });
    window.addEventListener('hashchange', routeChanged);
    return () => { generation++; unsubscribe(); window.removeEventListener('hashchange', routeChanged); };
  });

  async function change(action: Action, record = selected) {
    if (busy || !canSave) return;
    busy = true;
    problem = '';
    const ticket = ++generation;
    try {
      const checked = action === 'remove' ? [] : await resolvePlan(record, pool);
      if (ticket !== generation) return;
      const updated = await saveChange(record, checked, action, () => ticket === generation);
      if (ticket !== generation) return;
      library = updated;
      if (location.hash.startsWith(route)) history.replaceState(history.state, '', '#challenges');
      if (action === 'save' || action === 'remove') {
        home();
        message = action === 'save' ? 'Saved for later on this device.' : 'Challenge removed from this device.';
      } else {
        selected = library.items[0];
        steps = checked;
        show(action === 'finish' ? 'complete' : 'run');
      }
    } catch (error) {
      if (ticket === generation) fail(error);
    } finally {
      if (ticket === generation) checking = busy = false;
    }
  }
</script>

<div class="challenges">
  {#if $challengeSession.conflict}
    <p class="warning" role="alert" bind:this={alert} tabindex="-1">{CHALLENGE_RELOAD}</p>
  {:else}
  {#if !canSave}
    <p class="warning" role="alert">{damaged ? 'Cannot read saved challenges. Keep your data intact and use a compatible version.' : 'Saving is off. Reopen with browser storage to start or save a challenge.'}</p>
  {/if}
  {#if problem}<p class="warning" role="alert" bind:this={alert} tabindex="-1">{problem}</p>{/if}
  {#if message}<p class="success" role="status">{message}</p>{/if}
  {#if screen === 'home'}
    <section class="challenge-panel">
      <h2 bind:this={heading} tabindex="-1">Create a challenge</h2>
      <p>Pick a few items for one self-paced session. Practise here or share the same steps with someone else.</p>
      <div class="sources">
        <button class="source" disabled={busy} on:click={() => build(false)}><strong>Create by topic</strong><span>Explore the built-in catalogue</span></button>
        <button class="source" disabled={busy} on:click={() => build(true)}><strong>Create from my Focus</strong><span>Choose your own saved material</span></button>
      </div>
      <label>Open a challenge file <input type="file" accept=".json,application/json" on:change={fileChosen} disabled={busy} /></label>
    </section>
    <section class="challenge-panel">
      <h2>My challenges</h2>
      {#if !library.items.length}<p class="muted">Saved and started challenges will appear here. Your progress stays on this device.</p>{/if}
      {#each library.items as item}
        <div class="saved-row">
          <div><h3>{item.plan.title}</h3><p class="muted">{status(item)} · {item.plan.steps.length} {item.plan.steps.length === 1 ? 'step' : 'steps'} · {item.completions} {item.completions === 1 ? 'finish' : 'finishes'}</p></div>
          <div class="actions">
            {#if removing === item}
              <p>Remove this plan and its progress from this device?</p>
              <Button variant="danger" disabled={busy} onClick={() => change('remove', item)}>Confirm removal</Button>
              <Button disabled={busy} onClick={() => removing = undefined}>Cancel</Button>
            {:else}
              {#if item.position !== null && item.position < item.plan.steps.length}
                <Button variant="primary" disabled={busy} onClick={() => change('resume', item)}>Resume</Button>
              {/if}
              <Button disabled={busy} onClick={() => preview(async () => item)}>View plan</Button>
              <Button variant="quiet" disabled={busy} onClick={() => removing = item}>Remove</Button>
            {/if}
          </div>
        </div>
      {/each}
    </section>
  {:else if screen === 'build'}
    <section class="challenge-panel">
      <h2 bind:this={heading} tabindex="-1">{editing ? 'Edit a copy' : focusSource ? 'Create from my Focus' : 'Create by topic'}</h2>
      <Builder {pool} bind:topic bind:focusSource {editing} bind:draft bind:title {busy}
        onPreview={() => preview(() => finalize(title, draft))} onCancel={home} />
    </section>
  {:else if screen === 'problem'}
    <Button onClick={home}>Dismiss</Button>
  {:else if screen === 'received' && checking}
    <p role="status">Checking challenge…</p>
  {:else if screen === 'preview' || screen === 'received'}
    <section class="challenge-panel">
      <p class="eyebrow">{screen === 'received' ? 'Shared challenge' : 'Challenge preview'}</p>
      <h2 bind:this={heading} tabindex="-1">{selected.plan.title}</h2>
      <p>{steps.length} {steps.length === 1 ? 'step' : 'steps'} · About {Math.ceil(steps.length / 2)} min · Self-paced</p>
      {#if screen === 'received'}<p>Check the material before you start. The sender is unverified. Your progress stays here.</p>{/if}
      {#if saved}<p class="success">Already on this device · {status(saved)}</p>{/if}
      {#if steps.some(step => step.action === 'listen')}<p>Listen and repeat needs an English voice installed on this device. No microphone is used.</p>{/if}
      <ol class="steps">
        {#each steps as { item, action }}
          <li><strong>{activities[action]}</strong> · {item.collection ? 'Imported ' : ''}{item.kind}
            <p class="line">{item.english}</p><p lang="uk">{item.translation}</p></li>
        {/each}
      </ol>
      <a target="_blank" rel="noopener" href={import.meta.env.BASE_URL + 'licenses/content/'}>Catalogue sources and licences</a>
      <div class="actions">
        {#if selected.position === null}
          <Button variant="primary" disabled={!canSave || busy} onClick={() => change('start')}>Start</Button>
        {:else if selected.position === steps.length}
          <Button variant="primary" disabled={!canSave || busy} onClick={() => change('repeat')}>Start again</Button>
        {:else}
          <Button variant="primary" disabled={busy} onClick={() => change('resume')}>Resume</Button>
        {/if}
        {#if !saved}<Button disabled={!canSave || busy} onClick={() => change('save')}>Save for later</Button>{/if}
        {#if screen === 'preview'}<Button disabled={busy} onClick={() => build(focusSource, true)}>{saved ? 'Edit a copy' : 'Edit steps'}</Button>{/if}
        <Button disabled={busy} variant="quiet" onClick={home}>{screen === 'received' ? 'Dismiss' : 'My challenges'}</Button>
      </div>
    </section>
    {#if screen === 'preview'}<Share plan={selected.plan} />{/if}
  {:else if screen === 'run' && selected.position !== null}
    <section class="challenge-panel">
      <h2 bind:this={heading} tabindex="-1">{selected.plan.title} · Step {selected.position + 1} of {steps.length}</h2>
      <progress value={selected.position} max={steps.length} aria-label="Steps done"></progress>
      {#key selected}
        <Run step={steps[selected.position]} last={selected.position === steps.length - 1} {busy}
          onAdapt={adapt} onDone={() => change(selected.position === steps.length - 1 ? 'finish' : 'advance')} />
      {/key}
      <Button disabled={busy} onClick={home}>Pause and return</Button>
    </section>
  {:else if screen === 'complete'}
    <section class="challenge-panel">
      <p class="eyebrow">{selected.plan.title}</p>
      <h2 bind:this={heading} tabindex="-1">Challenge complete</h2>
      <p>You practised {steps.length} {steps.length === 1 ? 'step' : 'steps'}. This records participation only. Completions on this device · {selected.completions}.</p>
      <div class="actions">
        <Button variant="primary" disabled={busy} onClick={home}>My challenges</Button>
        <Button disabled={busy} onClick={() => change('repeat')}>Start again</Button>
      </div>
    </section>
  {/if}
  {/if}
</div>
