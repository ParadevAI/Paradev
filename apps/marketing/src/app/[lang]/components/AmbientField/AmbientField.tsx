"use client";

import { useEffect, useRef, useState } from "react";
import { useMotionPaused } from "../../hooks/useMotionPaused";
import { createField } from "./createField";
import type { AmbientVariant } from "./variants";

const FRAME_MS = 1000 / 30;

interface AmbientFieldProps {
	variant: AmbientVariant;
	className?: string;
}

export function AmbientField({ variant, className = "" }: AmbientFieldProps) {
	const root = useRef<HTMLDivElement>(null);
	const paused = useMotionPaused();
	const pausedRef = useRef(paused);
	const [ready, setReady] = useState(false);

	useEffect(() => {
		pausedRef.current = paused;
	}, [paused]);

	useEffect(() => {
		const host = root.current;
		if (!host || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
			return;
		const canvas = document.createElement("canvas");
		canvas.className = "block size-full";
		let field: ReturnType<typeof createField> = null;
		let frame = 0;
		let last = 0;
		let elapsed = 20;

		const tick = (now: number) => {
			frame = requestAnimationFrame(tick);
			if (now - last < FRAME_MS - 2) return;
			if (!pausedRef.current) elapsed += Math.min(now - last, 100) / 1000;
			last = now;
			field?.draw(elapsed);
		};
		const onPointerMove = (event: PointerEvent) => {
			if (event.pointerType !== "mouse") return;
			const box = host.getBoundingClientRect();
			const x = event.clientX - box.left;
			const y = event.clientY - box.top;
			const inside =
				x > -80 && y > -80 && x < box.width + 80 && y < box.height + 80;
			if (inside && !pausedRef.current) field?.point(x, y);
			else field?.leave();
		};
		const observer = new IntersectionObserver(
			([entry]) => {
				cancelAnimationFrame(frame);
				window.removeEventListener("pointermove", onPointerMove);
				if (!entry?.isIntersecting) return;
				if (!field) {
					field = createField(canvas, variant);
					if (!field) {
						observer.disconnect();
						return;
					}
					host.append(canvas);
					setReady(true);
				}
				last = performance.now();
				frame = requestAnimationFrame(tick);
				window.addEventListener("pointermove", onPointerMove, {
					passive: true,
				});
			},
			{ rootMargin: "120px" },
		);
		observer.observe(host);

		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
			window.removeEventListener("pointermove", onPointerMove);
			field?.destroy();
			canvas.remove();
		};
	}, [variant]);

	return (
		<div
			ref={root}
			aria-hidden
			className={`pointer-events-none transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"} ${className}`}
		/>
	);
}
