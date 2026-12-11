import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareInPlaceClip, xrayApproach, xrayScreen } from '../public/xrayStation.js';
import { createLabNavigation } from '../public/labNavigation.js';

test('inspection spot is on the walkable floor directly in front of the +Z screen', () => {
  assert.equal(xrayApproach.x, xrayScreen.x);
  assert.ok(xrayApproach.z > xrayScreen.z);
  assert.ok(createLabNavigation().isWalkable(xrayApproach));
});

test('only the inspection clip keeps the vertical hips motion, without horizontal drift', () => {
  const hips = { name: 'mixamorigHips', position: { x: 3, y: -2 } };
  const model = { getObjectByName: name => name === hips.name && hips };
  const source = Float32Array.of(1, 2, 9, 4, 5, 3);
  const rotation = { name: 'mixamorigHips.quaternion' };
  for (const name of ['walk', 'xsen']) {
    const translation = { name: 'mixamorigHips.position', values: source };
    const clip = { name, tracks: [translation, rotation, { name: 'Root.position' }] };
    prepareInPlaceClip(clip, model);
    assert.deepEqual(clip.tracks, name === 'xsen' ? [translation, rotation] : [rotation]);
    if (name === 'xsen') assert.deepEqual([...translation.values], [3, -2, 9, 3, -2, 3]);
    assert.deepEqual([...source], [1, 2, 9, 4, 5, 3]);
  }
});
