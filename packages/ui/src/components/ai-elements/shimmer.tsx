"use client";

import { type CSSProperties, type ElementType, memo } from "react";
import {
	followFramePhase,
	STEP_GRID_MS,
	snapStartedAnimationToStepGrid,
} from "../../lib/step-grid";
import { cn } from "../../lib/utils";

export type TextShimmerProps = {
	children: string;
	as?: ElementType;
	className?: string;
	duration?: number;
	spread?: number;
	variant?: "tool" | "text";
};

function stepTiming(durationSeconds: number) {
	const steps = Math.max(
		1,
		Math.round((durationSeconds * 1000) / STEP_GRID_MS),
	);
	return {
		"--shimmer-duration": `${(steps * STEP_GRID_MS).toFixed(3)}ms`,
		"--shimmer-steps": steps,
	};
}

const ShimmerComponent = ({
	children,
	as: Component = "span",
	className,
	duration = 2,
	spread = 2,
	variant = "tool",
}: TextShimmerProps) => (
	<Component
		className={cn(
			"max-w-full",
			variant === "tool" ? "m-0 inline-block h-4 leading-4" : "inline-block",
			className,
			"relative text-[color-mix(in_oklab,var(--color-foreground)_40%,transparent)]",
			"motion-reduce:text-muted-foreground",
		)}
		onAnimationIteration={followFramePhase}
		onAnimationStart={snapStartedAnimationToStepGrid}
		style={
			{
				// The ±75% sweep in motion.css clears a band of a quarter of the box. A wider band shows the box edge as a hard line.
				"--spread": `min(${(children?.length ?? 0) * spread}px, 25%)`,
				...stepTiming(duration),
			} as CSSProperties
		}
	>
		{children}
		{/* Stepped at 60 fps: each frame of text moving inside a mask is redrawn offscreen on the GPU. */}
		<span
			aria-hidden="true"
			className="pointer-events-none absolute inset-0 animate-shimmer-window [text-overflow:inherit] [mask-image:linear-gradient(90deg,#0000_calc(50%-var(--spread)),#000,#0000_calc(50%+var(--spread)))] motion-reduce:hidden"
		>
			<span
				data-text={children}
				className="block size-full animate-shimmer-text overflow-hidden text-foreground [text-overflow:inherit] before:content-[attr(data-text)]"
			/>
		</span>
	</Component>
);

export const Shimmer = memo(ShimmerComponent);
