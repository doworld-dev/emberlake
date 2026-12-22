import { Soundscape } from './synthesis.js';

async function streaming(context, bus, onError) {
  // A data URL also works on file://, where a blob URL can have an opaque origin.
  const module = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(__WORKLET_JS__);
  await context.audioWorklet.addModule(module);
  const node = new AudioWorkletNode(context, 'hearth', {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });
  node.onprocessorerror = onError;
  node.connect(bus);
  return {
    fire: node.parameters.get('fire'),
    rain: node.parameters.get('rain'),
    pop: (power, pan) => node.port.postMessage({ power, pan }),
  };
}

// Some browsers disallow worklets when opening index.html directly from disk.
// Keep their sound on the audio thread by looping two locally rendered beds.
function buffered(context, bus) {
  const synth = new Soundscape(32000);
  const channels = {};
  for (const channel of ['fire', 'rain']) {
    const source = context.createBufferSource();
    const level = context.createGain();
    channels[channel] = level.gain;
    level.gain.value = 0;
    const length = channel === 'fire' ? 325911 : 415973;
    const fade = 6400;
    const buffer = context.createBuffer(2, length + fade, synth.rate);
    const samples = [buffer.getChannelData(0), buffer.getChannelData(1)];
    synth[channel](...samples);
    for (const data of samples) {
      for (let i = 0; i < fade; i++) {
        const phase = (Math.PI * 0.5 * i) / fade;
        data[i] = data[i] * Math.sin(phase) + data[i + length] * Math.cos(phase);
      }
    }
    source.buffer = buffer;
    source.loop = true;
    source.loopEnd = length / synth.rate;
    source.connect(level).connect(bus);
    source.start();
  }
  return channels;
}

function limiter(context) {
  const node = context.createWaveShaper();
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 2048 - 1;
    curve[i] =
      Math.abs(x) <= 0.44
        ? x
        : Math.sign(x) * (0.44 + 0.46 * Math.tanh((Math.abs(x) - 0.44) / 0.46));
  }
  node.curve = curve;
  return node;
}

export class Mixer {
  constructor(onError) {
    this.onError = onError;
    this.deadline = 0;
    this.playing = false;
  }

  init() {
    const context = new AudioContext({ latencyHint: 'playback' });
    this.context = context;
    this.fader = context.createGain();
    this.fader.gain.value = 0;
    this.sleep = context.createGain();
    this.fader.connect(this.sleep).connect(limiter(context)).connect(context.destination);
    this.ready = this.prepare(context);
  }

  async prepare(context) {
    if (context.audioWorklet) {
      try {
        return await streaming(context, this.fader, this.onError);
      } catch {
        // file:// and restricted webviews may reject a module even if the API exists.
      }
    }
    return buffered(context, this.fader);
  }

  async set(playing, fire, rain) {
    this.playing = playing;
    this.fire = fire;
    this.rain = rain;
    clearTimeout(this.off);
    if (!playing) {
      if (this.context) {
        const ctx = this.context;
        this.fader.gain.setTargetAtTime(0, ctx.currentTime, 0.033);
        this.off = setTimeout(() => {
          if (!this.playing && ctx.state === 'running') ctx.suspend().catch(() => {});
        }, 275);
      }
      return;
    }
    try {
      if (!this.context) this.init();
      const ctx = this.context;
      const [sources] = await Promise.all([this.ready, ctx.resume()]);
      if (!this.playing) return;
      this.sources = sources;
      const now = ctx.currentTime;
      sources.fire.setTargetAtTime(1.84 * this.fire ** 1.24, now, 0.047);
      sources.rain.setTargetAtTime(1.54 * this.rain ** 1.24, now, 0.055);
      this.fader.gain.setTargetAtTime(1, now, 0.093);
      this.endAt(this.deadline);
    } catch (error) {
      this.onError(error);
    }
  }

  pop(power, pan) {
    if (this.playing && this.fire > 0) this.sources?.pop?.(power, pan);
  }

  endAt(deadline) {
    this.deadline = deadline;
    if (!this.sleep || !this.playing) return;
    // Schedule on the audio clock too, so a sleeping background tab can't
    // leave the sound playing while its regular timers are throttled.
    const param = this.sleep.gain;
    const now = this.context.currentTime;
    const remaining = (deadline - Date.now()) / 1000;
    param.cancelScheduledValues(now);
    param.setValueAtTime(deadline ? Math.max(0, Math.min(1, remaining / 10)) : 1, now);
    if (remaining > 0) {
      if (remaining > 10) param.setValueAtTime(1, now + remaining - 10);
      param.linearRampToValueAtTime(0, now + remaining);
    }
  }
}
