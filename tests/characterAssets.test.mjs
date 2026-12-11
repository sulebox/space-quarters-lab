import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = new URL('../public/characters/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', output), 'utf8'));
const sources = {
  zawa: 'public/zawa.glb', guchi: 'public/guchi.glb', sq: 'public/sq.glb',
  onishi: 'public/Onishi.glb', kyon: 'public/Kyon.glb',
};
const sha256 = data => createHash('sha256').update(data).digest('hex');

// Inspect the glTF document and authored image payloads without decoding Draco.
// Runtime decode and animated appearance are covered by real-browser QA.
function parseGLB(buffer) {
  assert.equal(buffer.readUInt32LE(0), 0x46546c67, 'GLB magic');
  assert.equal(buffer.readUInt32LE(4), 2, 'GLB version');
  assert.equal(buffer.readUInt32LE(8), buffer.length, 'GLB declared length');
  let json, binary;
  let offset = 12;
  while (offset < buffer.length) {
    assert.ok(offset + 8 <= buffer.length, 'complete chunk header');
    const length = buffer.readUInt32LE(offset), type = buffer.readUInt32LE(offset + 4);
    assert.equal(length % 4, 0, 'aligned chunk length');
    assert.ok(offset + 8 + length <= buffer.length, 'chunk within GLB');
    const chunk = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 0x4e4f534a) {
      assert.equal(json, undefined, 'one JSON chunk');
      json = JSON.parse(chunk.toString('utf8'));
    } else if (type === 0x004e4942) {
      assert.equal(binary, undefined, 'one binary chunk');
      binary = chunk;
    }
    offset += 8 + length;
  }
  assert.ok(json && binary, 'embedded JSON and binary data are present');
  return { json, binary };
}

function bufferView(glb, index) {
  const view = glb.json.bufferViews[index];
  assert.ok(view, `bufferView ${index} exists`);
  assert.equal(view.buffer, 0, 'payload is embedded in the GLB');
  const start = view.byteOffset || 0;
  assert.ok(start >= 0 && view.byteLength > 0 && start + view.byteLength <= glb.binary.length);
  return glb.binary.subarray(start, start + view.byteLength);
}

function images(glb) {
  return (glb.json.images || []).map(image => {
    assert.equal(image.mimeType, 'image/jpeg');
    assert.equal(image.uri, undefined, 'textures need no extra requests');
    const bytes = bufferView(glb, image.bufferView);
    assert.equal(bytes.readUInt16BE(0), 0xffd8, 'JPEG signature');
    return bytes;
  });
}

const primitives = glb => (glb.json.meshes || []).flatMap(mesh => mesh.primitives);
const vertices = glb => primitives(glb).reduce((sum, primitive) =>
  sum + glb.json.accessors[primitive.attributes.POSITION].count, 0);
function triangles(glb) {
  return primitives(glb).reduce((sum, primitive) => {
    assert.equal(primitive.mode ?? 4, 4, 'triangle-list topology retained');
    const count = glb.json.accessors[primitive.indices].count;
    assert.equal(count % 3, 0);
    return sum + count / 3;
  }, 0);
}
const clipSummary = glb => (glb.json.animations || []).map(clip => ({ name: clip.name, channels: clip.channels.length }));
const joints = glb => (glb.json.skins || []).map(skin => skin.joints.map(index => glb.json.nodes[index].name));
const animationTargets = glb => (glb.json.animations || []).map(clip => clip.channels.map(channel => ({
  node: glb.json.nodes[channel.target.node].name,
  path: channel.target.path,
  interpolation: clip.samplers[channel.sampler].interpolation || 'LINEAR',
})).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));

