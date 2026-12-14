import { Button } from "@superset/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import type { ComponentType, Ref } from "react";
import {
	ROW_ACTION_CLASSNAME,
	ROW_ICON_ACTION_CLASSNAME,
} from "../../constants";

export function RowAction({
	ref,
	className,
	icon: Icon,
	label,
	showLabel = false,
	tooltip,
	tabbable,
	onClick,
}: {
	ref?: Ref<HTMLButtonElement>;
	className?: string;
	icon: ComponentType<{ className?: string }>;
	label: string;
	showLabel?: boolean;
	tooltip: string;
	tabbable: boolean;
	onClick: () => void;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button
					aria-label={showLabel ? undefined : label}
					className={cn(
						ROW_ACTION_CLASSNAME,
						showLabel
							? "w-auto min-w-6 gap-1 px-0 font-normal text-xs @xs:px-1.5 @max-[12rem]:min-w-5"
							: ROW_ICON_ACTION_CLASSNAME,
						className,
					)}
					onClick={onClick}
					ref={ref}
					size="icon"
					tabIndex={tabbable ? 0 : -1}
					type="button"
					variant="ghost"
				>
					<Icon className="size-3.5" />
					{showLabel && (
						<span className="sr-only @xs:not-sr-only">{label}</span>
					)}
				</Button>
			</TooltipTrigger>
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
}
