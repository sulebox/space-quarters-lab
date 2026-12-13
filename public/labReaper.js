import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createReaperVisit, serviceHatch } from './reaperVisit.js';

// Load the optional guest independently, after the regular crew.
export async function loadReaper(scene, hatch, options) {
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene:model } = await loader.loadAsync('death13.glb');
  const ghost = new THREE.Group();
  ghost.name = 'death13-visitor';
  ghost.visible = false;
  scene.add(ghost);
  const bounds = new THREE.Box3().setFromObject(model);
  model.position.copy(bounds.getCenter(new THREE.Vector3())).negate();
  ghost.add(model);

  // First record just the nearest surface. The back of the cloak, face
  // and folds must not accumulate alpha through one another.
  const mesh = model.getObjectByProperty('isMesh',true);
  const depth = new THREE.MeshBasicMaterial({colorWrite:false, transparent:true, side:THREE.DoubleSide});
  depth.forceSinglePass=true;
  const silhouette = new THREE.Mesh(mesh.geometry,depth);
  silhouette.renderOrder=3;
  mesh.add(silhouette);
  const material=mesh.material;
  material.transparent=true;
  material.depthWrite=false;
  material.forceSinglePass=true;
  // Pick up the pale trim on the original hood against the dark lab.
  material.emissiveMap=material.map;
  material.emissive.setRGB(1.5,1.3,2.6);
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      outgoingLight += vec3(0.37, 0.30, 0.83) * rim * rim * rim;
      #include <opaque_fragment>
    `);
  };
  mesh.renderOrder=4;

  const visit=createReaperVisit(options);
  const size=2.63/(bounds.max.y-bounds.min.y);
  const toEye=new THREE.Vector3();
  let clock=0, facing=0;
  return (dt,chars,camera)=>{
    const s=visit.update(dt,chars);
    hatch.position.z=serviceHatch.z-serviceHatch.travel*s.open;
    ghost.visible=s.fade>0;
    if (!ghost.visible) return;
    clock+=dt;
    const bob=Math.sin(clock*2.9), sway=Math.sin(clock*1.6);
    camera.getWorldDirection(toEye).negate();
    const yaw=Math.atan2(toEye.x,toEye.z);
    const side=s.cling*.80;
    const leaving=s.phase==='return' || s.phase==='exit';
    facing+=((leaving ? -2.38 : -.23)-facing)*(1-Math.exp(-3*dt));
    ghost.position.set(s.x-side*Math.cos(yaw),s.y+.105*bob,s.z+side*Math.sin(yaw));
    ghost.rotation.set(-.16+.04*bob,yaw+facing+.15*sway,-.07*sway-.19*s.cling,'YXZ');
    ghost.scale.setScalar(size*(1-.08*s.cling));
    material.opacity=.30*s.fade;
  };
}
