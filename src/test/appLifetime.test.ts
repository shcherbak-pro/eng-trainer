import { expect, it } from 'vitest';
import { createAppLifetime } from './appLifetime';

it('refuses a delayed reset or unmount after timeout, even during the next application', async () => {
  const lifetime = createAppLifetime();
  const previous = new AbortController();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let touched = false;
  const old = lifetime.run(previous.signal, async () => {
    lifetime.check();
    await pending;
    lifetime.check();
    touched = true;
  });
  previous.abort();
  lifetime.end();
  await lifetime.run(new AbortController().signal, async () => {
    lifetime.check();
    release();
    await expect(old).rejects.toThrow('Application test has ended');
    lifetime.check();
    expect(touched).toBe(false);
  });
});

it('stops on the runner signal before teardown, and also on teardown alone', () => {
  const lifetime = createAppLifetime();
  for (const abort of [true, false]) {
    const owner = new AbortController();
    lifetime.run(owner.signal, () => {
      lifetime.check();
      if (abort) owner.abort();
      else lifetime.end();
      expect(lifetime.check).toThrow('Application test has ended');
    });
  }
});
