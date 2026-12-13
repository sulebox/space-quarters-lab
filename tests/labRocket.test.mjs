import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRocketFlight, liftOff, touchdown, rocketDuration, rocketOperatorDuration, rocketLine, rocketPose } from '../public/rocketFlight.js';
import { rocketPad, rocketStand, rocketButton, vacuumConsole, weldingStation } from '../public/labLayout.js';
import { createLabNavigation } from '../public/labNavigation.js';
import { createLabTalk } from '../public/labTalk.js';

const human = (name, actionType, x) => ({
  position: { x, z: 0 },
  userData: { name, state: 'move', config: { type: 'human' }, actionType, timer: 0 },
});

test('the console is reachable and both human and SQ paths avoid the platform and post', () => {
  const nav = createLabNavigation();
  for (const start of [weldingStation.approach, vacuumConsole, {x:-4.6,z:9.24}]) {
    const route = nav.findPath(start, rocketStand);
    assert.deepEqual(route.at(-1), rocketStand);
    route.forEach((p,i) => assert.ok(nav.isSegmentClear(i ? route[i-1] : start, p)));
  }
  for (const floor of [nav, createLabNavigation({radius:.65})]) {
    assert.equal(floor.isWalkable(rocketPad), false);
    assert.equal(floor.isWalkable(rocketButton), false);
  }
});

test('the walk to the pad keeps the launch line even if a colleague passes', () => {
  const talk = createLabTalk({canSee:()=>true, random:()=>0, chance:1});
  const onishi = human('onishi','ROCKET',0), guchi = human('guchi','XRAY',2);
  assert.equal(talk.walkingLine(onishi, 8, rocketLine(0)), 'ロケット飛ばそっと');
  assert.equal(talk.update(.1, {onishi,guchi}), undefined);
  assert.equal(onishi.userData.state, 'move');
});

test('countdown advances one beat per second before the button launches the ship', () => {
  assert.deepEqual([3,2,1,0].map(n => rocketLine(liftOff-n)), ['３','３、２','３、２、１','']);
  assert.equal(rocketPose(liftOff-1).press, 0);
  assert.equal(rocketPose(liftOff).press, 1);
  assert.equal(rocketPose(liftOff).height, 0);
  for (const t of [liftOff+.5, rocketOperatorDuration, touchdown-1, touchdown, rocketDuration]) {
    assert.equal(rocketLine(t), '');
  }
});

test('one ascent, one braking descent and exact contact on the starting pad', () => {
  let last = 0, descending = false, peak = 0;
  for (let t=liftOff+.01; t<touchdown; t+=.01) {
    const p = rocketPose(t);
    assert.ok(p.height > 0);
    if (p.height < last) descending = true;
    if (descending) assert.ok(p.height <= last);
    peak = Math.max(peak, p.height);
    last = p.height;
  }
  assert.ok(peak > 40 && descending);
  assert.equal(rocketPose(liftOff+4).folded, 1);
  const approach = rocketPose(touchdown-.6);
  assert.equal(approach.folded, 0);
  assert.ok(approach.throttle > 0 && approach.height < .2);
  assert.deepEqual(rocketPose(touchdown), rocketPose(0));
  assert.deepEqual(rocketPose(rocketDuration), rocketPose(0));
});

test('one operator reserves the pad and a question before launch cancels the countdown', () => {
  const flight = createRocketFlight(), operator = human('zawa','ROCKET',0);
  assert.equal(flight.available([operator]), false);
  Object.assign(operator.userData, {state:'action',timer:liftOff-.1});
  assert.equal(flight.update(.1,[operator]), liftOff-.1);
  operator.userData.state = 'speaking';
  assert.equal(flight.update(.1,[operator]), null);
  assert.equal(flight.available([operator]), true);
});

test('the operator walks away after a short look up and the pad stays reserved through return and cooldown', () => {
  const flight = createRocketFlight(), operator = human('kyon','ROCKET',0);
  Object.assign(operator.userData, {state:'action',timer:liftOff});
  assert.equal(flight.update(.1,[operator]), liftOff);
  assert.equal(flight.available([]), false);
  const watch = rocketOperatorDuration - liftOff;
  assert.ok(watch >= 2 && watch <= 4);
  Object.assign(operator.userData, {state:'move', actionType:'COFFEE', timer:0});
  const departure = flight.update(watch, [operator]);
  assert.equal(departure, rocketOperatorDuration);
  assert.ok(rocketPose(departure).height > 10);
  assert.equal(flight.available([operator]), false);
  const landed = flight.update(touchdown-departure, [operator]);
  assert.equal(landed, touchdown);
  assert.deepEqual(rocketPose(landed), rocketPose(0));
  assert.equal(flight.update(rocketDuration-touchdown, []), null);
  assert.equal(flight.available([]), false);
  flight.update(25, []);
  assert.equal(flight.available([]), true);
});
