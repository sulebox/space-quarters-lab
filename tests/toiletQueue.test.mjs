import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createToiletQueue, createToiletMotion, restroom, toiletPose } from '../public/toiletQueue.js';
import { createLabNavigation } from '../public/labNavigation.js';
import { LAB_OBSTACLES } from '../public/labLayout.js';
import { walkSpeed } from '../public/labMotion.js';

class Vector {
  constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); }
  clone() { return new Vector(this.x, this.y, this.z); }
}
function setup() {
  const people = ['A', 'B', 'C', 'D'].map(name => ({
    position: new Vector(), userData: { name, state: 'idle' },
  }));
  const queue = createToiletQueue({
    usePosition: new Vector(10, 0, 7), entryPosition: new Vector(8, 0, 7.3),
    exitPosition: new Vector(7.2, 0, 7.8), waitPosition: new Vector(7, 0, 6.7),
  });
  const use = char => {
    assert.equal(queue.arrive(char), 'entering');
    assert.equal(queue.arrive(char), 'using');
  };
  const leave = char => {
    assert.ok(queue.finish(char));
    assert.equal(queue.arrive(char), 'finished');
    char.userData.state = 'idle';
    char.userData.actionType = 'IDLE';
  };
  const slots = () => people.filter(c => c.userData.actionType === 'TOILET_WAIT').map(c => c.userData.targetPos.x);
  return { queue, people, use, leave, slots };
}

test('turnover reflows the remaining line before a new arrival is added', () => {
  const { queue, people: [a,b,c], use, leave, slots } = setup();
  [a,b,c].forEach(queue.request);
  use(a); leave(a);
  queue.request(a);
  assert.equal(b.userData.toiletStage, 'enter');
  assert.equal(c.userData.targetPos.x, 7);
  assert.equal(a.userData.targetPos.x, 5.7);
  assert.equal(new Set(slots()).size, slots().length);
});

test('one owner and FIFO order persist through entry, use and exit', () => {
  const { queue, people, use, leave } = setup();
  people.forEach(queue.request);
  for (let i = 0; i < people.length; i++) {
    const char = people[i];
    assert.equal(char.userData.toiletStage, 'enter');
    use(char);
    assert.equal(people.filter(c => c.userData.toiletStage === 'use').length, 1);
    assert.ok(queue.finish(char));
    if (people[i + 1]) assert.equal(people[i + 1].userData.toiletStage, 'queue');
    assert.equal(queue.arrive(char), 'finished');
    char.userData.state = 'idle'; char.userData.actionType = 'IDLE';
  }
});

test('duplicate requests never create duplicate queue entries', () => {
  const { queue, people: [a,b,c], use, leave } = setup();
  queue.request(a); queue.request(b); queue.request(b); queue.request(a); queue.request(c);
  use(a); leave(a); use(b); leave(b);
  assert.equal(c.userData.toiletStage, 'enter');
  assert.equal(b.userData.toiletStage, undefined);
});

test('chat interruption releases the current reservation immediately', () => {
  const { queue, people: [a,b], use } = setup();
  queue.request(a); queue.request(b); use(a);
  queue.cancel(a); a.userData.state = 'speaking'; queue.update();
  assert.equal(a.userData.toiletStage, undefined);
  assert.equal(a.userData.state, 'speaking');
  assert.equal(b.userData.toiletStage, 'enter');
});

test('an interrupted queue member is removed and the next person moves forward', () => {
  const { queue, people: [a,b,c,d] } = setup();
  [a,b,c,d].forEach(queue.request);
  queue.cancel(c); c.userData.state = 'speaking';
  assert.equal(b.userData.targetPos.x, 7);
  assert.equal(d.userData.targetPos.x, 5.7);
  assert.equal(c.userData.toiletStage, undefined);
});

test('unexpected state changes cannot strand an owner or head of the line', () => {
  const { queue, people: [a,b,c] } = setup();
  [a,b,c].forEach(queue.request);
  a.userData.state = 'speaking'; b.userData.state = 'speaking'; queue.update();
  assert.equal(a.userData.toiletStage, undefined);
  assert.equal(b.userData.toiletStage, undefined);
  assert.equal(c.userData.toiletStage, 'enter');
});

