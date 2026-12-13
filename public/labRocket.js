import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rocketPad as pad, rocketButton as button } from './labLayout.js';
import { liftOff, touchdown, rocketPose } from './rocketFlight.js';
import { smooth } from './labCycles.js';

const pi = Math.PI, snow = 0xf8faf6, ink = 0x152333, alloy = 0x83969c;
const orange = 0xff602d, gold = 0xffb34a;

// Bake rigid parts into one colored mesh per moving assembly.
function assembly(material) {
  const parts = [];
  function add(geo, color, x, y, z, rx=0, ry=0, rz=0) {
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    const rgb = new THREE.Color(color);
    const data = new Float32Array(geo.attributes.position.count * 3);
    for (let i=0; i<data.length; i+=3) rgb.toArray(data,i);
    geo.setAttribute('color', new THREE.BufferAttribute(data,3));
    parts.push(geo);
  }
  const box = (c,x,y,z,w,h,d,ry=0,rz=0) => add(new THREE.BoxGeometry(w,h,d),c,x,y,z,0,ry,rz);
  const round = (c,y,r,h,top=r,x=0,z=0) =>
    add(new THREE.CylinderGeometry(top,r,h,r>.4?48:16),c,x,y,z);
  function finish(parent,name) {
    const mesh = new THREE.Mesh(mergeGeometries(parts),material);
    for (const part of parts) part.dispose();
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = !material.isMeshBasicMaterial;
    parent.add(mesh);
    return mesh;
  }
  return { add, box, round, finish };
}

function makePad(scene, paint) {
  const a = assembly(paint);
  const {box,round} = a;
  round(ink,.07,pad.radius,.14);
  round(alloy,.15,1.79,.04);
  round(0x374451,.19,1.74,.06);
  for (const [r,w,c] of [[.7,.05,snow],[1.39,.035,snow],[1.69,.055,gold]]) {
    a.add(new THREE.RingGeometry(r-w,r,64),c,0,pad.deck+.004,0,-pi/2);
  }
  for (const s of [-1,1]) {
    box(snow,.24*s,.226,0,.084,.01,.75);
    box(snow,0,.226,1.02*s,.085,.01,.46);
    box(snow,s*1.02,.226,0,.46,.01,.085);
  }
  box(snow,0,.226,0,.4,.01,.08);
  const light = new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const lamps = assembly(light);
  for (let i=0;i<32;i++) {
    const angle=i*pi/16, x=Math.sin(angle), z=Math.cos(angle);
    if (i%4) box(gold,x*1.54,.227,z*1.54,.073,.012,.18,angle+.38);
    else {
      box(ink,x*1.55,.24,z*1.55,.30,.04,.16,angle);
      lamps.box(snow,x*1.55,.27,z*1.55,.21,.035,.078,angle);
    }
  }
  // Compact control post on the aisle side of the platform.
  const x=button.x-pad.x, z=button.z-pad.z;
  box(ink,x,.11,z,.54,.22,.68);
  box(alloy,x,.95,z,.23,1.52,.34);
  box(ink,x,1.72,z,.54,.28,.7);
  box(orange,x,1.83,z,.56,.045,.72);
  round(ink,1.875,.192,.05,.192,x,z);
  const base=a.finish(scene,'SQ launch pad');
  base.position.set(pad.x,0,pad.z);
  const rim=lamps.finish(scene,'landing beacons');
  rim.position.copy(base.position);
  const key=new THREE.Mesh(new THREE.CylinderGeometry(.145,.145,.12,24),
    new THREE.MeshStandardMaterial({color:orange,emissive:0xff3505,emissiveIntensity:.55}));
  key.position.set(button.x,button.y-.06,button.z);
  scene.add(key);
  return { light, key };
}

