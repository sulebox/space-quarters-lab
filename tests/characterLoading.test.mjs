import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCharacterQueue } from '../public/characterLoading.js';

const names = ['zawa', 'guchi', 'sq', 'onishi', 'kyon'];
const tick = () => new Promise(resolve => setImmediate(resolve));

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('an empty queue resolves without calling the loader', async () => {
  let calls = 0;
  const results = await loadCharacterQueue([], () => { calls++; });
  assert.deepEqual(results, []);
  assert.equal(calls, 0);
});

test('one character is loaded once and its return value is preserved', async () => {
  const model = { scene: 'robot-model' }, calls = [];
  const results = await loadCharacterQueue(['sq'], async name => { calls.push(name); return model; });
  assert.deepEqual(calls, ['sq']);
  assert.deepEqual(results, [{ name: 'sq', status: 'fulfilled', value: model }]);
  assert.equal(results[0].value, model);
});

test('five characters run with at most two loads in flight and retain input result order', async () => {
  const gates = Object.fromEntries(names.map(name => [name, deferred()]));
  const started = [];
  let active = 0, peak = 0;
  const loading = loadCharacterQueue(names, async name => {
    started.push(name); active++; peak = Math.max(peak, active);
    try { return await gates[name].promise; }
    finally { active--; }
  });

  // Only the first two loads start. Completing the second starts a third even
  // while the first remains pending: this is a queue, not serial batch waits.
  assert.deepEqual(started, ['zawa', 'guchi']);
  gates.guchi.resolve('guchi-model'); await tick();
  assert.deepEqual(started, ['zawa', 'guchi', 'sq']); assert.equal(active, 2);
  gates.sq.resolve('sq-model'); await tick();
  assert.deepEqual(started, ['zawa', 'guchi', 'sq', 'onishi']); assert.equal(active, 2);
  gates.zawa.resolve('zawa-model'); await tick();
  assert.deepEqual(started, names); assert.equal(active, 2);
  gates.kyon.resolve('kyon-model'); gates.onishi.resolve('onishi-model');

  const results = await loading;
  assert.equal(peak, 2); assert.equal(active, 0);
  assert.deepEqual(results, names.map(name => ({ name, status: 'fulfilled', value: `${name}-model` })));
});

test('an asynchronous failure is reported without blocking subsequent characters', async () => {
  const failure = new Error('model download failed'), calls = [];
  const results = await loadCharacterQueue(names, async name => {
    calls.push(name);
    if (name === 'guchi') throw failure;
    return `${name}-model`;
  });
  assert.deepEqual(calls, names);
  assert.deepEqual(results[1], { name: 'guchi', status: 'rejected', reason: failure });
  assert.deepEqual(results.filter(result => result.status === 'fulfilled').map(result => result.name),
    ['zawa', 'sq', 'onishi', 'kyon']);
});

test('synchronous throws and rejected promises are isolated, including all-failure queues', async () => {
  const errors = names.map(name => new Error(`${name} failed`));
  const results = await loadCharacterQueue(names, name => {
    const index = names.indexOf(name);
    if (index % 2 === 0) throw errors[index];
    return Promise.reject(errors[index]);
  });
  assert.deepEqual(results, names.map((name, index) => ({ name, status: 'rejected', reason: errors[index] })));
});

test('input names are snapshotted and never mutated while loading', async () => {
  const queue = [...names], gate = deferred(), called = [];
  const loading = loadCharacterQueue(queue, async name => {
    called.push(name); await gate.promise; return name;
  });
  assert.deepEqual(queue, names);
  queue.splice(0, queue.length, 'replacement');
  gate.resolve();
  const results = await loading;
  assert.deepEqual(called, names);
  assert.deepEqual(results.map(result => result.name), names);
  assert.deepEqual(queue, ['replacement']);
});

test('concurrent queue invocations do not share indices or results', async () => {
  const [first, second] = await Promise.all([
    loadCharacterQueue(['zawa', 'guchi', 'sq'], async name => `first-${name}`),
    loadCharacterQueue(['onishi', 'kyon'], async name => `second-${name}`),
  ]);
  assert.deepEqual(first.map(result => result.value), ['first-zawa', 'first-guchi', 'first-sq']);
  assert.deepEqual(second.map(result => result.value), ['second-onishi', 'second-kyon']);
});

test('invalid queue arguments reject with a clear TypeError', async () => {
  await assert.rejects(loadCharacterQueue(null, async () => {}), TypeError);
  await assert.rejects(loadCharacterQueue(['sq'], null), TypeError);
});
