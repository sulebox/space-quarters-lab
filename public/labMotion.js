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

export const walkSpeed = 1.83;
export const walkingSpeed = char => walkSpeed * (1 - .22 * (char.userData.haunt ?? 0));
const lookAhead = 1.4;
const passingSides = new WeakMap();

function roomBeside(nav, point, heading, distance) {
  const k = distance / walkSpeed;
  return nav.isSegmentClear(point, { x: point.x - heading.vz*k, z: point.z + heading.vx*k });
}

// In relative motion, steer along the tangent to the combined footprints.
// Both walkers see the same signed cross product, so a head-on pair chooses
// compatible sides even if the character array is in a different order.
function passingAngle(self, other) {
  const x = other.x - self.x, z = other.z - self.z;
  const vx = self.vx - other.vx, vz = self.vz - other.vz;
  const clearance = self.nav.radius + other.nav.radius;
  const distance = Math.hypot(x,z);
  // Two people can leave a corner side by side on nearly parallel paths.
  // Spread out laterally without pushing the person in front down the aisle.
  if (distance < clearance && self.vx*other.vx + self.vz*other.vz > .7*walkSpeed**2) {
    const side = Math.sign(self.vx*z - self.vz*x) || (self.char.userData.name < other.char.userData.name ? 1 : -1);
    return -side * .58 * smooth(clearance, .2, distance);
  }
  const speed = Math.hypot(vx, vz);
  if (speed < .001) return 0;
  const ahead = (x*vx + z*vz) / speed;
  const time = ahead / speed;
  if (time <= 0 || time >= lookAhead) return 0;
  const side = (vx*z - vz*x) / speed;
  if (Math.abs(side) >= clearance) return 0;

  // Keep the chosen side through a corner. When the other person is working,
  // check for a wall or desk on the intended side before starting the pass.
  const moving = other.vx || other.vz;
  let direction = self.sides.get(other.char);
  if (!direction) {
    direction = side < 0 ? 1 : -1;
    if (!moving && !roomBeside(self.nav, other, self, direction*clearance)
        && roomBeside(self.nav, other, self, -direction*clearance)) direction *= -1;
    self.sides.set(other.char, direction);
  }
  const tangent = Math.asin(Math.min(1, clearance / distance));
  let angle = tangent + direction*Math.atan2(side, ahead);
  // Take the other half of the detour if a wall prevents them stepping aside.
  if (moving && !roomBeside(other.nav, other, other, direction*clearance/2)) angle *= 2;
  return direction * Math.min(.92, angle) * smooth(lookAhead,.93,time);
}

// Sample every heading before advancing anyone. Only turn for the most
// pressing conflict so a crowd can't add up to a backwards step.
export function planPassing(chars, navigationFor) {
  const plans = chars.map(char => {
    const {x,z} = char.position;
    const nav = navigationFor(char);
    const goal = char.userData.state.startsWith('move') && nav.nextWaypoint(char);
    const dx = goal ? goal.x-x : 0, dz = goal ? goal.z-z : 0;
    const length = Math.hypot(dx,dz);
    const scale = length > 0 ? walkingSpeed(char) / length : 0;
    if (!passingSides.has(char)) passingSides.set(char, new WeakMap());
    return {char, nav, x, z, vx:dx*scale, vz:dz*scale, sides:passingSides.get(char)};
  });
  return plans.map(self => {
    let angle = 0;
    for (const other of plans) {
      if (self === other) continue;
      const a = self.vx || self.vz ? passingAngle(self, other) : 0;
      if (!a) self.sides.delete(other.char);
      if (Math.abs(a) > Math.abs(angle)) angle = a;
    }
    return angle;
  });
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
  if (char.userData.haunt) result.pitch=.26*char.userData.haunt;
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
  // Look up after something that just flew past (the visiting ravens).
  const gaze=char.userData.gaze;
  if (gaze?.weight) {
    const angle=deltaAngle(char.rotation.y,Math.atan2(gaze.x-char.position.x,gaze.z-char.position.z));
    result.yaw+=(clamp(angle,-.86,.86)*.8-result.yaw)*gaze.weight;
    result.pitch+=(-.42-result.pitch)*gaze.weight;
  }
  return result;
}
