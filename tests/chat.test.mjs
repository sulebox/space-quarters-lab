import assert from 'node:assert/strict';
import { test } from 'node:test';
import handler from '../api/chat.js';

const message = 'DAIQの役割を教えて';
const answer = { candidates: [{ content: { parts: [
  { thought: true, text: 'internal' }, { text: ' Tree、' }, { text: 'Ant、Spider。 ' },
] } }] };

function setup(t, respond = () => Response.json(answer)) {
  const original = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  t.after(() => {
    if (original === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = original;
  });
  return t.mock.method(globalThis, 'fetch', respond);
}

async function request(body, method = 'POST') {
  const res = {
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; },
    end() {},
  };
  await handler({ method, body }, res);
  return res;
}

test('one minimal-thinking Flash-Lite request keeps the question separate and returns only visible text', async t => {
  const fetch = setup(t);
  const res = await request({ message: '  ' + message + '  ', responder: 'sq' });
  assert.equal(res.code, 200);
  assert.deepEqual(res.data, { reply: 'Tree、Ant、Spider。' });
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  assert.equal(options.headers['x-goog-api-key'], 'test-key');
  assert.ok(!options.body.includes('test-key'));
  assert.ok(options.signal instanceof AbortSignal);
  const body = JSON.parse(options.body);
  assert.deepEqual(body.contents, [{ role: 'user', parts: [{ text: message }] }]);
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'MINIMAL');
  assert.ok(body.generationConfig.maxOutputTokens > 0);
});

test('all five voices share the dated facts and distinguish the demo from the ISS plan', async t => {
  const fetch = setup(t);
  const voices = { sq: 'エスキュー', zawa: '天然', guchi: '食いしん坊', onishi: '関西弁', kyon: '筋トレ' };
  for (const [responder, voice] of Object.entries(voices)) {
    await request({ message, responder });
    const { systemInstruction } = JSON.parse(fetch.mock.calls.at(-1).arguments[1].body);
    const text = systemInstruction.parts[0].text;
    const role = text.split('\n')[0];
    assert.ok(role.includes(voice));
    assert.match(text, /タメ口/);
    assert.doesNotMatch(role, /丁寧語|ですね/);
    if (responder !== 'onishi') assert.doesNotMatch(role, /関西弁/);
    assert.ok(!text.includes(message));
    assert.match(text, /Tree.*Ant.*Spider/s);
    assert.match(text, /地上モデル.*MIG溶接/);
    assert.match(text, /2028年.*電子ビーム溶接.*X線透過検査.*計画/);
    assert.match(text, /プレシリーズA.*9\.1億円.*18\.2億円/);
  }
});

test('unrecognized responder names use SQ, including inherited properties', async t => {
  const fetch = setup(t);
  await request({ message, responder: 'constructor' });
  const [, options] = fetch.mock.calls[0].arguments;
  assert.match(JSON.parse(options.body).systemInstruction.parts[0].text, /エスキュー/);
});

test('rejects invalid inputs or missing credentials before contacting Gemini', async t => {
  const fetch = setup(t);
  assert.equal((await request(null, 'GET')).code, 405);
  for (const body of [null, {}, { message: '  ' }, { message: ['hello'] }]) {
    assert.equal((await request(body)).code, 400);
  }
  delete process.env.GEMINI_API_KEY;
  assert.equal((await request({ message })).code, 503);
  assert.equal(fetch.mock.callCount(), 0);
});

test('quota errors, timeouts and blocked responses do not leak provider details or produce empty replies', async t => {
  const log = t.mock.method(console, 'error', () => {});
  let respond;
  setup(t, () => respond());
  const cases = [
    [429, () => new Response('private', { status: 429 })],
    [502, () => new Response('private', { status: 403 })],
    [504, () => { throw new DOMException('private', 'TimeoutError'); }],
    [502, () => Response.json({ candidates: [] })],
    [502, () => Response.json({ candidates: [{ content: { parts: [{ thought: true, text: 'private' }] } }] })],
  ];
  for (const [code, fn] of cases) {
    respond = fn;
    const res = await request({ message });
    assert.equal(res.code, code);
    assert.ok(res.data.error);
    assert.doesNotMatch(JSON.stringify(res.data), /private|test-key/);
  }
  assert.doesNotMatch(JSON.stringify(log.mock.calls.map(c => c.arguments)), /private|test-key/);
});
