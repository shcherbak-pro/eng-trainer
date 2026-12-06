<script lang="ts">
  import { compareWords } from './wordAlignment';
  export let reference: string;
  export let recognized: string;
  $: comparison = compareWords(reference, recognized);
  const labels = { matching: 'Matching word', substituted: 'Substituted word', missing: 'Missing from transcript', additional: 'Additional in transcript' };
  const symbols = { matching: '=', substituted: '↔', missing: '−', additional: '+' };
</script>

<section class="comparison" aria-labelledby="comparison-title" data-comparison={comparison.kind}>
  <h3 id="comparison-title">Word-by-word text comparison</h3>
  <p class="muted">This compares written words. Matching words do not prove correct pronunciation. Differences can come from the recognizer; they are not a verdict about your speech.</p>
  {#if comparison.kind === 'compared'}
    <table>
      <caption class="muted">The reference and transcript above are unchanged. Here, capitalization and surrounding punctuation are ignored; contractions and hyphenated words stay whole.</caption>
      <thead><tr><th scope="col">Reference</th><th scope="col">Transcript</th><th scope="col">Text relation</th></tr></thead>
      <tbody>
        {#each comparison.words as word}
          <tr data-relation={word.relation}>
            <td lang="en" translate="no">{word.reference ?? '—'}</td>
            <td lang="en" translate="no">{word.recognized ?? '—'}</td>
            <td><span aria-hidden="true">{symbols[word.relation]}</span> {labels[word.relation]}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p data-comparison-unavailable>{comparison.reason === 'too-long' ? 'This text is too long for the word comparison. The original text is shown above.' : 'There are no comparable words in one of these texts. This is not a result about your pronunciation.'}</p>
  {/if}
</section>

<style>
  .comparison { margin-block: 1.25rem; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  caption { text-align: start; margin-block: .5rem; }
  th, td { padding: .6rem .4rem; text-align: start; vertical-align: top; border-bottom: 1px solid var(--color-divider); overflow-wrap: anywhere; }
  th:last-child, td:last-child { width: 42%; }
  td:last-child span { font-weight: bold; }
</style>
