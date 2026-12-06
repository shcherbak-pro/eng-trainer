import assert from 'node:assert/strict';
import { test } from 'node:test';
import { humFacts, qualifySteadyHum } from './steady-hum-fixture.mjs';

const fixture = (frequency = 50, speech = true) => Float32Array.from({ length: 6 * 16000 }, (_, i) =>
  .01 * Math.sin(2 * Math.PI * frequency * i / 16000) + (speech && i >= 3 * 16000 && i < 4 * 16000 ? .2 * Math.sin(2 * Math.PI * 230 * i / 16000) : 0));

test('S10 accepts captured continuous 50 Hz hum with speech and rejects another steady frequency or missing speech', () => {
  assert.equal(qualifySteadyHum(fixture(), 1).qualified, true);
  assert.equal(qualifySteadyHum(fixture(60), 1).qualified, false);
  assert.equal(qualifySteadyHum(fixture(50, false), 1).qualified, false);
});

test('S10 rejects trailing digital silence; a long tail alone drives the tenth-percentile quiet floor to zero', () => {
  const samples = fixture();
  assert.ok(humFacts(samples).quietFloorRms > .007);
  const withTail = new Float32Array(samples.length + 16000);
  withTail.set(samples);
  assert.equal(humFacts(withTail).quietFloorRms, 0);
  assert.equal(qualifySteadyHum(withTail, 1).qualified, false);
  // A shorter dropout may leave the quiet floor intact, but still fails the continuous-tail condition.
  const shortTail = samples.slice();
  shortTail.fill(0, shortTail.length - 1600);
  assert.ok(humFacts(shortTail).quietFloorRms > .007);
  assert.equal(qualifySteadyHum(shortTail, 1).qualified, false);
});
