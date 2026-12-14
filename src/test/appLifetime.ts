/// <reference types="node" />
import { AsyncLocalStorage } from 'node:async_hooks';
import { aroundEach } from 'vitest';

// A timed-out async body can resume even after teardown. It still owns its old
// signal, even when another test in this file has started a fresh application.
export function createAppLifetime() {
  const lifetime = new AsyncLocalStorage<AbortSignal>();
  let owner: AbortSignal | undefined;
  const run = <T>(signal: AbortSignal, body: () => T) => {
    owner = signal;
    return lifetime.run(signal, body);
  };
  const check = () => {
    const signal = lifetime.getStore();
    if (!signal || signal !== owner || signal.aborted) throw new Error('Application test has ended');
  };
  return { run, check, end: () => { owner = undefined; } };
}

export function guardAppLifetime() {
  const lifetime = createAppLifetime();
  aroundEach((runTest, { signal }) => lifetime.run(signal, runTest));
  return lifetime;
}