function makeShip(scene, paint) {
  const a=assembly(paint);
  const {round,box}=a;
  round(ink,.64,.37,.48,.24);
  round(alloy,.429,.375,.055);
  round(ink,1.04,.44,.52,.57);
  round(snow,2.72,.56,2.92);
  round(orange,1.46,.567,.21);
  round(alloy,1.665,.564,.032);
  round(ink,4.24,.565,.39);
  round(snow,4.77,.562,.68);
  round(orange,5.125,.566,.075);
  // Smooth capsule shoulder and rounded crown.
  const shell = [[.56,5.15],[.55,5.42],[.508,5.69],[.45,5.9],
    [.37,6.11],[.267,6.31],[.16,6.47],[.08,6.55],[0,6.575]];
  a.add(new THREE.LatheGeometry(shell.map(([r,y])=>new THREE.Vector2(r,y)),48),snow,0,0,0);
  // Recessed observation port with a blue lens and a glint.
  for (const [r,z,c] of [[.25,.539,ink],[.214,.565,alloy],[.176,.588,0x0a5278]]) {
    a.add(new THREE.CylinderGeometry(r,r,.06,32),c,0,4.77,z,pi/2);
  }
  a.add(new THREE.SphereGeometry(.054,12,8),0x93eeff,-.064,4.827,.613);
  for (const s of [-1,1]) {
    box(alloy,s*.553,2.82,0,.065,2.33,.105);
    box(ink,s*.594,3.79,0,.084,.33,.225);
    for (let i=0;i<4;i++) box(alloy,s*.64,3.67+i*.077,0,.02,.022,.20);
  }
  box(ink,0,2.6,-.555,.07,1.19,.046);
  const ship=a.finish(scene,'SQ-01');
  ship.rotation.y=.52;
  // Wrap the mission mark around the cylinder instead of floating text in space.
  const canvas=document.createElement('canvas');
  canvas.width=256; canvas.height=512;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#142535'; ctx.textAlign='center';
  ctx.font='900 145px sans-serif'; ctx.fillText('SQ',128,157);
  ctx.fillStyle='#f35225'; ctx.fillRect(28,189,200,18);
  ctx.fillStyle='#142535'; ctx.font='bold 60px monospace'; ctx.fillText('01',128,286);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  const badge=new THREE.Mesh(new THREE.CylinderGeometry(.567,.567,1.90,28,1,true,-.87,1.74),
    new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  badge.position.y=2.97; ship.add(badge);

  // Each leg rotates at its own shoulder. Counter-rotate the shoe to stay level.
  const leg=assembly(paint);
  leg.box(ink,0,-.637,0,.126,1.28,.18);
  for (const s of [-1,1]) leg.box(snow,0,-.465,s*.092,.15,.93,.025);
  leg.add(new THREE.CylinderGeometry(.122,.122,.27,16),alloy,0,0,0,pi/2);
  const pivot=leg.finish(ship,'landing strut');
  const foot=new THREE.Mesh(new THREE.CylinderGeometry(.13,.18,.094,12),paint.clone());
  foot.material.vertexColors=false; foot.material.color.set(ink);
  foot.position.y=-1.28;
  pivot.add(foot);
  const legs=[];
  for (let i=0;i<4;i++) {
    const mount=new THREE.Group(); mount.rotation.y=.28+i*pi/2;
    const strut=i===0 ? pivot : pivot.clone();
    strut.position.set(.58,1.067,0);
    mount.add(strut); ship.add(mount); legs.push(strut);
  }
  return {ship,legs};
}

function makeEffects(scene,ship) {
  const plume=new THREE.Group();
  plume.position.y=.42; ship.add(plume);
  const shape=new THREE.ConeGeometry(1,1,24,1,true).rotateX(pi).translate(0,-.5,0);
  for (const [width,length,color,opacity] of [[.36,1,0xff6812,.65],[.24,.78,0xffe294,.9],[.175,.49,0xe2ffff,1]]) {
    const jet=new THREE.Mesh(shape,new THREE.MeshBasicMaterial({
      color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,
    }));
    jet.scale.set(width,length,width); plume.add(jet);
  }
  const c=document.createElement('canvas'); c.width=c.height=64;
  const ctx=c.getContext('2d'), g=ctx.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'#fff');g.addColorStop(.42,'#ffffff99');g.addColorStop(1,'#ffffff00');
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
  const map=new THREE.CanvasTexture(c);
  const glow=new THREE.Mesh(new THREE.PlaneGeometry(4.9,4.9),new THREE.MeshBasicMaterial({
    map,color:0xff9125,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  }));
  glow.rotation.x=-pi/2;glow.position.set(pad.x,pad.deck+.07,pad.z);scene.add(glow);
  const dust=Array.from({length:18},()=>{
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,transparent:true,depthWrite:false}));
    scene.add(sprite);return sprite;
  });
  return (time,pose)=>{
    const t=time-liftOff, h=pose.height;
    const burn=pose.throttle*(.94+.06*Math.sin(39*t));
    plume.visible=burn>0;
    plume.scale.y=Math.min(.42+h,3.4*burn);
    glow.material.opacity=burn*smooth(4,0,h);
    glow.visible=glow.material.opacity>0;
    // Two distinct bursts of vapor roll outward and dissipate above the deck.
    const landing=time>touchdown-1.2;
    const age=landing ? time-touchdown+.74 : t+.14;
    dust.forEach((p,i)=>{
      const f=(age-(i%3)*.165)/(1.29+.09*(i%5));
      p.visible=f>=0 && f<1;
      if (!p.visible) return;
      const a=i*2.4, r=(.3+1.68*(1-(1-f)**2))*(landing ? .81 : 1);
      p.position.set(pad.x+r*Math.cos(a),pad.deck+.16+f*f*(.73+i%4*.26),pad.z+r*Math.sin(a));
      p.scale.setScalar(.3+1.75*Math.sqrt(f));
      p.material.color.setRGB(1,.68+.32*f,.43+.57*f);
      p.material.opacity=.77*smooth(0,.14,f)*(1-f)**1.3;
    });
  };
}

export function createLabRocket(scene) {
  const paint=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.2,roughness:.48});
  const {light,key}=makePad(scene,paint);
  const {ship,legs}=makeShip(scene,paint);
  const effects=makeEffects(scene,ship);
  const spread=Math.acos(1.02/1.28);
  let previous;
  function update(time) {
    if (time===null && previous===null) return;
    previous=time;
    const pose=rocketPose(time ?? 0);
    ship.position.set(pad.x+pose.drift,pad.deck+pose.height,pad.z);
    ship.rotation.z=pose.tilt;
    key.position.y=button.y-.06-button.stroke*pose.press;
    const angle=spread+(pi-.075-spread)*pose.folded;
    for (const leg of legs) {
      leg.rotation.z=angle;
      leg.children[0].rotation.z=-angle;
    }
    light.color.set(time===null ? 0x52d7e3 : time>=touchdown ? 0x62ffb1 : 0xff9c35);
    if (time!==null && time<touchdown) light.color.multiplyScalar(.7+.29*Math.cos((time-liftOff)*pi*2));
    effects(time ?? 0,pose);
  }
  update(null);
  return {update};
}
