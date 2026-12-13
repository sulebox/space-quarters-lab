import * as THREE from 'three';
import { createToiletMotion, restroom } from './toiletQueue.js';
import { armPose, createCycles, smooth, vacuumPhase, xrayPhase } from './labCycles.js';
import { createDisplays } from './labDisplays.js';

const up = new THREE.Vector3(0,1,0);
function makeArm({root, g, m}, side) {
  const assembly = new THREE.Group();
  assembly.name = side < 0 ? 'weld-left' : 'weld-right';
  root.add(assembly);
  function mesh(geo,mat) {
    const obj = new THREE.Mesh(geo,mat);
    assembly.add(obj);
    return obj;
  }
  const shaft = [m.ochre,m.ochre,m.edge,m.dark].map(mat=>mesh(g.round,mat));
  const pivots = [0,1,2].map(i => {
    const hub=mesh(g.round,m.dark), cap=mesh(g.round,m.steel);
    const r = .37 - i*.055;
    hub.scale.set(r,.32,r); cap.scale.set(r*.53,.335,r*.53);
    return {hub,cap};
  });
  // A narrow bead follows the tip around the cylindrical workpiece, then
  // cools from orange to steel. The path is built once, not per frame.
  const path=[];
  for(let i=0;i<=32;i++) {
    const angle=side*(i/32-.5)*1.92;
    path.push(new THREE.Vector3(-8.65+side*.21,1.61+.232*Math.cos(angle),-4.3+.232*Math.sin(angle)));
  }
  const bead=mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),32,.014,5,false),
    new THREE.MeshStandardMaterial({color:0x99b1b4,emissive:0xff782d}));
  const point = mesh(g.ball,m.cyan);
  const flare = new THREE.Sprite(new THREE.SpriteMaterial({
    map:m.pool.map, color:0x9beaff, blending:THREE.AdditiveBlending,
    depthWrite:false, transparent:true, toneMapped:false,
  }));
  assembly.add(flare);
  const lead = new THREE.BufferGeometry();
  const coords = new THREE.BufferAttribute(new Float32Array(13*3),3);
  lead.setAttribute('position',coords);
  const line = new THREE.Line(lead,new THREE.LineBasicMaterial({color:0x14202a}));
  line.frustumCulled=false;
  assembly.add(line);
  const [a,b,c,d,e,axis] = Array.from({length:6},()=>new THREE.Vector3());
  function link(part, start, end, radius) {
    axis.subVectors(end,start);
    part.position.lerpVectors(start,end,.5);
    part.scale.set(radius*2,axis.length(),radius*2);
    part.quaternion.setFromUnitVectors(up,axis.normalize());
  }
  bead.geometry.setDrawRange(0,0);
  let idle = false;
  return time => {
    if (time == null && idle) return;
    idle = time == null;
    const t = time ?? 0;
    const pose = armPose(side,t);
    a.fromArray(pose.base); b.fromArray(pose.elbow);
    c.fromArray(pose.wrist); e.fromArray(pose.tip); d.lerpVectors(c,e,.68);
    link(shaft[0],a,b,.127); link(shaft[1],b,c,.105);
    link(shaft[2],c,d,.076); link(shaft[3],d,e,.036);
    axis.set(c.z-a.z,0,a.x-c.x).normalize();
    [a,b,c].forEach((centre,i)=>{
      const {hub,cap}=pivots[i];
      hub.position.copy(centre); cap.position.copy(centre);
      hub.quaternion.setFromUnitVectors(up,axis); cap.quaternion.copy(hub.quaternion);
    });
    // Route the service loop above the elbow. Reuse its buffer every frame.
    for(let i=0;i<=12;i++) {
      const u=i/12, v=1-u;
      coords.setXYZ(i, v*v*a.x + 2*v*u*(b.x+side*.31) + u*u*c.x,
        v*v*a.y + 2*v*u*(b.y+.88) + u*u*c.y, v*v*a.z + 2*v*u*(b.z-.27) + u*u*c.z);
    }
    coords.needsUpdate=true;
    if (!idle) bead.geometry.setDrawRange(0,Math.round(32*pose.sweep)*5*6);
    bead.material.emissiveIntensity=idle ? 0 : 1.4*smooth(5.9,4.6,t);
    point.visible=flare.visible=pose.arc;
    point.position.copy(e); point.scale.setScalar(.11);
    flare.position.copy(e); flare.scale.setScalar(.8+.12*Math.sin(23*t));
  };
}

