import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gait,soleOffset,chairPosition,turn,deltaAngle,attention,nextSpeed} from '../public/labMotion.js';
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
test('walkers ease into movement and slow down at an arrival',()=>{
  assert.ok(nextSpeed(0,5,1/60)<.1);
  assert.ok(nextSpeed(1.8,.15,.1)<1.8);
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
