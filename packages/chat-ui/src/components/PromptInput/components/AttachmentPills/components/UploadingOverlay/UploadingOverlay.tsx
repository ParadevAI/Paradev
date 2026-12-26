"use client";

import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { cn } from "@superset/ui/utils";
import { LoaderCircleIcon } from "lucide-react";

export type UploadingOverlayProps = {
	className?: string;
};

export function UploadingOverlay({ className }: UploadingOverlayProps) {
	return (
		<span
			aria-hidden
			data-uploading
			className={cn(
				"pointer-events-none absolute inset-0 flex items-center justify-center bg-background/60",
				className,
			)}
		>
			<SpinningIcon
				icon={LoaderCircleIcon}
				className="size-4 animate-spin text-foreground"
			/>
		</span>
	);
}
