import { clamp, smooth } from './labCycles.js';
import { deltaAngle } from './labMotion.js';

// A few ravens slip in through the welding-side service hatch, circle the lab
// for a while and leave the same way. Anyone they pass close to reacts; once a
// bird has flown off for a while, the next close pass startles them again.

// The welding curtain covers the hatch's rear half, so use the open front part.
export const ravenDoor = {
  inside: { x:-11.72, y:2.15, z:-2.85 },   // dark opening behind the panel
  porch:  { x:-10.15, y:2.95, z:-2.3 },    // first point clear of the curtain
};
// Waypoints stay well inside the walls; the steering keeps a margin beyond.
const sky = { xMin:-8.8, xMax:9.2, zMin:-4.9, zMax:9.6, yMin:3.35, yMax:4.05 };
const fence = { xMin:-10.9, xMax:11.1, zMin:-6.7, zMax:11.2 };
const doorSeconds = .95;

export const ravenLines = {
  onishi: [
    'うわ、カラス入ってきた！いらっしゃ〜い',
    'カラスやん！一緒に乾杯しよか！',
    'お、黒スーツの新入社員や〜！',
    'うわっカラス！ノリええやん〜',
    'カラスもパーティー来たんか！',
    'え、カラス？今日なんの日や！',
  ],
  guchi: [
    'うわ、カラス入ってきた！おやつ隠そ',
    'カラスだ…お弁当ねらってる？',
    'あのカラス、X線で骨見てみたい',
    'うわっカラス！肉まんはあげないよ',
    'カラスもお腹すいてるのかなあ',
  ],
  zawa: [
    'あ、カラス入ってきた…新人さんかな',
    'カラスさん、溶接の見学ですか？',
    'うわ、カラス。…ドア閉めたっけ',
    'カラスって真空でも飛べるのかな',
    'あのカラス、さっきも会った気がする',
  ],
  kyon: [
    'うわ、カラス入ってきた！速っ',
    'カラスの胸筋、仕上がってるな…',
    'あのホバリング、姿勢制御どうなってんだ',
    'うわっカラス！動画撮って解析したい',
    '今の旋回、ゲイン高めだな',
  ],
  sq: [
    '飛行物体ヲ検知…ブイン',
    'カラス 一羽 カウント…ブイン',
    '鳥類ノ侵入ヲ確認…ブイン',
    '羽バタキ周波数 計測中…ブイン',
    'カラス ト 並走中…ブイン',
  ],
};

const gap = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
const reactSeconds = 3.4;
// After a reaction, a bird has to fly off and some time has to pass before
// the same person is startled again.
const rearmDistance = 3.4, rearmSeconds = 9;

// Shuffle each person's lines and deal them out; reshuffle when they run out,
// never starting a new round with the line that was just used.
function makeDeck(items, random) {
  let deck = [], last;
  return () => {
    if (!deck.length) deck = items.slice();
    let i = Math.floor(random()*deck.length);
    if (deck[i] === last && deck.length > 1) i = (i+1) % deck.length;
    last = deck.splice(i,1)[0];
    return last;
  };
}

// Anyone whose bubble is free and who could plausibly look up.
function canReact(c) {
  const u = c.userData;
  if (!ravenLines[u.name] || u.haunt != null || u.toiletStage) return false;
  if (['talking','speaking','rising','move_wait'].includes(u.state)) return false;
  return u.actionType !== 'ROCKET';
}

