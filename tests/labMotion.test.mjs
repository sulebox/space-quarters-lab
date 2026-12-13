import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gait,soleOffset,chairPosition,turn,deltaAngle,attention,planPassing,walkSpeed} from '../public/labMotion.js';
import {createLabNavigation} from '../public/labNavigation.js';
import {cadChair,typingPose} from '../public/cadStation.js';

test('sole corrections wrap at the loop boundary for all four walking clips',()=>{
  for(const name of ['zawa','guchi','kyon','onishi']){
    const profile=gait[name];
    for(let i=0;i<=1000;i++) {
      const y=soleOffset(profile,i/1000);
      assert.ok(y<=0 && y>-.30);
      assert.ok(Math.abs(y-soleOffset(profile,1+i/1000))<1e-10);
    }
  }
});
test('chair entry and exit return to the correct aisle and seat contact height',()=>{
  for(const name of Object.keys(typingPose)) for(const side of [-1,1]){
    const point={x:cadChair.x+.2,y:0,z:cadChair.z+.96*side};
    assert.deepEqual(chairPosition(point,name,0),point);
    const end=chairPosition(point,name,1);
    assert.equal(end.x,cadChair.x);
    assert.equal(end.z,cadChair.z);
    assert.ok(Math.abs(end.y+typingPose[name].contactHeight-cadChair.top)<1e-8);
    assert.deepEqual(chairPosition(point,name,12),end);
    let last=point;
    for(let i=1;i<=100;i++){
      const p=chairPosition(point,name,i/100);
      assert.ok(Math.abs(p.z-last.z)<.02 && p.y<=last.y && p.y>=last.y-.02);
      last=p;
    }
  }
});
test('turns take the short path across +/- pi independently of frame rate',()=>{
  const angles=[10,30,60].map(fps=>{
    const char={rotation:{y:Math.PI-.22}};
    for(let i=0;i<fps;i++) turn(char,-Math.PI+.22,1/fps);
    assert.ok(char.rotation.y>Math.PI);
    assert.ok(Math.abs(deltaAngle(char.rotation.y,-Math.PI+.22))<.001);
    return char.rotation.y;
  });
  assert.ok(Math.max(...angles)-Math.min(...angles)<1e-8);
});
const walker = (name, x, z, tx, tz) => ({
  position:{x,z},
  userData:{name, state:tx === undefined ? 'action' : 'move', targetPos:{x:tx,z:tz}},
});

function simulate(chars, fps, navigationFor, straight = true) {
  const stride = walkSpeed / fps;
  let closest = Infinity;
  for (let frame = 1; frame <= 12*fps; frame++) {
    const steering = planPassing(chars,navigationFor);
    for (const [i,c] of chars.entries()) {
      if (c.userData.state !== 'move') continue;
      const nav = navigationFor(c), start = {...c.position};
      const move = nav.step(c,stride,steering[i]);
      assert.ok(!move.blocked && nav.isSegmentClear(start,c.position));
      const actual = Math.hypot(c.position.x-start.x,c.position.z-start.z);
      assert.ok(actual <= stride+1e-9, 'no boost after passing');
      if (move.arrived) {
        assert.deepEqual(c.position,c.userData.targetPos);
        c.userData.state = 'action';
      } else if (straight) {
        assert.ok(Math.abs(actual-stride)<1e-9, 'full pace until the final step');
      }
    }
    if (chars.length === 2) {
      const [a,b] = chars.map(c=>c.position);
      closest = Math.min(closest,Math.hypot(a.x-b.x,a.z-b.z));
    }
    if (chars.every(c=>c.userData.state==='action')) return {closest,frame};
  }
  assert.fail('a pedestrian failed to arrive');
}

test('a six-unit approach takes exactly the cruising time, including the last stride',()=>{
  const nav = createLabNavigation();
  for (const fps of [10,30,60,120]) {
    const a = walker('zawa',-8.65,3.15,-8.65,-2.85);
    assert.equal(simulate([a],fps,()=>nav).frame,Math.ceil(6*fps/1.83));
  }
});

test('head-on, right-angle and robot passes keep pace and clear both bodies',()=>{
  const human = createLabNavigation({obstacles:[]});
  const robot = createLabNavigation({obstacles:[],radius:.65});
  for (const fps of [10,30,60,120]) {
    for (const b of [walker('b',4,0,-4,0),walker('b',0,-4,0,4),walker('sq',4,0,-4,0)]) {
      const a = walker('a',-4,0,4,0);
      const nav = c=>c.userData.name==='sq'?robot:human;
      const {closest} = simulate([a,b],fps,nav);
      assert.ok(closest >= nav(a).radius+nav(b).radius-.01, 'pass without clipping');
    }
  }
});

test('take the free side beside the table without nudging a stationary worker',()=>{
  const nav = createLabNavigation();
  for (const fps of [10,60]) {
    const worker = walker('worker',0,3.63);
    const {closest} = simulate([walker('a',-5,3.63,5,3.63),worker],fps,()=>nav);
    assert.deepEqual(worker.position,{x:0,z:3.63});
    assert.ok(closest>.85);
  }
});

test('opposing walkers keep going around the same table corner in either update order',()=>{
  const nav = createLabNavigation();
  for (const fps of [10,30,60]) {
    const make = ()=>[walker('a',-3,5,-3,-2),walker('b',-3,-2,-3,5)];
    const forward = simulate(make(),fps,()=>nav,false);
    const reverse = simulate(make().reverse(),fps,()=>nav,false);
    assert.deepEqual(forward,reverse);
    assert.ok(forward.closest>.75);
  }
});

test('parallel walkers stay on course and coincident starts remain finite',()=>{
  const nav = createLabNavigation({obstacles:[]});
  const a=walker('a',0,0,4,0), b=walker('b',0,1,4,1);
  assert.deepEqual(planPassing([a,b],()=>nav),[0,0]);
  b.position.z=0;
  b.userData.targetPos.z=0;
  const [left,right]=planPassing([a,b],()=>nav);
  assert.ok(Number.isFinite(left) && left!==0 && left===-right);
});

test('pedestrians twist past one another and look at nearby speakers without losing focus at work',()=>{
  const actor=(name,x,z,state)=>({position:{x,z},rotation:{y:0},userData:{name,state,config:{type:'human'}}});
  const a=actor('a',0,0,'move'),b=actor('b',.58,.7,'move');
  assert.ok(attention(a,[a,b]).twist<0);
  b.position.x=-.58;
  assert.ok(attention(a,[a,b]).twist>0);
  a.userData.state='waiting';b.userData.state='speaking';
  assert.ok(attention(a,[a,b]).yaw<0);
  b.position.z=9;
  assert.equal(attention(a,[a,b]).yaw,0);
  a.userData.state='action';a.userData.actionType='XRAY';
  assert.ok(attention(a,[a,b]).pitch<0);
});
