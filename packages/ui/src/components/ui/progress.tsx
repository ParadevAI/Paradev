"use client";

import * as ProgressPrimitive from "@radix-ui/react-progress";
import type * as React from "react";

import { cn } from "../../lib/utils";

function progressPercent(value: number | null | undefined, max: number) {
	if (value == null) return 100;
	if (!(max > 0)) return 0;
	return Math.min(100, Math.max(0, (value / max) * 100));
}

function clampValue(value: number | null | undefined, max: number) {
	if (value == null) return value;
	return Math.min(max, Math.max(0, value));
}

function Progress({
	className,
	value,
	max = 100,
	...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
	return (
		<ProgressPrimitive.Root
			data-slot="progress"
			className={cn(
				"bg-primary/20 relative h-2 w-full overflow-hidden rounded-full",
				className,
			)}
			value={clampValue(value, max)}
			max={max}
			{...props}
		>
			<ProgressPrimitive.Indicator
				data-slot="progress-indicator"
				className="bg-primary h-full w-full flex-1 transition-all data-[state=indeterminate]:animate-pulse data-[state=indeterminate]:opacity-40"
				style={{
					transform: `translateX(${progressPercent(value, max) - 100}%)`,
				}}
			/>
		</ProgressPrimitive.Root>
	);
}

export { Progress };