function makeCoffee({root,m,g}) {
  // Open cup below the nozzle, with a rising crema surface.
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(.14,.12,.3,20,1,true),m.ceramic);
  cup.position.set(1.31,1.61,1.5);
  const crema = new THREE.Mesh(g.round,new THREE.MeshBasicMaterial({color:0xb9773c}));
  crema.scale.set(.261,.012,.261);
  crema.position.set(1.31,1.50,1.5);
  root.add(cup,crema);
  const stream = new THREE.Mesh(g.cylinder,new THREE.MeshBasicMaterial({color:0x87401c}));
  stream.position.set(1.31,1.85,1.5);
  const steam = Array.from({length:4},()=>{
    const v = new THREE.Sprite(new THREE.SpriteMaterial({
      map:m.pool.map,transparent:true,depthWrite:false,color:0xffefd9,toneMapped:false,
    }));
    root.add(v);
    return v;
  });
  root.add(stream);
  return (t=0) => {
    const pour = smooth(.24,.42,t)*smooth(2.46,2.24,t);
    stream.visible = pour > 0;
    if (t>0) crema.position.y=1.50+.24*smooth(.24,2.43,t);
    stream.position.y=(1.93+crema.position.y)*.5;
    stream.scale.set(.041*pour,1.93-crema.position.y,.041*pour);
    steam.forEach((v,i)=>{
      const life = (t*.79+i/4)%1;
      v.material.opacity=.5*Math.sin(Math.PI*life)*smooth(.6,1.45,t)*smooth(4.76,3.6,t);
      v.visible = v.material.opacity > .003;
      v.position.set(1.32+.075*Math.sin(life*5+i*2),1.76+life*.78,1.56+life*.14);
      v.scale.set(.16+.31*life,.28+.36*life,1);
    });
  };
}

function makeRestroom({root, mount, m, g, box, rod, ring, screen}) {
  const motion = createToiletMotion();
  const {bowl, hinge} = restroom;
  const seat = new THREE.Group();
  seat.name = 'toilet-seat';
  seat.position.set(bowl.x,hinge.y,hinge.z);
  rod('steel',[8.87,hinge.y,hinge.z],[9.35,hinge.y,hinge.z],.034);
  for (const x of [8.9,9.32]) box('ceramic',[x,.923,hinge.z],[.08,.1,.1]);
  mount(seat, () => {
    ring('ceramic',[bowl.x,hinge.y,bowl.z],.35,[-Math.PI/2,0,0]);
    ring('ceramic',[bowl.x,hinge.y,bowl.z],.312,[-Math.PI/2,0,0]);
    for (const x of [8.98,9.24]) box('ceramic',[x,hinge.y,6.71],[.12,.058,.13]);
  });

  // Two leaves on parallel rails nest beside the front jamb. The leading
  // leaf travels twice as far so neither panel swings into the aisle.
  const {trackStart:start,leafWidth:w} = restroom;
  box('dark',[7.99,3.86,start+1.5*w],[.28,.23,3*w+.08]);
  box('edge',[7.99,.034,start+1.5*w],[.25,.04,3*w+.08]);
  const panels = [7.93,8.03].map((x,i) => {
    const leaf = new THREE.Group(), z = start+(.5+i)*w;
    leaf.name = 'toilet-slide-'+i;
    leaf.position.set(x,1.90,z);
    mount(leaf, () => {
      box('panel',[x,1.90,z],[.068,3.66,w+.02]);
      for (const sign of [-1,1]) box('edge',[x,1.90,z+sign*(w/2-.015)],[.08,3.66,.045]);
      for (const y of [.19,3.58]) box('dark',[x,y,z],[.075,.13,w-.02]);
      box('edge',[x,1.43,z-.40],[.084,.66,.095]);
      if (i === 0) {
        for (const side of [-1,1]) {
          screen(5,[x+side*.042,2.62,z],[.81,.91],[0,side*Math.PI/2,0]);
        }
      }
    });
    return leaf;
  });
  const indicator = new THREE.Mesh(g.box,m.led);
  indicator.name = 'toilet-status';
  indicator.position.set(8.05,3.89,start+w);
  indicator.scale.set(.50,.115,.78);
  root.add(indicator);
  return (dt,visitors) => {
    const state = motion(dt,visitors);
    panels[0].position.z = start+w*(.5+2*state.open);
    panels[1].position.z = start+w*(1.5+state.open);
    seat.rotation.x = -state.angle;
    indicator.material = state.occupied ? m.amber : m.led;
  };
}

export function createMachines(kit) {
  const door=new THREE.Group(), tray=new THREE.Group();
  door.name='vacuum-door'; door.position.set(1.66,1.86,-4.24);
  tray.name='xray-sample'; tray.position.set(6.05,1.344,-3.95);
  const updateRestroom = makeRestroom(kit);
  const arms=[makeArm(kit,-1),makeArm(kit,1)];
  const coffee=makeCoffee(kit), displays=createDisplays(kit), advance=createCycles();
  let reverse=false, feeding=false;
  function update(dt,characters) {
    updateRestroom(dt,characters);
    const timers = advance(dt,characters);
    const feed=timers.get('XRAY');
    if (feeding && feed == null) reverse=!reverse;
    feeding=feed!=null;
    const {x}=xrayPhase(feed ?? 0);
    tray.position.x = reverse ? 14.24-x : x;
    door.rotation.y = vacuumPhase(timers.get('VACUUM') ?? 0).angle;
    for (const arm of arms) arm(timers.get('WELD'));
    coffee(timers.get('COFFEE'));
    displays(timers,reverse);
  }
  update(0,[]);
  return { door, tray, update };
}
