const random = Math.random;
const tau = 2 * Math.PI;

function emberLight() {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 48;
  const c = sprite.getContext('2d', { willReadFrequently: true });
  const light = c.createRadialGradient(24, 24, 0, 24, 24, 24);
  light.addColorStop(0, '#ffcf66');
  light.addColorStop(0.12, '#ff7010bd');
  light.addColorStop(0.35, '#ff470038');
  light.addColorStop(1, '#ff390000');
  c.fillStyle = light;
  c.fillRect(0, 0, 48, 48);
  return sprite;
}

export function createAir(canvas, software = false) {
  const c = canvas.getContext('2d', { willReadFrequently: software });
  const sparks = [];
  const halo = emberLight();
  const drops = [];
  let budget = 0;
  let width, height, scale;

  function resize(w, h, ratio) {
    width = w;
    height = h;
    scale = ratio;
    canvas.width = w * scale;
    canvas.height = h * scale;
    c.setTransform(scale, 0, 0, scale, 0, 0);
  }

  function burst(count = 1, at = (random() - 0.5) * 0.58, boost = 0) {
    count = Math.min(count, 150 - sparks.length);
    for (let i = 0; i < count; i++) {
      const size = random() ** 2;
      sparks.push({
        x: at + (random() - 0.5) * 0.071,
        y: 0.103 + random() * 0.112,
        z: random(),
        vx: (random() - 0.5) * (0.29 + boost * 0.36),
        vy: 0.16 + random() * 0.46 + boost * (0.18 + random() * 0.4),
        age: 0,
        life: 0.51 + random() * 1.79,
        phase: random() * tau,
        size,
      });
    }
  }

  function advance(t, dt, wind) {
    budget += dt * (19 + 6 * Math.sin(t * 3.43));
    while (budget >= 1) {
      budget--;
      burst();
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.age += dt;
      if (s.age >= s.life) {
        sparks[i] = sparks[sparks.length - 1];
        sparks.pop();
        continue;
      }
      // Hot updraft carries the lighter cinders. Larger ones cool and fall sooner.
      const lift = Math.exp(-s.x * s.x * 8 - s.y * s.y * 1.4);
      const swirl =
        0.235 * Math.sin(s.phase + s.y * 13 + t * 3.1) + 0.101 * Math.sin(t * 14 + s.phase);
      s.vx += dt * (wind + swirl - s.vx) * 2.8;
      s.vy += dt * (0.77 * lift - 0.093 - s.size * 0.061 - s.vy * 1.12);
      s.x += dt * s.vx;
      s.y += dt * s.vy;
    }
  }

  function shower(t, rain, frame, plate) {
    const n = Math.round(rain * Math.min(1250, (width * height) / 980));
    const slope = -0.127 + 0.055 * Math.sin(t * 0.62);
    while (drops.length < n) {
      drops.push({ x: random(), y: random(), z: random(), speed: 1.1 + random() * 0.75 });
    }
    const waterline = (plate.water - plate.y) / plate.unit;
    c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const d = drops[i];
      const depth = 0.2 + 0.8 * d.z * d.z;
      const cycle = t * d.speed * (0.35 + depth) + d.y;
      const v = cycle % 1;
      const x =
        (((d.x + Math.floor(cycle) * 0.661 + 0.28) % 1.28) - 0.08) * width + slope * v * height;
      const y = v * (height + 58) - 30;
      const len = depth * height * 0.043;
      const near = Math.hypot((x - frame.x) / frame.unit, (y - frame.y) / frame.unit + 0.21) < 0.41;
      if (near && depth < 0.82) continue;
      c.strokeStyle = near ? '#ffc982' : '#b4cdf0';
      c.lineWidth = 0.35 + depth * 0.69;
      c.globalAlpha = (0.055 + 0.155 * depth) * (near ? 0.51 : 1);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + len * slope, y + len);
      c.stroke();

      // A few far drops meet the lake; expanding ellipses reflect perspective.
      if (v < 0.38 && i % 3 === 0) {
        const lakeX = d.x * 2.14 - 1.07;
        const lakeY = waterline + d.z * 0.174;
        if (Math.abs(lakeX) < 0.44 && d.z > 0.7) continue;
        c.globalAlpha = (0.38 - v) * 0.43;
        c.lineWidth = 0.58;
        c.beginPath();
        c.ellipse(
          frame.x + lakeX * frame.unit,
          frame.y + lakeY * frame.unit,
          v * frame.unit * 0.091,
          v * frame.unit * 0.009,
          0,
          0,
          tau,
        );
        c.stroke();
      }
    }
  }

  function draw(t, view, plate, rain) {
    c.clearRect(0, 0, width, height);
    c.globalCompositeOperation = 'lighter';
    if (rain > 0.001) shower(t, rain, view, plate);
    const unit = view.unit;
    c.lineCap = 'round';
    for (const s of sparks) {
      const k = s.age / s.life;
      const alpha = Math.min(1, k * 9, (1 - k) * 2.2) * (0.8 + 0.2 * Math.sin(t * 17 + s.phase));
      const parallax = 1 + (s.z - 0.5) * 0.27;
      const x = view.x + s.x * unit * parallax;
      const y = view.y - s.y * unit * parallax;
      const radius = (0.57 + 1.51 * s.size) * Math.min(1.8, Math.max(0.64, unit / 510)) * parallax;
      const blur = radius * (5 + s.z * 2.6);
      c.globalAlpha = alpha * 0.77;
      c.drawImage(halo, x - blur, y - blur, blur * 2, blur * 2);
      c.globalAlpha = alpha;
      c.lineWidth = radius;
      c.strokeStyle = k < 0.55 ? '#ffb94d' : '#ff6314';
      const trail = (0.004 + 0.016 * s.size) * unit;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - s.vx * trail, y + s.vy * trail);
      c.stroke();
    }
    c.globalAlpha = 1;
  }
  return { resize, advance, draw, burst };
}