export function createRavenVisit({ random=Math.random, preview=false, count, onThought=()=>{},
  claimDoor=()=>true, releaseDoor=()=>{}, total=3 }={}) {
  const s = { phase:'away', open:0, birds:[] };
  for (let i=0;i<total;i++) s.birds.push({ id:i, phase:'hidden', fade:0, x:ravenDoor.inside.x,
    y:ravenDoor.inside.y, z:ravenDoor.inside.z, yaw:Math.PI/2, pitch:0, bank:0, flap:1, speed:0 });
  const reactions = new Map(), buzzed = new Map(), startled = new Map();
  const decks = new Map(Object.entries(ravenLines).map(([name, lines]) => [name, makeDeck(lines, random)]));
  let elapsed=0, wait=preview ? 1 : 40+random()*25, stay=0, cooldown=0, clock=0;

  const pick = items => items[Math.floor(random()*items.length)];
  const aloft = b => b.phase==='roam' || b.phase==='home';

  function waypoint(b, chars) {
    b.leg=0;
    // Often swoop over somebody's head; otherwise drift around the room.
    const people = chars.filter(c => c.userData.config.type==='human' && (buzzed.get(c) ?? -99) < clock-5);
    if (people.length && random() < .5) {
      const c = pick(people);
      buzzed.set(c, clock);
      b.target = { x:c.position.x, y:3.3+.12*b.id, z:c.position.z, person:c };
      return;
    }
    b.target = {
      x: sky.xMin+(sky.xMax-sky.xMin)*random(),
      y: sky.yMin+(sky.yMax-sky.yMin)*random(),
      z: sky.zMin+(sky.zMax-sky.zMin)*random(),
    };
  }

  function launch(chars) {
    const n = count ?? (preview ? total : 2+Math.floor(random()*(total-1)));
    const order = s.birds.slice().sort(() => random()-.5).slice(0,n);
    order.forEach((b,i) => {
      Object.assign(b, { phase:'queued', delay:.55+i*.75, fade:0, ...ravenDoor.inside,
        yaw:Math.PI/2, pitch:0, bank:0, flap:1, speed:0, glide:1+random()*2 });
    });
    startled.clear();
    buzzed.clear();
    stay = preview ? 24 : 22+random()*10;
    s.phase='visit';
    elapsed=0;
  }

  // Scripted curves through the opening: in to the porch, or from wherever
  // the bird is, past the porch and back into the dark.
  function path(b, a, c, z, seconds) {
    b.path = { a:{ x:a.x, y:a.y, z:a.z }, c, z, seconds };
    b.t = 0;
  }
  function doorway(b, inbound) {
    const { a, c, z, seconds } = b.path, u = smooth(0, seconds, b.t), v = 1-u;
    const at = k => v*v*a[k]+2*v*u*c[k]+u*u*z[k];
    const tangent = k => 2*v*(c[k]-a[k])+2*u*(z[k]-c[k]);
    b.x = at('x'); b.y = at('y'); b.z = at('z');
    const dx = tangent('x'), dz = tangent('z');
    if (Math.hypot(dx,dz) > 1e-4) b.yaw = Math.atan2(dx, dz);
    b.pitch = -Math.atan2(tangent('y'), Math.hypot(dx,dz));
    b.bank *= .9;
    b.flap = 1.35;
    b.fade = inbound ? smooth(0,.4,b.t) : smooth(seconds,seconds-.4,b.t);
  }

  function fly(b, dt, chars) {
    const t = b.target;
    b.leg += dt;
    if (t.person) {
      if (!chars.includes(t.person)) b.target = null;
      else { t.x = t.person.position.x; t.z = t.person.position.z; }
    }
    // Look ahead: if this heading leaves the room, turn hard for the middle.
    const ahead = { x:b.x+Math.sin(b.yaw)*1.9, z:b.z+Math.cos(b.yaw)*1.9 };
    const outside = ahead.x<fence.xMin || ahead.x>fence.xMax || ahead.z<fence.zMin || ahead.z>fence.zMax;
    const aim = outside ? { x:0, z:2.4 } : b.target ?? { x:0, z:2.4 };
    let want = deltaAngle(b.yaw, Math.atan2(aim.x-b.x, aim.z-b.z));
    // Keep clear of the other birds.
    for (const o of s.birds) {
      if (o===b || !aloft(o)) continue;
      const d = Math.hypot(o.x-b.x, o.z-b.z);
      if (d < 1.4) want -= Math.sign(deltaAngle(b.yaw, Math.atan2(o.x-b.x, o.z-b.z)) || 1)*.6*(1.4-d);
    }
    const rate = outside ? 3.1 : 2.3;
    const steer = clamp(want, -rate*dt, rate*dt);
    b.yaw += steer;
    b.bank += (clamp(-steer/dt*.32, -.7, .7)-b.bank)*(1-Math.exp(-5*dt));

    // Alternate a few wingbeats with a short glide; glide slowly downhill.
    b.glide -= dt;
    if (b.glide <= 0) {
      b.gliding = !b.gliding;
      b.glide = b.gliding ? .9+random()*1.3 : 1.2+random()*2;
    }
    const ty = (b.target?.y ?? 3.7) - (b.gliding ? .18 : 0);
    const vy = clamp((ty-b.y)*1.6, -.9, .9);
    b.y += vy*dt;
    b.pitch += (-Math.atan2(vy, 3)-b.pitch)*(1-Math.exp(-4*dt));
    const cruise = (b.gliding ? 2.75 : 3.15) + .15*b.id;
    b.speed += (cruise-b.speed)*(1-Math.exp(-2*dt));
    b.flap = b.gliding ? 0 : vy > .25 ? 1.4 : 1;
    b.x += Math.sin(b.yaw)*b.speed*dt;
    b.z += Math.cos(b.yaw)*b.speed*dt;
    b.x = clamp(b.x, fence.xMin-.4, fence.xMax+.4);
    b.z = clamp(b.z, fence.zMin-.4, fence.zMax+.4);
    return b.target ? Math.hypot(b.target.x-b.x, b.target.z-b.z) : 0;
  }

  // One reaction per person per visit, spaced out so lines don't pile up.
  function react(dt, chars) {
    cooldown -= dt;
    for (const [c, r] of reactions) {
      r.left -= dt;
      const bird = s.birds.filter(aloft).sort((a,b) => gap(a,c.position)-gap(b,c.position))[0];
      if (bird) { r.x = bird.x; r.z = bird.z; }
      const weight = smooth(reactSeconds, reactSeconds-.3, r.left)*smooth(0, .7, r.left);
      c.userData.gaze = { x:r.x, z:r.z, weight };
      if (r.left <= 0 || !chars.includes(c)) {
        delete c.userData.gaze;
        if (c.userData.bubble?.textContent === r.line) onThought(c, r.previous);
        reactions.delete(c);
      }
    }
    // Re-arm anyone the birds have left alone for a while.
    for (const [c, mark] of startled) {
      const near = s.birds.some(b => aloft(b) && gap(b, c.position) < rearmDistance);
      if (near) mark.clear = clock;
      if (!reactions.has(c) && clock-mark.at > rearmSeconds && clock-mark.clear > 1.5) startled.delete(c);
    }
    if (cooldown > 0) return;
    for (const c of chars) {
      if (startled.has(c) || reactions.has(c) || !canReact(c)) continue;
      const bird = s.birds.find(b => aloft(b) && gap(b, c.position) < 2.1);
      if (!bird) continue;
      const line = decks.get(c.userData.name)();
      startled.set(c, { at:clock, clear:clock });
      reactions.set(c, { line, previous:c.userData.bubble?.textContent ?? '', left:reactSeconds, x:bird.x, z:bird.z });
      onThought(c, line);
      cooldown = .9;
      return;
    }
  }

  function update(dt, chars) {
    clock += dt;
    elapsed += dt;
    if (s.phase === 'away') {
      const ready = elapsed >= wait && chars.some(c => c.userData.config.type==='human');
      if (!ready || !claimDoor()) {
        // Someone else is using the hatch: try again shortly.
        if (ready) wait = elapsed+3;
        react(dt, chars);
        return s;
      }
      launch(chars);
    }

    let doorNeeded = false;
    const { inside, porch } = ravenDoor;
    for (const b of s.birds) {
      if (b.phase === 'queued') {
        doorNeeded = true;
        b.delay -= dt;
        if (b.delay <= 0 && s.open > .8) {
          b.phase = 'enter';
          path(b, inside, { x:(inside.x+porch.x)/2, y:inside.y+.1, z:inside.z+.12 }, porch, doorSeconds);
        }
      } else if (b.phase === 'enter' || b.phase === 'exit') {
        doorNeeded = true;
        b.t += dt;
        doorway(b, b.phase === 'enter');
        if (b.t >= b.path.seconds) {
          if (b.phase === 'enter') { b.phase='roam'; b.speed=3; waypoint(b, chars); }
          else { b.phase='hidden'; b.fade=0; }
        }
      } else if (b.phase === 'roam') {
        const d = fly(b, dt, chars);
        if (elapsed > stay+.9*b.id) {
          b.phase = 'home';
          b.target = { ...porch };
        } else if (d < 1 || b.leg > 7 || !b.target) waypoint(b, chars);
      } else if (b.phase === 'home') {
        const d = fly(b, dt, chars);
        if (d < 5.5) doorNeeded = true;
        // Close enough and roughly facing the wall: glide in through the porch.
        const facing = Math.abs(deltaAngle(b.yaw, Math.atan2(porch.x-b.x, porch.z-b.z))) < 1.2;
        if (d < 2.6 && facing && s.open > .8) {
          b.phase = 'exit';
          path(b, b, porch, inside, .35+(d+1.65)/3.1);
        }
      }
    }

    s.open = clamp(s.open + (doorNeeded ? 1 : -1)*dt/.65, 0, 1);
    react(dt, chars);
    if (s.birds.every(b => b.phase === 'hidden') && s.open === 0) {
      releaseDoor();
      preview = false;
      wait = 80+random()*60;
      elapsed = 0;
      s.phase = 'away';
    }
    return s;
  }
  return { update };
}
