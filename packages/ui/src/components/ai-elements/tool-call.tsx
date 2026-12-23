"use client";

import { useLingui } from "@lingui/react/macro";
import { XCircleIcon } from "lucide-react";
import type { ComponentType } from "react";
import { cn } from "../../lib/utils";
import { ShimmerLabel } from "./shimmer-label";

export type ToolCallProps = {
	icon: ComponentType<{ className?: string }>;
	title: string;
	subtitle?: string;
	isPending: boolean;
	isError: boolean;
	onClick?: () => void;
	className?: string;
};

export const ToolCall = ({
	icon: Icon,
	title,
	subtitle,
	isPending,
	isError,
	onClick,
	className,
}: ToolCallProps) => {
	const { t } = useLingui();
	const clickableClass = onClick
		? "cursor-pointer hover:text-muted-foreground transition-colors"
		: "";

	return (
		<div
			className={cn("flex items-start gap-1.5 rounded-md py-0.5", className)}
		>
			<div className="min-w-0 flex flex-1 items-center gap-1.5">
				<div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
					<Icon className="size-3 shrink-0" />
					<ShimmerLabel
						className={cn(isError && "text-destructive")}
						isShimmering={isPending}
					>
						{title}
					</ShimmerLabel>
					{subtitle && (
						// biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: clickable subtitle
						<span
							className={cn(
								"min-w-0 truncate font-normal text-muted-foreground/60",
								clickableClass,
							)}
							onClick={onClick}
						>
							{subtitle}
						</span>
					)}
					{isError && (
						<XCircleIcon
							aria-label={t({ message: "Failed" })}
							className="size-3 shrink-0 text-destructive"
							role="img"
						/>
					)}
				</div>
			</div>
		</div>
	);
};
