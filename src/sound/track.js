import { Soundscape } from './synthesis.js';

export const rate = 32000;
export const loopFrames = rate * 48;
export const fireGain = (level) => 1.84 * level ** 1.24;
export const rainGain = (level) => 1.54 * level ** 1.24;
export const limit = (x) =>
  Math.abs(x) <= 0.44 ? x : Math.sign(x) * (0.44 + 0.46 * Math.tanh((Math.abs(x) - 0.44) / 0.46));

export function renderLoop(channel, length = loopFrames) {
  const synth = new Soundscape(rate);
  const overlap = Math.min(rate / 5, length);
  const pair = [new Float32Array(length + overlap), new Float32Array(length + overlap)];
  synth[channel](...pair);
  // The sample following the last one is the first one after the wrap.
  for (let i = 0; i < overlap; i++) {
    const phase = (Math.PI * 0.5 * i) / overlap;
    for (const data of pair) {
      data[i] = data[length + i] * Math.cos(phase) + data[i] * Math.sin(phase);
    }
  }
  return pair.map((samples) => samples.subarray(0, length));
}

// Bake the two independent levels into one stereo stream. This also works on
// phones that don't allow changing HTMLMediaElement.volume programmatically.
export function mixLoop(beds, fire, rain) {
  const frames = (beds.fire ?? beds.rain)[0].length;
  const pcm = new Int16Array(frames * 2);
  const wood = fireGain(fire);
  const water = rainGain(rain);
  for (let side = 0; side < 2; side++) {
    const a = beds.fire?.[side];
    const b = beds.rain?.[side];
    for (let i = 0; i < frames; i++) {
      const value = (wood ? a[i] * wood : 0) + (water ? b[i] * water : 0);
      pcm[i * 2 + side] = limit(value) * 32767;
    }
  }
  return { pcm, audio: new Blob([pcm]), frames };
}

function header(frames) {
  const bytes = new Uint8Array(44);
  const view = new DataView(bytes.buffer);
  const text = (offset, value) => bytes.set(new TextEncoder().encode(value), offset);
  text(0, 'RIFF');
  view.setUint32(4, frames * 4 + 36, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 2, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, frames * 4, true);
  return bytes;
}

// A finite native media resource ends and fades even when the browser freezes
// page timers. Reuse Blob references rather than allocating hours of samples.
export function track(loop, remaining, offset = 0) {
  const timed = remaining != null;
  const total = timed ? Math.max(1, Math.round(remaining * rate)) : loop.frames * 10;
  const fade = rate * (timed ? 10 : 0.035);
  const attack = Math.min(Math.floor(total / 2), rate * 0.035);
  const tail = Math.min(total - attack, fade);
  const parts = [header(total)];
  let cursor = Math.floor(offset * rate) % loop.frames;

  function ramp(count, start) {
    const samples = new Int16Array(count * 2);
    for (let i = 0; i < count; i++) {
      const frame = start + i;
      const gain = Math.min(1, frame / Math.max(1, attack), (total - frame - 1) / fade);
      samples[i * 2] = loop.pcm[cursor * 2] * gain;
      samples[i * 2 + 1] = loop.pcm[cursor * 2 + 1] * gain;
      cursor = (cursor + 1) % loop.frames;
    }
    parts.push(samples);
  }

  ramp(attack, 0);
  let body = total - attack - tail;
  while (body > 0) {
    const count = Math.min(body, loop.frames - cursor);
    parts.push(
      count === loop.frames ? loop.audio : loop.audio.slice(cursor * 4, (cursor + count) * 4),
    );
    cursor = (cursor + count) % loop.frames;
    body -= count;
  }
  ramp(tail, total - tail);
  return new Blob(parts, { type: 'audio/wav' });
}
