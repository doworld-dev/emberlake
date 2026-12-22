import { createFire } from './fire.js';
import { createAir } from './atmosphere.js';
import { landscape, frame } from './landscape.js';

const canvas = document.getElementById('lake');
const renderer = createFire(
  canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false }),
);
const air = createAir(document.getElementById('air'));
let width, height, view, loaded;
let time = 0;
let last = 0;
let nextPop = 1.1;
let rain = 0;
function update(dt) {
  time += dt;
  const wind =
    Math.sin(time * 1.1) * 0.09 + Math.sin(time * 1.77) * 0.085 + Math.sin(time * 3.1) * 0.027;
  renderer.advance(time, dt, wind);
  air.advance(time, dt, wind);
  if (time > nextPop) {
    const hot = Math.random();
    air.burst(3 + Math.round(hot * 9), undefined, hot);
    nextPop = time + 0.6 + Math.random() * 3.1;
  }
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
  view = frame(plate, width, height);
  air.resize(width, height, density);
}

function tick(now) {
  const dt = 0.82 * Math.min(0.08, (now - last) / 1000);
  last = now;
  if (dt > 0) {
    const steps = Math.ceil(dt / 0.024);
    for (let i = 0; i < steps; i++) update(dt / steps);
  }
  const light =
    0.83 +
    0.13 * Math.sin(time * 15.1) +
    0.12 * Math.sin(time * 9.7) +
    0.09 * Math.sin(time * 27.8);
  renderer.draw(time, view, width, height, light, rain);
  air.draw(time, view, loaded, rain);
  requestAnimationFrame(tick);
}

resize().then(() => {
  for (let i = 0; i < 48; i++) update(1 / 30);
  window.addEventListener('resize', resize);
  requestAnimationFrame(tick);
});
