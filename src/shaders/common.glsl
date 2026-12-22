#version 300 es
precision highp float;
uniform float time;
uniform sampler2D noiseTex;
in vec2 uv;
out vec4 frag;

// One simulation cell represents part of a log's length. Y points up.
const vec2 origin = vec2(-0.65, -0.26);
const vec2 extent = vec2(1.3, 1.48);

vec4 noise4(vec2 v) {
    vec2 f = fract(v);
    return texture(noiseTex, (floor(v) + f * f * (3.0 - 2.0*f) + 0.5) / 256.0);
}
float sq(float x) { return x*x; }
float bell(float x) { return exp(-x*x); }
