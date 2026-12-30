"use client";

import { animate, useInView } from "framer-motion";
import { useEffect, useRef } from "react";

export function CountUp({ value }: { value: number }) {
	const ref = useRef<HTMLSpanElement>(null);
	const inView = useInView(ref, { once: true, margin: "0px 0px -14% 0px" });

	useEffect(() => {
		const element = ref.current;
		if (
			!inView ||
			!element ||
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		)
			return;
		const controls = animate(0, value, {
			duration: 1.1,
			delay: 0.25,
			ease: [0.22, 1, 0.36, 1],
			onUpdate: (latest) => {
				element.textContent = String(Math.round(latest));
			},
		});
		return () => {
			controls.stop();
			element.textContent = String(value);
		};
	}, [inView, value]);

	return (
		<span ref={ref} className="tabular-nums">
			{value}
		</span>
	);
}
