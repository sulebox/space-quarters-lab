import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createReaperVisit } from './reaperVisit.js';

// Load the optional guest independently, after the regular crew.
export async function loadReaper(scene, door, options) {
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
  mesh.renderOrder=4;

  const visit=createReaperVisit({ ...options,
    claimDoor:()=>door.claim('reaper'), releaseDoor:()=>door.release('reaper') });
  const size=2.63/(bounds.max.y-bounds.min.y);
  const toEye=new THREE.Vector3(), backOffset=new THREE.Vector3();
  let clock=0, facing=0, host=null, neck;
  return (dt,chars,camera)=>{
    const s=visit.update(dt,chars);
    door.set('reaper',s.open);
    ghost.visible=s.fade>0;
    if (!ghost.visible) return;
    clock+=dt;
    const bob=Math.sin(clock*2.9), sway=Math.sin(clock*1.6);
    camera.getWorldDirection(toEye).negate();
    const yaw=Math.atan2(toEye.x,toEye.z);
    // Anchor to the nape of each rig, behind its local +Z walking direction.
    // Keep the last offset as the reaper eases off, even if the walker turns.
    if (host!==s.host) {
      host=s.host;
      neck=host?.getObjectByName('mixamorigNeck');
    }
    if (host) {
      if (neck) neck.getWorldPosition(backOffset).sub(host.position);
      else backOffset.set(0,2.65,0);
      backOffset.x-=.6*Math.sin(host.rotation.y);
      backOffset.z-=.6*Math.cos(host.rotation.y);
      backOffset.y+=.32-s.y;
    }
    const leaving=s.phase==='return' || s.phase==='exit';
    facing+=((leaving ? -2.38 : -.23)-facing)*(1-Math.exp(-3*dt));
    ghost.position.set(s.x,s.y,s.z).addScaledVector(backOffset,s.cling);
    ghost.position.y+=bob*(.105-.065*s.cling);
    ghost.rotation.set(-.16+.04*bob,yaw+facing+.15*sway,-.07*sway-.19*s.cling,'YXZ');
    ghost.scale.setScalar(size*(1-.08*s.cling));
    material.opacity=.50*s.fade;
  };
}
