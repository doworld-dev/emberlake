import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fireGain, rainGain, mixLoop, rate, renderLoop, track } from '../src/sound/track.js';

function constant(value) {
  return [new Float32Array(rate).fill(value), new Float32Array(rate).fill(-value)];
}

async function frameAt(file, time) {
  const from = 44 + Math.round(time * rate) * 4;
  return [...new Int16Array(await file.slice(from, from + 4).arrayBuffer())];
}

test('native stereo mix applies the two sliders independently and limits peaks', () => {
  const beds = { fire: constant(0.125), rain: constant(-0.0625) };
  for (const [fire, rain] of [
    [0.7, 0],
    [0, 0.45],
    [0.7, 0.45],
    [0, 0],
  ]) {
    const { pcm } = mixLoop(beds, fire, rain);
    const left = Math.trunc(32767 * (fireGain(fire) * 0.125 - rainGain(rain) * 0.0625));
    assert.equal(pcm[0], left);
    assert.equal(pcm[1], -left || 0);
  }
  const { pcm } = mixLoop({ fire: constant(1), rain: constant(1) }, 1, 1);
  assert.ok(pcm[0] > 27000 && pcm[0] < 30000);
});

test('all sleep lengths are finite PCM with a ten-second fade in the samples', async () => {
  const loop = mixLoop({ fire: constant(0.125) }, 1, 0);
  const peak = loop.pcm[0];
  for (const duration of [900, 1800, 3600, 7200]) {
    const file = track(loop, duration);
    const header = new DataView(await file.slice(0, 44).arrayBuffer());
    assert.equal(file.type, 'audio/wav');
    assert.equal(file.size, 44 + duration * rate * 4);
    assert.equal(header.getUint32(4, true), file.size - 8);
    assert.equal(header.getUint16(22, true), 2);
    assert.equal(header.getUint32(24, true), rate);
    assert.equal(header.getUint32(40, true), file.size - 44);
    assert.deepEqual(await frameAt(file, 0), [0, 0]);
    assert.deepEqual(await frameAt(file, duration - 11), [peak, -peak]);
    const [mid] = await frameAt(file, duration - 5);
    assert.ok(Math.abs(mid - peak / 2) < 2);
    assert.deepEqual(await frameAt(file, duration - 1 / rate), [0, 0]);
  }
});

test('late resumption in the fade cannot return to full volume', async () => {
  const loop = mixLoop({ rain: constant(0.125) }, 0, 1);
  const file = track(loop, 3.25);
  const [left] = await frameAt(file, 0.25);
  assert.ok(Math.abs(left - loop.pcm[0] * 0.3) < 2);
  assert.equal(track(loop, 0.00001).size, 48);
});

test('a remix continues at the current sample, through a wrap, with no missing frames', async () => {
  const loop = mixLoop({ fire: renderLoop('fire', rate) }, 0.7, 0);
  const file = track(loop, null, 0.75);
  const data = new Int16Array(await file.slice(44).arrayBuffer());
  assert.equal(data.length, 10 * rate * 2);
  for (const index of [0.125, 0.25 - 1 / rate, 0.25, 0.25 + 1 / rate, 4.7, 9.8]) {
    const frame = Math.round(index * rate);
    const cursor = (frame + 0.75 * rate) % rate;
    assert.equal(data[frame * 2], loop.pcm[cursor * 2]);
    assert.equal(data[frame * 2 + 1], loop.pcm[cursor * 2 + 1]);
  }
});
