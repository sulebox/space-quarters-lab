import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dialogues, walkingThoughts } from '../public/labDialogues.js';
import { createLabTalk, nicknames, responderFor } from '../public/labTalk.js';

const actor = (name, x) => ({
  position: { x, z: 0 },
  userData: {
    name, config: { type: 'human' }, state: 'move', actionType: 'COFFEE',
    targetPos: { x: 5, z: 4 }, timer: 2,
  },
});
const walkers = () => ({ onishi: actor('onishi', 0), guchi: actor('guchi', 2.4) });
const talk = (options = {}) => createLabTalk({ canSee: () => true, random: () => 0, ...options });
const formalEnding = /(?:です|でした|ます|ません|ました|ましょう|ください)(?:よね|ね|よ|か|な|が|けど)?(?:[。！？…、 ]|$)/;

test('six human pairs have 20 distinct short exchanges each with both speakers initiating', () => {
  const ids = ['onishi', 'zawa', 'kyon', 'guchi'];
  const keys = new Set(), scripts = new Set();
  for (const { names, scenes } of dialogues) {
    assert.equal(new Set(names).size, 2);
    keys.add([...names].sort().join('-'));
    assert.equal(scenes.length, 20);
    for (const id of names) {
      assert.ok(ids.includes(id));
      assert.equal(scenes.filter(s => s.first === id).length, 10);
    }
    for (const { lines } of scenes) {
      assert.ok(lines.length >= 2 && lines.length <= 4);
      assert.ok(lines.every(s => s.trim() && s.length <= 26));
      for (const line of lines) assert.doesNotMatch(line, formalEnding);
      scripts.add(lines.join('|'));
    }
  }
  assert.equal(keys.size, 6);
  assert.equal(scripts.size, 120);
});

test('each walker has 30 short casual thoughts, drawn independently without repeats', () => {
  const session = talk();
  const perWalker = 30;
  const crew = ['onishi', 'guchi', 'kyon', 'zawa'].map(id => actor(id, 0));
  const seen = new Set();
  for (let round = 0; round < perWalker; round++) {
    for (const char of crew) {
      const lines = walkingThoughts[char.userData.name];
      assert.equal(lines.length, perWalker);
      const line = session.walkingLine(char, 3, '移動中');
      assert.ok(lines.includes(line) && line.trim() && line.length <= 16);
      assert.doesNotMatch(line, formalEnding);
      seen.add(line);
    }
  }
  assert.equal(seen.size, perWalker * crew.length);
});

test('short trips and special actions keep their own messages and leave the deck alone', () => {
  const session = talk(), fallback = 'コーヒー休憩しよっと';
  const char = actor('guchi', 0);
  for (const patch of [{name:'sq'}, {state:'talking'}, {state:'speaking'}, {state:'action'},
    {toiletStage:'enter'}, {actionType:'SWIM'}]) {
    const other = actor('guchi', 0);
    Object.assign(other.userData, patch);
    assert.equal(session.walkingLine(other, 5, fallback), fallback);
  }
  assert.equal(session.walkingLine(char, 1.9, fallback), fallback);
  assert.equal(talk({ random: () => .8 }).walkingLine(char, 5, fallback), fallback);
  assert.equal(session.walkingLine(char, 2, fallback), walkingThoughts.guchi[0]);
});

test('a nickname overrides topics, including normalized X-ray and Web questions', () => {
  for (const [id, name] of Object.entries(nicknames)) {
    if (id !== 'sq') assert.equal(responderFor(name + '、社長と溶接と筋トレの話をして'), id);
  }
  assert.equal(responderFor('Ｘ線検査'), 'guchi');
  assert.equal(responderFor('溶接機'), 'zawa');
  assert.equal(responderFor('制御とWeb'), 'kyon');
  assert.equal(responderFor('社長、元気？'), 'onishi');
  assert.equal(responderFor('こんにちは'), 'sq');
});

