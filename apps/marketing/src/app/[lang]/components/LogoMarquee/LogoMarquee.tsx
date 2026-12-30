"use client";

import Image from "next/image";
import { type PointerEvent, useRef } from "react";
import { CLIENT_LOGOS } from "@/lib/client-logos";
import styles from "./LogoMarquee.module.css";

export function LogoMarquee({ paused = false }: { paused?: boolean }) {
	const drag = useRef<{
		animation: Animation;
		x: number;
		start: number;
		duration: number;
	} | null>(null);

	function startDrag(event: PointerEvent<HTMLUListElement>) {
		if (!event.isPrimary || event.button !== 0) return;
		const [animation] = event.currentTarget.getAnimations();
		const duration = animation?.effect?.getTiming().duration;
		if (!animation || typeof duration !== "number") return;
		event.currentTarget.setPointerCapture(event.pointerId);
		drag.current = {
			animation,
			x: event.clientX,
			start: Number(animation.currentTime),
			duration,
		};
	}

	function slide(event: PointerEvent<HTMLUListElement>) {
		if (
			!drag.current ||
			!event.currentTarget.hasPointerCapture(event.pointerId)
		)
			return;
		const { animation, x, start, duration } = drag.current;
		const distance =
			(x - event.clientX) / (event.currentTarget.offsetWidth / 2);
		animation.currentTime = (start + (distance + 1) * duration) % duration;
	}

	return (
		<div className={styles.marquee}>
			<ul
				className={`${styles.track} select-none in-[.paper]:invert`}
				data-paused={paused}
				onPointerDown={startDrag}
				onPointerMove={slide}
				onLostPointerCapture={() => {
					drag.current = null;
				}}
			>
				{[...CLIENT_LOGOS, ...CLIENT_LOGOS].map((client, index) => (
					<li
						key={`${client.name}-${index}`}
						aria-hidden={index >= CLIENT_LOGOS.length}
						className="flex h-14 w-36 max-w-full shrink-0 items-center justify-center px-3 sm:w-44 sm:px-6"
					>
						<Image
							src={client.logo}
							alt={index >= CLIENT_LOGOS.length ? "" : client.label}
							width={200}
							height={client.height}
							draggable={false}
							className={`pointer-events-none object-contain opacity-90 ${client.invert === false ? "" : "grayscale brightness-0 invert"}`}
							style={{
								height: client.height,
								width: "auto",
								borderRadius: client.borderRadius,
								marginTop: client.marginTop,
							}}
							unoptimized
						/>
					</li>
				))}
			</ul>
		</div>
	);
}
