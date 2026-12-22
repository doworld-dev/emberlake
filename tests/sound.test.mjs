import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Soundscape } from '../src/sound/synthesis.js';

function measure(l, r) {
  let sum = 0,
    peak = 0,
    side = 0,
    dc = 0;
  for (let i = 0; i < l.length; i++) {
    peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    sum += l[i] ** 2 + r[i] ** 2;
    side += (l[i] - r[i]) ** 2;
    dc += l[i] + r[i];
  }
  return {
    rms: Math.sqrt(sum / (2 * l.length)),
    peak,
    stereo: side / sum,
    dc: dc / (2 * l.length),
  };
}

for (const sampleRate of [32000, 44100, 48000, 96000]) {
  for (const kind of ['fire', 'rain']) {
    test(kind + ' is stereo and within the intended headroom at ' + sampleRate + ' Hz', () => {
      const dsp = new Soundscape(sampleRate, 481516);
      const l = new Float32Array(sampleRate * 3);
      const r = new Float32Array(l.length);
      if (kind === 'fire') dsp.pop(1, 0.6);
      dsp[kind](l, r);
      const { rms, peak, stereo, dc } = measure(l, r);
      assert.ok(rms > 0.012 && rms < 0.06);
      assert.ok(peak > rms * 3 && peak < 1);
      assert.ok(stereo > 0.04 && stereo < 1.3);
      assert.ok(Math.abs(dc) < 0.0009);
    });
  }
}

test('audio keeps its state across worklet render quanta', () => {
  for (const kind of ['fire', 'rain']) {
    const continuous = new Soundscape(48000, 93);
    const streamed = new Soundscape(48000, 93);
    const a = new Float32Array(128 * 20),
      b = new Float32Array(a.length);
    continuous[kind](a, b);
    for (let start = 0; start < a.length; start += 128) {
      const l = new Float32Array(128),
        r = new Float32Array(128);
      streamed[kind](l, r);
      assert.deepEqual(l, a.slice(start, start + 128));
      assert.deepEqual(r, b.slice(start, start + 128));
    }
  }
});

test('a spark to the left produces a louder left channel', () => {
  const dsp = new Soundscape(48000, 17);
  dsp.pop(0.85, -0.8);
  const l = new Float32Array(480),
    r = new Float32Array(480);
  dsp.fire(l, r);
  assert.ok(measure(l, l).rms > measure(r, r).rms * 1.5);
});