test('hundreds of turnovers keep every waiting slot unique', () => {
  const { queue, people, use, leave, slots } = setup();
  people.forEach(queue.request);
  for (let turn = 0; turn < 300; turn++) {
    const char = people[turn % people.length];
    assert.equal(char.userData.toiletStage, 'enter');
    use(char); leave(char); queue.request(char); queue.update();
    assert.equal(new Set(slots()).size, 3);
    assert.equal(people.filter(c => c.userData.toiletStage === 'enter').length, 1);
  }
});

test('only the occupant can cross the track, with time for the panels to retract', () => {
  const obstacles = [...LAB_OBSTACLES, restroom.enclosure];
  const cabin = createLabNavigation();
  const {entry,exit,wait,bowl,standingZ} = restroom;
  const destination = {x:bowl.x,z:standingZ};
  for (const radius of [.45,.65]) {
    const outside = createLabNavigation({obstacles,radius});
    assert.ok([entry,exit,wait].every(outside.isWalkable));
    assert.ok(!outside.isWalkable(destination));
    assert.ok(!outside.isSegmentClear(entry,destination));
  }
  assert.ok(cabin.isWalkable(destination));
  for (const fps of [10,30,60,120]) {
    const advance = createToiletMotion();
    const u = {state:'move',toiletStage:'use',targetPos:destination};
    const char = {userData:u,position:{...entry}};
    for (const target of [destination,exit]) {
      u.targetPos = target;
      let arrived = false;
      for (let frame=0;frame<fps*4 && !arrived;frame++) {
        const {open} = advance(1/fps,[char]);
        const step = cabin.step(char,walkSpeed/fps);
        assert.ok(!step.blocked);
        if (char.position.x >= restroom.enclosure.xMin-.45) assert.equal(open,1);
        arrived = step.arrived;
      }
      assert.ok(arrived);
      u.toiletStage = 'exit';
    }
  }
});

test('a closed door precedes lifting, the seat stays up through use and lowers before exit', () => {
  for (const fps of [10,30,60,120]) {
    const advance = createToiletMotion();
    const u = {state:'move',toiletStage:'use'};
    const people = [{userData:{state:'waiting',toiletStage:'queue'}},{userData:u}];
    for (let i=0;i<fps;i++) advance(1/fps,people);
    u.state = 'action';
    let previous = 0, raising = false, using = false, lowering = false;
    for (let i=0;i<=fps*restroom.duration;i++) {
      u.timer = i/fps;
      const pose = toiletPose(u.timer);
      const {open,angle,occupied} = advance(1/fps,people);
      assert.ok(occupied);
      assert.equal(angle,pose.angle);
      if (angle > 0) assert.equal(open,0);
      if (angle > previous) { assert.ok(!using); raising = true; }
      if (pose.using) { assert.equal(angle,restroom.raised); assert.ok(raising); using = true; }
      if (angle < previous) { assert.ok(using); lowering = true; }
      previous = angle;
    }
    assert.ok(lowering);
    assert.equal(previous,0);
    u.toiletStage='exit'; u.state='move';
    assert.equal(advance(1/fps,people).open,1);
    people.pop();
    for (let i=0;i<fps;i++) advance(1/fps,people);
    assert.deepEqual(advance(1/fps,people),{open:0,occupied:false,angle:0});
  }
});

test('the grip follows a rigid arc around the rear hinge in both directions', () => {
  for (let t=1.05;t<=1.86;t+=.01) {
    const {grip,reach,angle} = toiletPose(t);
    const reverse = toiletPose(restroom.duration-t);
    assert.ok(Math.abs(reverse.angle-angle)<1e-9);
    assert.equal(reach,1);
    assert.ok(Math.abs(Math.hypot(grip.y-restroom.hinge.y,grip.z-restroom.hinge.z)-.666)<1e-9);
    assert.ok(grip.z>6.575,'seat clears the tank');
  }
});

test('chat while inside keeps the door reserved through exit and releases exactly once', () => {
  const {queue,people:[a,b],use} = setup();
  queue.request(a); queue.request(b);
  assert.equal(queue.deferChat(b),false);
  use(a);
  assert.equal(queue.deferChat(a),true);
  queue.update();
  assert.equal(b.userData.toiletStage,'queue');
  assert.ok(queue.finish(a));
  assert.equal(queue.deferChat(a),true);
  assert.equal(b.userData.toiletStage,'queue');
  assert.equal(queue.arrive(a),'speaking');
  assert.equal(a.userData.state,'speaking');
  assert.equal(a.userData.chatAfterExit,undefined);
  assert.equal(b.userData.toiletStage,'enter');
});
