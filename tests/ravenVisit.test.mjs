import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRavenVisit, ravenLines, ravenDoor } from '../public/ravenVisit.js';
import { createReaperVisit } from '../public/reaperVisit.js';
import { createServiceDoor } from '../public/serviceDoor.js';
import { attention } from '../public/labMotion.js';

const seeded = (seed=12345) => () => (seed = seed*16807 % 2147483647) / 2147483647;
const actor = (name,x,z,extra={}) => ({
  position:{x,z}, rotation:{y:0},
  userData:{ name, config:{type:name==='sq'?'robot':'human'}, state:'move',
    targetPos:{x:4,z:0}, actionType:'IDLE', bubble:{textContent:'歩くよ'}, ...extra },
});
const crew = () => [actor('onishi',0,3), actor('guchi',6,-3), actor('zawa',-8.6,-2.85),
  actor('kyon',-5,7), actor('sq',2,-3)];
const onThought = (c,line) => { c.userData.bubble.textContent=line; };

function run(visit, chars, until, seconds=120, dt=1/60) {
  for (let t=0;t<seconds;t+=dt) {
    const s=visit.update(dt,chars);
    if (until(s,t)) return s;
  }
  assert.fail('Expected visit state was not reached');
}

test('ravens come in through the hatch, stay inside the lab and all leave again', () => {
  for (const seed of [1,2,3,4,5]) {
    const chars=crew(), claims=[], releases=[];
    const visit=createRavenVisit({ random:seeded(seed*977), preview:true, onThought,
      claimDoor:()=>(claims.push(1),true), releaseDoor:()=>releases.push(1) });
    let entered=0, opened=false;
    const end=run(visit,chars,(s,t)=>{
      if (s.open===1) opened=true;
      for (const b of s.birds) {
        assert.ok(b.fade>=0 && b.fade<=1);
        if (b.phase==='roam' || b.phase==='home') {
          assert.ok(b.x>-11.5 && b.x<11.7 && b.z>-7.2 && b.z<11.8, `bird ${b.id} left the room`);
          assert.ok(b.y>2.6 && b.y<4.3, `bird ${b.id} at ${b.y}`);
        }
        // Nobody is visible inside the wall unless the hatch is open.
        if (b.fade>0 && b.x<-11.3) assert.ok(s.open>.5);
      }
      entered=Math.max(entered, s.birds.filter(b=>b.phase!=='hidden').length);
      return t>5 && s.phase==='away';
    });
    assert.ok(opened);
    assert.equal(entered,3);
    assert.equal(end.open,0);
    assert.ok(end.birds.every(b=>b.phase==='hidden' && b.fade===0 && b.x===ravenDoor.inside.x));
    assert.deepEqual([claims.length,releases.length],[1,1]);
  }
});

test('people react again once a bird has flown off and come back, in their own words', () => {
  let repeated=0;
  for (const seed of [42,43,44,45,46,47]) {
    const chars=crew(), said=new Map();
    const visit=createRavenVisit({ random:seeded(seed), preview:true, onThought:(c,line)=>{
      onThought(c,line);
      if (line!=='歩くよ') said.set(c.userData.name,[...(said.get(c.userData.name) ?? []),{line,t:clock}]);
    }});
    let clock=0;
    run(visit,chars,(s,t)=>{ clock=t; return t>5 && s.phase==='away'; });
    run(visit,chars,(s,t)=>t>4);
    assert.ok(said.size>=4, `only ${[...said.keys()]} reacted`);
    for (const [name,lines] of said) {
      for (const {line} of lines) assert.ok(ravenLines[name].includes(line));
      // Never startled twice in a row by the same pass.
      for (let i=1;i<lines.length;i++) assert.ok(lines[i].t-lines[i-1].t>9, name);
      // The whole set is used before any line comes round again.
      const first=lines.slice(0,ravenLines[name].length).map(l=>l.line);
      assert.equal(new Set(first).size,first.length,name);
      if (lines.length>1) repeated++;
    }
    for (const c of chars) {
      assert.equal(c.userData.bubble.textContent,'歩くよ');
      assert.equal(c.userData.gaze,undefined);
    }
  }
  assert.ok(repeated>0, 'nobody was startled a second time');
});

test('busy people keep their bubble: chat replies, pair talks, rockets, the toilet', () => {
  const chars=[
    actor('onishi',0,3,{state:'speaking'}),
    actor('guchi',6,-3,{state:'talking'}),
    actor('kyon',-5,7,{actionType:'ROCKET'}),
    actor('zawa',-8.6,-2.85,{toiletStage:'wait'}),
  ];
  const visit=createRavenVisit({ random:seeded(7), preview:true, onThought:(c,line)=>{
    assert.fail(`${c.userData.name} should not react: ${line}`);
  }});
  run(visit,chars,(s,t)=>t>5 && s.phase==='away');
});

test('each person has at least five lines that fit the one-line bubble', () => {
  for (const name of ['onishi','guchi','zawa','kyon','sq']) {
    assert.ok(ravenLines[name].length>=5, name);
    assert.equal(new Set(ravenLines[name]).size,ravenLines[name].length, name);
    for (const line of ravenLines[name]) assert.ok([...line].length<=22, line);
  }
  // おにく is the only one who talks in Kansai dialect.
  assert.ok(ravenLines.onishi.some(l=>/やん|や！|しよか/.test(l)));
  for (const name of ['guchi','zawa','kyon']) assert.ok(!ravenLines[name].some(l=>/やん|やで|しよか/.test(l)));
});

test('a startled person looks up towards the bird', () => {
  const c=actor('kyon',0,0);
  c.userData.gaze={x:3,z:0,weight:1};
  const look=attention(c,[c]);
  assert.ok(look.pitch<-.3);
  assert.ok(look.yaw>.5);
});

test('the reaper and the ravens never share the hatch', () => {
  const door=createServiceDoor(), chars=crew();
  let both=0, ravensIn=0, reaperIn=0;
  const random=seeded(99);
  const reaper=createReaperVisit({ random, onThought,
    claimDoor:()=>door.claim('reaper'), releaseDoor:()=>door.release('reaper') });
  const ravens=createRavenVisit({ random, onThought,
    claimDoor:()=>door.claim('ravens'), releaseDoor:()=>door.release('ravens') });
  for (let t=0;t<400;t+=1/30) {
    const r=reaper.update(1/30,chars), b=ravens.update(1/30,chars);
    const reaperOut=r.phase!=='away', ravensOut=b.phase!=='away';
    if (reaperOut && ravensOut) both++;
    if (reaperOut) reaperIn++;
    if (ravensOut) ravensIn++;
  }
  assert.equal(both,0);
  assert.ok(reaperIn>0 && ravensIn>0);
});

test('the shared hatch follows the widest requested opening', () => {
  const hatch={position:{z:0}}, door=createServiceDoor(hatch);
  assert.ok(door.claim('ravens'));
  assert.ok(!door.claim('reaper'));
  door.set('ravens',1);
  door.set('reaper',0);
  assert.ok(hatch.position.z<-2);
  door.release('ravens');
  assert.ok(door.claim('reaper'));
});
