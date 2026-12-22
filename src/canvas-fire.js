import { depthMask } from './landscape.js';

// On machines without WebGL, move heat through a smaller grid on the CPU.
// As in the shaders, one unit is the width of the stack. Here Y points down.
const W = 192,
  H = 226,
  UNIT = 192,
  BASE = 183;

function turbulence() {
  const field = new Float32Array(256 * 256);
  const values = Float32Array.from(field, () => Math.random() * 2 - 1);
  for (let stride = 32; stride >= 2; stride /= 2) {
    const blend = 0.36 * Math.pow(stride / 32, 0.31);
    for (let i = 0; i < field.length; i++) {
      const x = i & 255,
        y = i >> 8;
      const fx = (x % stride) / stride,
        fy = (y % stride) / stride;
      const x0 = x - (x % stride),
        x1 = (x0 + stride) & 255;
      const y0 = (y - (y % stride)) * 256,
        y1 = (y0 + 256 * stride) & 65535;
      const a = values[y0 + x0] * (1 - fx) + values[y0 + x1] * fx;
      const b = values[y1 + x0] * (1 - fx) + values[y1 + x1] * fx;
      field[i] += (a * (1 - fy) + b * fy) * blend;
    }
  }
  return field;
}

function sample(field, x, y) {
  const xi = x | 0,
    yi = y | 0;
  const fx = x - xi,
    fy = y - yi,
    i = yi * W + xi;
  return (
    (field[i] * (1 - fx) + field[i + 1] * fx) * (1 - fy) +
    (field[i + W] * (1 - fx) + field[i + W + 1] * fx) * fy
  );
}

