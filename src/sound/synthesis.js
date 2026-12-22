// DSP only. The same generator can run in an AudioWorklet, or render into a
// buffer on browsers that don't allow worklets in local files.
const tau = Math.PI * 2;
const pole = (hz, rate) => 1 - Math.exp((-tau * hz) / rate);

class Air {
  constructor(rate) {
    this.low = this.body = this.mid = this.high = this.air = 0;
    this.a = pole(47, rate);
    this.b = pole(165, rate);
    this.c = pole(770, rate);
    this.d = pole(2980, rate);
    this.e = pole(8600, rate);
  }

  bands(noise) {
    this.low += this.a * (noise - this.low);
    this.body += this.b * (noise - this.body);
    this.mid += this.c * (noise - this.mid);
    this.high += this.d * (noise - this.high);
    this.air += this.e * (noise - this.air);
  }

  fire(noise, gust, hiss) {
    this.bands(noise);
    return (
      ((this.body - this.low) * 0.54 + (this.mid - this.body) * 0.055) * gust +
      ((this.high - this.mid) * 0.012 + (this.air - this.high) * 0.005) * hiss
    );
  }

  rain(noise) {
    this.bands(noise);
    return (
      (this.body - this.low) * 0.25 +
      (this.mid - this.body) * 0.165 +
      (this.high - this.mid) * 0.102 +
      (this.air - this.high) * 0.043
    );
  }
}

// Fill short, overlapping envelopes into a circular stereo buffer. A grain's
// pitch, duration, distance, and pan are chosen just once at impact time.
class Grains {
  constructor(rate) {
    this.rate = rate;
    const capacity = 2 ** Math.ceil(Math.log2(rate * 0.38));
    this.mask = capacity - 1;
    this.l = new Float32Array(capacity);
    this.r = new Float32Array(capacity);
    this.i = 0;
  }

  next() {
    this.l[this.i] = this.r[this.i] = 0;
    this.i = (this.i + 1) & this.mask;
  }

  crack(random, size, pan, delay) {
    const start = this.i + Math.floor(delay * this.rate);
    const left = Math.sqrt(1 - pan);
    const right = Math.sqrt(1 + pan);
    const frequency = 620 + random() * 3600;
    const width = 0.0005 + 0.00154 * random() + 0.00108 * size;
    const speed = (tau * frequency) / this.rate;
    const wood = (tau * (159 + random() * 380)) / this.rate;
    const decay = Math.exp(-1 / (this.rate * width));
    const tail = Math.exp(-1 / (this.rate * (width * 3.55)));
    const a = pole(2100 + random() * 9500, this.rate);
    const b = pole(350 + random() * 1400, this.rate);
    const distance = Math.round((0.038 + random() * 0.057) * this.rate);
    const count = Math.ceil(this.rate * width * 11);
    let bright = 0,
      warm = 0,
      fast = 1,
      slow = 1;
    for (let j = 0; j < count; j++) {
      const n = random() * 2 - 1;
      bright += a * (n - bright);
      warm += b * (n - warm);
      const snap = ((bright - warm) * 1.23 + 0.23 * Math.sin(speed * j)) * fast;
      const v = size * (snap + (warm * 1.15 + Math.sin(wood * j) * size * 0.54) * slow);
      const k = (start + j) & this.mask;
      this.l[k] += v * left;
      this.r[k] += v * right;
      const echo = (k + distance) & this.mask;
      this.l[echo] += v * right * 0.095;
      this.r[echo] += v * left * 0.076;
      fast *= decay;
      slow *= tail;
    }
  }

