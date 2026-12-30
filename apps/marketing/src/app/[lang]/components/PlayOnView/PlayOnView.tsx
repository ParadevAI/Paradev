"use client";

import { type ComponentProps, useEffect, useRef } from "react";

type PlayOnViewProps = ComponentProps<"div"> & {
	as?: "div" | "article" | "ul";
};

export function PlayOnView({ as = "div", ...props }: PlayOnViewProps) {
	const ref = useRef<HTMLElement>(null);

	useEffect(() => {
		const element = ref.current;
		if (
			!element ||
			window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
			element.getBoundingClientRect().top < window.innerHeight
		)
			return;
		element.dataset.play = "idle";
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry?.isIntersecting) return;
				element.dataset.play = "run";
				observer.disconnect();
			},
			{ rootMargin: "0px 0px -14% 0px" },
		);
		observer.observe(element);
		return () => {
			observer.disconnect();
			delete element.dataset.play;
		};
	}, []);

	const Tag = as as "div";
	return <Tag ref={ref as React.RefObject<HTMLDivElement>} {...props} />;
}
