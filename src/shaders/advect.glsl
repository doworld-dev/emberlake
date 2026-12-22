// Three semi-Lagrangian layers of burning gas and one of cooler smoke.
uniform sampler2D previous;
uniform float stepSize;
uniform float wind;
uniform float updraft;

float jet(float x, float center, float radius, float seed) {
    vec3 jitter = noise4(vec2(seed, time * 5.3 + seed)).rgb;
    float d = (x - center + (jitter.y - .5) * .052) / radius;
    return (0.38 + .62 * jitter.x) * exp(-d*d * (0.75 + jitter.z));
}

void main() {
    vec2 p = origin + uv * extent;
    float x = p.x, h = max(0., p.y);
    float t = time;
    vec4 a = noise4(p * 5.5 - vec2(t*.66,t*3.4)) - .5;
    vec4 b = noise4(p * 13. - vec2(-t*1.1,t*8.2)) - .5;
    vec4 c = noise4(p * 26. - vec2(t*1.7,t*18.5)) - .5;
    vec4 d = noise4(p * 49. - vec2(-t*2.1,t*32.)) - .5;
    vec4 turbulence = a * .36 + b * .31 + c * .31 + d * .22;
    float draft = bell((x-wind*h)*2.9);
    vec2 flow = vec2(-x * (.78 + h*.68) + wind * (.4 + h), 0.50 + .36*draft);
    flow += turbulence.xy * vec2(.95 + h*.27, .97);
    flow.y *= updraft;
    vec2 back = uv - flow * stepSize/extent;
    vec2 slip = vec2(turbulence.z*.60, turbulence.w*.72) * stepSize/extent;
    vec3 gas = vec3(texture(previous, back + slip).r,
                    texture(previous, back - slip).g,
                    texture(previous, back + slip.yx).b);
    float cooling = 1. + .40*a.w + .46*b.z + .54*c.z + .45*d.x;
    gas -= stepSize * vec3(1.012,1.20,1.87) * cooling;

    if (p.y < .19) {
        float red = max(max(jet(x,-.26,.066,2.3)*.81, jet(x,-.105,.086,14.)),
                        max(jet(x,.065,.087,33.), jet(x,.245,.069,4.)*.75));
        float green = max(max(jet(x, -.322, .053, 54.)*.57,jet(x, -.17, .064,78.)),
                          max(jet(x,.0,.072,75.)*.96,jet(x,.167,.077,9.)));
        green = max(green, jet(x,.316,.053,59.)*.60);
        float blue = max(max(jet(x,-.172,.036,90.)*.60, jet(x,-.071,.052,82.)*.81),
                         max(jet(x,.052,.045,59.)*.75,jet(x,.179,.032,65.)*.50));
        float knot = 1.0 + .41*b.w + .46*c.y + .56*d.z;
        vec3 strength = vec3(red, green, blue) * knot;
        vec3 base = vec3(.079+abs(x)*.14, .019 + .26*x, -.168 + .06*abs(x));
        vec3 dist = (p.y - base) / vec3(.042,.033,.014);
        gas = max(gas, strength * exp(-dist*dist));

        // Small seams of escaping gas along the charred face of the near log.
        float seams = max(max(jet(x,-.235,.03,128.)*.63,jet(x,-.114,.034,14.)),
                          max(jet(x,-.025,.024,63.)*.70,jet(x,.096,.039,21.)*.86));
        float crack = bell((p.y+.027+x*.206+.016*b.z)/.015);
        gas.b = max(gas.b, .84*crack*seams*knot);
    }

    vec2 trail = flow * vec2(1.35,.63) + vec2(wind*.31 + turbulence.z*.24,0.);
    float soot = texture(previous, uv - trail * stepSize / extent).a;
    soot = max(soot - .22 * stepSize, smoothstep(.08,.5,gas.r+gas.g) * (.25+.55*turbulence.w));
    frag = vec4(gas, soot);
}
