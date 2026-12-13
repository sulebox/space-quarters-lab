import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createRavenVisit } from './ravenVisit.js';

const names = ['raven01', 'raven02', 'raven03'];
// Rest-pose wingspan in lab units; the three models are authored at
// different sizes, so normalise each one instead of sharing a scale.
const wingspans = [1.5, 1.7, 1.6];
const flapLength = .6667, glideFrame = .3;

// Load the optional guests independently, after the regular crew.
export async function loadRavens(scene, door, options) {
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loaded = await Promise.all(names.map(name => loader.loadAsync(`${name}.glb`)));

  const birds = loaded.map(({ scene:model, animations }, i) => {
    const bird = new THREE.Group();
    bird.name = `${names[i]}-visitor`;
    bird.visible = false;
    model.updateMatrixWorld(true); // the armature's transforms must be current
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    model.position.copy(center).negate();
    const body = new THREE.Group();
    body.scale.setScalar(wingspans[i]/(bounds.max.x-bounds.min.x));
    body.add(model);
    bird.add(body);
    const materials = [];
    model.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false; // skinned wings leave the bind-pose bounds
      materials.push(o.material);
    });
    const mixer = new THREE.AnimationMixer(model);
    const flap = mixer.clipAction(animations[0]);
    flap.play();
    mixer.setTime(i*.21);
    scene.add(bird);
    return { bird, mixer, flap, materials, rate:1, held:false };
  });

  const visit = createRavenVisit({ ...options, total:birds.length,
    claimDoor:()=>door.claim('ravens'), releaseDoor:()=>door.release('ravens') });

  function fade(r, amount) {
    const faded = amount < 1;
    for (const m of r.materials) {
      if (m.transparent !== faded) { m.transparent = faded; m.depthWrite = !faded; m.needsUpdate = true; }
      m.opacity = amount;
    }
  }

  return (dt, chars) => {
    const s = visit.update(dt, chars);
    door.set('ravens', s.open);
    s.birds.forEach((b, i) => {
      const r = birds[i];
      r.bird.visible = b.fade > 0;
      if (!r.bird.visible) return;
      r.bird.position.set(b.x, b.y, b.z);
      r.bird.rotation.set(b.pitch, b.yaw, b.bank, 'YXZ');
      fade(r, b.fade);
      // Hold the wings level while gliding; resume beating from that frame.
      const phase = (r.flap.time % flapLength + flapLength) % flapLength;
      if (b.flap !== 0) r.held = false;
      else if (Math.abs(phase-glideFrame) < .06) r.held = true;
      r.rate += ((r.held ? 0 : b.flap || 1) - r.rate)*(1-Math.exp(-(r.held ? 18 : 6)*dt));
      r.mixer.update(dt*r.rate);
    });
  };
}
