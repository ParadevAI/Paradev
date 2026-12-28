import { cn } from "@superset/ui/utils";
import type { ComponentProps, ReactNode } from "react";

interface ActionCardProps extends Omit<ComponentProps<"section">, "title"> {
	icon: ReactNode;
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
}

/** One problem and the one button that fixes it; children go below the row. */
export function ActionCard({
	icon,
	title,
	description,
	actions,
	children,
	className,
	...props
}: ActionCardProps) {
	return (
		<section
			className={cn(
				"flex w-full flex-col gap-3 rounded-2xl border border-border/60 bg-card p-4 font-sans text-sm shadow-xs",
				className,
			)}
			{...props}
		>
			<div className="flex min-w-0 flex-wrap items-start gap-2.5">
				<span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/40">
					{icon}
				</span>
				<div className="flex min-h-11 min-w-0 flex-1 basis-32 flex-col justify-center">
					<h3 className="truncate font-medium">{title}</h3>
					{description && (
						<p className="text-muted-foreground [overflow-wrap:anywhere]">
							{description}
						</p>
					)}
				</div>
				<div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-1 self-stretch empty:hidden">
					{actions}
				</div>
			</div>
			{children}
		</section>
	);
}
