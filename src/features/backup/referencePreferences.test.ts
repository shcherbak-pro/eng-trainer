import { get } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readDatabase, resetDatabase, seedDatabase } from '../../test/database';
import { describeExperimental, describeStable } from '../../test/product';
import { voiceIdentity } from '../../state/referencePreferences';
import { asPairs, bytesOf, seedStable, snapshot, syntheticStores, SYNTHETIC_META, V2_NAME } from './testing';

const preferred = voiceIdentity({ voiceURI: 'device:gb', name: 'Local English', lang: 'en-GB' });
async function start() {
  const state = await import('../../state/index');
  const preferences = await import('../../state/settings');
  const persistence = await import('../../state/persistence');
  await state.initState();
  return { state, ...preferences, persistence };
}
beforeEach(() => { resetDatabase(); vi.resetModules(); window.localStorage.clear(); });
afterEach(() => vi.restoreAllMocks());

describeExperimental('v3 reference preferences in the existing settings store', () => {
  it('reads old settings with original voice/rate defaults and writes no new records on hydration', async () => {
    await seedDatabase({ settings: { theme: 'dark' } });
    const app = await start();
    expect(get(app.settings)).toMatchObject({ referenceVoice: '', referenceRate: 0.88, theme: 'dark' });
    expect((await readDatabase()).settings).toEqual({ theme: 'dark' });
  });
  it('persists both preferences, hydrates even an unavailable saved voice, and resets via the existing reset', async () => {
    const app = await start();
    app.setReferencePreferences({ referenceVoice: preferred, referenceRate: 1.25 });
    await app.persistence.persistenceSettled();
    expect((await readDatabase()).settings).toEqual({ referenceVoice: preferred, referenceRate: 1.25 });
    await app.state.initState();
    expect(get(app.settings)).toMatchObject({ referenceVoice: preferred, referenceRate: 1.25 });
    app.settings.reset();
    await app.persistence.persistenceSettled();
    expect((await readDatabase()).settings).toEqual({ referenceVoice: '', referenceRate: 0.88 });
  });
  it('rejects invalid stored and requested values instead of passing them to synthesis', async () => {
    await seedDatabase({ settings: { referenceVoice: 'arbitrary text', referenceRate: 100 } });
    const app = await start();
    expect(get(app.settings)).toMatchObject({ referenceVoice: '', referenceRate: 0.88 });
    app.setReferencePreferences({ referenceVoice: 'bad', referenceRate: NaN });
    expect(get(app.settings)).toMatchObject({ referenceVoice: '', referenceRate: 0.88 });
    app.setReferencePreferences({ referenceVoice: preferred, referenceRate: 0.5 });
    expect(get(app.settings)).toMatchObject({ referenceVoice: preferred, referenceRate: 0.5 });
    await app.persistence.persistenceSettled();
  });
  it('honors the recovery hold and retains failed writes for the ordinary retry', async () => {
    const app = await start();
    expect(app.state.holdState()).toBe('held');
    app.setReferencePreferences({ referenceVoice: preferred, referenceRate: 0.5 });
    expect(get(app.settings)).toMatchObject({ referenceVoice: '', referenceRate: 0.88 });
    expect((await readDatabase()).settings).toEqual({});
    app.state.releaseState();
    const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('Synthetic write failure', 'UnknownError'); });
    app.setReferencePreferences({ referenceVoice: preferred, referenceRate: 0.5 });
    await app.persistence.persistenceSettled();
    failure.mockRestore();
    expect(get(app.persistence.saveStatus).state).toBe('error');
    expect(app.state.holdState()).toBe('unsaved');
    await app.persistence.retrySave();
    expect((await readDatabase()).settings).toEqual({ referenceVoice: preferred, referenceRate: 0.5 });
  });
  it('round trips the two settings through the actual backup and recovery without touching stable data', async () => {
    await seedStable();
    const stableBefore = await snapshot(V2_NAME);
    let app = await start();
    app.setReferencePreferences({ referenceVoice: preferred, referenceRate: 0.71 });
    await app.persistence.persistenceSettled();
    const exporter = await import('./exportBackup');
    const { text } = await exporter.composeBackup((await exporter.collectSections()).sections);
    expect(await snapshot(V2_NAME)).toEqual(stableBefore);
    resetDatabase(); vi.resetModules();
    app = await start();
    const { readBackup } = await import('./validate');
    const { restoreOwnSection } = await import('./restore');
    await restoreOwnSection(await readBackup(bytesOf(text)));
    expect(get(app.settings)).toMatchObject({ referenceVoice: preferred, referenceRate: 0.71 });
    expect((await readDatabase()).settings).toEqual({ referenceVoice: preferred, referenceRate: 0.71 });
  });
  it('validates v3 preference records strictly and never accepts them into a stable backup section', async () => {
    const { checkDatabaseRecords } = await import('./records');
    const stores = syntheticStores(3);
    stores.settings.referenceVoice = preferred;
    stores.settings.referenceRate = 0.88;
    const section = () => ({ database: 'eng-trainer-v3', schemaVersion: 1, stores: asPairs({ ...stores, meta: SYNTHETIC_META }) });
    expect(() => checkDatabaseRecords('experimental-v3', section())).not.toThrow();
    expect(() => checkDatabaseRecords('stable-v2', section())).toThrow('settings: "referenceRate" is not a preference of this application.');
    for (const value of [-1, 1.26, '0.88', null]) {
      stores.settings.referenceRate = value;
      expect(() => checkDatabaseRecords('experimental-v3', section())).toThrow();
    }
    stores.settings.referenceRate = 0.88;
    stores.settings.referenceVoice = '["uri", "Name", "uk-UA"]';
    expect(() => checkDatabaseRecords('experimental-v3', section())).toThrow();
  });
});

describeStable('stable has no reference preference records', () => {
  it('keeps its defaults, keys and writes unchanged', async () => {
    const app = await start();
    expect(app.SETTING_KEYS).not.toContain('referenceVoice');
    expect(app.SETTING_KEYS).not.toContain('referenceRate');
    app.setReferencePreferences({ referenceVoice: preferred, referenceRate: 1 });
    expect(get(app.settings)).not.toHaveProperty('referenceVoice');
    expect((await readDatabase()).settings).toEqual({});
  });
});
