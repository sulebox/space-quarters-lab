import { clamp, smooth } from './labCycles.js';

// Coordinates are shared by the queue, the porcelain, the hinge and the hand.
// Leave space outside the track for a full stride while the panels open.
export const restroom = {
  bowl: {x:9.11, z:7.04},
  hinge: {y:.97, z:6.665},
  entry: {x:6.60, z:7.46}, exit: {x:6.90, z:7.86}, wait: {x:6.5, z:6.22},
  floor: .06, standingZ: 8.04, duration: 6.8, useStart: 2.32, raised: 1.60,
  trackStart: 6.4, leafWidth: 1.26,
  enclosure: {xMin:7.82, xMax:12, zMin:5.8, zMax:10.23},
};

// The height and depth of the grip follow the same arc as the front of
// the ring. Reverse the reach after the pause for a gentle return.
export function toiletPose(seconds) {
  const t = Math.min(seconds, restroom.duration - seconds);
  const reach = smooth(.34,1.05,t) * smooth(restroom.useStart,1.86,t);
  const angle = restroom.raised * smooth(1.05,1.86,t);
  const using = t >= restroom.useStart;
  const lean = smooth(.18,.48,t), pause = smooth(2.24,2.65,t);
  return {reach, angle, using, lean, pause, grip: {
    x:restroom.bowl.x+.20,
    y:restroom.hinge.y+.666*Math.sin(angle),
    z:restroom.hinge.z+.666*Math.cos(angle),
  }};
}

// Only the owner has the use / exit stages. A waiting visitor cannot open
// the panels. Drive the slide with the simulation clock, including on cancel.
export function createToiletMotion() {
  let slide = 0;
  return (dt, characters) => {
    const u = characters.find(c => ['use','exit'].includes(c.userData.toiletStage))?.userData;
    const inside = u?.toiletStage === 'use' && u.state === 'action';
    const opening = u && (!inside || u.timer >= restroom.duration - .55);
    slide = clamp(slide + (opening ? 1 : -1)*dt/.40);
    return {
      open: smooth(0,1,slide),
      occupied: !!u,
      angle: inside && slide === 0 ? toiletPose(u.timer).angle : 0,
    };
  };
}

// FIFO ownership and queue spacing live together so an interrupted action or
// a new arrival cannot leave an abandoned reservation or overlapping slots.
// Positions use the same cloneable vectors as the existing movement system.
export function createToiletQueue({
  usePosition, entryPosition, exitPosition, waitPosition, spacing = 1.3,
  onMessage = () => {}, onIdle = () => {},
}) {
  const queue = [];
  let owner = null;

  function move(char, target, action, state = 'move') {
    char.userData.targetPos = target.clone();
    char.userData.actionType = action;
    char.userData.state = state;
    char.userData.timer = 0;
  }

  function reflow() {
    queue.forEach((char, index) => {
      const target = waitPosition.clone();
      target.x -= index * spacing;
      const previous = char.userData.targetPos;
      if (!previous || previous.x !== target.x || previous.z !== target.z) {
        move(char, target, 'TOILET_WAIT', 'move_wait');
      }
    });
  }

  function promote() {
    if (owner || queue.length === 0) return;
    owner = queue.shift();
    owner.userData.toiletStage = 'enter';
    move(owner, entryPosition, 'TOILET');
    onMessage(owner, 'トイレ行こっと');
    reflow();
  }

  function request(char) {
    if (owner === char || queue.includes(char)) return;
    char.position.y = 0;
    char.userData.actionType = 'TOILET_WAIT';
    char.userData.state = 'move_wait';
    char.userData.toiletStage = 'queue';
    // Force a fresh slot, even if the previous activity happened to end here.
    char.userData.targetPos = null;
    queue.push(char);
    reflow();
    onMessage(char, 'トイレ空くの待ってる...');
    promote();
  }

  function cancel(char) {
    let changed = false;
    if (owner === char) { owner = null; changed = true; }
    const index = queue.indexOf(char);
    if (index !== -1) { queue.splice(index, 1); changed = true; }
    if (!changed) return;
    delete char.userData.toiletStage;
    delete char.userData.chatAfterExit;
    reflow();
    promote();
  }

  function update() {
    // Also recover if an activity is interrupted outside the chat handler.
    if (owner) {
      const { state, actionType } = owner.userData;
      const valid = (actionType === 'TOILET' && (state === 'move' || state === 'action'))
        || (actionType === 'TOILET_EXIT' && state === 'move');
      if (!valid) {
        delete owner.userData.toiletStage;
        delete owner.userData.chatAfterExit;
        owner = null;
      }
    }
    for (let i = queue.length - 1; i >= 0; i--) {
      const { state, actionType } = queue[i].userData;
      if (actionType !== 'TOILET_WAIT' || (state !== 'waiting' && state !== 'move_wait')) {
        delete queue[i].userData.toiletStage;
        queue.splice(i, 1);
      }
    }
    reflow();
    promote();
  }

  function arrive(char) {
    const ud = char.userData;
    if (owner === char) {
      if (ud.toiletStage === 'enter') {
        ud.toiletStage = 'use';
        move(char, usePosition, 'TOILET');
        return 'entering';
      }
      if (ud.toiletStage === 'use') {
        ud.state = 'action';
        ud.timer = 0;
        onIdle(char);
        if (!ud.chatAfterExit) onMessage(char, '');
        return 'using';
      }
      if (ud.toiletStage === 'exit') {
        // Hold the reservation until the previous user has cleared the doorway.
        const chat = ud.chatAfterExit;
        cancel(char);
        if (chat) {
          ud.state = 'speaking';
          ud.timer = 0;
          onIdle(char);
          return 'speaking';
        }
        return 'finished';
      }
    } else if (queue.includes(char)) {
      ud.state = 'waiting';
      onIdle(char);
      onMessage(char, '順番待ち中...');
      return 'waiting';
    }
    return null;
  }

  function finish(char) {
    if (owner !== char || char.userData.toiletStage !== 'use') return false;
    char.userData.toiletStage = 'exit';
    move(char, exitPosition, 'TOILET_EXIT');
    if (!char.userData.chatAfterExit) onMessage(char, 'すっきり！');
    return true;
  }

  // Chat text is shown immediately. Finish the physical exit before the
  // next visitor can enter, even when a reply arrives mid-lift.
  function deferChat(char) {
    if (char !== owner || !['use','exit'].includes(char.userData.toiletStage)) return false;
    char.userData.chatAfterExit = true;
    return true;
  }

  return { request, cancel, update, arrive, finish, deferChat };
}
