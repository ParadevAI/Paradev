export const VERTEX_SHADER = `
attribute vec2 position;
void main() {
	gl_Position = vec4(position, 0.0, 1.0);
}
`;

const NOISE = `
precision highp float;
uniform vec2 size;
uniform vec2 pointer;
uniform float ratio;
uniform float time;
uniform float seed;

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21) + seed * 0.137);
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float hash3(vec3 p) {
	p = fract(p * vec3(0.1031, 0.1030, 0.0973) + seed * 0.071);
	p += dot(p, p.yxz + 33.33);
	return fract((p.x + p.y) * p.z);
}

float noise(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	return mix(
		mix(
			mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x),
			mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x),
			f.y
		),
		mix(
			mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
			mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x),
			f.y
		),
		f.z
	);
}

float flow(vec3 p) {
	return noise(p) * 0.57 + noise(p * 2.03 + 7.1) * 0.28 + noise(p * 4.1 + 3.7) * 0.15;
}
`;

export const DOTS_SHADER = `${NOISE}
const float STEP = 14.0;

void main() {
	vec2 pixel = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
	vec2 cell = floor(pixel / STEP);
	vec2 center = (cell + 0.5) * STEP;
	vec2 uv = center / size;
	float sides = clamp(abs(uv.x - 0.5) * 3.2 - 0.55, 0.0, 1.0);
	float ends = clamp(sin(3.14159 * uv.y) * 1.5, 0.0, 1.0);
	vec3 drift = vec3(center / 190.0 + vec2(time * 0.045, -time * 0.075), time * 0.11);
	float level = clamp((flow(drift) - 0.5) * 2.1 + 0.5, 0.0, 1.0);
	float touch = exp(-dot(center - pointer, center - pointer) / 15000.0);
	float strength = max(0.0, (level - 0.34) * 3.0) * sides * ends + touch * 0.6;
	float radius = min(3.4, strength * 4.4);
	vec2 offset = abs(pixel - center);
	float on = step(0.7, level * min(1.0, sides * 1.6) + touch * 0.35);
	float square = on * step(0.5, hash(cell + floor(time * 0.5 + hash(cell) * 9.0)));
	float distance = mix(length(offset), max(offset.x, offset.y), square);
	float edge = 1.0 - smoothstep(radius - 0.6, radius + 0.6, distance);
	float alpha = edge * min(1.0, strength * 1.2) * mix(0.2, 0.4, square);
	float ember = square * step(0.93, hash(cell + 17.0));
	ember = max(ember, square * smoothstep(0.35, 0.8, touch));
	vec3 color = mix(vec3(0.106, 0.106, 0.098), vec3(0.949, 0.333, 0.086), ember);
	alpha *= 1.0 + ember * 1.2;
	gl_FragColor = vec4(color * alpha, alpha);
}
`;

export const GLOW_SHADER = `${NOISE}
uniform vec3 stops[5];
uniform float places[5];
uniform vec2 direction;
uniform float warp;
uniform float grain;
uniform float blocks;

vec3 ramp(float t) {
	vec3 color = stops[0];
	for (int i = 1; i < 5; i++) {
		float from = places[i - 1];
		float to = places[i];
		color = mix(color, stops[i], clamp((t - from) / max(0.0001, to - from), 0.0, 1.0));
	}
	return color;
}

void main() {
	vec2 pixel = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
	vec2 uv = pixel / size;
	vec2 centered = uv - 0.5;
	float t = dot(centered, direction) / (abs(direction.x) + abs(direction.y)) + 0.5;
	vec3 drift = vec3(pixel / 430.0 + vec2(-time * 0.05, time * 0.085), time * 0.1);
	vec2 bend = vec2(flow(drift + 11.0), flow(drift + 29.0)) - 0.5;
	float wave = (flow(drift + vec3(bend * 1.7, 0.0)) - 0.5) * 2.0;
	float touch = exp(-dot(pixel - pointer, pixel - pointer) / 26000.0);
	t = clamp(t + wave * warp + touch * 0.13, 0.0, 1.0);
	vec3 color = ramp(t);

	vec2 cell = floor(pixel / 20.0);
	vec2 inner = fract(pixel / 20.0);
	vec2 grid = (cell + 0.5) * 20.0 / size;
	float density = clamp(grid.x * 0.55 + (1.0 - grid.y) * 0.6 - 0.62, 0.0, 1.0) * 1.3;
	density += (flow(vec3(cell * 0.09 - vec2(time * 0.16, 0.0), time * 0.14)) - 0.5) * 0.7 * step(0.02, density);
	float seat = hash(cell);
	float shown = smoothstep(seat - 0.05, seat + 0.05, density + touch * 0.35);
	float beat = 0.55 + 0.45 * sin(time * (0.9 + seat * 2.2) + seat * 40.0);
	float inside = step(0.05, inner.x) * step(inner.x, 0.95) * step(0.05, inner.y) * step(inner.y, 0.95);
	float block = blocks * shown * inside * beat * hash(cell + 5.0) * 0.24;
	color += block * (1.0 - color);

	float speck = hash(floor(gl_FragCoord.xy) + floor(time * 12.0) * 1.7) - 0.5;
	color += speck * grain;
	gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
