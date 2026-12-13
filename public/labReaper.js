import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createReaperVisit } from './reaperVisit.js';
import { createCloakUniforms, patchCloak } from './reaperCloak.js';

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
  // A faint violet sheen and an aura keep the dark cloak readable on the
  // dark floor without making it look solid.
  material.emissive=new THREE.Color(0x2a1c3c);
  const aura=createAura();
  scene.add(aura);
  // The silhouette pass must bend exactly like the visible cloak.
  const cloak=createCloakUniforms();
  patchCloak(depth,cloak,'depth');
  patchCloak(material,cloak,'color');

  const visit=createReaperVisit({ ...options,
    claimDoor:()=>door.claim('reaper'), releaseDoor:()=>door.release('reaper') });
  const size=2.63/(bounds.max.y-bounds.min.y);
  const toEye=new THREE.Vector3(), backOffset=new THREE.Vector3(), right=new THREE.Vector3();
  const last={x:0,z:0}, velocity={x:0,z:0};
  let clock=0, facing=0, host=null, neck, seen=false, flip=1, lean=0, trail=0;
  return (dt,chars,camera)=>{
    const s=visit.update(dt,chars);
    door.set('reaper',s.open);
    ghost.visible=s.fade>0;
    aura.visible=ghost.visible;
    if (!ghost.visible) { seen=false; return; }
    clock+=dt;
    // Measure the actual drift (any phase), smoothed, in screen terms.
    if (seen && dt>0) {
      const k=1-Math.exp(-8*dt);
      velocity.x+=((s.x-last.x)/dt-velocity.x)*k;
      velocity.z+=((s.z-last.z)/dt-velocity.z)*k;
    }
    seen=true;
    last.x=s.x; last.z=s.z;
    const speed=Math.hypot(velocity.x,velocity.z);
    right.setFromMatrixColumn(camera.matrixWorld,0);
    const across=velocity.x*right.x+velocity.z*right.z;
    const leaving=s.phase==='return' || s.phase==='exit';
    // The ragged hem is authored trailing to the left: mirror the figure when
    // it drifts leftwards so the strands always stream out behind it.
    const flipTo=leaving ? 1 : Math.abs(across)>.3 ? Math.sign(across) : Math.sign(flip) || 1;
    flip+=(flipTo-flip)*(1-Math.exp(-5*dt));
    lean+=(-THREE.MathUtils.clamp(across*.075,-.24,.24)*(1-s.cling)-lean)*(1-Math.exp(-4*dt));
    trail+=(Math.min(speed/3.5,1)*(1-.55*s.cling)-trail)*(1-Math.exp(-3*dt));
    cloak.cloakTime.value+=dt*(1+.45*Math.min(speed,4));
    cloak.cloakTrail.value=trail;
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
    facing+=((leaving ? -2.38 : -.23)-facing)*(1-Math.exp(-3*dt));
    ghost.position.set(s.x,s.y,s.z).addScaledVector(backOffset,s.cling);
    ghost.position.y+=bob*(.105-.065*s.cling);
    ghost.rotation.set(-.16+.04*bob-.08*trail,yaw+facing+.15*sway,-.07*sway-.19*s.cling+lean,'YXZ');
    const scale=size*(1-.08*s.cling);
    // Pass through a thin sliver rather than a hard mirror when turning round.
    ghost.scale.set(scale*(flip<0 ? -1 : 1)*Math.max(Math.abs(flip),.08),scale,scale);
    // A faint, uneven shimmer keeps it from reading as a flat cut-out.
    const shimmer=.93+.07*Math.sin(clock*7.3)*Math.sin(clock*2.1+1);
    material.opacity=.66*s.fade*shimmer;
    aura.position.copy(ghost.position);
    aura.position.y-=.15;
    aura.scale.setScalar(2.9*(1-.12*s.cling)*(1+.04*sway));
    aura.material.opacity=.3*s.fade*shimmer;
  };
}

function createAura() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const g=canvas.getContext('2d'), glow=g.createRadialGradient(64,64,4,64,64,64);
  glow.addColorStop(0,'rgba(170,140,255,.55)');
  glow.addColorStop(.45,'rgba(110,80,200,.2)');
  glow.addColorStop(1,'rgba(60,40,140,0)');
  g.fillStyle=glow;
  g.fillRect(0,0,128,128);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({ map:texture, transparent:true,
    depthWrite:false, blending:THREE.AdditiveBlending, opacity:0 }));
  sprite.renderOrder=2;
  sprite.visible=false;
  return sprite;
}
