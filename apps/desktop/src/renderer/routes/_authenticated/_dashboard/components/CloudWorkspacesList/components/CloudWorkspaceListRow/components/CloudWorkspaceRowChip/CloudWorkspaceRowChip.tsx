import { cn } from "@superset/ui/utils";
import type { ComponentProps } from "react";

export function CloudWorkspaceRowChip({
	className,
	...props
}: ComponentProps<"button">) {
	return (
		<button
			type="button"
			className={cn(
				"inline-flex h-5 min-w-0 items-center gap-[5px] rounded-full border border-border px-[7px] text-[11px] whitespace-nowrap text-muted-foreground tabular-nums hover:bg-fill-hover hover:text-foreground",
				className,
			)}
			{...props}
		/>
	);
}
