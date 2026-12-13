import { dialogues, walkingThoughts } from './labDialogues.js';

export const nicknames = { onishi: 'おにく', guchi: 'グッチ', kyon: 'きょんきょん', zawa: 'ざぁさん', sq: 'SQ' };

export function responderFor(message) {
  const text = message.normalize('NFKC').toLowerCase();
  // An explicit nickname takes precedence over a topic, e.g. "グッチ、溶接って？".
  for (const [id, name] of Object.entries(nicknames)) {
    if (id !== 'sq' && text.includes(name)) return id;
  }
  if (/社長|経営/.test(text)) return 'onishi';
  if (/x線|レントゲン/.test(text)) return 'guchi';
  if (/筋トレ|筋肉|制御|ウェブ|web/.test(text)) return 'kyon';
  if (text.includes('溶接') && !text.includes('space quarters')) return 'zawa';
  return 'sq';
}

const canStop = ({userData: u}) => u.config.type === 'human' && u.state === 'move'
  && u.haunt == null && !u.toiletStage && u.actionType !== 'SWIM' && u.actionType !== 'ROCKET';

// Draw without replacement. Also avoid a repeat across the deck boundary.
function makeDraw(items, random) {
  let deck = [], last;
  return () => {
    if (!deck.length) deck = items.slice();
    let i = Math.floor(random() * deck.length);
    if (deck[i] === last) i = (i + 1) % deck.length;
    last = deck.splice(i, 1)[0];
    return last;
  };
}

export function createLabTalk({ canSee, random = Math.random, chance = .55, preview = false }) {
  const pairs = dialogues.map(({ names, scenes }) => ({
    names, draw: makeDraw(scenes, random), near: false, ready: 0,
  }));
  const thoughts = new Map(Object.entries(walkingThoughts).map(([id, lines]) => [id, makeDraw(lines, random)]));
  let featured = preview ? pairs[Math.floor(random() * pairs.length)] : null;
  let now = 0, ready = 0, active = null;

  // Choose once on departure. Keep destination hints on short trips.
  function walkingLine(char, seconds, fallback) {
    const draw = thoughts.get(char.userData.name);
    if (!draw || !canStop(char) || seconds < 2 || random() >= .5) return fallback;
    return draw();
  }

  function finish() {
    if (!active) return;
    for (const {userData: u} of active.actors) {
      // Never overwrite a newer task or a reply to the visitor.
      if (u.state === 'talking') u.state = 'move';
    }
    active.pair.ready = now + 45;
    ready = now + 8;
    active = null;
  }

  function advance() {
    const { actors, scene, index } = active;
    const text = scene.lines[index];
    active.left += Math.max(2.1, 1.1 + text.length * .105);
    active.line = { speaker: actors[index % 2], listener: actors[1 - index % 2], text };
  }

  function update(dt, chars, busy = false) {
    now += dt;
    if (active) {
      if (busy || active.actors.some(c => c.userData.state !== 'talking' || chars[c.userData.name] !== c)) {
        finish();
      } else {
        active.left -= dt;
        if (active.left <= 0) {
          if (++active.index < active.scene.lines.length) advance();
          else finish();
        }
      }
    }

    for (const pair of pairs) {
      if (featured && pair !== featured) continue;
      const a = chars[pair.names[0]], b = chars[pair.names[1]];
      if (!a || !b) continue;
      const gap = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
      // Hysteresis: a missed encounter must end before there's another roll.
      if (gap > 3.4) pair.near = false;
      if (pair.near || gap > 2.55 || !canStop(a) || !canStop(b)) continue;
      if (!canSee(a.position, b.position)) continue;
      pair.near = true;
      if (gap < 1.15 || busy || active || now < ready || now < pair.ready) continue;
      if (!featured && random() >= chance) continue;
      featured = null;
      const scene = pair.draw();
      const actors = scene.first === a.userData.name ? [a, b] : [b, a];
      for (const c of actors) c.userData.state = 'talking';
      active = { pair, actors, scene, index: 0, left: .2 };
      advance();
    }
    return active?.line;
  }

  return {
    update,
    walkingLine,
    interrupt() { featured = null; finish(); },
    get previewPair() { return featured?.names; },
  };
}
