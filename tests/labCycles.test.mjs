import assert from 'node:assert/strict';
import {test} from 'node:test';
import {armPose, upper, fore, xrayPhase, vacuumPhase, createCycles, durations} from '../public/labCycles.js';
import {createLabNavigation} from '../public/labNavigation.js';
import {vacuumConsole, ROBOT_OBSTACLES} from '../public/labLayout.js';

const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' vs '+b);

test('both arms maintain link lengths through approach, welding and retraction',()=>{
  for(const side of [-1,1]) {
    const home=armPose(side,0);
    let previous=home, active=0;
    for(let i=0;i<=600;i++){
      const p=armPose(side,i/100);
      near(distance(p.base,p.elbow),upper);
      near(distance(p.elbow,p.wrist),fore);
      near(distance(p.wrist,p.tip),distance(home.wrist,home.tip));
      assert.ok(distance(p.elbow,previous.elbow)<.03);
      assert.ok(distance(p.tip,previous.tip)<.03);
      if(p.arc) {
        near(Math.hypot(p.tip[1]-1.61,p.tip[2]+4.3),.241);
        near(p.tip[0],-8.65+side*.21);
        active++;
      }
      previous=p;
    }
    assert.ok(active>300);
    assert.deepEqual(previous.tip,home.tip);
    assert.equal(previous.arc,false);
  }
});

test('door is shut throughout pump down, vacuum hold and venting',()=>{
  let peak=0,low=Infinity;
  for(let i=0;i<=900;i++){
    const p=vacuumPhase(i/100);
    assert.ok(p.mbar>0 && p.mbar<=1000);
    if(p.angle>0) near(p.mbar,1000);
    if(p.mbar<1000) near(p.angle,0);
    peak=Math.max(peak,p.angle);low=Math.min(low,p.mbar);
  }
  assert.ok(peak>1 && low<.00001);
  assert.deepEqual(vacuumPhase(0),vacuumPhase(durations.VACUUM));
});

test('pedestrians and SQ avoid the swinging handle and can reach the console',()=>{
  for (const radius of [.45,.65]){
    const nav=createLabNavigation({radius,obstacles:ROBOT_OBSTACLES});
    assert.ok(nav.isWalkable(vacuumConsole));
    assert.ok(nav.findPath({x:-5,z:-2},vacuumConsole));
    for(let t=0;t<4;t+=.02) {
      const a=vacuumPhase(t).angle;
      const x=1.66-2.22*Math.cos(a)+.31*Math.sin(a);
      const z=-4.24+2.22*Math.sin(a)+.31*Math.cos(a);
      assert.equal(nav.isWalkable({x,z}),false);
    }
  }
});

test('sample is centred for the full scan and reaches the other end of the belt',()=>{
  let last=xrayPhase(0);
  for(let i=1;i<=660;i++){
    const p=xrayPhase(i/100);
    assert.ok(p.x>=last.x && p.scan>=last.scan);
    if (p.scanning) near(p.x,7.12);
    last=p;
  }
  near(last.x,8.19); near(last.scan,1);
});

const visitor=(actionType,state='action')=>({userData:{actionType,state}});
test('only an arrival starts a machine, and a repeated frame cannot retrigger it',()=>{
  const tick=createCycles();
  assert.equal(tick(.1,[visitor('WELD','move')]).size,0);
  near(tick(.1,[visitor('WELD')]).get('WELD'),0);
  near(tick(.1,[visitor('WELD'),visitor('WELD')]).get('WELD'),.1);
  assert.equal(tick(6,[visitor('WELD')]).size,0);
  tick(.1,[]);
  near(tick(.1,[visitor('WELD')]).get('WELD'),0);
});
test('chat interruption leaves mechanical cycles running but stops the CAD view',()=>{
  const tick=createCycles();
  tick(0,Object.keys(durations).map(k=>visitor(k)));
  const timers=tick(1,[visitor('DRAWING','rising'),visitor('VACUUM','speaking')]);
  assert.ok(!timers.has('DRAWING'));
  for(const key of ['WELD','VACUUM','XRAY','COFFEE']) near(timers.get(key),1);
  assert.equal(tick(8,[]).size,0);
});
