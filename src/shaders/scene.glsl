uniform sampler2D landscape;
uniform sampler2D occlusion;
uniform sampler2D field;
uniform sampler2D glow;
uniform vec4 view;
uniform vec4 wood;
uniform vec2 shore;
uniform float light;
uniform float wetness;

vec3 water(vec3 color, vec2 p) {
    float depth = (p.y - shore.x);
    float edge = .27 + .11 * smoothstep(.37, .82, abs(p.x));
    float mask = smoothstep(0.,.028,depth) * (1. - smoothstep(edge-.12,edge,depth));
    mask *= 1. - smoothstep(1.,1.19,abs(p.x));
    if (mask <= 0.) return color;
    vec2 plane = vec2(p.x, log(depth+.068));
    vec4 a = noise4(plane*vec2(13.,39.) + time*vec2(.68,.64));
    vec4 b = noise4(plane*vec2(5.,85.) + time*vec2(-.45,.72));
    float glints = pow(a.x*b.y, 4.);
    color *= 1. + mask*((a.y-.5)*.19 + (b.y-.5)*.13);
    color += mask*(vec3(.23,.29,.36) * (.12+.78*bell(p.x*2.8)) * glints +
        vec3(.87,.53,.18)*glints * bell((p.x-shore.y+.05*(a.z-.5))*32.)*1.7);
    return color;
}

vec3 radiance(float f, float n, float altitude) {
    float m = max(0., f * (1.+n*.71));
    float fire = smoothstep(.018,.23,m);
    float surface = bell((m-.16)*12.) * (.5 + .48*n);
    float variation = (.70 + .32*n) + surface*.63 + .38*smoothstep(.18,.47,m);
    float heat = max(.08,variation * (.71 + smoothstep(.0,.62,m)*.62)
               * (1.-.33*smoothstep(.18,.78,altitude)));
    return fire * vec3(2.72*heat, .82*pow(heat,1.75), .163*pow(heat,2.75));
}

void main() {
    vec2 st = view.xy + vec2(uv.x,1.-uv.y)*view.zw;
    vec2 p = (st * wood.xy - wood.zw) * vec2(1.,-1.);
    vec3 base = texture(landscape,st).rgb;
    vec3 cover = texture(occlusion,st).rgb;
    float t = time;
    float x = p.x, y = p.y;
    vec2 lakePosition = vec2(x,-y);
    if (y > .0 && y < -shore.x) {
        base = water(base, lakePosition);
    }
    float warmth = smoothstep(.03,.33,base.r-base.b);
    float sky = smoothstep(.1,.55,y);

    vec3 tint = mix(vec3(.67,.63,.71),vec3(.85,.85,.93),sky);
    base *= mix(tint, vec3(.79,.73,.73),warmth);
    base *= mix(vec3(1.), vec3(.74,.81,.88),wetness*sky);
    vec2 vignette = (uv-.5)*vec2(1.15,.90);
    base *= 1.0 - .80*dot(vignette,vignette);

    // Simulated bounce light is stronger on warm faces of the rock ring.
    float pool = exp(-sq(x*.91)-sq((y+.05)*2.31));
    float firelit = (warmth*.48 + pool*.45) * light * (1.-smoothstep(.10,.34,y));
    base += base*vec3(.53,.32,.17) * firelit;
    base += vec3(.038,.010,.001)*light*pool;
    base += vec3(.137,.035,.002)*light*exp(-sq(x*2.15)-sq((y-.22)*2.73));

    vec2 cell = (p - origin)/extent;
    vec3 energy = vec3(0.);
    if (min(cell.x,cell.y)>0. && max(cell.x,cell.y)<1.) {
        vec4 coarse = noise4(p*12.1-vec2(.37*t,8.2*t))-.5;
        vec4 ripple = noise4(p*vec2(45.,22.)-vec2(-2.1*t,15.6*t))-.5;
        vec4 fine = noise4(p*vec2(104.,48.)-vec2(1.3*t,35.1*t))-.5;
        vec2 q = cell + .034*coarse.xy + .020*ripple.xy + .007*fine.xy;
        vec4 gas = texture(field, q);
        vec3 ghost = texture(field, q + ripple.zw*.078 + vec2(.013,.029)).rgb;
        vec3 heat = texture(glow,cell).rgb;
        float dist = min(min(cell.x,1.-cell.x),min(cell.y,1.-cell.y));
        float fade = smoothstep(0.,.075,dist);
        float smoke = gas.a*fade * smoothstep(.15,.57,y) * (1.-smoothstep(.64,1.2,y));
        base = mix(base,vec3(.46,.38,.345),smoke*.79);
        float front = (1.-cover.r)*(1.-cover.g*(1.-smoothstep(-.036,.098,y)));
        float back = front*(1.-cover.g);
        vec3 fire = radiance(gas.r,coarse.z+ripple.z+fine.w*.48,y)*back;
        fire += radiance(gas.g,coarse.w+ripple.x+fine.z*.6,y)*front;

        fire += radiance(ghost.g* .88, ripple.y+fine.z,y)*front*.38;
        fire += radiance(ghost.r* .88, coarse.y+fine.x,y)*back*.41;
        float wick = smoothstep(-.083,.0,y+x*.206+.015*ripple.z);
        fire += radiance(gas.b,coarse.y+ripple.w+fine.x*.60,y)*(.40+.45*wick);
        fire += radiance(ghost.b,coarse.x+fine.z,y)*.19;
        fire *= 1.-cover.b;
        base *= exp(-fire.r*mix(.046,.53,back));
        energy += fire;
        float glowPower = dot(heat, vec3(.56,.51,.47));
        energy += vec3(1.32,.39,.046)*glowPower * (.91 + 1.43*back);
        float coal = bell(x*3.) * smoothstep(.38,.86,base.r-base.b) * (1.-smoothstep(-.04,.22,y));
        energy += vec3(1.29,.44,.042)*coal*(.73+.53*coarse.z+.45*fine.w)*light;
        energy *= fade;
    }

    // Exponential exposure preserves detail in both translucent tips and hot cores.
    base = 1. - (1.-min(vec3(1.),base)) * exp(-energy);
    frag = vec4(base,1.);
}
