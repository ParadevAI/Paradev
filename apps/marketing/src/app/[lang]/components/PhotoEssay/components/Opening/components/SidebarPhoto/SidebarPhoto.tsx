"use client";

import { WaveSpinner } from "@superset/ui/atoms/WaveSpinner";
import Image from "next/image";

const CROP_WIDTH = 329;
const SPINNER = { left: 33.5, size: 11 };
const WORKING_TASKS = [
	{ top: 42.5, phase: "0s" },
	{ top: 98.5, phase: "-0.45s" },
	{ top: 126.5, phase: "-0.9s" },
	{ top: 214.5, phase: "-0.25s" },
	{ top: 270.5, phase: "-0.7s" },
	{ top: 298.5, phase: "-0.1s" },
	{ top: 326.5, phase: "-0.55s" },
];

/** Whole pixels, because the spinner shows slivers of its next frame at fractional sizes. */
const onPhoto = (length: number) =>
	`round(${((length / CROP_WIDTH) * 100).toFixed(4)}cqw, 1px)`;

interface SidebarPhotoProps {
	alt: string;
}

export function SidebarPhoto({ alt }: SidebarPhotoProps) {
	return (
		<div className="aspect-[329/234] max-h-[66svh] overflow-hidden bg-[#1e1918] lg:aspect-[329/352] lg:h-[max(calc(100svh-4rem),38rem)] lg:max-h-none lg:max-w-[56%] lg:shrink-0">
			<div className="@container relative aspect-[329/352] w-full lg:h-full lg:w-auto">
				<Image
					src="/images/home/sidebar.webp"
					alt={alt}
					fill
					loading="eager"
					fetchPriority="high"
					sizes="(min-width: 64rem) 56vw, 100vw"
				/>
				{WORKING_TASKS.map(({ top, phase }) => (
					<span
						key={top}
						className="absolute text-[#c1bfbc] *:*:[animation-delay:var(--phase)]"
						style={
							{
								"--phase": phase,
								left: onPhoto(SPINNER.left),
								top: onPhoto(top),
								width: onPhoto(SPINNER.size),
								height: onPhoto(SPINNER.size),
							} as React.CSSProperties
						}
					>
						<WaveSpinner className="size-full motion-reduce:*:-translate-x-[45.8333%] motion-reduce:*:animate-none" />
					</span>
				))}
			</div>
		</div>
	);
}
