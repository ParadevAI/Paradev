import { DOTS_SHADER, GLOW_SHADER, VERTEX_SHADER } from "./shader";
import { type AmbientVariant, VARIANTS } from "./variants";

const MAX_RATIO = { dots: 2, glow: 1 };
const OUT_OF_REACH = -10000;

export interface Field {
	draw: (seconds: number) => void;
	point: (x: number, y: number) => void;
	leave: () => void;
	destroy: () => void;
}

function toRgb(hex: string): number[] {
	return [1, 3, 5].map(
		(start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255,
	);
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

export function createField(
	canvas: HTMLCanvasElement,
	variant: AmbientVariant,
): Field | null {
	const settings = VARIANTS[variant];
	const gl = canvas.getContext("webgl", {
		antialias: false,
		powerPreference: "low-power",
	});
	if (!gl) return null;
	const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
	const fragment = compile(
		gl,
		gl.FRAGMENT_SHADER,
		settings.kind === "dots" ? DOTS_SHADER : GLOW_SHADER,
	);
	const program = gl.createProgram();
	if (!vertex || !fragment || !program) return null;
	gl.attachShader(program, vertex);
	gl.attachShader(program, fragment);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
	// biome-ignore lint/correctness/useHookAtTopLevel: this is a WebGL call, not a React hook.
	gl.useProgram(program);

	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(
		gl.ARRAY_BUFFER,
		new Float32Array([-1, -1, 3, -1, -1, 3]),
		gl.STATIC_DRAW,
	);
	const position = gl.getAttribLocation(program, "position");
	gl.enableVertexAttribArray(position);
	gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

	const at = (name: string) => gl.getUniformLocation(program, name);
	const uniforms = {
		size: at("size"),
		pointer: at("pointer"),
		ratio: at("ratio"),
		time: at("time"),
	};
	gl.uniform1f(at("seed"), settings.seed);
	if (settings.kind === "glow") {
		const radians = (settings.angle * Math.PI) / 180;
		gl.uniform3fv(
			at("stops"),
			settings.stops.flatMap(([, color]) => toRgb(color)),
		);
		gl.uniform1fv(
			at("places"),
			settings.stops.map(([place]) => place),
		);
		gl.uniform2f(at("direction"), Math.cos(radians), Math.sin(radians));
		gl.uniform1f(at("warp"), settings.warp);
		gl.uniform1f(at("grain"), settings.grain);
		gl.uniform1f(at("blocks"), settings.blocks ? 1 : 0);
	}

	const target = { x: OUT_OF_REACH, y: OUT_OF_REACH };
	const eased = { ...target };

	return {
		draw(seconds) {
			const width = canvas.clientWidth;
			const height = canvas.clientHeight;
			if (!width || !height) return;
			const ratio = Math.min(
				window.devicePixelRatio || 1,
				MAX_RATIO[settings.kind],
			);
			const pixelWidth = Math.round(width * ratio);
			const pixelHeight = Math.round(height * ratio);
			if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
				canvas.width = pixelWidth;
				canvas.height = pixelHeight;
				gl.viewport(0, 0, pixelWidth, pixelHeight);
			}
			eased.x += (target.x - eased.x) * 0.14;
			eased.y += (target.y - eased.y) * 0.14;
			gl.uniform2f(uniforms.size, width, height);
			gl.uniform2f(uniforms.pointer, eased.x, eased.y);
			gl.uniform1f(uniforms.ratio, ratio);
			gl.uniform1f(uniforms.time, seconds);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
		point(x, y) {
			if (target.x === OUT_OF_REACH) {
				eased.x = x;
				eased.y = y;
			}
			target.x = x;
			target.y = y;
		},
		leave() {
			target.x = OUT_OF_REACH;
			target.y = OUT_OF_REACH;
		},
		destroy() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}
