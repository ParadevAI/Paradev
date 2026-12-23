import { cn } from "@superset/ui/utils";
import type { ComponentProps } from "react";

/** A round button on a dark scrim, as the image preview draws them. */
export function OverlayButton({
	className,
	...props
}: Omit<ComponentProps<"button">, "type">) {
	return (
		<button
			{...props}
			className={cn(
				"flex h-9 min-w-9 cursor-pointer items-center justify-center rounded-full bg-neutral-900/90 text-white ring-1 ring-white/15 transition-colors hover:bg-neutral-800 active:bg-neutral-700 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-neutral-900/90",
				className,
			)}
			type="button"
		/>
	);
}
