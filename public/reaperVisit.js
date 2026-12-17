import { smooth } from './labCycles.js';

export const serviceHatch = { x:-11.7, y:1.8, z:-3.5, travel:2.36 };
export const heavyThought = 'なんか頭重いなあ';
const doorwaySeconds = 2.8;
const aisle = { x:-10.2, y:2.4, z:-1.42 };
const gap = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

// Follow the same curve backwards on exit. Move clear of the welding
// curtain before turning into the aisle, then close the hatch behind us.
function crossDoor(s, t) {
  const u = smooth(.52, 2.42, t);
  s.open = smooth(0,.65,t) * smooth(doorwaySeconds,2.08,t);
  s.fade = smooth(.57,1.26,t);
  s.x = serviceHatch.x + (aisle.x-serviceHatch.x) * (.58*u+.42*u*u);
  s.y = serviceHatch.y + (aisle.y-serviceHatch.y) * u;
  s.z = serviceHatch.z + (aisle.z-serviceHatch.z) * u;
}

function walker(c) {
  const u = c.userData;
  return u.config.type === 'human' && u.state === 'move' && !u.toiletStage &&
    !['ROCKET','SWIM'].includes(u.actionType) && !!u.targetPos;
}

// Only the speed multiplier and the temporary thought belong to a host.
// Never take over its route, task clock, or conversation state.
export function createReaperVisit({ random=Math.random, preview=false, onThought=()=>{}, stageWalker,
  claimDoor=()=>true, releaseDoor=()=>{} }={}) {
  const s = { phase:'away', open:0, fade:0, ...aisle, vx:0, vz:0, host:null, cling:0 };
  const visited = new Set();
  let elapsed=0, indoors=0, target=null, limit=0, wait=preview ? .6 : 15+random()*12;
  let from, duration, route;
  function phase(name) {
    s.phase=name;
    elapsed=0;
  }
  function release() {
    const u=s.host.userData;
    delete u.haunt;
    if (u.bubble?.textContent===heavyThought) onThought(s.host,'');
    s.host=null;
    route=null;
    wait=1.1;
    phase('roam');
  }
  function moveTo(p, speed, dt) {
    const d=gap(s,p), f=Math.min(1,speed*dt/Math.max(d,.001));
    s.vx=(p.x-s.x)*f/Math.max(dt,1e-6);
    s.vz=(p.z-s.z)*f/Math.max(dt,1e-6);
    s.x+=(p.x-s.x)*f;
    s.z+=(p.z-s.z)*f;
    return d;
  }
  // Drift with momentum: ease into the glide and slow down before arriving.
  function glideTo(p, speed, dt, response=2.2, brake=1.6) {
    const d=gap(s,p), want=Math.min(speed, d*brake)/Math.max(d,.001);
    const k=1-Math.exp(-response*dt);
    s.vx+=((p.x-s.x)*want-s.vx)*k;
    s.vz+=((p.z-s.z)*want-s.vz)*k;
    s.x+=s.vx*dt;
    s.z+=s.vz*dt;
    return gap(s,p);
  }
  // A slow, lopsided figure of eight over the middle of the lab, so the
  // reaper drifts past different people instead of circling one spot.
  const wanderAt = t => ({
    x:-3.2+4.6*Math.sin(t*.23)+1.2*Math.sin(t*.61+1),
    z:2.2+3.1*Math.sin(t*.41+.6),
  });
  function update(dt, chars) {
    elapsed+=dt;
    if (s.phase==='away') {
      if (elapsed<wait || !chars.some(c=>c.userData.config.type==='human')) return s;
      // Another visitor is using the hatch: try again shortly.
      if (!claimDoor()) { wait=elapsed+3; return s; }
      visited.clear();
      limit=preview ? 2 : 2+Math.floor(random()*2);
      indoors=0;
      phase('enter');
    }
    if (s.phase==='enter' || s.phase==='exit') {
      const entering=s.phase==='enter';
      crossDoor(s,entering ? elapsed : doorwaySeconds-elapsed);
      if (elapsed>=doorwaySeconds) {
        if (entering) {
          wait=0;
          s.vx=s.vz=0;
          phase('roam');
        } else {
          preview=false;
          releaseDoor();
          wait=55+random()*40;
          phase('away');
        }
      }
      return s;
    }

    indoors+=dt;
    if (s.phase==='ride') {
      if (!chars.includes(s.host) || !walker(s.host) || s.host.userData.targetPos!==route || elapsed>=4.6) {
        release();
      } else {
        s.host.userData.haunt=smooth(0,.45,elapsed)*smooth(4.6,4.1,elapsed);
        s.cling=smooth(0,.5,elapsed);
        moveTo(s.host.position,5,dt);
        s.y+=(3.45-s.y)*(1-Math.exp(-6*dt));
        return s;
      }
    }

    s.cling=Math.max(0,s.cling-dt*2);
    if (s.phase==='roam') {
      wait-=dt;
      if (indoors>40 || (visited.size>=limit && elapsed>2)) {
        s.vx=s.vz=0;
        from={x:s.x,y:s.y,z:s.z};
        duration=1.1+gap(s,aisle)/4.8;
        phase('return');
      } else if (wait<=0 && visited.size<limit) {
        // One roll per interval, independent of the display's frame rate.
        wait=1.25;
        if (preview || random()<.65) {
          const staged=preview && stageWalker?.(visited.size);
          const choices=chars.filter(c=>!visited.has(c) && walker(c) &&
            gap(c.position,c.userData.targetPos)>4.4);
          target=staged || choices[Math.floor(random()*choices.length)];
          if (target) phase('approach');
        }
      }
      if (s.phase==='roam') {
        glideTo(wanderAt(indoors),1.9,dt,1.4,1.1);
        // Rise and sink a little while drifting, like something carried by air.
        s.y+=(3.15+.22*Math.sin(indoors*.9)-s.y)*(1-Math.exp(-2*dt));
      }
    }
    if (s.phase==='approach') {
      if (!chars.includes(target) || !walker(target) || gap(target.position,target.userData.targetPos)<2.8) {
        wait=.35;
        target=null;
        phase('roam');
      } else {
        // Swoop: lift away first, then dive onto the walker's shoulders.
        const d=glideTo(target.position,5.6,dt,3.2,3.4);
        const lift=smooth(4,2,d)*smooth(.4,1.4,d);
        s.y+=(3.5+.55*lift-s.y)*(1-Math.exp(-3*dt));
        if (d<.48) {
          visited.add(target);
          s.host=target;
          route=target.userData.targetPos;
          s.host.userData.haunt=0;
          target=null;
          phase('ride');
          onThought(s.host,heavyThought);
        }
      }
    }
    if (s.phase==='return') {
      const f=smooth(0,duration,elapsed);
      s.x=from.x+(aisle.x-from.x)*f;
      s.z=from.z+(aisle.z-from.z)*f;
      s.y=from.y+(aisle.y-from.y)*f+Math.sin(Math.PI*f)*1.1;
      if (elapsed>=duration) phase('exit');
    }
    return s;
  }
  return { update };
}
