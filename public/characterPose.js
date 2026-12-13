import * as THREE from 'three';
import { attention, gait, soleOffset, sitSeconds } from './labMotion.js';
import { clamp, smooth, durations } from './labCycles.js';
import { cadChair } from './cadStation.js';

const vertical=new THREE.Vector3(0,1,0);

// A procedural layer over the original clips. Restore the previous local
// quaternions before evaluating the mixer, including when a track is constant.
export function createPose(char,model) {
  const u=char.userData, profile=gait[u.name], walk=u.animations.walk;
  const find = name => model.getObjectByName('mixamorig'+name);
  const head=find('Head'), chest=find('Spine2'), spine=find('Spine');
  const toes=[find('RightToeBase'),find('LeftToeBase')];
  const anchor=new THREE.Vector3(), shift=new THREE.Vector3();
  let planted=null;
  const arms=['Left','Right'].map(side=>({
    arm:find(side+'Arm'), elbow:find(side+'ForeArm'), hand:find(side+'Hand'),
    finger:find(side+'HandIndex3'), side:side==='Left'?1:-1,
  }));
  const legs=['Left','Right'].map(side=>({
    thigh:find(side+'UpLeg'), knee:find(side+'Leg'), foot:find(side+'Foot'), toe:find(side+'ToeBase'),
  }));
  const bones=[spine,chest,head,...arms.flatMap(a=>[a.arm,a.elbow,a.hand]),
    ...legs.flatMap(a=>[a.thigh,a.knee,a.foot])].filter(Boolean);
  const originals=bones.map(b=>b.quaternion.clone());
  const [rotation,parent,delta,wrist]=Array.from({length:4},()=>new THREE.Quaternion());
  const [root,oldElbow,end,finger,goal,line,bend,newElbow,from,to,axis]=
    Array.from({length:11},()=>new THREE.Vector3());
  const look={yaw:0,pitch:0,twist:0};

  function rotateWorld(bone,q) {
    bone.parent.getWorldQuaternion(parent);
    rotation.copy(parent).invert().multiply(q).multiply(parent);
    bone.quaternion.premultiply(rotation);
  }
  function aim(bone,tip,target) {
    bone.getWorldPosition(from);
    tip.getWorldPosition(to).sub(from).normalize();
    from.subVectors(target,from).normalize();
    rotateWorld(bone,delta.setFromUnitVectors(to,from));
  }

  // Move the wrist by the finger-to-key error, preserving the authored fingers.
  function type({arm,elbow,hand,finger:tip,side},weight) {
    if (!arm || !elbow || !hand || !tip) return;
    hand.getWorldPosition(end); tip.getWorldPosition(finger);
    const lift=.018*(1+Math.sin(u.timer*15+side*1.7));
    goal.set(clamp(finger.x,-10.78,-10.55),1.355+lift,
      cadChair.z+side*clamp((finger.z-cadChair.z)*side,.085,.446));
    goal.sub(finger).multiplyScalar(weight).add(end);
    reach(arm,elbow,hand);
  }

  // Solve in the authored bend plane, preserving the wrist/ankle orientation
  // and both bone lengths. The same solver works for seated feet and hands.
  function reach(arm,elbow,hand) {
    arm.getWorldPosition(root); elbow.getWorldPosition(oldElbow);
    hand.getWorldQuaternion(wrist);
    const a=root.distanceTo(oldElbow), b=oldElbow.distanceTo(end);
    line.subVectors(goal,root);
    if (line.lengthSq()<1e-8 || a*b<1e-7) return;
    const d=clamp(line.length(),Math.abs(a-b)+1e-5,a+b-1e-5);
    line.normalize();
    goal.copy(root).addScaledVector(line,d);
    bend.subVectors(oldElbow,root);
    bend.addScaledVector(line,-bend.dot(line));
    if (bend.lengthSq()<1e-9) return;
    const h=(a*a-b*b+d*d)/(2*d);
    newElbow.copy(root).addScaledVector(line,h)
      .addScaledVector(bend.normalize(),Math.sqrt(Math.max(0,a*a-h*h)));
    aim(arm,elbow,newElbow);
    aim(elbow,hand,goal);
    hand.parent.getWorldQuaternion(parent);
    hand.quaternion.copy(parent.invert()).multiply(wrist);
  }

  return function pose(dt,visitors,distance) {
    bones.forEach((bone,i)=>bone.quaternion.copy(originals[i]));
    if (walk && u.currentAction===walk) {
      const cycle=walk.getClip().duration;
      walk.timeScale=dt>0 ? distance*cycle/(profile.scale*profile.stride*dt) : 0;
    }
    u.mixer.update(dt);
    bones.forEach((bone,i)=>originals[i].copy(bone.quaternion));
    const weight=walk?.isRunning()?walk.getEffectiveWeight():0;
    model.position.y=weight ? weight*soleOffset(profile,walk.time/walk.getClip().duration) : 0;
    // Pin one stance toe in world space. Fade out at toe-off and limit
    // correction near sharp corners so the navigation capsule stays authoritative.
    model.position.x=model.position.z=0;
    if (weight>.92 && u.currentAction===walk && u.distance>0) {
      const phase=(walk.time/walk.getClip().duration+.22)%1;
      const toe=toes[Math.floor(phase*2)];
      if (toe) {
        toe.getWorldPosition(shift);
        if (toe!==planted) anchor.copy(shift);
        planted=toe;
        shift.subVectors(anchor,shift);
        shift.y=0;
        shift.clampLength(0,.085).applyAxisAngle(vertical,-char.rotation.y);
        shift.multiplyScalar(smooth(1,.78,(phase*2)%1));
        model.position.add(shift);
      }
    } else planted=null;
    if (u.actionType==='DRAWING' && (u.state==='action' || u.state==='rising')) {
      const seated=smooth(.44,sitSeconds,u.timer);
      for (const {thigh,knee,foot,toe} of legs) {
        if (!thigh || !knee || !foot || !toe) continue;
        const floorGap=toe.getWorldPosition(shift).y-.036;
        foot.getWorldPosition(end);
        goal.copy(end);
        goal.y-=floorGap*(floorGap<0 ? 1 : seated);
        reach(thigh,knee,foot);
      }
    }
    const focus=attention(char,visitors);
    for (const key of ['yaw','pitch','twist']) look[key]+=(focus[key]-look[key])*(1-Math.exp(-7*dt));
    if (chest) rotateWorld(chest,delta.setFromAxisAngle(vertical,look.twist));
    if (head) {
      const yaw=char.rotation.y+(u.state==='action' && u.actionType==='WELD'?Math.PI/2:0);
      axis.set(Math.cos(yaw),0,-Math.sin(yaw));
      rotateWorld(head,delta.setFromAxisAngle(axis,look.pitch));
      rotateWorld(head,delta.setFromAxisAngle(vertical,look.yaw-look.twist*.6));
    }
    if (u.state==='action' && u.actionType==='DRAWING') {
      const blend=smooth(.8,1.12,u.timer)*smooth(0,.22,durations.DRAWING-u.timer);
      if (blend>0) {
        // Guchi's shorter reach needs a small forward lean at the workstation.
        if (spine) {
          axis.set(0,0,1);
          rotateWorld(spine,delta.setFromAxisAngle(axis,(u.name==='guchi' ? .20 : .055)*blend));
        }
        for (const arm of arms) type(arm,blend);
      }
    }
  };
}
