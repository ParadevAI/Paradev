"use client";

import { useEffect, useId, useRef } from "react";
import { Gradient } from "stripe-gradient";

interface MeshGradientProps {
	colors: readonly [string, string, string, string];
	className?: string;
	speed?: number;
}

interface GradientInstance {
	initGradient: (selector: string) => void;
	init: () => void;
	resize: () => void;
	animate: (time: number) => void;
	disconnect?: () => void;
	waitForCssVars?: () => void;
	el?: HTMLElement | null;
	conf?: { playing?: boolean };
	t: number;
	minigl?: { render: () => void };
	mesh?: { material: { uniforms: { u_time: { value: number } } } };
	uniforms?: {
		u_global?: {
			value?: {
				noiseSpeed?: {
					value: number;
				};
			};
		};
	};
}

/**
 * Browsers cap how many WebGL contexts may be live at once, and a probe
 * context counts against that cap until it is explicitly lost. Probing on
 * every mount without releasing would eventually starve the real gradient of
 * a context, so release immediately and cache the answer: WebGL support does
 * not change over a page's lifetime.
 */
let webglSupport: boolean | undefined;

function supportsWebgl(): boolean {
	if (webglSupport !== undefined) return webglSupport;
	try {
		const probe = document.createElement("canvas");
		const context = probe.getContext("webgl2") || probe.getContext("webgl");
		context?.getExtension("WEBGL_lose_context")?.loseContext();
		webglSupport = Boolean(context);
	} catch {
		webglSupport = false;
	}
	return webglSupport;
}

export function MeshGradient({
	colors,
	className = "",
	speed = 3e-6,
}: MeshGradientProps) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const id = useId();
	const canvasId = `gradient-canvas-${id.replace(/:/g, "")}`;

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas || !supportsWebgl()) return;

		const gradient = new Gradient() as unknown as GradientInstance;

		// The library loop runs one frame after `conf.playing` turns false, and
		// its `play` starts a second loop if that frame is still due.
		let frameDue = false;
		const libraryAnimate = gradient.animate;
		gradient.animate = (time) => {
			libraryAnimate(time);
			frameDue = Boolean(gradient.conf?.playing);
		};
		const libraryInit = gradient.init.bind(gradient);
		gradient.init = () => {
			libraryInit();
			frameDue = true;
		};
		// Resizing clears the canvas, so a paused gradient draws a still frame.
		const libraryResize = gradient.resize;
		gradient.resize = () => {
			libraryResize();
			if (!gradient.conf?.playing && gradient.mesh && gradient.minigl) {
				gradient.mesh.material.uniforms.u_time.value = gradient.t;
				gradient.minigl.render();
			}
		};

		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
		let onScreen = true;
		const updatePlaying = () => {
			if (!gradient.conf) return;
			const playing = onScreen && !document.hidden && !reducedMotion.matches;
			gradient.conf.playing = playing;
			if (playing && gradient.mesh && !frameDue) {
				frameDue = true;
				requestAnimationFrame(gradient.animate);
			}
		};
		const observer = new IntersectionObserver(([entry]) => {
			onScreen = Boolean(entry?.isIntersecting);
			updatePlaying();
		});

		const teardown = () => {
			observer.disconnect();
			reducedMotion.removeEventListener("change", updatePlaying);
			document.removeEventListener("visibilitychange", updatePlaying);
			if (gradient.conf) {
				gradient.conf.playing = false;
			}
			// Nothing the library exposes stops what it has already scheduled:
			// `pause` is only the assignment above and `disconnect` drops window
			// listeners. Its CSS-variable poll reschedules itself for 200 frames,
			// then rebuilds the material from the empty colour list a detached
			// canvas reports, which throws (WEB-30); its isLoaded hook walks
			// el.parentElement three seconds later. So end the poll, and leave
			// the hook a decoy element with both a parent AND a child.
			gradient.waitForCssVars = () => {};
			const dummy = document.createElement("div");
			dummy.appendChild(document.createElement("div"));
			document.createElement("div").appendChild(dummy);
			gradient.el = dummy;
			if (gradient.disconnect) {
				gradient.disconnect();
			}
		};

		// Guard scoped to init only: the library dereferences a null WebGL
		// context when creation fails despite the probe above.
		try {
			gradient.initGradient(`#${canvasId}`);
		} catch {
			teardown();
			return;
		}
		updatePlaying();
		observer.observe(canvas);
		reducedMotion.addEventListener("change", updatePlaying);
		document.addEventListener("visibilitychange", updatePlaying);

		setTimeout(() => {
			if (gradient?.uniforms?.u_global?.value?.noiseSpeed) {
				gradient.uniforms.u_global.value.noiseSpeed.value = speed;
			}
		}, 100);

		return teardown;
	}, [canvasId, speed]);

	return (
		<div className={className}>
			<canvas
				ref={canvasRef}
				id={canvasId}
				className="w-full h-full"
				data-transition-in
				style={
					{
						"--gradient-color-1": colors[0],
						"--gradient-color-2": colors[1],
						"--gradient-color-3": colors[2],
						"--gradient-color-4": colors[3],
					} as React.CSSProperties
				}
			/>
		</div>
	);
}
