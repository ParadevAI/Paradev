import { useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { PanelRightClose, X } from "lucide-react";
import type { ComponentProps } from "react";
import { HotkeyLabel } from "renderer/hotkeys";
import { ShipActionsMenu } from "../ShipActionsMenu";

type ShipActions = Omit<
	ComponentProps<typeof ShipActionsMenu>,
	"pullRequest" | "triggerLabel"
>;

export function ActivityMenuHeader({
	title,
	variant,
	onHide,
	shipActions,
}: {
	title: string;
	variant: "docked" | "floating";
	onHide: () => void;
	shipActions?: ShipActions;
}) {
	const { t } = useLingui();
	const hideLabel = t({ message: "Hide workspace activity" });
	return (
		<div className="flex h-8 items-center justify-between gap-2 pl-2 pr-1">
			<span className="min-w-0 truncate text-xs text-muted-foreground">
				{title}
			</span>
			<div className="flex shrink-0 items-center gap-0.5">
				{shipActions && (
					<ShipActionsMenu
						{...shipActions}
						triggerLabel={t({ message: "Workspace activity actions" })}
					/>
				)}
				<Tooltip disableHoverableContent>
					<TooltipTrigger asChild>
						<button
							type="button"
							onClick={onHide}
							aria-label={hideLabel}
							className="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:bg-accent"
						>
							{variant === "docked" ? (
								<PanelRightClose className="size-4" strokeWidth={1.5} />
							) : (
								<X className="size-4" strokeWidth={1.5} />
							)}
						</button>
					</TooltipTrigger>
					<TooltipContent side="bottom">
						<HotkeyLabel label={hideLabel} id="TOGGLE_WORKSPACE_ACTIVITY" />
					</TooltipContent>
				</Tooltip>
			</div>
		</div>
	);
}
