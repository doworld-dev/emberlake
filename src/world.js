import { createFire } from './fire.js';
import { createAir } from './atmosphere.js';
import { landscape, frame } from './landscape.js';

export function createWorld(onPop) {
  const canvas = document.getElementById('lake');
  const renderer = createFire(
    canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false }),
  );
  canvas.dataset.renderer = 'webgl2';
  const air = createAir(document.getElementById('air'));
  let width, height, view, loaded;
  let time = 0;
  let last = 0;
  let nextPop = 1.1;
  let rain = 0;
  let rainTarget = 0;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let animation = 0;

  function burst(x, power) {
    air.burst(3 + Math.round(power * 12), x, power);
    if (view) onPop(power, x * 1.5);
  }

  function update(dt) {
    time += dt;
    const wind =
      Math.sin(time * 1.1) * 0.09 + Math.sin(time * 1.77) * 0.085 + Math.sin(time * 3.1) * 0.027;
    renderer.advance(time, dt, wind);
    air.advance(time, dt, wind);
    if (time > nextPop) {
      burst((Math.random() - 0.5) * 0.58, Math.random());
      nextPop = time + 0.63 + Math.random() * 3.14;
    }
    rain += (rainTarget - rain) * (1 - Math.exp(-dt * 4.5));
  }

  function paint() {
    if (!view) return;
    const light =
      0.83 +
      0.13 * Math.sin(time * 15.1) +
      0.12 * Math.sin(time * 9.7) +
      0.09 * Math.sin(time * 27.8);
    renderer.draw(time, view, width, height, light, rain);
    air.draw(time, view, loaded, rain);
  }

  async function resize() {
    const plate = landscape(innerWidth, innerHeight);
    if (loaded !== plate) {
      const image = new Image();
      image.src = plate.src;
      await image.decode();
      if (plate !== landscape(innerWidth, innerHeight)) return;
      loaded = plate;
      renderer.setScene(plate, image);
    }
    width = innerWidth;
    height = innerHeight;
    const density = Math.min(2, devicePixelRatio, Math.sqrt(3200000 / width / height));
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    air.resize(width, height, density);
    if (!view) {
      for (let i = 0; i < 48; i++) update(1 / 30);
    }
    view = frame(plate, width, height);
    paint();
    schedule();
  }

  function tick(now) {
    animation = 0;
    if (paused || document.hidden) return;
    const dt = 0.82 * Math.min(0.08, (now - last) / 1000);
    if (dt > 0) {
      last = now;
      const steps = Math.ceil(dt / 0.024);
      for (let i = 0; i < steps; i++) update(dt / steps);
      paint();
    }
    schedule();
  }

  function schedule() {
    if (!animation && !paused && !document.hidden && view) animation = requestAnimationFrame(tick);
  }
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(animation);
      animation = 0;
    } else {
      last = performance.now();
      paint();
      schedule();
    }
  });
  resize();

  return {
    get paused() {
      return paused;
    },
    pause(value) {
      paused = value;
      last = performance.now();
      schedule();
    },
    rain(amount) {
      rainTarget = amount;
      if (paused) {
        rain = amount;
        paint();
      }
    },
    stoke(x, y) {
      if (!view || paused) return false;
      const dx = (x - view.x) / view.unit;
      const dy = (view.y - y) / view.unit;
      if (Math.abs(dx) > 0.46 || dy < -0.18 || dy > 0.52) return false;
      burst(dx * 0.72, 1);
      return true;
    },
  };
}
