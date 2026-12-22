import { Soundscape } from './synthesis.js';

class HearthProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return ['fire', 'rain'].map((name) => ({ name, defaultValue: 0, automationRate: 'k-rate' }));
  }

  constructor() {
    super();
    this.synth = new Soundscape(sampleRate);
    this.port.onmessage = ({ data }) => this.synth.pop(data.power, data.pan);
    this.scratch = null;
  }

  process(inputs, outputs, levels) {
    const [l, r] = outputs[0];
    if (!l) return true;
    if (this.scratch?.[0].length !== l.length) {
      this.scratch = [new Float32Array(l.length), new Float32Array(l.length)];
    }
    const [a, b] = this.scratch;
    const fire = levels.fire[0];
    const rain = levels.rain[0];
    if (fire > 0.0001) {
      this.synth.fire(a, b);
      for (let i = 0; i < a.length; i++) {
        l[i] = a[i] * fire;
        r[i] = b[i] * fire;
      }
    }
    if (rain > 0.0001) {
      this.synth.rain(a, b);
      for (let i = 0; i < a.length; i++) {
        l[i] += a[i] * rain;
        r[i] += b[i] * rain;
      }
    }
    return true;
  }
}

registerProcessor('hearth', HearthProcessor);
