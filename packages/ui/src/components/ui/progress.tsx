"use client";

import * as ProgressPrimitive from "@radix-ui/react-progress";
import type * as React from "react";

import { cn } from "../../lib/utils";

const DEFAULT_MAX = 100;

function validMax(max: number) {
	return Number.isFinite(max) && max > 0 ? max : DEFAULT_MAX;
}

function clampValue(value: number | null | undefined, max: number) {
	if (value == null || !Number.isFinite(value)) return null;
	return Math.min(max, Math.max(0, value));
}

function Progress({
	className,
	value,
	max: maxProp = DEFAULT_MAX,
	...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
	const max = validMax(maxProp);
	const clamped = clampValue(value, max);
	const percent = clamped === null ? 100 : (clamped / max) * 100;
	return (
		<ProgressPrimitive.Root
			data-slot="progress"
			className={cn(
				"bg-primary/20 relative h-2 w-full overflow-hidden rounded-full",
				className,
			)}
			value={clamped}
			max={max}
			{...props}
		>
			<ProgressPrimitive.Indicator
				data-slot="progress-indicator"
				className="bg-primary h-full w-full flex-1 transition-all data-[state=indeterminate]:animate-pulse data-[state=indeterminate]:opacity-40"
				style={{
					transform: `translateX(${percent - 100}%)`,
				}}
			/>
		</ProgressPrimitive.Root>
	);
}

export { Progress };