test('one roll per encounter, independent of frame rate and jitter near the threshold', () => {
  for (const fps of [10, 30, 60, 120]) {
    const chars = walkers();
    let calls = 0;
    const session = talk({ random: () => ++calls === 1 ? .95 : 0 });
    for (let i = 0; i < fps * 6; i++) {
      chars.guchi.position.x = i % 2 ? 2.7 : 2.4;
      assert.equal(session.update(1 / fps, chars), undefined);
    }
    assert.equal(calls, 1);
    assert.equal(chars.guchi.userData.state, 'move');
    chars.guchi.position.x = 4;
    session.update(.05, chars);
    chars.guchi.position.x = 2.4;
    assert.ok(session.update(.05, chars));
  }
});

test('no scenes through walls or with equipment operators, swimmers, queue members or SQ', () => {
  const chars = walkers();
  assert.equal(talk({canSee: () => false}).update(.1, chars), undefined);
  for (const patch of [{state:'speaking'}, {state:'action'}, {state:'rising'}, {state:'waiting'},
    {toiletStage:'enter'}, {toiletStage:'exit'}, {actionType:'SWIM'}, {config:{type:'robot'}}]) {
    const c = walkers();
    Object.assign(c.guchi.userData, patch);
    assert.equal(talk().update(.1, c), undefined);
  }
  assert.equal(talk().update(.1, {sq:actor('sq',0), guchi:chars.guchi}), undefined);
  assert.equal(talk().update(.1, chars, true), undefined);
});

test('actors alternate, finish their scene and retain their route without drawing a repeat', () => {
  const chars = walkers(), session = talk(), openings = [];
  const destinations = Object.values(chars).map(c => c.userData.targetPos);
  for (let i = 0; i < 21; i++) {
    const first = session.update(.05, chars);
    openings.push(first.text);
    let previous = first, lines = 1;
    for (let frame = 0; frame < 160; frame++) {
      const line = session.update(.1, chars);
      if (!line) break;
      if (previous !== line) {
        assert.equal(line.speaker, previous.listener);
        previous = line;
        lines++;
      }
    }
    assert.ok(lines >= 2);
    Object.values(chars).forEach((c,j) => {
      assert.equal(c.userData.state, 'move');
      assert.equal(c.userData.targetPos, destinations[j]);
      assert.equal(c.userData.timer, 2);
    });
    chars.guchi.position.x = 5;
    session.update(50, chars);
    chars.guchi.position.x = 2.4;
  }
  assert.equal(new Set(openings.slice(0,20)).size, 20);
  assert.notEqual(openings[19], openings[20]);
});

test('a crowd gets one exchange, visitor interruption restores both routes and enforces cooldowns', () => {
  const c = { ...walkers(), kyon: actor('kyon', 0), zawa: actor('zawa', 2.5) };
  const session = talk();
  const first = session.update(.05,c);
  assert.equal(Object.values(c).filter(a => a.userData.state === 'talking').length, 2);
  session.interrupt();
  assert.ok(Object.values(c).every(a => a.userData.state === 'move'));
  c.guchi.position.x = c.zawa.position.x = 7;
  session.update(1,c);
  c.zawa.position.x = 2.5;
  assert.equal(session.update(.1,c), undefined);
  c.zawa.position.x = 7;
  session.update(10,c);
  c.guchi.position.x = 2.4;
  delete c.kyon;
  assert.equal(session.update(.05,c), undefined);
  assert.equal(first.speaker.userData.name, 'onishi');
});

test('a real reply takes priority without losing the new speaking state', () => {
  const session = talk(), chars = walkers();
  session.update(.1, chars);
  chars.guchi.userData.state = 'speaking';
  assert.equal(session.update(.1, chars, true), undefined);
  assert.equal(chars.guchi.userData.state, 'speaking');
  assert.equal(chars.onishi.userData.state, 'move');
});

test('the preview guarantees one exchange only, then resumes the usual chance', () => {
  const session = talk({ preview: true, chance: 0 }), chars = walkers();
  assert.deepEqual(session.previewPair, ['onishi','guchi']);
  assert.ok(session.update(.05, chars));
  assert.equal(session.previewPair, undefined);
  session.interrupt();
  chars.guchi.position.x = 4;
  session.update(50, chars);
  chars.guchi.position.x = 2.4;
  assert.equal(session.update(.1, chars), undefined);
});