export function canvasFire(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  const layer = document.createElement('canvas');
  layer.width = W;
  layer.height = H;
  const c = layer.getContext('2d', { willReadFrequently: true });
  const pixels = c.createImageData(W, H);
  let mask, backdrop;
  const flow = turbulence();
  const bands = Array.from({ length: 3 }, () => ({
    now: new Float32Array(W * H),
    next: new Float32Array(W * H),
  }));

  function setScene(plate, image) {
    backdrop = image;
    const ratio = plate.unit / UNIT;
    c.drawImage(
      depthMask(plate),
      plate.x - (W / 2) * ratio,
      plate.y - BASE * ratio,
      W * ratio,
      H * ratio,
      0,
      0,
      W,
      H,
    );
    mask = c.getImageData(0, 0, W, H).data;
  }

  function advance(time, dt, wind, updraft) {
    const shift = Math.floor(time * 114);
    const drift = Math.floor(time * 17);
    for (let y = 1; y < H - 1; y++) {
      const r = ((y + shift) & 255) * 256;
      const s = ((y + shift + 69) & 255) * 256;
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const a = flow[r + ((x + drift) & 255)];
        const b = flow[s + ((x - drift) & 255)];
        const vx = (W / 2 - x) * 1.03 + UNIT * (wind * 0.65 + a * 0.74);
        const vy = (UNIT * 0.88 - Math.abs(x - W / 2) * 0.57 + b * 126) * updraft;
        const shear = flow[s + ((x + 125) & 255)] * 112;
        const cooling = dt * Math.max(0.35, 0.99 + 0.82 * b + 0.77 * a);
        for (let j = 0; j < 3; j++) {
          const band = bands[j];
          const px = Math.max(0, Math.min(W - 1.01, x - (vx + (j - 1) * shear) * dt));
          const py = Math.max(0, Math.min(H - 1.01, y + (vy + (1 - j) * shear) * dt));
          const amount = sample(band.now, px, py);
          band.next[i] = Math.max(0, amount - cooling * (1 + 0.19 * j * j));
        }
      }
    }
    for (const band of bands) [band.next, band.now] = [band.now, band.next];

    for (let j = 0; j < 3; j++) {
      const seeds = bands[j].now;
      const size = j === 2 ? 8 : 14;
      for (let k = -2; k <= 2; k++) {
        const phase = 17.31 * k + 3.17 * j;
        const sx = Math.round(
          W / 2 + k * size * 2.07 + Math.sin(phase + time * 6) * 6 + (j - 1) * 4,
        );
        const sy = Math.floor(BASE + [-21, -5, 26][j] + (j === 1 ? -0.21 : 0.17) * (sx - W / 2));
        const power =
          (0.81 + 0.16 * Math.sin(phase + time * 9) + 0.18 * Math.cos(phase * 21 + time * 15)) *
          (1 - 0.13 * Math.abs(k)) *
          (j === 2 ? 0.87 : 1);
        for (let dx = -size; dx <= size; dx++) {
          const f = power * (1 - Math.abs(dx / size) ** 1.51);
          for (let dy = -4; dy <= 4; dy++) {
            const i = (sy + dy) * W + sx + dx;
            seeds[i] = Math.max(seeds[i], f * (1 - Math.abs(dy) / 9));
          }
        }
      }
    }
  }

  function draw(time, frame, width, height, light, rain) {
    const raw = pixels.data;
    const shift = Math.floor(time * 127);
    for (let y = 0; y < H; y++) {
      const offset = ((y + shift) & 255) * 256;
      for (let x = 0; x < W; x++) {
        const i = y * W + x,
          k = i * 4;
        const fold = flow[offset + x];
        const fine = flow[(((y + shift + 58) & 255) << 8) + ((x * 2) & 255)];
        const px = Math.max(0, Math.min(W - 1.01, x + fold * 8 + fine * 3));
        const py = Math.max(0, Math.min(H - 1.01, y + fine * 4));
        const near = 1 - mask[k] / 255;
        const back = 1 - mask[k + 1] / 255;
        const front = 1 - mask[k + 2] / 255;
        const a = sample(bands[0].now, px, py) * back;
        const b = sample(bands[1].now, px, py) * (y > BASE ? back : 1);
        const fuel = near * (a + b) + sample(bands[2].now, px, py) * 0.86;
        const intensity = fuel * (1.19 + 0.89 * fold + 0.77 * fine) * front * Math.min(1, y / 18);
        raw[k] = 255;
        raw[k + 1] = 71 + 180 * Math.min(1, intensity);
        raw[k + 2] = 6 + 158 * Math.min(1, intensity * intensity);
        raw[k + 3] = Math.min(1, intensity * 3.35) * (91 + near * (85 + back * 74));
      }
    }
    c.putImageData(pixels, 0, 0);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.drawImage(backdrop, frame.left, frame.top, frame.w, frame.h);
    const tone = ctx.createRadialGradient(
      frame.x,
      frame.y,
      0,
      width / 2,
      height / 2,
      Math.hypot(width, height) * 0.52,
    );
    tone.addColorStop(0, 'rgba(255,87,3,' + 0.12 * light + ')');
    tone.addColorStop(0.58, 'rgba(4,8,16,' + (0.18 + rain * 0.17) + ')');
    tone.addColorStop(1, 'rgba(1,5,11,.48)');
    ctx.fillStyle = tone;
    ctx.fillRect(0, 0, width, height);
    const scale = frame.unit / UNIT;
    ctx.drawImage(layer, frame.x - (W / 2) * scale, frame.y - BASE * scale, W * scale, H * scale);
    const y = frame.y - 0.21 * frame.unit;
    const glow = ctx.createRadialGradient(frame.x, y, 0, frame.x, y, 0.61 * frame.unit);
    glow.addColorStop(0, 'rgba(255,118,6,' + 0.54 * light + ')');
    glow.addColorStop(1, 'rgba(255,57,7,0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = glow;
    ctx.fillRect(frame.x - frame.unit, y - frame.unit, frame.unit * 2, frame.unit * 2);
    ctx.globalCompositeOperation = 'source-over';
  }
  return { setScene, advance, draw };
}
