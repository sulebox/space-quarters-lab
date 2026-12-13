import { smooth } from './labCycles.js';

// One clock for the operator, the pad lamps and the flight, in simulation seconds.
export const liftOff = 4.25;
const flightSeconds = 12.4;
export const touchdown = liftOff + flightSeconds;
export const rocketDuration = touchdown + 1.85;
export const rocketIntent = 'ロケット飛ばそっと';

export function rocketLine(t) {
  if (t < liftOff - 3) return rocketIntent;
  if (t < liftOff - 2) return '３';
  if (t < liftOff - 1) return '３、２';
  if (t < liftOff) return '３、２、１';
  if (t < liftOff + 1.6) return 'いっけー！';
  if (t < touchdown - 2.6) return '';
  if (t < touchdown) return '戻ってきた！';
  return 'おかえり！';
}

export function rocketPose(time) {
  const t = time - liftOff;
  // The two arcs meet high above the cutaway room. The last part of the
  // approach eases out over the same pad, with zero vertical speed at contact.
  const rise = smooth(0, 5.6, t);
  const fall = smooth(touchdown, liftOff + 5.6, time);
  const height = 80 * rise ** 1.5 * fall ** 1.8;
  const correction = smooth(5.6, 8, t) * smooth(11.7, 9, t);
  const throttle = smooth(-.25, .4, t) * smooth(4, 3, t)
    + smooth(8.7, 10.5, t) * smooth(touchdown, touchdown - .45, time);
  return {
    height, drift: .88 * correction, tilt: .054 * correction,
    folded: smooth(.7, 2.05, t) * smooth(11.48, 9.65, t),
    throttle, press: smooth(-.56, -.1, t) * smooth(.27, .03, t),
  };
}

// Walking to the console reserves the pad. Before lift-off,
// a direct question cancels the countdown. Once airborne the ship always
// completes its own flight, even when its operator has left to answer.
export function createRocketFlight() {
  let time = null, cooldown = 0;
  const assigned = u => u.actionType === 'ROCKET' && u.config.type === 'human';
  return {
    available(chars) {
      return time === null && cooldown === 0 && !chars.some(({userData: u}) =>
        assigned(u) && ['move','action'].includes(u.state));
    },
    update(dt, chars) {
      cooldown = Math.max(0, cooldown - dt);
      if (time !== null && time >= liftOff) {
        time += dt;
        if (time >= rocketDuration) {
          time = null;
          cooldown = 25;
        }
      } else {
        const operator = chars.find(({userData: u}) => assigned(u) && u.state === 'action');
        time = operator?.userData.timer ?? null;
      }
      return time;
    },
  };
}
