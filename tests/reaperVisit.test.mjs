import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReaperVisit, heavyThought, serviceHatch } from '../public/reaperVisit.js';
import { attention, walkingSpeed, walkSpeed } from '../public/labMotion.js';
import { createLabTalk } from '../public/labTalk.js';

const actor = (name,x=-9) => ({
  position:{x,z:-1.4},
  userData:{ name, config:{type:name==='sq'?'robot':'human'}, state:'move',
    targetPos:{x:4,z:0}, actionType:'COFFEE', bubble:{textContent:''} },
});
const onThought = (c,line) => { c.userData.bubble.textContent=line; };

function visitWith(chars,options={}) {
  const visit=createReaperVisit({random:()=>0, onThought, ...options});
  return (until, seconds=70, dt=.05)=>{
    for (let t=0;t<seconds;t+=dt) {
      const state=visit.update(dt,chars);
      if (until(state)) return state;
    }
    assert.fail('Expected visit phase was not reached');
  };
}

test('the hatch opens twice and closes after visiting two or three distinct walkers', () => {
  for (const [roll,count,dt] of [[0,2,.1],[.56,3,1/60]]) {
    const crew=['sq','zawa','onishi','guchi','kyon'].map((name,i)=>actor(name,-10+i));
    const hosts=[], openings=[];
    const run=visitWith(crew,{random:()=>roll});
    let previous=null;
    const end=run(s=>{
      assert.ok(s.fade>=0 && s.fade<=1 && s.open>=0 && s.open<=1);
      if (s.open===1 && !openings.includes(s.phase)) openings.push(s.phase);
      if (s.host && s.host!==previous) hosts.push(s.host);
      previous=s.host;
      assert.ok(crew.filter(c=>c.userData.haunt!=null).length<=1);
      return openings.length===2 && s.phase==='away';
    },70,dt);
    assert.deepEqual(openings,['enter','exit']);
    assert.equal(hosts.length,count);
    assert.equal(new Set(hosts).size,count);
    assert.ok(!hosts.includes(crew[0]));
    assert.equal(end.open,0);
    assert.equal(end.fade,0);
    assert.equal(end.x,serviceHatch.x);
    assert.equal(end.z,serviceHatch.z);
    assert.ok(crew.every(c=>walkingSpeed(c)===walkSpeed && !c.userData.bubble.textContent));
  }
});

test('a missed roll does not attach, and an empty visit eventually ends', () => {
  const c=actor('onishi');
  const run=visitWith([c],{random:()=>.95});
  run(s=>s.phase==='enter');
  run(s=>{
    assert.equal(s.host,null);
    return s.phase==='away';
  });
});

test('only ordinary human walks are eligible', () => {
  const crew=[{state:'speaking'},{state:'talking'},{state:'action'},
    {actionType:'ROCKET'},{actionType:'SWIM'},{toiletStage:'enter'},
    {targetPos:{x:-8,z:0}}].map(patch=>{
    const c=actor('busy');
    Object.assign(c.userData,patch);
    return c;
  });
  const walker=actor('guchi');
  crew.push(actor('sq'),walker);
  const run=visitWith(crew);
  assert.equal(run(s=>s.host).host,walker);
  run(s=>{
    if (s.host) assert.equal(s.host,walker);
    return s.phase==='away';
  });
  assert.equal(heavyThought,'なんか頭重いなあ');
});

test('the host slows, looks down and keeps the thought while passing another walker', () => {
  const onishi=actor('onishi'), guchi=actor('guchi',-7);
  const run=visitWith([onishi,guchi]);
  const u=onishi.userData;
  run(()=>u.haunt===1);
  assert.equal(u.bubble.textContent,heavyThought);
  assert.equal(walkingSpeed(onishi),walkSpeed*.78);
  assert.equal(walkingSpeed(guchi),walkSpeed);
  assert.ok(attention(onishi,[]).pitch>0);
  const talk=createLabTalk({canSee:()=>true,random:()=>0});
  assert.equal(talk.update(.1,{onishi,guchi}),undefined);
  run(()=>u.haunt==null,5);
  assert.equal(u.bubble.textContent,'');
  assert.equal(walkingSpeed(onishi),walkSpeed);
  assert.equal(attention(onishi,[]).pitch,0);
});

test('chat or a new destination immediately releases the walker and preserves the new line', () => {
  for (const patch of [{state:'speaking'},{targetPos:{x:9,z:1}}]) {
    const c=actor('kyon');
    const run=visitWith([c]);
    run(()=>c.userData.haunt===1);
    Object.assign(c.userData,patch);
    onThought(c,'次の予定');
    const s=run(()=>true);
    assert.equal(s.host,null);
    assert.equal(walkingSpeed(c),walkSpeed);
    assert.equal(c.userData.bubble.textContent,'次の予定');
  }
});

test('the reaper turns round quickly and never lingers half-turned', async () => {
  const { createFacing } = await import('../public/reaperCloak.js');
  const turn=createFacing();
  let width=1;
  // Wavering drift around zero never starts a turn.
  for (let t=0;t<5;t+=1/60) width=turn(1/60,.5*Math.sin(t*9));
  assert.equal(width,1);
  // Short jerks the other way don't either.
  for (let i=0;i<5;i++) {
    for (let t=0;t<.3;t+=1/60) width=turn(1/60,-2);
    for (let t=0;t<.3;t+=1/60) width=turn(1/60,0);
  }
  assert.equal(width,1);
  // A clear drift left turns it round within ~0.7 s, then it stays full width.
  let thin=0;
  for (let t=0;t<2;t+=1/60) { width=turn(1/60,-1.5); if (Math.abs(width)<1) thin+=1/60; }
  assert.equal(width,-1);
  assert.ok(thin<.3);
  // Heading back through the hatch always faces as authored.
  assert.ok(turn(1/60,-3,true)>-1);
  for (let t=0;t<.3;t+=1/60) width=turn(1/60,-3,true);
  assert.equal(width,1);
});
