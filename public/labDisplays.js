import * as THREE from 'three';
import { vacuumPhase, xrayPhase } from './labCycles.js';

// Update only three small screens. The housing labels, holograms and other
// screens keep the original static atlas. No second WebGL pass or lighting.
export function createDisplays(kit) {
  const panels = [0, 1, 2].map(slot => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = [144, 196, 200][slot];
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    kit.m['display'+slot] = new THREE.MeshBasicMaterial({ map, toneMapped: false });
    return { map, ctx: canvas.getContext('2d'), tick: -2 };
  });
  function update(slot, time, draw) {
    const panel = panels[slot], tick = time == null ? -1 : Math.floor(time*12);
    if (tick === panel.tick) return;
    panel.tick = tick;
    const c = panel.ctx, h = c.canvas.height;
    c.fillStyle = '#091b25'; c.fillRect(0,0,256,h);
    c.fillStyle = '#183946';
    for (let y=26; y<h; y+=16) c.fillRect(0,y,256,1);
    for (let x=0; x<256; x+=16) c.fillRect(x,26,1,h-26);
    c.fillStyle = '#143545'; c.fillRect(0,0,256,25);
    c.font = 'bold 15px monospace'; c.fillStyle = '#aff9e4';
    c.fillText(['CAD   /   FLANGE 04','X-RAY   /   PART 028','VACUUM   /   V-01'][slot],10,18);
    c.fillStyle = time == null ? '#547a81' : '#78ffbc'; c.fillRect(222,9,24,7);
    c.save();
    draw(c, time ?? 0);
    c.restore();
    panel.map.needsUpdate = true;
  }
  return (timers, reverse) => {
    update(0,timers.get('DRAWING'),drawCad);
    update(1,timers.get('XRAY'),(c,t)=>drawScan(c,t,reverse));
    update(2,timers.get('VACUUM'),drawGauge);
  };
}

// Orthographic projection of a turned part: paired flange, hub and through bore.
function drawCad(c, t) {
  const a = .66 + Math.PI*2*t/8, ca = Math.cos(a), sa = Math.sin(a);
  function project(x,y,z) {
    const depth = sa*x + ca*z;
    return [127 + ca*x - sa*z, 85 + .46*depth - .89*y];
  }
  function circle(x, r, y=0, z=0) {
    c.beginPath();
    for (let i=0; i<=32; i++) {
      const b = i*Math.PI/16;
      c.lineTo(...project(x, y+r*Math.cos(b), z+r*Math.sin(b)));
    }
    c.stroke();
  }
  c.strokeStyle='#81f4ff'; c.lineWidth=2;
  for (const side of [-1,1]) {
    circle(side*55,48); circle(side*44,48); circle(side*44,27); circle(side*55,17);
    for(let i=0; i<6; i++){
      const b = i*Math.PI/3;
      circle(side*55,4,36*Math.cos(b),36*Math.sin(b));
    }
  }
  for(let i=0; i<8; i++){
    const b = i*Math.PI/4, y = 27*Math.cos(b), z = 27*Math.sin(b);
    c.beginPath(); c.moveTo(...project(-44,y,z)); c.lineTo(...project(44,y,z)); c.stroke();
  }
  c.lineWidth=3;
  for (const [tip,color] of [[[38,0,0],'#ff9b7f'],[[0,27,0],'#8dffbd'],[[0,0,26],'#70bcff']]) {
    const [x,y]=project(...tip);
    c.strokeStyle=color; c.beginPath(); c.moveTo(35,112); c.lineTo(35+(x-127)*.62,112+(y-85)*.62); c.stroke();
  }
}

function drawScan(c,t,reverse) {
  const { scan, scanning } = xrayPhase(t);
  const edge = 48 + (reverse ? 1-scan : scan)*160;
  c.fillStyle = '#408095'; c.fillRect(48,41,160,112);
  c.save(); c.beginPath(); c.rect(reverse ? edge : 48,41,160*scan,112); c.clip();
  c.fillStyle='#83cee2'; c.fillRect(48,41,160,112);
  for (const [r, color] of [[52,'#d9fcff'],[43,'#82cce0'],[30,'#39667c'],[19,'#142c46']]) {
    c.fillStyle=color; c.beginPath(); c.arc(128,97,r,0,2*Math.PI); c.fill();
  }
  for (const x of [61,195]) for (const y of [52,142]) {
    c.beginPath(); c.arc(x,y,6,0,2*Math.PI); c.fill();
  }
  c.restore();
  c.fillStyle='#abffdf';
  if (scanning) c.fillRect(edge-2,35,4,124);
  c.fillText(scanning ? 'SCAN   '+Math.floor(scan*100)+'%' : scan===1 ? 'SCAN COMPLETE' : 'STANDBY',65,181);
}
function drawGauge(c,t) {
  const { vacuum, mbar, angle } = vacuumPhase(t);
  c.lineWidth=8;
  for(const [amount,color] of [[1,'#31616b'],[1-vacuum,'#68f0c8']]) {
    c.strokeStyle=color; c.beginPath(); c.arc(128,119,74,2.46,2.46+amount*4.5); c.stroke();
  }
  c.textAlign='center'; c.fillStyle='#c5ffff'; c.font='bold 29px monospace';
  c.fillText(mbar.toExponential(1),128,119);
  c.font='16px monospace'; c.fillText('mbar',128,141);
  c.fillStyle='#ffc375';
  c.fillText(angle > 0 ? 'OPEN' : vacuum === 0 ? 'ATM' : t<6.65 ? 'PUMP' : t<7.35 ? 'HOLD' : 'VENT',128,181);
}