  drop(random) {
    const big = random() ** 9;
    const volume = 0.028 + 0.169 * big;
    const pan = (random() - 0.5) * 1.86;
    const left = volume * Math.sqrt(1 - pan);
    const right = volume * Math.sqrt(1 + pan);
    const width = 0.0016 + 0.003 * random() + big * 0.0026;
    const tone = 682 + random() ** 2 * 3350;
    const a = pole(tone * 1.94, this.rate);
    const b = pole(tone * 0.25, this.rate);
    const speed = (tau * tone) / this.rate;
    const decay = Math.exp(-1 / (this.rate * width));
    const rise = 1 / (this.rate * (0.00023 + random() * 0.0016));
    const count = Math.ceil(this.rate * width * 5);
    let bright = 0,
      dark = 0,
      level = 1;
    const splash = random() > 0.12 ? 0.078 : 0.207;
    for (let j = 0; j < count; j++) {
      const input = random() * 2 - 1;
      bright += a * (input - bright);
      dark += b * (input - dark);
      const body = Math.sin(speed * j * (1 + (j / count) * 0.085)) * (splash + 0.041 * big);
      const v = (bright - dark + body) * level * Math.min(1, j * rise);
      const k = (this.i + j) & this.mask;
      this.l[k] += v * left;
      this.r[k] += v * right;
      level *= decay;
    }
  }
}

export class Soundscape {
  constructor(rate, seed = Math.random() * 2147483647) {
    let state = seed | 0 || 1;
    this.random = () => {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 4294967296;
    };
    this.rate = rate;
    this.gain = Math.sqrt(rate / 48000);
    this.fireL = new Air(rate);
    this.fireR = new Air(rate);
    this.rainL = new Air(rate);
    this.rainR = new Air(rate);
    this.embers = new Grains(rate);
    this.drops = new Grains(rate);
    this.flutter = this.gust = this.hiss = this.swell = 0;
    this.fast = pole(4.6, rate);
    this.slow = pole(0.61, rate);
    this.breeze = pole(0.26, rate);
    this.fireWait = this.rainWait = 0;
  }

  pop(amount, pan) {
    const r = this.random;
    const intensity = 0.21 + 0.2 * amount;
    this.embers.crack(r, intensity, pan, 0);
    const count = 2 + Math.floor(r() * 7);
    for (let i = 0; i < count; i++) {
      this.embers.crack(
        r,
        intensity * (0.09 + 0.48 * r()),
        pan * 0.72 + 0.23 * (r() - 0.5),
        0.004 + r() ** 2 * 0.191,
      );
    }
  }

  fire(l, r) {
    const rand = this.random;
    const ring = this.embers;
    const gain = this.gain;
    for (let i = 0; i < l.length; i++) {
      this.flutter += this.fast * (rand() * 2 - 1 - this.flutter);
      this.gust += this.slow * (rand() * 2 - 1 - this.gust);
      this.hiss += this.slow * (rand() * 2 - 1 - this.hiss);
      const wind = Math.max(0.39, 1 + gain * (this.gust * 31 + this.flutter * 8));
      const sizzle = 0.19 + 1.85 * Math.min(1, (0.48 + gain * this.hiss * 65) ** 2);
      if (--this.fireWait <= 0) {
        const size = 0.025 + 0.218 * rand() ** 4;
        ring.crack(rand, size, (rand() - 0.5) * 1.32, 0);
        this.fireWait = (-Math.log(1 - rand()) * this.rate) / (6 + 14 * sizzle);
      }
      const common = (rand() * 2 - 1) * 0.84;
      const a = this.fireL.fire(common + (rand() * 2 - 1) * 0.54, wind, sizzle) * gain;
      const b = this.fireR.fire(common + (rand() * 2 - 1) * 0.54, wind, sizzle) * gain;
      l[i] = a + ring.l[ring.i];
      r[i] = b + ring.r[ring.i];
      ring.next();
    }
  }

  rain(l, r) {
    const rand = this.random;
    const ring = this.drops;
    for (let i = 0; i < l.length; i++) {
      this.swell += this.breeze * (rand() * 2 - 1 - this.swell);
      const strength = Math.max(0.66, 1 + this.gain * this.swell * 29);
      if (--this.rainWait <= 0) {
        ring.drop(rand);
        this.rainWait = (-Math.log(1 - rand()) * this.rate) / (561 * strength);
      }
      const common = (rand() * 2 - 1) * 0.38;
      const a = this.rainL.rain(common + (rand() * 2 - 1) * 0.93);
      const b = this.rainR.rain(common + (rand() * 2 - 1) * 0.93);
      l[i] = strength * (a * this.gain * 0.64 + ring.l[ring.i]);
      r[i] = strength * (b * this.gain * 0.64 + ring.r[ring.i]);
      ring.next();
    }
  }
}
