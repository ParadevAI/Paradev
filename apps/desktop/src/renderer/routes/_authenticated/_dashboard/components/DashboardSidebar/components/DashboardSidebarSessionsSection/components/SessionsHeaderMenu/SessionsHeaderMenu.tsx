import { Trans, useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { LuEllipsis, LuListPlus } from "react-icons/lu";
import { useDashboardSidebarCustomLanes } from "../../../../providers/DashboardSidebarCustomLanesProvider";

export function SessionsHeaderMenu() {
	const { t } = useLingui();
	const { canCreateLane, requestCreateLane } = useDashboardSidebarCustomLanes();

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					aria-label={t({ message: "Sessions options" })}
					onClick={(event) => event.stopPropagation()}
					onKeyDown={(event) => event.stopPropagation()}
					className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-[opacity,color,background-color] hover:bg-fill-hover hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
				>
					<LuEllipsis className="size-3.5" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				onCloseAutoFocus={(event) => event.preventDefault()}
				onClick={(event) => event.stopPropagation()}
				onKeyDown={(event) => event.stopPropagation()}
			>
				<DropdownMenuItem
					disabled={!canCreateLane}
					onSelect={() => requestCreateLane()}
				>
					<LuListPlus className="size-4" />
					<Trans>New section</Trans>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
