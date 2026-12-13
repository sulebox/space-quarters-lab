import { clamp, smooth } from './labCycles.js';
import { cadChair, typingPose } from './cadStation.js';

// Model-space strides and lowest sole height (thousandths of a model unit)
// sampled at 1/24 cycle from the four in-place walk clips. Onishi has a
// longer clip and appreciably more vertical travel than the other walkers.
export const gait = {
  zawa: { scale:3.4031, stride:.92, sole:[12,11,10,16,25,36,45,44,43,47,41,31,22,16,15,19,28,38,44,43,43,43,33,21] },
  guchi:{ scale:3.1352, stride:.87, sole:[1,0,1,9,18,28,35,35,31,33,27,18,9,4,4,10,20,30,35,34,32,29,19,8] },
  kyon: { scale:3.3424, stride:.91, sole:[9,8,6,9,15,22,29,35,41,42,31,20,9,5,6,13,23,32,40,42,43,36,25,15] },
  onishi:{scale:3.1285, stride:.91, sole:[58,52,38,28,30,37,42,54,71,86,84,73,60,48,40,37,33,29,29,41,65,77,77,69] },
};
export function soleOffset(profile, phase) {
  const {sole,scale}=profile;
  const p = (phase % 1)*sole.length, i=Math.floor(p);
  return -(sole[i] + (sole[(i+1)%sole.length]-sole[i])*(p-i)) * scale/1000;
}
export const deltaAngle = (from,to) => Math.atan2(Math.sin(to-from),Math.cos(to-from));
export function turn(char,to,dt,rate=9) {
  char.rotation.y += deltaAngle(char.rotation.y,to)*(1-Math.exp(-rate*dt));
}
export function nextSpeed(speed, distance, dt) {
  const target = 1.83 * (.23 + .77*smooth(.01,.82,distance));
  return speed + clamp(target-speed,-5.2*dt,4.5*dt);
}
export const sitSeconds=.94;
export function chairPosition(approach, name, progress) {
  const across = smooth(0,.9,progress), down = smooth(.22,1,progress);
  // Step sideways, then lower the hips. Reverse the same path on departure.
  return {
    x: approach.x+(cadChair.x-approach.x)*across,
    y: down ? (cadChair.top-typingPose[name].contactHeight)*down : 0,
    z: approach.z+(cadChair.z-approach.z)*across,
  };
}

export function attention(char, visitors) {
  const {state,actionType,config} = char.userData;
  const result = { yaw:0, pitch:0, twist:0 };
  if (state==='action') {
    // Authored weld / typing clips already face the part / keyboard.
    if (actionType==='DRAWING') result.pitch=.11;
    if (actionType==='WELD') result.pitch=.19;
    if (actionType==='XRAY') result.pitch=-.16;
    if (actionType==='COFFEE'||actionType==='SNACK') result.pitch=.23;
    return result;
  }
  if (state==='speaking' || config.type==='robot' || actionType==='SWIM') return result;
  let best=0;
  for (const other of visitors) {
    if (other===char) continue;
    const x=other.position.x-char.position.x, z=other.position.z-char.position.z;
    const distance=Math.hypot(x,z);
    const angle=deltaAngle(char.rotation.y,Math.atan2(x,z));
    const passing=state.startsWith('move') && Math.abs(angle)<2.34;
    if (passing && distance<1.94) {
      const side=Math.sign(angle) || (char.userData.name<other.userData.name?1:-1);
      result.twist -= side*.36*smooth(1.94,.82,distance);
    }
    const speaking=other.userData.state==='speaking';
    const weight=smooth(speaking ? 6 : 2.25,.9,distance)*(speaking?2:1);
    if (weight>best && (speaking || passing)) {
      best=weight;
      result.yaw=clamp(angle,-.86,.86)*weight*(speaking ? .5 : .43);
    }
  }
  result.twist=clamp(result.twist,-.42,.42);
  return result;
}
