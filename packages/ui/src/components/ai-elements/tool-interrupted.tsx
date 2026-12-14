"use client";

import { Trans } from "@lingui/react/macro";

import { cn } from "../../lib/utils";

type ToolInterruptedProps = {
	toolName: string;
	subtitle?: string;
	className?: string;
};

export const ToolInterrupted = ({
	toolName,
	subtitle,
	className,
}: ToolInterruptedProps) => (
	<div className={cn("flex items-center gap-1.5 rounded-md py-0.5", className)}>
		<span className="max-w-full shrink-0 truncate text-xs text-muted-foreground">
			<Trans>{toolName} interrupted</Trans>
		</span>
		{subtitle && (
			<span className="min-w-0 truncate text-xs text-muted-foreground/60">
				{subtitle}
			</span>
		)}
	</div>
);
