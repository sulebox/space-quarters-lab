// Run: npm ci --prefix scripts/characters
//      npm run optimize --prefix scripts/characters
// Optional argument: a source Git revision containing the original GLBs.
// Read Git objects, NOT the case-insensitive working tree: Onishi.glb and
// onishi.glb are different tracked assets. Never overwrite either original.
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import { dedup, draco, resample } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const sourceRevision = process.argv[2] || 'a6426d3fb61a6ca444845671c12c0db229dfe944';
const sourceCommit = execFileSync('git', ['rev-parse', '--verify', `${sourceRevision}^{commit}`], { cwd: root, encoding: 'utf8' }).trim();
const sources = { zawa: 'zawa.glb', guchi: 'guchi.glb', sq: 'sq.glb', onishi: 'Onishi.glb', kyon: 'Kyon.glb' };
const outputDir = new URL('../../public/characters/', import.meta.url);
const hash = data => createHash('sha256').update(data).digest('hex');
const io = new NodeIO().registerExtensions([KHRDracoMeshCompression]).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});
// Keep the silhouette, UVs and skin weights at high precision. No decimation,
// texture resizing, material replacement, bone removal or animation removal.
const compression = { method: 'edgebreaker', encodeSpeed: 5, decodeSpeed: 5,
  quantizePosition: 18, quantizeNormal: 14, quantizeTexcoord: 16,
  quantizeGeneric: 16, quantizeColor: 16 };
function summarize(document) {
  const r = document.getRoot();
  return {
    vertices: r.listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((v, p) => v + p.getAttribute('POSITION').getCount(), 0), 0),
    triangles: r.listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((v, p) => v + p.getIndices().getCount() / 3, 0), 0),
    nodes: r.listNodes().length,
    joints: r.listSkins().map(s => s.listJoints().map(n => n.getName())),
    animations: r.listAnimations().map(a => ({ name: a.getName(), channels: a.listChannels().length })),
    imageHashes: r.listTextures().map(t => hash(t.getImage())),
  };
}
const manifest = { sourceCommit, compression, models: {} };
await mkdir(outputDir, { recursive: true });
for (const [name, filename] of Object.entries(sources)) {
  const sourcePath = `public/${filename}`;
  const original = execFileSync('git', ['show', `${sourceCommit}:${sourcePath}`], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  const document = await io.readBinary(original);
  const before = summarize(document);
  // The fast mode preserves a few pre-existing degenerate faces in these
  // exports, so all five models retain their exact authored triangle counts.
  const modelCompression = { ...compression, decodeSpeed: ['zawa', 'guchi'].includes(name) ? 7 : 5 };
  await document.transform(
    resample({ tolerance: 0, cleanup: false }),
    dedup({ propertyTypes: ['Accessor'] }),
    draco(modelCompression), // Includes a bitwise-identical vertex weld, not decimation.
  );
  const binary = await io.writeBinary(document);
  const decoded = await io.readBinary(binary);
  const after = summarize(decoded);
  for (const field of ['nodes', 'joints', 'animations', 'imageHashes', 'triangles']) {
    assert.deepEqual(after[field], before[field], `${name}: changed ${field}`);
  }
  // Edgebreaker may split a handful of seam vertices; never allow a meaningful
  // increase. Topology/triangle count and all authored images remain intact.
  assert.ok(after.vertices <= before.vertices + 4, `${name}: excessive seam splits`);
  assert.ok(binary.length < original.length, `${name}: compression did not help`);
  await writeFile(new URL(`${name}.glb`, outputDir), binary);
  manifest.models[name] = { sourcePath, sourceSha256: hash(original), sha256: hash(binary),
    originalBytes: original.length, bytes: binary.length, compression: modelCompression,
    originalVertices: before.vertices, vertices: after.vertices,
    triangles: after.triangles, animations: after.animations,
    jointCounts: after.joints.map(j => j.length), imageHashes: after.imageHashes };
  console.log(`${name}: ${original.length} -> ${binary.length} bytes; vertices ${before.vertices} -> ${after.vertices}`);
}
await writeFile(new URL('manifest.json', outputDir), JSON.stringify(manifest, null, 2) + '\n');
