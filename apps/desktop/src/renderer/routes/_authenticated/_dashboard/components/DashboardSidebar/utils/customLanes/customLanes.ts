import {
	SIDEBAR_CUSTOM_LANE_ITEM_LIMIT,
	type StoredSidebarCustomLane,
} from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import type { DashboardSidebarProjectChild } from "../../types";

/** A user-made sidebar lane and the keys of the items filed in it, in order. */
export interface SidebarCustomLane {
	id: string;
	name: string;
	isCollapsed: boolean;
	itemKeys: string[];
}

export type CustomLaneItemRef =
	| { type: "project"; id: string }
	| { type: "workspace"; id: string };

export type CustomLanePosition =
	| "start"
	| "end"
	| { before: string }
	| { after: string };

const PROJECT = "project:";
const WORKSPACE = "workspace:";

export const projectItemKey = (projectId: string) => `${PROJECT}${projectId}`;
/** Sessions are workspaces with no project, so they share this key. */
export const workspaceItemKey = (workspaceId: string) =>
	`${WORKSPACE}${workspaceId}`;

export function parseItemKey(key: string): CustomLaneItemRef | null {
	if (key.startsWith(PROJECT)) {
		return { type: "project", id: key.slice(PROJECT.length) };
	}
	if (key.startsWith(WORKSPACE)) {
		return { type: "workspace", id: key.slice(WORKSPACE.length) };
	}
	return null;
}

interface ProjectPlacementRow {
	projectId: string;
	groupId: string | null;
	tabOrder: number;
}

/**
 * A lane stored before lanes held mixed items has no `itemKeys`: its items
 * are the projects whose row points at it, in sidebar order.
 */
export function readCustomLanes(
	stored: readonly StoredSidebarCustomLane[],
	projectRows: readonly ProjectPlacementRow[],
): SidebarCustomLane[] {
	const inSidebarOrder = [...projectRows].sort(
		(left, right) =>
			left.tabOrder - right.tabOrder ||
			left.projectId.localeCompare(right.projectId),
	);
	return stored.map((lane) => ({
		id: lane.id,
		name: lane.name,
		isCollapsed: lane.isCollapsed,
		itemKeys:
			lane.itemKeys ??
			inSidebarOrder
				.filter((row) => row.groupId === lane.id)
				.map((row) => projectItemKey(row.projectId)),
	}));
}

/**
 * Files `keys` in `laneId` at `position` and takes them out of every other
 * lane; a null `laneId` only takes them out.
 */
export function placeItemsInLane(
	lanes: readonly SidebarCustomLane[],
	keys: readonly string[],
	laneId: string | null,
	position: CustomLanePosition = "end",
): SidebarCustomLane[] {
	const moved = new Set(keys);
	const anchor =
		typeof position === "string"
			? null
			: "before" in position
				? position.before
				: position.after;
	if (anchor !== null && moved.has(anchor)) return [...lanes];
	return lanes.map((lane) => {
		const rest = lane.itemKeys.filter((key) => !moved.has(key));
		if (lane.id !== laneId) {
			return rest.length === lane.itemKeys.length
				? lane
				: { ...lane, itemKeys: rest };
		}
		const anchorIndex = anchor === null ? -1 : rest.indexOf(anchor);
		const index =
			position === "start"
				? 0
				: anchorIndex === -1
					? rest.length
					: typeof position !== "string" && "after" in position
						? anchorIndex + 1
						: anchorIndex;
		return {
			...lane,
			itemKeys: [...rest.slice(0, index), ...keys, ...rest.slice(index)].slice(
				0,
				SIDEBAR_CUSTOM_LANE_ITEM_LIMIT,
			),
		};
	});
}

export function withoutStaleItems(
	lanes: readonly SidebarCustomLane[],
	exists: (key: string) => boolean,
): SidebarCustomLane[] {
	return lanes.map((lane) => {
		const itemKeys = lane.itemKeys.filter(exists);
		return itemKeys.length === lane.itemKeys.length
			? lane
			: { ...lane, itemKeys };
	});
}

export function laneIdByItemKey(
	lanes: readonly SidebarCustomLane[],
): Map<string, string> {
	const map = new Map<string, string>();
	for (const lane of lanes) {
		for (const key of lane.itemKeys) map.set(key, lane.id);
	}
	return map;
}

/** A workspace filed in a custom lane leaves the list it came from. */
export function withoutFiledWorkspaces(
	children: DashboardSidebarProjectChild[],
	isFiled: (workspaceId: string) => boolean,
): DashboardSidebarProjectChild[] {
	let changed = false;
	const next = children.flatMap((child): DashboardSidebarProjectChild[] => {
		if (child.type === "workspace") {
			if (!isFiled(child.workspace.id)) return [child];
			changed = true;
			return [];
		}
		const workspaces = child.section.workspaces.filter(
			(workspace) => !isFiled(workspace.id),
		);
		if (workspaces.length === child.section.workspaces.length) return [child];
		changed = true;
		return [{ type: "section", section: { ...child.section, workspaces } }];
	});
	return changed ? next : children;
}

export function hasEveryLane(
	laneIds: readonly string[],
	lanes: ReadonlyArray<{ id: string }>,
): boolean {
	return laneIds.every((laneId) => lanes.some(({ id }) => id === laneId));
}
