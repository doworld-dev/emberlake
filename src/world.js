import { createFire } from './fire.js';
import { createAir } from './atmosphere.js';
import { landscape, frame } from './landscape.js';
import { canvasFire } from './canvas-fire.js';

function softwareRenderer(gl) {
  // Some drivers accept failIfMajorPerformanceCaveat even on CPU adapters.
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return (
    info &&
    /SwiftShader|llvmpipe|lavapipe|Basic Render Driver|softpipe/i.test(
      gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
    )
  );
}

export function createWorld(onPop) {
  let canvas = document.getElementById('lake');
  let renderer, background;
  let width, height, view, loaded, loading;
  let time = 0;
  let last = 0;
  let nextPop = 1.1;
  let rain = 0;
  let rainTarget = 0;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let animation = 0;
  let minFrame = 1000 / 62;
  let heat = 0;

  function useCanvas() {
    // A canvas that acquired a WebGL context cannot later acquire a 2D one.
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
    renderer = canvasFire(canvas);
    canvas.dataset.renderer = 'canvas2d';
    document.body.classList.add('software');
    minFrame = 1000 / 32;
    if (loaded) {
      renderer.setScene(loaded, background);
      for (let i = 0; i < 36; i++) renderer.advance(time - (36 - i) / 30, 1 / 30, 0, 1);
      resize();
    }
  }

  try {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      // Software WebGL can be slower than the dedicated low-resolution solver.
      failIfMajorPerformanceCaveat: true,
    });
    if (gl && !softwareRenderer(gl)) {
      renderer = createFire(gl);
      canvas.dataset.renderer = 'webgl2';
      canvas.addEventListener('webglcontextlost', useCanvas, { once: true });
    } else useCanvas();
  } catch {
    useCanvas();
  }
  const air = createAir(document.getElementById('air'), canvas.dataset.renderer === 'canvas2d');

  function burst(x, power, stoked = false) {
    air.burst(3 + Math.round(power * 12), x, power);
    if (view) onPop(power, x * 1.5, stoked);
  }

  function update(dt) {
    time += dt;
    const wind =
      Math.sin(time * 1.1) * 0.09 + Math.sin(time * 1.77) * 0.085 + Math.sin(time * 3.1) * 0.027;
    const updraft = (loaded.h > loaded.w ? 1.18 : 1) + heat * 0.25;
    renderer.advance(time, dt, wind, updraft);
    heat *= Math.exp(-dt * 2.75);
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
      heat * 0.29 +
      0.13 * Math.sin(time * 15.1) +
      0.12 * Math.sin(time * 9.7) +
      0.09 * Math.sin(time * 27.8);
    renderer.draw(time, view, width, height, light, rain);
    air.draw(time, view, loaded, rain);
  }

  async function resize() {
    const plate = landscape(innerWidth, innerHeight);
    if (loaded !== plate) {
      if (loading === plate) return;
      loading = plate;
      const image = new Image();
      image.src = plate.src;
      await image.decode();
      if (loading !== plate) return;
      loading = null;
      if (plate !== landscape(innerWidth, innerHeight)) return;
      loaded = plate;
      background = image;
      renderer.setScene(plate, image);
    }
    width = innerWidth;
    height = innerHeight;
    const pixelLimit = canvas.dataset.renderer === 'canvas2d' ? 1152000 : 3200000;
    const density = Math.min(2, devicePixelRatio, Math.sqrt(pixelLimit / width / height));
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
    if (now - last >= minFrame) {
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
    stoke(x = view?.x, y = view?.y) {
      if (!view || paused) return false;
      const dx = (x - view.x) / view.unit;
      const dy = (view.y - y) / view.unit;
      if (Math.abs(dx) > 0.46 || dy < -0.18 || dy > 0.52) return false;
      heat = 1;
      burst(dx * 0.72, 1, true);
      return true;
    },
  };
}
