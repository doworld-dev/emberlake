uniform sampler2D source;
uniform vec2 axis;

void main() {
    vec3 result = texture(source,uv).rgb * .1596;
    for (int i=1; i<=7; ++i) {
        vec2 delta = axis * float(i);
        result += (texture(source,uv+delta).rgb + texture(source,uv-delta).rgb)
                  * (.1596*exp(-.08*float(i*i)));
    }
    frag = vec4(result,1.);
}
