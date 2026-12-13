import { Trans } from "@lingui/react/macro";
import {
	ContextMenuCheckboxItem,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
} from "@superset/ui/context-menu";
import { LuList, LuPlus, LuX } from "react-icons/lu";
import {
	customLaneKey,
	type SidebarLaneKey,
} from "renderer/stores/sidebar-lane-order";
import { useDashboardSidebarCustomLanes } from "../../providers/DashboardSidebarCustomLanesProvider";

interface CustomLaneMenuSubProps {
	/** Keys of the items the menu acts on. */
	itemKeys: string[];
	/** The built-in lane the items show in when they are in no custom lane. */
	homeLane: SidebarLaneKey;
}

/** The "Section" submenu of a row's context menu: file in, take out, or make one. */
export function CustomLaneMenuSub({
	itemKeys,
	homeLane,
}: CustomLaneMenuSubProps) {
	const {
		lanes,
		laneIdByItemKey,
		canCreateLane,
		requestCreateLane,
		placeItems,
	} = useDashboardSidebarCustomLanes();
	const laneIds = new Set(itemKeys.map((key) => laneIdByItemKey.get(key)));
	const [onlyLaneId] = laneIds;
	const currentLane =
		laneIds.size === 1
			? (lanes.find((lane) => lane.id === onlyLaneId) ?? null)
			: null;
	const currentLaneName = currentLane?.name;

	return (
		<ContextMenuSub>
			<ContextMenuSubTrigger>
				<LuList className="size-4 mr-2" />
				<Trans>Section</Trans>
			</ContextMenuSubTrigger>
			<ContextMenuSubContent className="w-48 max-h-80 overflow-y-auto">
				{lanes.map((lane) => {
					const isCurrent = lane.id === currentLane?.id;
					return (
						<ContextMenuCheckboxItem
							key={lane.id}
							checked={isCurrent}
							onSelect={() => placeItems(itemKeys, isCurrent ? null : lane.id)}
						>
							<span className="truncate">{lane.name}</span>
						</ContextMenuCheckboxItem>
					);
				})}
				{currentLane ? (
					<ContextMenuItem onSelect={() => placeItems(itemKeys, null)}>
						<LuX className="size-4" />
						<Trans>Remove from {currentLaneName}</Trans>
					</ContextMenuItem>
				) : null}
				{lanes.length > 0 ? <ContextMenuSeparator /> : null}
				<ContextMenuItem
					disabled={!canCreateLane}
					onSelect={() =>
						requestCreateLane({
							itemKeys,
							above: currentLane ? customLaneKey(currentLane.id) : homeLane,
						})
					}
				>
					<LuPlus className="size-4" />
					<Trans>New section…</Trans>
				</ContextMenuItem>
			</ContextMenuSubContent>
		</ContextMenuSub>
	);
}
