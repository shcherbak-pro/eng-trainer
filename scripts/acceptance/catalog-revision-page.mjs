// Test entry for a catalog replacement on the mounted production page and browser session.
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import PronunciationPage from '../../src/features/pronunciation/PronunciationPage.svelte';

const material = (text, wordList = false) => ({
  phrases: wordList ? [] : [{ id: 'fixture-entry', category: 'Fixture', phrase: text, translation: '', examples: [] }],
  wordIndex: wordList ? [{ id: 'fixture-entry', category: 'Fixture', term: text, meaning: '', pronunciation: '', examples: [] }] : [],
  irregularVerbs: []
});
const catalogs = writable(material('Hello.'));
const current = fromStore(catalogs);
const component = mount(PronunciationPage, {
  target: document.body, props: { get catalog() { return current.current; } }
});
window.reviseCatalog = (text, wordList) => {
  catalogs.set(material(text, wordList));
  flushSync();
};
window.disposeFixture = () => unmount(component);
