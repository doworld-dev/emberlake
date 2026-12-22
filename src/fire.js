import quad from './shaders/quad.glsl';
import common from './shaders/common.glsl';
import advect from './shaders/advect.glsl';
import scene from './shaders/scene.glsl';
import blur from './shaders/blur.glsl';
import { depthMask } from './landscape.js';

function program(gl, fragment) {
  const handle = gl.createProgram();
  for (const [type, code] of [
    [gl.VERTEX_SHADER, quad],
    [gl.FRAGMENT_SHADER, common + fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(handle, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
    const messages = gl.getAttachedShaders(handle).map((s) => gl.getShaderInfoLog(s));
    throw new Error(messages.join(' ') + gl.getProgramInfoLog(handle));
  }
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(handle, i);
    uniforms[name] = gl.getUniformLocation(handle, name);
  }
  return { handle, uniforms };
}

function texture(gl, repeat = false) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

function target(gl, w, h) {
  const tex = texture(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('Flame buffer unavailable');
  }
  return { tex, framebuffer, w, h };
}

export function createFire(gl) {
  const flow = program(gl, advect);
  const compose = program(gl, scene);
  const soften = program(gl, blur);
  const noise = texture(gl, true);
  const bytes = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.random() * 256;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  const backdrop = texture(gl);
  const mask = texture(gl);
  let current = target(gl, 320, 368);
  let next = target(gl, 320, 368);
  const horizontal = target(gl, 112, 128);
  const bloom = target(gl, 112, 128);

  function begin(pass, target) {
    gl.useProgram(pass.handle);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.framebuffer ?? null);
    gl.viewport(0, 0, target?.w ?? gl.drawingBufferWidth, target?.h ?? gl.drawingBufferHeight);
    return pass.uniforms;
  }

  function sampler(uniform, unit, tex) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(uniform, unit);
  }

  function setScene(plate, image) {
    for (const [tex, img] of [
      [backdrop, image],
      [mask, depthMask(plate)],
    ]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    }
    const { w, h, x, y, unit, water, cabin } = plate;
    const u = begin(compose);
    gl.uniform4f(u.wood, w / unit, h / unit, x / unit, y / unit);
    gl.uniform2f(u.shore, (water - y) / unit, (cabin - x) / unit);
  }

  function advance(t, dt, wind, updraft) {
    const u = begin(flow, next);
    sampler(u.noiseTex, 0, noise);
    sampler(u.previous, 1, current.tex);
    gl.uniform1f(u.time, t);
    gl.uniform1f(u.stepSize, dt);
    gl.uniform1f(u.wind, wind);
    gl.uniform1f(u.updraft, updraft);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    [current, next] = [next, current];
  }

  function smooth(target, input, x, y) {
    const u = begin(soften, target);
    sampler(u.source, 0, input.tex);
    gl.uniform2f(u.axis, x, y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function draw(t, frame, width, height, light, rain) {
    smooth(horizontal, current, 0.015, 0);
    smooth(bloom, horizontal, 0, 0.013);
    const u = begin(compose);
    sampler(u.noiseTex, 0, noise);
    sampler(u.landscape, 1, backdrop);
    sampler(u.occlusion, 2, mask);
    sampler(u.field, 3, current.tex);
    sampler(u.glow, 4, bloom.tex);
    gl.uniform1f(u.time, t);
    gl.uniform1f(u.light, light);
    gl.uniform1f(u.wetness, rain);
    gl.uniform4f(
      u.view,
      -frame.left / frame.w,
      -frame.top / frame.h,
      width / frame.w,
      height / frame.h,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { setScene, advance, draw };
}