// Never read the case-insensitive working tree as source. The authored uppercase
// Onishi has a dance clip absent from the pre-existing lowercase/dirty asset.
assert.match(manifest.sourceCommit, /^[0-9a-f]{40}$/);
assert.deepEqual(Object.keys(manifest.models).sort(), Object.keys(sources).sort());
const models = Object.entries(sources).map(([name, sourcePath]) => {
  const entry = manifest.models[name];
  assert.equal(entry.sourcePath, sourcePath);
  const originalBytes = execFileSync('git', ['show', `${manifest.sourceCommit}:${entry.sourcePath}`], {
    cwd: root, maxBuffer: 64 * 1024 * 1024,
  });
  const optimizedBytes = readFileSync(new URL(`${name}.glb`, output));
  return { name, entry, originalBytes, optimizedBytes,
    original: parseGLB(originalBytes), optimized: parseGLB(optimizedBytes) };
});

for (const { name, entry, originalBytes, optimizedBytes, original, optimized } of models) {
  test(`${name}: manifest hashes and byte counts match Git source and optimized GLB`, () => {
    assert.equal(entry.sourceSha256, sha256(originalBytes));
    assert.equal(entry.sha256, sha256(optimizedBytes));
    assert.equal(entry.originalBytes, originalBytes.length);
    assert.equal(entry.bytes, optimizedBytes.length);
    assert.ok(entry.bytes < entry.originalBytes, 'every model gets smaller');
  });

  test(`${name}: all embedded JPEG payloads remain byte-for-byte identical`, () => {
    const before = images(original), after = images(optimized);
    const sortImages = list => [...list].sort((a, b) => sha256(a).localeCompare(sha256(b)));
    assert.deepEqual(sortImages(after), sortImages(before));
    assert.deepEqual(entry.imageHashes.slice().sort(), before.map(sha256).sort());
  });

  test(`${name}: clip names, order, channels, target bones and skin joint order are preserved`, () => {
    assert.deepEqual(clipSummary(optimized), clipSummary(original));
    assert.deepEqual(entry.animations, clipSummary(original));
    assert.deepEqual(animationTargets(optimized), animationTargets(original));
    assert.deepEqual(joints(optimized), joints(original));
    assert.deepEqual(entry.jointCounts, joints(original).map(skin => skin.length));
    assert.equal(optimized.json.nodes.length, original.json.nodes.length);
    if (name === 'onishi') {
      assert.ok(clipSummary(original).some(clip => clip.name === 'dance'), 'use the full production Onishi, including dance');
    }
  });

  test(`${name}: mesh/primitive and triangle counts remain unchanged with no decimation`, () => {
    assert.equal(optimized.json.meshes.length, original.json.meshes.length);
    assert.equal(primitives(optimized).length, primitives(original).length);
    assert.equal(triangles(optimized), triangles(original));
    assert.equal(entry.triangles, triangles(original));
    assert.equal(entry.originalVertices, vertices(original));
    assert.equal(entry.vertices, vertices(optimized));
    // Draco can duplicate a few seam vertices; it must not create a materially
    // denser mesh just to achieve a smaller download.
    assert.ok(vertices(optimized) <= vertices(original) + 4);
    assert.deepEqual(primitives(optimized).map(primitive => Object.keys(primitive.attributes).sort()),
      primitives(original).map(primitive => Object.keys(primitive.attributes).sort()));
  });

  test(`${name}: every primitive requires Draco and contains its compressed payload`, () => {
    assert.ok(optimized.json.extensionsUsed.includes('KHR_draco_mesh_compression'));
    assert.ok(optimized.json.extensionsRequired.includes('KHR_draco_mesh_compression'));
    for (const primitive of primitives(optimized)) {
      const extension = primitive.extensions.KHR_draco_mesh_compression;
      assert.ok(extension);
      assert.ok(bufferView(optimized, extension.bufferView).length > 0);
      assert.deepEqual(Object.keys(extension.attributes).sort(), Object.keys(primitive.attributes).sort());
    }
  });
}

test('all five lowercase derivative assets total less than half the authored download size', () => {
  const original = models.reduce((sum, model) => sum + model.originalBytes.length, 0);
  const optimized = models.reduce((sum, model) => sum + model.optimizedBytes.length, 0);
  assert.equal(models.length, 5);
  assert.ok(optimized < original / 2, `${optimized} bytes must be less than half of ${original}`);
});
