import { Button } from "@superset/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import type { ComponentType } from "react";

export function RowAction({
	icon: Icon,
	label,
	tooltip,
	tabbable,
	onClick,
}: {
	icon: ComponentType<{ className?: string }>;
	label: string;
	tooltip: string;
	tabbable: boolean;
	onClick: () => void;
}) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button
					aria-label={label}
					className="size-6 rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
					onClick={onClick}
					size="icon"
					tabIndex={tabbable ? 0 : -1}
					type="button"
					variant="ghost"
				>
					<Icon className="size-3.5" />
				</Button>
			</TooltipTrigger>
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
}
